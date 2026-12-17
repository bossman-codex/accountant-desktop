/// <reference types="vitest/config" />
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const root = fileURLToPath(new URL(".", import.meta.url));

// The renderer is a static bundle loaded from a file: URL by the Electron main
// process. No dev server is used, so the strict CSP in index.html needs no
// development exceptions.
export default defineConfig({
  root: root + "src/renderer",
  base: "./",
  publicDir: false,
  cacheDir: root + "node_modules/.vite",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: root + "dist/renderer",
    emptyOutDir: true,
    target: "chrome130",
    sourcemap: false,
  },
  test: {
    dir: root + "tests",
    environment: "jsdom",
    setupFiles: [root + "tests/setup.ts"],
    include: ["**/*.test.{ts,tsx}"],
    // Whole-application flows drive real typing through user-event; with the
    // files running in parallel the default 5s is not enough headroom on a
    // busy machine, and a cut-off there looks like a failure that is not one.
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
