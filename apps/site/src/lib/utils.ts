import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const toneTwMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: ["tone-display-sm", "tone-display-md", "tone-display-lg"],
        },
      ],
      rounded: [
        {
          rounded: [
            "tone-sm",
            "tone-md",
            "tone-lg",
            "tone-xl",
            "tone-pill",
            "tone-concentric",
          ],
        },
      ],
      shadow: [
        {
          shadow: [
            "tone-xs",
            "tone-sm",
            "tone-md",
            "tone-lg",
            "tone-soft",
            "tone-focus",
          ],
        },
      ],
    },
  },
});

export function toneCn(...inputs: ClassValue[]): string {
  return toneTwMerge(clsx(inputs));
}

export const cn = toneCn;
