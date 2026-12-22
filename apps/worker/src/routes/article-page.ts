import { extractReferencedAttachmentIds } from "@flaremo/contracts";
import {
  getPublicArticleBySlug,
  listPublishedArticlesForFeed,
  listPublishedArticlesForSitemap,
  type PublicArticle,
} from "@flaremo/domain";
import { Feed } from "feed";
import type { Context, Hono } from "hono";
import { gfmHeadingId } from "marked-gfm-heading-id";
import type { BlogPosting, WithContext } from "schema-dts";
import { SitemapStream, streamToPromise } from "sitemap";
import { getFlareMoDb, type HonoBindings } from "../context";
import { etagMatches, weakEtagFromParts } from "../http";
import { getBrandingCached } from "../settings-cache";
import {
  attachmentImageDimensions,
  contentToPlainText,
  createSanitizedMarked,
  escapeHtml,
  truncate,
} from "./markdown-render";
import {
  PAPER_PAGE_STYLES,
  PAPER_THEME_COLOR,
  PAPER_UNAVAILABLE_STYLES,
  paperDateForLang,
  paperPostmark,
} from "./paper-page-styles";
import { PUBLIC_PAGE_SECURITY_HEADERS } from "./public-page-security";
import {
  highlightArticleCode,
  initArticleHighlighter,
} from "./shiki-highlighter";

/**
 * Public article pages (`/article/:slug`) as standalone zero-JS HTML — the
 * published face of FlareMo articles (docs/article-publishing-design.md).
 * Built on the same infrastructure as the memo share page (standalone HTML,
 * full meta, attachment payload dimensions), with article-specific contracts:
 *
 * - title/description from the article's own fields, JSON-LD BlogPosting
 *   (schema-dts typed), article:published/modified_time, og:locale from the
 *   article's lang (no hardcoding)
 * - Shiki code highlighting (dual themes via CSS variables) and GFM heading
 *   ids (marked-gfm-heading-id, the official marked extension)
 * - `/sitemap-articles.xml` enumerates published articles (the share-token
 *   model stays unenumerable); `/feed.xml` is a full-content RSS 2.0 feed
 * - dead slugs (draft / deleted / unknown) return noindex 404s
 */

const DESCRIPTION_MAX_CHARS = 160;
const ARTICLE_HTML_CACHE_CONTROL = "public, max-age=300, must-revalidate";
const SYNDICATION_CACHE_CONTROL = "public, max-age=3600, must-revalidate";
const FEED_SIZE = 50;

type ArticlePageEnv = Context<HonoBindings>["env"];

type ArticlePageData = PublicArticle;
type ArticleAttachment = ArticlePageData["attachments"][number];

function publicOrigin(env: ArticlePageEnv, request: Request): string {
  const configured = env.FLAREMO_PUBLIC_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  return new URL(request.url).origin;
}

function utcDate(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------
// Markdown rendering. Reuses the share page's sanitized pipeline, extended
// with GFM heading ids and Shiki code highlighting.
// ---------------------------------------------------------------------------

/**
 * Body attachment references point at the authenticated `/file/` surface;
 * the public page rewrites them to the article's anonymous blob contract
 * (fences skipped, same shape as the share page's token injection). `origin`
 * prefixes the URLs for syndication contexts (RSS readers cannot resolve
 * relative image sources).
 */
export function rewriteArticleFileUrls(
  content: string,
  slug: string,
  origin?: string,
): string {
  const base = origin ? origin.replace(/\/+$/, "") : "";
  let inFence = false;
  return content
    .split("\n")
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      return line.replace(/(\]\(\/file\/attachments\/[^\s)]*)/g, (match) => {
        const id = /\/file\/attachments\/([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(
          match,
        )?.[1];
        if (!id) return match;
        // The replacement drops the original filename (and its query) from
        // the match, so a surviving query must be re-attached with `?` — the
        // separator the match consumed. (The old `&` form produced URLs like
        // `/blob&w=320`, which no longer match this route at all.)
        const query = match.includes("?")
          ? `?${match.split("?").slice(1).join("?")}`
          : "";
        return `](${base}/api/public/articles/${encodeURIComponent(slug)}/attachments/${encodeURIComponent(id)}/blob${query}`;
      });
    })
    .join("\n");
}

function createArticleMarked(
  dimensionsByAttachmentId: Map<string, { width: number; height: number }>,
) {
  const marked = createSanitizedMarked({ dimensionsByAttachmentId });
  // gfm-heading-id: official marked extension; stable anchor ids for every
  // heading (deep links + future TOC consumers).
  marked.use(gfmHeadingId({ prefix: "" }));
  marked.use({
    async: false,
    renderer: {
      // Shiki's codeToHtml emits its own `<pre class="shiki">` wrapper (see
      // shiki-highlighter.ts for why marked-highlight's wrapper conflicts).
      code(token) {
        const highlighted = highlightArticleCode(token.text, token.lang ?? "");
        if (highlighted) return highlighted;
        const language = (token.lang ?? "").match(/\S*/)?.[0] ?? "";
        const classAttr = language
          ? ` class="language-${escapeHtml(language)}"`
          : "";
        return `<pre><code${classAttr}>${escapeHtml(token.text)}\n</code></pre>`;
      },
    },
  });
  return marked;
}

// ---------------------------------------------------------------------------

function articleBlobUrl(slug: string, attachmentId: string): string {
  // Attachment ids come from user data (imports included). Encode both
  // segments so a quote or slash can never break out of the HTML attribute
  // this URL is written into.
  return `/api/public/articles/${encodeURIComponent(slug)}/attachments/${encodeURIComponent(attachmentId)}/blob`;
}

function renderUnreferencedAttachments(data: ArticlePageData): string {
  const referenced = extractReferencedAttachmentIds(data.article.content);
  const rest = data.attachments.filter(
    (attachment) =>
      !referenced.has(attachment.id.replace(/^attachments\//, "")),
  );
  if (rest.length === 0) return "";
  const items = rest.map((attachment) => {
    const url = articleBlobUrl(
      data.article.slug,
      attachment.id.replace(/^attachments\//, ""),
    );
    const escapedName = escapeHtml(attachment.filename);
    if (attachment.contentType?.startsWith("image/")) {
      const dimensions = attachmentImageDimensions(attachment.payload);
      const sizeAttributes = dimensions
        ? ` width="${dimensions.width}" height="${dimensions.height}"`
        : ' loading="lazy" decoding="async"';
      return `<figure class="gallery-item"><img src="${escapeHtml(url)}?preview=1" alt="${escapedName}"${sizeAttributes} /><figcaption>${escapedName}</figcaption></figure>`;
    }
    if (attachment.contentType?.startsWith("audio/")) {
      return `<audio controls preload="none" src="${escapeHtml(url)}"></audio>`;
    }
    return `<p><a href="${escapeHtml(url)}" download>${escapedName}</a><span class="muted"> ${formatBytes(attachment.size)}</span></p>`;
  });
  return `<hr />${items.join("\n")}`;
}

export { extractReferencedAttachmentIds } from "@flaremo/contracts";

function metaTag(attr: string, attrValue: string, content: string): string {
  return `<meta ${attr}="${escapeHtml(attrValue)}" content="${escapeHtml(content)}" />`;
}

export function ogLocale(lang: string | null): string {
  const raw = lang?.trim().toLowerCase().replace(/-/g, "_") ?? "";
  if (!raw) return "zh_CN";
  // og:locale is language_TERRITORY ("zh_CN"), not the raw BCP-47 tag.
  const [language, region] = raw.split("_");
  return region ? `${language}_${region.toUpperCase()}` : (language ?? raw);
}

/** The cover attachment, or the first image bound to the article. */
function ogImageAttachment(data: ArticlePageData): ArticleAttachment | null {
  if (data.article.coverAttachmentId) {
    const cover = data.attachments.find(
      (attachment) => attachment.id === data.article.coverAttachmentId,
    );
    if (cover) return cover;
  }
  return (
    data.attachments.find((attachment) =>
      attachment.contentType?.startsWith("image/"),
    ) ?? null
  );
}

type ArticleMetaInput = {
  origin: string;
  product: string;
  faviconUrl: string | null;
  faviconType: string | null;
  data: ArticlePageData;
};

export function buildArticleHeadTags(input: ArticleMetaInput): string {
  const { origin, product, data } = input;
  const { article, user } = data;
  const canonical = `${origin}/article/${encodeURIComponent(article.slug)}`;
  const headline = article.title.trim() || `${product} 文章`;
  const description =
    article.description?.trim() ||
    truncate(contentToPlainText(article.content), DESCRIPTION_MAX_CHARS) ||
    product;
  const image = ogImageAttachment(data);
  const imageUrl = image
    ? `${origin}${articleBlobUrl(article.slug, image.id.replace(/^attachments\//, ""))}?preview=1`
    : null;
  const imageDimensions = image
    ? attachmentImageDimensions(image.payload)
    : undefined;
  const imageAlt = image?.filename?.trim() || headline;

  const jsonLd: WithContext<BlogPosting> = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: truncate(headline, 110),
    description: truncate(description, 300),
    datePublished: article.publishedAt ?? article.createdAt,
    dateModified: article.updatedAt,
    author: { "@type": "Person", name: user.name },
    mainEntityOfPage: canonical,
    ...(imageUrl ? { image: [imageUrl] } : {}),
    ...(article.lang ? { inLanguage: article.lang } : {}),
  };
  const jsonLdScript = JSON.stringify(jsonLd)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

  const tags = [
    `<title>${escapeHtml(headline)}</title>`,
    metaTag("name", "description", description),
    metaTag("name", "robots", "index, follow"),
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    metaTag("property", "og:title", headline),
    metaTag("property", "og:description", description),
    metaTag("property", "og:type", "article"),
    metaTag("property", "og:url", canonical),
    metaTag("property", "og:site_name", product),
    metaTag("property", "og:locale", ogLocale(article.lang)),
    metaTag(
      "property",
      "article:published_time",
      article.publishedAt ?? article.createdAt,
    ),
    metaTag("property", "article:modified_time", article.updatedAt),
    ...(user?.name ? [metaTag("property", "article:author", user.name)] : []),
    metaTag(
      "name",
      "twitter:card",
      imageUrl ? "summary_large_image" : "summary",
    ),
    metaTag("name", "twitter:title", headline),
    metaTag("name", "twitter:description", description),
    `<script type="application/ld+json">${jsonLdScript}</script>`,
  ];
  if (imageUrl) {
    tags.push(metaTag("property", "og:image", imageUrl));
    tags.push(metaTag("name", "twitter:image", imageUrl));
    if (imageDimensions) {
      tags.push(
        metaTag("property", "og:image:width", String(imageDimensions.width)),
      );
      tags.push(
        metaTag("property", "og:image:height", String(imageDimensions.height)),
      );
    }
    tags.push(metaTag("property", "og:image:alt", imageAlt));
    tags.push(metaTag("name", "twitter:image:alt", imageAlt));
  }
  return tags.join("\n    ");
}

function htmlLang(lang: string | null): string {
  return (lang?.trim() || "zh-CN").replace(/_/g, "-");
}

/** Arabic is the only RTL language in the supported set. */
function isRtlLang(lang: string | null): boolean {
  return /^ar\b/i.test(lang?.trim() ?? "");
}

function articleChromeCopy(lang: string | null) {
  const isZh = !lang?.trim() || /^zh\b/i.test(lang.trim());
  const normalizedLang = htmlLang(lang);
  if (isZh) {
    return {
      lang: normalizedLang,
      written: (date: string) => `写于 ${date}`,
      revised: (date: string) => ` · 修订于 ${date}`,
      colophon: (product: string) => `在 ${product} 里，安静地记下想法`,
    };
  }
  return {
    lang: normalizedLang,
    written: (date: string) => `Written ${date}`,
    revised: (date: string) => ` · Revised ${date}`,
    colophon: (product: string) => `Written with ${product}`,
  };
}

export function renderArticleDocument(input: ArticleMetaInput): string {
  const { origin, product, data } = input;
  const { article, user } = data;
  const dimensionsByAttachmentId = new Map<
    string,
    { width: number; height: number }
  >();
  for (const attachment of data.attachments) {
    const dimensions = attachmentImageDimensions(attachment.payload);
    if (dimensions) {
      dimensionsByAttachmentId.set(
        attachment.id.replace(/^attachments\//, ""),
        dimensions,
      );
    }
  }
  const content = rewriteArticleFileUrls(article.content, article.slug);
  const bodyHtml = createArticleMarked(dimensionsByAttachmentId).parse(
    content,
    { async: false },
  );
  const galleryHtml = renderUnreferencedAttachments(data);
  // The editor keeps the title in its own field; render it as the page
  // heading unless the body already opens with that same `# Title`.
  const title = article.title.trim();
  const leadingHeading = /^\s*#\s+(.+?)\s*#*\s*$/m.exec(
    content.trimStart().split("\n", 1)[0] ?? "",
  )?.[1];
  const titleHtml =
    title && leadingHeading?.trim() !== title
      ? `<h1 class="article-title">${escapeHtml(title)}</h1>`
      : "";
  const publishedAt = article.publishedAt ?? article.createdAt;
  const publishedDate = utcDate(publishedAt);
  const modifiedDate = utcDate(article.updatedAt);
  const chrome = articleChromeCopy(article.lang);
  const publishedLabel = paperDateForLang(publishedAt, article.lang);
  const modifiedLabel = paperDateForLang(article.updatedAt, article.lang);
  const feedUrl = `${origin}/feed.xml`;

  return `<!doctype html>
<html lang="${escapeHtml(htmlLang(article.lang))}" dir="${isRtlLang(article.lang) ? "rtl" : "ltr"}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
    <meta name="theme-color" content="${PAPER_THEME_COLOR.light}" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="${PAPER_THEME_COLOR.dark}" media="(prefers-color-scheme: dark)" />
    ${buildArticleHeadTags(input)}
    <link rel="alternate" type="application/rss+xml" title="${escapeHtml(product)}" href="${escapeHtml(feedUrl)}" />
    <link
      rel="icon"
      href="${escapeHtml(input.faviconUrl ?? "/brand/flaremo-mark-light-300.png")}"
      type="${escapeHtml(input.faviconType ?? "image/png")}"
    />
    <style>${PAPER_PAGE_STYLES}</style>
  </head>
  <body class="tone-app">
    <div class="desk">
      <main class="sheet">
        <header class="masthead ui" lang="${escapeHtml(chrome.lang)}">
          <a href="${escapeHtml(origin)}/"><span class="seal" aria-hidden="true"></span>${escapeHtml(product)}</a>
          <time class="postmark" datetime="${escapeHtml(publishedAt)}">${escapeHtml(paperPostmark(publishedAt))}</time>
        </header>
        ${titleHtml}
        <article data-flaremo-article>${bodyHtml}</article>
        ${galleryHtml ? `<section class="gallery">${galleryHtml}</section>` : ""}
        <footer lang="${escapeHtml(chrome.lang)}">
          <span class="author">${escapeHtml(user.name)}</span>
          <time datetime="${escapeHtml(article.updatedAt)}">${escapeHtml(chrome.written(publishedLabel))}${modifiedDate !== publishedDate ? escapeHtml(chrome.revised(modifiedLabel)) : ""}</time>
        </footer>
      </main>
      <p class="colophon ui" lang="${escapeHtml(chrome.lang)}"><a href="${escapeHtml(origin)}">${escapeHtml(chrome.colophon(product))}</a></p>
    </div>
  </body>
</html>`;
}

function renderArticleUnavailableDocument(
  product: string,
  origin: string,
): string {
  const safeOrigin = escapeHtml(origin);
  const safeProduct = escapeHtml(product);
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
    <meta name="theme-color" content="${PAPER_THEME_COLOR.light}" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="${PAPER_THEME_COLOR.dark}" media="(prefers-color-scheme: dark)" />
    <title>${safeProduct}</title>
    <meta name="robots" content="noindex, nofollow" />
    <style>${PAPER_UNAVAILABLE_STYLES}</style>
  </head>
  <body class="tone-app">
    <div class="note">
      <span class="seal" aria-hidden="true"></span>
      <p>这篇文章尚未发布、已撤回，或链接有误。</p>
      <p class="ui">请核对文章地址，或返回站点首页浏览。</p>
      <p class="ui"><a href="${safeOrigin}/">回到 ${safeProduct}</a></p>
    </div>
  </body>
</html>`;
}

const ARTICLE_RESPONSE_INIT = {
  headers: {
    "content-type": "text/html; charset=utf-8",
    "cache-control": ARTICLE_HTML_CACHE_CONTROL,
    ...PUBLIC_PAGE_SECURITY_HEADERS,
  },
} as const;

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

export function registerArticlePage(app: Hono<HonoBindings>): void {
  app.get("/article/:slug", async (c) => {
    const db = getFlareMoDb(c.env);
    const origin = publicOrigin(c.env, c.req.raw);
    const brandingPromise = getBrandingCached(db).catch(() => null);
    let data: ArticlePageData;
    try {
      data = await getPublicArticleBySlug(db, c.req.param("slug"));
    } catch {
      const branding = await brandingPromise;
      return new Response(
        renderArticleUnavailableDocument(
          branding?.product ?? "FlareMo",
          origin,
        ),
        { ...ARTICLE_RESPONSE_INIT, status: 404 },
      );
    }
    const branding = await brandingPromise;
    const etag = weakEtagFromParts([
      "article-v1",
      origin,
      data.article.id,
      data.article.slug,
      data.article.updatedAt,
      data.article.publishedAt ?? "",
      data.user.name,
      String(data.attachments.length),
      ...data.attachments.map((a) => `${a.id}:${a.updatedAt}`),
      branding?.product ?? "FlareMo",
      branding?.favicon?.updated_at ?? "",
    ]);
    const headers = { ...ARTICLE_RESPONSE_INIT.headers, etag };
    // Short-circuit before Shiki + Marked when the client already holds this
    // exact rendered revision.
    if (etagMatches(c.req.header("if-none-match"), etag)) {
      return new Response(null, { status: 304, headers });
    }
    try {
      // Loads every supported code-fence language before parsing so the
      // render stays synchronous; failures degrade to plain code blocks.
      await initArticleHighlighter(data.article.content);
    } catch {
      // Highlighter failures degrade to plain code blocks, never 500s.
    }
    const input: ArticleMetaInput = {
      origin,
      product: branding?.product ?? "FlareMo",
      faviconUrl: branding?.favicon
        ? `/api/app/branding/favicon?v=${encodeURIComponent(branding.favicon.updated_at)}`
        : null,
      faviconType: branding?.favicon?.content_type ?? null,
      data,
    };
    return new Response(renderArticleDocument(input), { headers });
  });

  // The enumerable public surface. Share tokens stay out of sitemaps by
  // design — this endpoint only ever lists published article slugs.
  app.get("/sitemap-articles.xml", async (c) => {
    const db = getFlareMoDb(c.env);
    const origin = publicOrigin(c.env, c.req.raw);
    const rows = await listPublishedArticlesForSitemap(db);
    const etag = weakEtagFromParts([
      "sitemap-articles-v1",
      origin,
      ...rows.map((row) => `${row.slug}:${row.updatedAt}`),
    ]);
    const headers = {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": SYNDICATION_CACHE_CONTROL,
      etag,
    };
    if (etagMatches(c.req.header("if-none-match"), etag)) {
      return new Response(null, { status: 304, headers });
    }
    // The package throws EmptySitemap on a zero-entry stream; an instance
    // with no published articles must still answer a valid empty urlset.
    let xml =
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>';
    if (rows.length > 0) {
      const stream = new SitemapStream({ hostname: `${origin}/` });
      for (const row of rows) {
        stream.write({
          url: `${origin}/article/${encodeURIComponent(row.slug)}`,
          lastmod: row.updatedAt,
        });
      }
      stream.end();
      xml = (await streamToPromise(stream)).toString();
    }
    return new Response(xml, { headers });
  });

  // Full-content RSS: the SSR renderer already produces the article HTML,
  // so syndication carries the rendered body (plain code blocks; feeds are
  // re-rendered without the highlighter to stay cheap).
  app.get("/feed.xml", async (c) => {
    const db = getFlareMoDb(c.env);
    const origin = publicOrigin(c.env, c.req.raw);
    const [branding, rows] = await Promise.all([
      getBrandingCached(db).catch(() => null),
      listPublishedArticlesForFeed(db, FEED_SIZE),
    ]);
    const product = branding?.product ?? "FlareMo";
    const etag = weakEtagFromParts([
      "feed-v1",
      origin,
      product,
      branding?.favicon?.updated_at ?? "",
      ...rows.map(
        ({ article, authorName }) =>
          `${article.id}:${article.updatedAt}:${authorName}`,
      ),
    ]);
    const headers = {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": SYNDICATION_CACHE_CONTROL,
      etag,
    };
    if (etagMatches(c.req.header("if-none-match"), etag)) {
      return new Response(null, { status: 304, headers });
    }
    const favicon = branding?.favicon
      ? `${origin}/api/app/branding/favicon?v=${encodeURIComponent(branding.favicon.updated_at)}`
      : `${origin}/brand/flaremo-mark-light-300.png`;
    const feed = new Feed({
      title: product,
      description: `${product} 发布的文章`,
      id: `${origin}/`,
      link: `${origin}/`,
      // A single feed cannot vary language per item, so follow the newest
      // article's declared language rather than always claiming Chinese.
      language: htmlLang(rows[0]?.article.lang ?? null),
      favicon,
      copyright: `© ${new Date().getFullYear()} ${product}`,
      updated: rows[0]?.article.updatedAt
        ? new Date(rows[0].article.updatedAt)
        : new Date(),
      generator: "FlareMo",
      feedLinks: { rss: `${origin}/feed.xml` },
    });
    // Reuse a single sanitized Marked instance across all feed items instead
    // of re-instantiating the parser/renderer up to FEED_SIZE times per request.
    const feedMarked = createSanitizedMarked({});
    for (const { article, authorName } of rows) {
      const canonical = `${origin}/article/${encodeURIComponent(article.slug)}`;
      // Same rewrite as the SSR page, but absolute: relative image URLs do
      // not resolve inside feed readers. The highlighter is skipped here —
      // feeds carry plain code blocks to stay cheap.
      const feedContent = rewriteArticleFileUrls(
        article.content,
        article.slug,
        origin,
      );
      const contentHtml = feedMarked.parse(feedContent, {
        async: false,
      });
      feed.addItem({
        title: article.title || `${product} 文章`,
        id: canonical,
        link: canonical,
        description:
          article.description?.trim() ||
          truncate(contentToPlainText(article.content), 200),
        content: contentHtml,
        date: new Date(article.publishedAt ?? article.createdAt),
        published: new Date(article.publishedAt ?? article.createdAt),
        author: [{ name: authorName }],
      });
    }
    return new Response(feed.rss2(), { headers });
  });
}
