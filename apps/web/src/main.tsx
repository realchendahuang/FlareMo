import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { authClient } from "@/auth-client";
import { BrandingProvider } from "@/branding";
import { ThemeProvider } from "@/components/theme-provider.tsx";
import { getInitialLocale, I18nProvider, loadLocaleMessages } from "@/i18n.tsx";
import { ensurePwaServiceWorkerRegistration } from "./pwa.ts";

import "./index.css";
import App from "./App.tsx";

// Dev-only element picker (see src/dev/react-grab.ts). The import itself is
// gated rather than just the install call: `import.meta.env.DEV` is replaced
// with `false` in a production build, so the branch — and with it the dynamic
// import and every module it reaches — is dropped before bundling. Gating only
// the call would still emit react-grab as a lazy chunk that ships in `dist/`.
if (import.meta.env.DEV) {
  void import("@/dev/react-grab.ts").then(({ installReactGrab }) => {
    installReactGrab();
  });
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Window-focus refetches used to revalidate every cached list at once,
      // flashing skeletons and replaying entrance animations (the reported
      // "卡顿"). Data goes stale after 30s instead of immediately.
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});
const root = document.getElementById("root");

if (!root) {
  throw new Error("FlareMo root element was not found.");
}

void ensurePwaServiceWorkerRegistration();

// Fetch the initial locale's catalog before first paint so the first frame
// renders in the right language without an English flash; all eight packs load
// dynamically in parallel with Better Auth's session warmup below.
// `loadLocaleMessages` never rejects — a failed pack falls back to en-US, and
// a cap keeps a stalled catalog request from becoming a permanent blank page.
const LOCALE_GATE_TIMEOUT_MS = 1_500;

// Overlap Better Auth's session fetch with the locale catalog download so
// non-English cold boots do not pay two sequential network round-trips before
// rendering the workspace. Public share pages stay anonymous.
const stopSessionWarmup = !window.location.pathname.startsWith("/share/")
  ? authClient.$store.atoms.session.listen(() => {})
  : undefined;

void Promise.race([
  loadLocaleMessages(getInitialLocale()),
  new Promise<void>((resolve) => {
    setTimeout(resolve, LOCALE_GATE_TIMEOUT_MS);
  }),
]).then(() => {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrandingProvider>
          <I18nProvider>
            <ThemeProvider>
              <App />
            </ThemeProvider>
          </I18nProvider>
        </BrandingProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
  if (stopSessionWarmup) {
    // Keep the warmup subscription until React's useSession() attaches.
    window.setTimeout(stopSessionWarmup, 5_000);
  }
});
