import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { createAppRouter } from "@/router";
// Geist is named first in --font-sans/--font-heading (tokens.css); Noto Sans
// Arabic is loaded on demand only for Arabic routes so non-Arabic pages ship
// zero Arabic @font-face rules in their blocking CSS.
import "@fontsource-variable/geist";
import "@/styles/tokens.css";
import "@/styles/prose.css";

const router = createAppRouter();

// During prerender builds we hydrate the static HTML emitted by scripts/build.mjs.
// In dev (`vite`) the shell is empty, so createRoot is the fallback.
async function bootstrap() {
  const rootEl = document.getElementById("root");
  if (!rootEl) return;

  const isArabicRoute =
    document.documentElement.lang === "ar" ||
    window.location.pathname === "/ar" ||
    window.location.pathname.startsWith("/ar/");

  // Load route data, lazy route chunks, and (for Arabic) the Arabic variable
  // font before hydrating a prerendered page.
  await Promise.all([
    router.load(),
    isArabicRoute
      ? import("@fontsource-variable/noto-sans-arabic")
      : Promise.resolve(),
  ]);

  const app = (
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>
  );

  if (rootEl.childElementCount > 0) {
    // The SSG shell is rendered with TanStack's server-safe fragment. Mark
    // this router as the matching SSR client before React claims the shell;
    // the site intentionally does not serialize a full TanStack router state.
    router.ssr = { manifest: undefined };
    hydrateRoot(rootEl, app);
  } else {
    createRoot(rootEl).render(app);
  }
}

void bootstrap();
