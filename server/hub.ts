import type { IncomingMessage, ServerResponse } from "node:http";
import { parseAnimation } from "../src/animation.ts";
import { parseCommand, parseWindowState, QUIET_SECONDS, type Command, type Learned, type WindowState } from "../src/command.ts";
import { parseScene } from "../src/scene.ts";
import type { Libraries } from "./library.ts";

const MAX_BODY = 32768;
const POSTS = ["command", "state", "teach", "paint", "forget"].map((p) => `POST /api/${p}`);
const LOCAL = /^(127\.0\.0\.1|localhost)(:\d+)?$/;

interface Entry { name: string; about?: string }
export interface Status { windows: WindowState[]; learned: Entry[]; scenes: Entry[]; work?: { task: string; seconds: number }; problem?: string }

/**
 * Passes commands from agents to open Cog windows. The only thing kept on disk is the
 * libraries of movements and scenes Cog has been taught.
 *   GET  /api/events?id=   a window listens for commands (server-sent events)
 *   POST /api/state?id=    a window reports its mood and whether it is on screen
 *   POST /api/command      an agent sends one command
 *   POST /api/teach        an agent sends a new movement; "keep" and "play" can turn off saving and playing
 *   POST /api/paint        the same for a scene
 *   POST /api/forget       an agent removes a saved movement or scene by name
 *   GET  /api/status       an agent asks which windows are open
 */
export function createHub(library: Libraries) {
  const windows = new Map<string, { res: ServerResponse; state?: WindowState }>();
  /** A mistake in the library file shouldn't stop Cog doing everything else. */
  const learned = (): Learned & { problem?: string } => {
    const problems: string[] = [];
    const read = <T>(all: () => Map<string, T>) => {
      try { return all(); } catch (e) { problems.push((e as Error).message); return new Map<string, T>(); }
    };
    return { moves: read(library.moves.all), scenes: read(library.scenes.all), problem: problems.join(" ") || undefined };
  };

  /** The job Cog is acting out, kept here so a reloaded window can pick it up again. */
  let job: { task: string; since: number; heard: number } | undefined;
  const working = () => {
    if (job && Date.now() - job.heard > QUIET_SECONDS * 1000) job = undefined;
    return job && { task: job.task, seconds: Math.round((Date.now() - job.since) / 1000) };
  };
  const status = (): Status => {
    const { moves, scenes, problem } = learned();
    const entries = (m: ReadonlyMap<string, Entry>) => [...m.values()].map(({ name, about }) => ({ name, about }));
    return {
      windows: [...windows.values()].flatMap((w) => (w.state ? [w.state] : [])),
      learned: entries(moves),
      scenes: entries(scenes),
      work: working(),
      problem,
    };
  };
  const send = (c: Command) => { for (const w of windows.values()) w.res.write(`data: ${JSON.stringify(c)}\n\n`); };

  return async function handle(req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!url.pathname.startsWith("/api/")) return next();

    // Any web page you visit can try to call a local server. Refuse everything that
    // isn't addressed to this Mac by name, or that comes from another site's page.
    const { host = "", origin } = req.headers;
    if (!LOCAL.test(host) || (origin !== undefined && origin !== `http://${host}`)) {
      return reply(res, 403, { error: "Only local requests are allowed." });
    }

    const route = `${req.method} ${url.pathname}`;
    const id = url.searchParams.get("id") ?? "";

    if (route === "GET /api/events") {
      if (!id) return reply(res, 400, { error: "Missing id." });
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      res.write(": hello\n\n");
      const mine = { res };
      windows.set(id, mine);
      const now = working();
      if (now) res.write(`data: ${JSON.stringify({ work: now.task, workedFor: now.seconds })}\n\n`);
      res.on("close", () => { if (windows.get(id) === mine) windows.delete(id); });
      return;
    }

    // The library's own complaints are written for people, so pass them on.
    try {
      if (route === "GET /api/status") return reply(res, 200, status());
      if (!POSTS.includes(route)) return reply(res, 404, { error: "Not found." });
      // Requiring JSON means other sites can't get here with a plain form post either.
      if (!req.headers["content-type"]?.startsWith("application/json")) return reply(res, 415, { error: "Send JSON." });
      const body = await readJson(req);
      if (typeof body !== "object" || body === null) return reply(res, 400, { error: "Not a JSON object, or too long." });

      if (route === "POST /api/state") {
        const state = parseWindowState(body);
        const w = windows.get(id);
        if (!state || !w) return reply(res, 400, { error: "Unknown window or bad state." });
        w.state = state;
        return reply(res, 200, {});
      }

      if (route === "POST /api/forget") {
        const { name, kind = "movement" } = body as { name?: unknown; kind?: unknown };
        if (kind !== "movement" && kind !== "scene") return reply(res, 400, { error: '"kind" must be movement or scene.' });
        const from = kind === "scene" ? library.scenes : library.moves;
        if (typeof name !== "string" || !from.forget(name)) return reply(res, 400, { error: `Cog hasn't learned a ${kind} by that name.` });
        return reply(res, 200, status());
      }

      if (job) job.heard = Date.now();

      if (route === "POST /api/teach" || route === "POST /api/paint") {
        const { keep = true, play = true, ...rest } = body as Record<string, unknown>;
        if (typeof keep !== "boolean" || typeof play !== "boolean") return reply(res, 400, { error: '"keep" and "play" must be true or false.' });
        if (route === "POST /api/teach") {
          const taught = parseAnimation(rest);
          if (!taught.ok) return reply(res, 400, { error: taught.error });
          if (keep) library.moves.save(taught.animation);
          if (play) send({ animate: taught.animation });
        } else {
          const painted = parseScene(rest);
          if (!painted.ok) return reply(res, 400, { error: painted.error });
          if (keep) library.scenes.save(painted.scene);
          if (play) send({ scenery: painted.scene });
        }
        return reply(res, 200, status());
      }

      const known = learned();
      const parsed = parseCommand(body, known);
      if (!parsed.ok) return reply(res, 400, { error: known.problem ? `${parsed.error} Some of what Cog learned is unavailable: ${known.problem}` : parsed.error });
      const { work } = parsed.command;
      if (work === false) job = undefined;
      else if (work !== undefined) job = { task: work, since: working() ? job!.since : Date.now(), heard: Date.now() };
      send(parsed.command);
      reply(res, 200, status());
    } catch (e) {
      reply(res, 500, { error: e instanceof Error ? e.message : "Something went wrong." });
    }
  };
}

function reply(res: ServerResponse, code: number, body: object): void {
  res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let text = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    text += chunk;
    if (text.length > MAX_BODY) return undefined;
  }
  try { return JSON.parse(text); } catch { return undefined; }
}
