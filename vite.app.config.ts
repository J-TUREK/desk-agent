import { defineConfig } from "vite";

/** Bundles the desktop app's own code, so the installed app needs no node_modules. */
export default defineConfig(({ mode }) => ({
  publicDir: false,
  ssr: { noExternal: true, external: ["electron"] },
  build: {
    ssr: `app/${mode}.ts`, target: "node24", outDir: "dist-app", emptyOutDir: false, minify: false,
    // Sandboxed windows can only be given a CommonJS preload.
    rollupOptions: { external: ["electron"], output: mode === "preload" ? { format: "cjs", entryFileNames: "preload.cjs" } : { format: "es", entryFileNames: "main.js" } },
  },
}));
