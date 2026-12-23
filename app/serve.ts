import { createReadStream, existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { createHub } from "../server/hub.ts";
import { createLibraries } from "../server/library.ts";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".woff": "font/woff", ".svg": "image/svg+xml", ".json": "application/json" };
/** Pages may only load what comes with the app and talk to it: nothing from the internet, ever. */
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** The local server, inside the app: the pages, the hub and the agent's tools, for this computer only. */
export function serve(port: number, pages: string, starting: string, own: string): Promise<Server> {
  const hub = createHub(createLibraries(starting, own));
  const server = createServer((req, res) => void hub(req, res, () => {
    const path = decodeURI(new URL(req.url ?? "/", "http://localhost").pathname), file = normalize(join(pages, path === "/" ? "index.html" : path));
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? "") || !file.startsWith(pages + sep) || !TYPES[extname(file)] || !existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "content-type": TYPES[extname(file)], "content-security-policy": POLICY, "x-content-type-options": "nosniff", "cache-control": "no-cache" });
    createReadStream(file).pipe(res);
  }).catch(() => { if (!res.headersSent) res.writeHead(400); res.end(); }));
  return new Promise((done, failed) => { server.once("error", failed); server.listen(port, "127.0.0.1", () => done(server)); });
}
