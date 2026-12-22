import type { SupportedLocale } from "@/lib/seo";

/**
 * Real UI captures (light, dark, mobile) rendered from the shipped app, not a
 * mock. Chinese pages get Chinese captures; every other locale falls back to
 * the English captures so the section never mixes languages.
 */
const IMAGE_LOCALES: Partial<Record<SupportedLocale, string>> = { zh: "zh" };

export function ScreenshotsSection({
  alt,
  heading,
  subtitle,
  locale,
}: {
  alt: { light: string; dark: string; mobile: string };
  heading: string;
  subtitle: string;
  locale: SupportedLocale;
}) {
  const prefix = IMAGE_LOCALES[locale] ?? "en";
  const light = `/screenshots/app-${prefix}.webp`;
  const dark = `/screenshots/app-dark-${prefix}.webp`;
  const mobile = `/screenshots/app-mobile-${prefix}.webp`;

  return (
    <section id="screenshots" className="container-x space-y-10 scroll-mt-20">
      <div className="max-w-2xl space-y-2">
        <h2 className="text-[length:var(--tone-text-2xl)] font-semibold tracking-[var(--tone-tracking-display)] text-tone-ink sm:text-[length:var(--tone-text-3xl)]">
          {heading}
        </h2>
        <p className="text-[length:var(--tone-text-base)] text-tone-ink-secondary leading-[var(--tone-leading-normal)]">
          {subtitle}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,15rem)] lg:items-end">
        <figure className="tone-card hidden overflow-hidden rounded-[var(--tone-radius-xl)] bg-tone-surface md:block">
          <img
            alt={alt.light}
            className="block w-full"
            decoding="async"
            height={960}
            loading="lazy"
            sizes="(min-width: 1024px) 60rem, 100vw"
            src={light}
            width={1440}
          />
        </figure>

        <figure className="tone-card mx-auto w-full max-w-[17rem] overflow-hidden rounded-[var(--tone-radius-xl)] bg-tone-subtle p-1.5 shadow-[var(--tone-shadow-popover)] md:max-w-[15rem]">
          <img
            alt={alt.mobile}
            className="block w-full rounded-[var(--tone-radius-lg)]"
            decoding="async"
            height={1688}
            loading="lazy"
            sizes="15rem"
            src={mobile}
            width={780}
          />
        </figure>
      </div>

      <figure className="tone-card hidden overflow-hidden rounded-[var(--tone-radius-xl)] bg-tone-surface md:block">
        <img
          alt={alt.dark}
          className="block w-full"
          decoding="async"
          height={960}
          loading="lazy"
          sizes="(min-width: 1024px) 68rem, 100vw"
          src={dark}
          width={1440}
        />
      </figure>
    </section>
  );
}
