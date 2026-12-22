import { type ComponentType, lazy } from "react";
import type { RichComposerEditorProps } from "@/components/rich-composer-editor";

type RichComposerModule = typeof import("@/components/rich-composer-editor");

let cachedModulePromise: Promise<RichComposerModule> | null = null;
let loadedComponent: ComponentType<RichComposerEditorProps> | null = null;

/**
 * The TipTap editor (~535KB raw / ~164KB gzipped) stays completely off the
 * initial `/` load path until the user shows intent to write (pointer hover,
 * focus, typing, shortcut, toolbar action, or a restored non-empty draft).
 * Once loaded in the session, subsequent mounts skip the facade immediately.
 */
export function isRichComposerLoaded(): boolean {
  return loadedComponent !== null;
}

/**
 * Returns the resolved RichComposerEditor component synchronously once the
 * chunk has loaded so MemoComposer can swap from its `<textarea>` facade to
 * TipTap in a single React commit with zero `<Suspense>` fallback gap.
 */
export function getLoadedRichComposerEditor(): ComponentType<RichComposerEditorProps> | null {
  return loadedComponent;
}

export function loadRichComposerEditor(): Promise<RichComposerModule> {
  if (!cachedModulePromise) {
    cachedModulePromise = import("@/components/rich-composer-editor").then(
      (module) => {
        loadedComponent = module.RichComposerEditor;
        return module;
      },
      (error) => {
        // Clear on failure so a later retry after reconnect can succeed.
        cachedModulePromise = null;
        throw error;
      },
    );
  }
  return cachedModulePromise;
}

export const RichComposerEditor = lazy(async () => {
  const module = await loadRichComposerEditor();
  return { default: module.RichComposerEditor };
});
