#!/usr/bin/env node
/**
 * FlareMo marketing site static build (SSG).
 *
 * Stack is identical to apps/web (React + Vite + TanStack Router code-based):
 *   1. `vite build` → client bundle into dist/site/assets (hashed, manifest.json)
 *   2. Load src/ssr-render.tsx through Vite SSR to render every route to a
 *      complete static HTML document (SEO head + body), replacing the dev
 *      entry script with the hashed client bundle path from manifest.json.
 *   3. Write dist/site/<path>/index.html per route; copy public/; emit sitemap.
 */
import { fileURLToPath } from "node:url";
import path from "node:path";
import { mkdir, writeFile, cp, rm, readFile, access } from "node:fs/promises";
import { createServer } from "vite";
import { build } from "vite";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dirname, "..");
const outDir = path.join(root, "dist", "site");
const manifestPath = path.join(outDir, ".vite", "manifest.json");

const SUPPORTED_LOCALES = ["en", "zh", "ja", "fr", "es", "ko", "ru", "ar"];

/** Keep in sync with the ZH_DOCS/EN_DOCS metadata in docs-source.generated.ts. */
const DOC_SLUGS = [
  "agent-deploy",
  "agent-ingestion",
  "architecture-notes",
  "deploy",
  "design-system",
  "github-action-deploy",
  "import-from-memos",
  "maintenance",
  "memos-compatibility",
  "memos-ecosystem",
  "plugins",
  "product-requirements",
  "release",
  "semantic-search",
  "team-mode",
  "tech-stack",
  "update",
];

/** All paths that should be prerendered (with doc slugs expanded). */
function getAllPaths() {
  const paths = ["/", "/docs", ...DOC_SLUGS.map((slug) => `/docs/${slug}`)];

  for (const loc of SUPPORTED_LOCALES) {
    paths.push(`/${loc}`);
    paths.push(`/${loc}/docs`);
    for (const slug of DOC_SLUGS) {
      paths.push(`/${loc}/docs/${slug}`);
    }
  }

  return paths;
}

function outputPathFor(routePath) {
  if (routePath === "/") return path.join(outDir, "index.html");
  const clean = routePath.replace(/^\//, "");
  return path.join(outDir, clean, "index.html");
}

async function pathExists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

function cleanLocalePath(p) {
  const s = p.startsWith("/") ? p : `/${p}`;
  for (const prefix of [
    "/zh-CN",
    "/en",
    "/zh",
    "/ja",
    "/fr",
    "/es",
    "/ko",
    "/ru",
    "/ar",
  ]) {
    if (s === prefix) return "/";
    if (s.startsWith(`${prefix}/`)) return s.slice(prefix.length) || "/";
  }
  return s;
}

function localizedSitemapUrl(clean, loc) {
  if (clean === "/") {
    return loc.prefix
      ? `https://flaremo.app${loc.prefix}/`
      : "https://flaremo.app/";
  }
  return `https://flaremo.app${loc.prefix}${clean}`;
}

async function main() {
  console.log("[site] building client bundle...");
  await build({ root, configFile: path.join(root, "vite.config.ts") });

  // Vite also emitted its own index.html shell into outDir — remove it; the
  // SSG pass writes the real documents below.
  const viteShell = path.join(outDir, "index.html");
  await rm(viteShell, { force: true });

  // Read the hashed entry script, CSS, and full manifest so every prerendered
  // HTML document emits `<link rel="modulepreload">` for its entry & route
  // chunks instead of discovering them in a 3-hop hydration waterfall.
  let entryJs = "/src/main.tsx";
  let entryCss = "";
  let manifest = {};
  try {
    manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    const entry = manifest["index.html"];
    if (entry?.file) entryJs = `/${entry.file}`;
    if (entry?.css?.length) entryCss = `/${entry.css[0]}`;
  } catch {
    // Fall back to dev paths; production will just miss assets.
  }

  console.log(`[site] entry js=${entryJs} css=${entryCss}`);
  console.log("[site] starting SSR server...");
  const vite = await createServer({
    root,
    configFile: path.join(root, "vite.config.ts"),
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "error",
  });

  try {
    const renderModule = await vite.ssrLoadModule("/src/ssr-render.tsx");
    const { renderRoute } = renderModule;
    const paths = getAllPaths();

    for (const routePath of paths) {
      console.log(`[site] rendering ${routePath}`);
      let { html } = await renderRoute(routePath);
      const preloads = collectPreloadsForRoute(manifest, routePath);
      html = injectAssets(html, entryJs, entryCss, preloads);
      const out = outputPathFor(routePath);
      await mkdir(path.dirname(out), { recursive: true });
      await writeFile(out, html, "utf8");
    }

    // Static 404 shell. wrangler assets "not_found_handling": "404-page"
    // serves this file (with a 404 status) for every unmatched path; without
    // it the site answered with a zero-byte blank page.
    {
      const notFound = await renderRoute("/__404");
      const preloads = collectPreloadsForRoute(manifest, "/__404");
      const html = injectAssets(notFound.html, entryJs, entryCss, preloads);
      await writeFile(path.join(outDir, "404.html"), html, "utf8");
      console.log("[site] 404.html written");
    }

    // Copy public/ static assets into dist root.
    const publicDir = path.join(root, "public");
    await cp(publicDir, outDir, { recursive: true });

    // Mirror the plugin store (registry.json + artifacts) so
    // https://<site>/plugins/registry.json is the default directory source
    // for every instance. Generated by `pnpm plugins:build` beforehand.
    const storeDir = path.resolve(root, "..", "..", "plugins", "dist", "store");
    const registrySrc = path.resolve(
      root,
      "..",
      "..",
      "plugins",
      "registry.json",
    );
    if (await pathExists(storeDir)) {
      const pluginsOut = path.join(outDir, "plugins");
      await cp(storeDir, pluginsOut, { recursive: true });
      await cp(registrySrc, path.join(pluginsOut, "registry.json"));
      console.log("[site] mirrored plugin store → /plugins/");
    } else {
      console.warn(
        "[site] plugins/dist/store missing — run `pnpm plugins:build` first to publish the store",
      );
    }

    // Emit sitemap.xml
    const sitemap = buildSitemap(paths);
    await writeFile(path.join(outDir, "sitemap.xml"), sitemap, "utf8");

    console.log(`[site] done → ${outDir}`);
  } finally {
    await vite.close();
  }
}

/**
 * Resolves static `imports` closures from Vite's manifest so a prerendered page
 * preloads its entry vendors and active route chunk(s) in parallel before
 * `router.load()` runs during hydration.
 */
function collectPreloadsForRoute(manifest, routePath) {
  const seen = new Set();
  const files = [];
  const visit = (key, includeSelf) => {
    const chunk = manifest[key];
    if (!chunk || seen.has(key)) return;
    seen.add(key);
    if (includeSelf && chunk.file?.endsWith(".js")) {
      files.push(`/${chunk.file}`);
    }
    for (const imp of chunk.imports ?? []) {
      visit(imp, true);
    }
  };

  // Always preload the entry's direct vendor imports (entry itself is <script>).
  visit("index.html", false);

  const normalized = routePath.replace(/\/+$/, "") || "/";
  const parts = normalized.split("/").filter(Boolean);
  const hasLocale = SUPPORTED_LOCALES.includes(parts[0]);
  const locale = hasLocale ? parts[0] : "en";
  const rest = hasLocale ? parts.slice(1) : parts;

  if (normalized === "/__404") {
    visit("src/pages/not-found-page.tsx", true);
  } else if (rest.length === 0) {
    visit("src/pages/home-page.tsx", true);
    visit(`src/content/home/${locale}.ts`, true);
    visit(`src/content/showcase/${locale}.ts`, true);
  } else if (rest[0] === "docs" && rest.length === 1) {
    visit("src/pages/docs-index-page.tsx", true);
  } else if (rest[0] === "docs" && rest.length >= 2) {
    visit("src/pages/docs-detail-page.tsx", true);
  }

  return Array.from(new Set(files));
}

function injectAssets(html, entryJs, entryCss, preloads = []) {
  let out = html.replace(
    '<script type="module" src="/src/main.tsx"></script>',
    `<script type="module" crossorigin src="${entryJs}"></script>`,
  );
  const headTags = [];
  for (const href of preloads) {
    if (href === entryJs) continue;
    headTags.push(
      `    <link rel="modulepreload" crossorigin href="${href}" />`,
    );
  }
  if (entryCss) {
    headTags.push(`    <link rel="stylesheet" href="${entryCss}" />`);
  }
  if (headTags.length > 0) {
    out = out.replace("</head>", `${headTags.join("\n")}\n  </head>`);
  }
  return out;
}

function buildSitemap(paths) {
  const LOCALES = [
    { code: "en", prefix: "" },
    { code: "zh-CN", prefix: "/zh" },
    { code: "ja", prefix: "/ja" },
    { code: "fr", prefix: "/fr" },
    { code: "es", prefix: "/es" },
    { code: "ko", prefix: "/ko" },
    { code: "ru", prefix: "/ru" },
    { code: "ar", prefix: "/ar" },
  ];

  const urls = paths
    .map((p) => {
      const loc =
        p === "/" ? "https://flaremo.app/" : `https://flaremo.app${p}`;
      const base = cleanLocalePath(p);
      const alternates = LOCALES.map(
        (l) =>
          `    <xhtml:link rel="alternate" hreflang="${l.code}" href="${localizedSitemapUrl(base, l)}" />`,
      ).join("\n");
      const xDefault = `    <xhtml:link rel="alternate" hreflang="x-default" href="${localizedSitemapUrl(base, { prefix: "" })}" />`;

      return `  <url>
    <loc>${loc}</loc>
${alternates}
${xDefault}
  </url>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls}
</urlset>
`;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
