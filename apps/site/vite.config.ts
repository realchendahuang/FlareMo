import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { pruneToneCssPlugin } from "./vite-prune-tone-css.ts";

const dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  build: {
    outDir: "dist/site",
    emptyOutDir: true,
    chunkSizeWarningLimit: 700,
    manifest: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor-react",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 10,
            },
            {
              name: "vendor-router",
              test: /node_modules[\\/]@tanstack[\\/]/,
              priority: 5,
            },
            {
              name: "vendor-markdown",
              test: /node_modules[\\/](react-markdown|remark-|rehype-|unified|micromark|mdast-|hast-|unist-|vfile|bail|trough|devlop|ccount|escape-string-regexp|property-information|space-separated-tokens|comma-separated-tokens|trim-lines|character-entities|decode-named-html-entity|markdown-table|zwitch|longest-streak|html-url-attributes|web-namespaces)/,
            },
          ],
        },
      },
    },
  },
  plugins: [pruneToneCssPlugin(dirname), react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(dirname, "./src"),
    },
  },
});
