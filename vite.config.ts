import { defineConfig, type Plugin } from "vite";
import { fileURLToPath } from "node:url";
import { createHub } from "./server/hub.ts";
import { createLibraries } from "./server/library.ts";

/** Cog's local server runs inside the same process as the page, so there is one thing to start. */
function hub(): Plugin {
  const handle = createHub(createLibraries(fileURLToPath(new URL("./data", import.meta.url))));
  return {
    name: "cog-hub",
    configureServer: (s) => { s.middlewares.use((req, res, next) => void handle(req, res, next)); },
    configurePreviewServer: (s) => { s.middlewares.use((req, res, next) => void handle(req, res, next)); },
  };
}

// Bound to loopback on purpose: Cog should only be reachable from this Mac.
const local = { host: "127.0.0.1", port: 5211, strictPort: true };
const pages = Object.fromEntries(["index", "corner", "brain"].map((n) => [n, fileURLToPath(new URL(`./${n}.html`, import.meta.url))]));
export default defineConfig({ plugins: [hub()], server: local, preview: local, build: { rollupOptions: { input: pages } } });
