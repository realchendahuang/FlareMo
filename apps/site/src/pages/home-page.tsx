import { useLoaderData, useLocation } from "@tanstack/react-router";
import {
  Bot,
  Database,
  Download,
  FileText,
  ShieldCheck,
  Users,
  WifiOff,
} from "lucide-react";
import { CardGallerySection } from "@/components/card-gallery-section";
import { InteractiveShowcase } from "@/components/interactive-showcase";
import type { HomeContent } from "@/content/copy";
import type { ShowcaseContent } from "@/content/showcase-i18n";
import { getLocaleFromPath } from "@/lib/seo";
import { BentoFeatures } from "./home/bento-features-section";
import { ComparisonSection } from "./home/comparison-section";
import { CtaSection } from "./home/cta-section";
import { EcosystemSection } from "./home/ecosystem-section";
import { FaqSection } from "./home/faq-section";
import { Hero } from "./home/hero-section";
import { ScreenshotsSection } from "./home/screenshots-section";

const FEATURE_ICONS = [
  ShieldCheck,
  Database,
  WifiOff,
  Bot,
  Users,
  Download,
  FileText,
];

export function HomePage() {
  const { pathname } = useLocation();
  const locale = getLocaleFromPath(pathname);
  const { home, showcase } = useLoaderData({
    strict: false,
    select: (data) =>
      data as {
        home: HomeContent;
        showcase: ShowcaseContent;
      },
  });

  return (
    <div className="tone-stack gap-24 sm:gap-32 bg-tone-bg pb-24 text-tone-ink overflow-x-hidden">
      <Hero home={home} locale={locale} />
      <InteractiveShowcase showcase={showcase} />
      <BentoFeatures
        heading={home.featuresHeading}
        icons={FEATURE_ICONS}
        items={home.features}
      />
      <div className="content-auto-section">
        <ScreenshotsSection
          alt={home.screenshotsAlt}
          heading={home.screenshotsHeading}
          locale={locale}
          subtitle={home.screenshotsSubtitle}
        />
      </div>
      <div className="content-auto-section">
        <ComparisonSection
          heading={home.comparisonHeading}
          locale={locale}
          rows={home.comparisonRows}
        />
      </div>
      <div className="content-auto-section">
        <EcosystemSection locale={locale} />
      </div>
      <div className="content-auto-section">
        <CardGallerySection locale={locale} />
      </div>
      <div className="content-auto-section">
        <FaqSection heading={home.faqHeading} items={home.faqItems} />
      </div>
      <CtaSection
        buttonText={home.ctaButton}
        heading={home.ctaHeading}
        locale={locale}
        secondaryCta={home.secondaryCta}
        subtitle={home.ctaSubtitle}
      />
    </div>
  );
}
