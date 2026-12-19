import { useEffect, useRef } from "react";
import type { TranslationKey } from "@/i18n";

/**
 * The account panel's leaf bits: the password floor the password dialog and
 * its submit handler both enforce, the avatar presets, and the hook that
 * closes a dialog once the mutation behind it has landed. They sit here rather
 * than in `account-panel.tsx` so the three section modules can import them
 * without a child→parent import cycle.
 */
export const MIN_PASSWORD_LENGTH = 8;

/** Closes a dialog on the pending→idle edge of its mutation, unless the write
 *  failed — that is the only evidence the caller has that it succeeded. */
export function useCloseOnSuccess(
  isPending: boolean,
  hasError: boolean,
  close: () => void,
) {
  const wasPending = useRef(false);
  useEffect(() => {
    if (wasPending.current && !isPending && !hasError) close();
    wasPending.current = isPending;
  }, [isPending, hasError, close]);
}

export const CUTE_AVATAR_PRESETS: {
  id: string;
  labelKey: TranslationKey;
  getUrl: (seed: string) => string;
}[] = [
  {
    id: "bottts",
    labelKey: "account.avatarPreset.bottts",
    getUrl: (seed: string) =>
      `https://api.dicebear.com/9.x/bottts/svg?seed=${encodeURIComponent(seed)}&backgroundColor=b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf`,
  },
  {
    id: "lorelei",
    labelKey: "account.avatarPreset.lorelei",
    getUrl: (seed: string) =>
      `https://api.dicebear.com/9.x/lorelei/svg?seed=${encodeURIComponent(seed)}&backgroundColor=b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf`,
  },
  {
    id: "thumbs",
    labelKey: "account.avatarPreset.thumbs",
    getUrl: (seed: string) =>
      `https://api.dicebear.com/9.x/thumbs/svg?seed=${encodeURIComponent(seed)}&backgroundColor=b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf`,
  },
  {
    id: "adventurer",
    labelKey: "account.avatarPreset.adventurer",
    getUrl: (seed: string) =>
      `https://api.dicebear.com/9.x/adventurer/svg?seed=${encodeURIComponent(seed)}&backgroundColor=b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf`,
  },
  {
    id: "pixel-art",
    labelKey: "account.avatarPreset.pixelArt",
    getUrl: (seed: string) =>
      `https://api.dicebear.com/9.x/pixel-art/svg?seed=${encodeURIComponent(seed)}&backgroundColor=b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf`,
  },
  {
    id: "notionists",
    labelKey: "account.avatarPreset.notionists",
    getUrl: (seed: string) =>
      `https://api.dicebear.com/9.x/notionists/svg?seed=${encodeURIComponent(seed)}&backgroundColor=e5e7eb,f3f4f6,fee2e2,fef3c7,ecfdf5`,
  },
];
