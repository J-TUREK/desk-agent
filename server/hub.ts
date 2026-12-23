import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { createTools } from "../mcp/tools.ts";
import { BrainError, type BrainView } from "../src/brain.ts";
import { parseCommand, parseMove, parseWindowState, QUIET_SECONDS, type Command, type Move, type WindowState } from "../src/command.ts";
import { parseProp, propsIn, type LearnedProp } from "../src/animation.ts";
import { MOVES } from "../src/moves.ts";
import { CARE, describeLife, type Care } from "./life.ts";
import type { Libraries } from "./library.ts";

const MAX_BODY = 65536;
const POSTS = ["command", "state", "teach", "prop", "wear", "care", "forget", "brain", "example"].map((p) => `POST /api/${p}`);
const LOCAL = /^(127\.0\.0\.1|localhost)(:\d+)?$/;

interface Entry { name: string; about?: string; on?: string }
const KINDS = ["movement", "prop"] as const;

export interface Status { life?: ReturnType<typeof describeLife>; props: Entry[]; windows: WindowState[]; learned: Entry[]; work?: { task: string; seconds: number }; problem?: string }

/**
 * Passes commands from agents to open Cog windows. All that is kept on disk is
 * what Cog has been taught, and a plain record of the life it has led.
 *   GET  /api/events?id=   a window listens for commands (server-sent events)
 *   POST /api/state?id=    a window reports its mood and whether it is on screen
 *   POST /api/command      an agent sends one command
 *   POST /api/teach        an agent sends a new movement; "keep" and "play" can turn off saving and playing
 *   POST /api/prop         something to hold, or to wear
 *   POST /api/wear         everything Cog should have on, by name; an empty list takes it all off
 *   POST /api/care         a window says Cog was poked, stroked or wound up
 *   GET  /api/life         what Cog has been through
 *   POST /api/forget       an agent removes a saved movement or prop by name
 *   GET  /api/status       an agent asks which windows are open
 *   GET  /api/brain        the user's work and the background about them
 *   POST /api/brain        one change to it, from the user or an agent
 *   POST /api/example      show made-up data in the brain, or stop
 *   /mcp                   the agent's tools, for clients that connect over HTTP
 */
export function createHub(library: Libraries) {
  const { brain } = library;
  const windows = new Map<string, { res: ServerResponse; state?: WindowState; life?: string }>();
  /** A mistake in the library file shouldn't stop Cog doing everything else. */
  const learned = () => {
    const problems: string[] = [];
    const read = <T>(all: () => Map<string, T>) => {
      try { return all(); } catch (e) { problems.push((e as Error).message); return new Map<string, T>(); }
    };
    return { moves: read<Move>(library.moves.all), props: read<LearnedProp>(library.props.all), problem: problems.join(" ") || undefined };
  };

  /** Notes on Cog's life are a nicety: trouble with them must never get in the way. */
  let lifeProblem: string | undefined;
  const live = (what: () => void) => {
    try { what(); lifeProblem = undefined; } catch (e) { lifeProblem = (e as Error).message; }
  };
  /** Tell windows what Cog has on. */
  const tellLife = () => live(() => {
    const own = { move: library.moves.learned(), prop: library.props.learned() };
    const life = library.life.learn(Object.entries(own).flatMap(([kind, m]) => [...m.keys()].map((n) => `${kind}:${n}`)));
    const { props } = learned();
    const news = JSON.stringify({ wearing: life.wearing.flatMap((n) => props.get(n) ?? []) });
    for (const w of windows.values()) {
      if (w.life === news) continue;
      w.life = news;
      w.res.write(`event: life\ndata: ${news}\n\n`);
    }
  });

  /** Count the movements and props asked for by name, and whatever those are made of. */
  const note = (beats: unknown[], moves: ReadonlyMap<string, Move>, depth = 0) => {
    for (const b of beats as { do?: string; with?: string }[]) {
      if (b.do !== undefined) {
        const m = moves.get(b.do) ?? MOVES.get(b.do);
        library.life.moved(b.do, m?.vibes);
        if (m && "steps" in m) { if (depth < 5) note(m.steps, moves, depth + 1); }
        else if (m) for (const p of propsIn(m)) if (p !== "with") library.life.held(p);
      }
      if (b.with !== undefined) library.life.held(b.with);
    }
  };

  /** What would break without this block. */
  const usedBy = (kind: (typeof KINDS)[number], name: string): string[] => {
    const inSteps = (m: Move, key: "do" | "with") => "steps" in m && m.steps.some((s) => (s as Record<string, unknown>)[key] === name);
    const moves = [...library.moves.all().values()].filter((m) => m.name !== name || kind !== "movement");
    if (kind === "prop") return moves.filter((m) => inSteps(m, "with") || ("frames" in m && !m.props?.[name] && propsIn(m).includes(name))).map((m) => m.name);
    return moves.filter((m) => inSteps(m, "do")).map((m) => m.name);
  };

  /** The job Cog is acting out, kept here so a reloaded window can pick it up again. */
  let job: { task: string; since: number; heard: number } | undefined;
  const working = () => {
    if (job && Date.now() - job.heard > QUIET_SECONDS * 1000) job = undefined;
    return job && { task: job.task, seconds: Math.round((Date.now() - job.since) / 1000) };
  };
  const status = (): Status => {
    const { moves, props, problem } = learned();
    let life: Status["life"];
    live(() => { life = describeLife(library.life.read()); });
    const entries = (m: ReadonlyMap<string, Entry>) => [...m.values()].map(({ name, about, on }) => ({ name, about, on }));
    return {
      windows: [...windows.values()].flatMap((w) => (w.state ? [w.state] : [])),
      learned: entries(moves),
      props: entries(props),
      life,
      work: working(),
      problem: [problem, lifeProblem].filter(Boolean).join(" ") || undefined,
    };
  };
  const tellBrain = (view: BrainView) => { for (const w of windows.values()) w.res.write(`event: brain\ndata: ${JSON.stringify(view)}\n\n`); };
  const mcp = createMcpHandler(({ requestInfo }) => createTools(new URL(requestInfo!.url).origin));
  const send = (c: Command) => { for (const w of windows.values()) w.res.write(`data: ${JSON.stringify(c)}\n\n`); };

  return async function handle(req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> {
    const url = new URL(req.url ?? "/", "http://localhost");
    const agents = url.pathname === "/mcp";
    if (!agents && !url.pathname.startsWith("/api/")) return next();

    // Any web page you visit can try to call a local server. Refuse everything that
    // isn't addressed to this Mac by name, or that comes from another site's page.
    const { host = "", origin } = req.headers;
    if (!LOCAL.test(host) || (origin !== undefined && origin !== `http://${host}`)) {
      return reply(res, 403, { error: "Only local requests are allowed." });
    }

    if (agents) return forward(req, res, `http://${host}/mcp`, mcp.fetch);

    const route = `${req.method} ${url.pathname}`;
    const id = url.searchParams.get("id") ?? "";

    if (route === "GET /api/events") {
      if (!id) return reply(res, 400, { error: "Missing id." });
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      res.write(": hello\n\n");
      const mine: { res: ServerResponse; state?: WindowState; life?: string } = { res };
      windows.set(id, mine);
      const now = working();
      if (now) res.write(`data: ${JSON.stringify({ work: now.task, workedFor: now.seconds })}\n\n`);
      tellLife();
      try { res.write(`event: brain\ndata: ${JSON.stringify(brain.view())}\n\n`); } catch (e) { res.write(`event: trouble\ndata: ${JSON.stringify((e as Error).message)}\n\n`); }
      res.on("close", () => { if (windows.get(id) === mine) windows.delete(id); });
      return;
    }

    // The library's own complaints are written for people, so pass them on.
    try {
      if (route === "GET /api/status") return reply(res, 200, status());
      if (route === "GET /api/life") return reply(res, 200, library.life.read());
      if (route === "GET /api/brain") return reply(res, 200, brain.view());
      if (!POSTS.includes(route)) return reply(res, 404, { error: "Not found." });
      // Requiring JSON means other sites can't get here with a plain form post either.
      if (!req.headers["content-type"]?.startsWith("application/json")) return reply(res, 415, { error: "Send JSON." });
      const body = await readJson(req);
      if (typeof body !== "object" || body === null) return reply(res, 400, { error: "Not a JSON object, or too long." });

      if (route === "POST /api/brain") {
        const { view, id: touched } = brain.change(body);
        tellBrain(view);
        return reply(res, 200, { view, id: touched });
      }
      if (route === "POST /api/example") {
        const view = brain.example((body as { on?: unknown }).on === true);
        tellBrain(view);
        return reply(res, 200, view);
      }

      if (route === "POST /api/state") {
        const state = parseWindowState(body);
        const w = windows.get(id);
        if (!state || !w) return reply(res, 400, { error: "Unknown window or bad state." });
        w.state = state;
        return reply(res, 200, {});
      }

      if (route === "POST /api/forget") {
        const { name, kind = "movement" } = body as { name?: unknown; kind?: unknown };
        const k = KINDS.find((n) => n === kind);
        if (!k) return reply(res, 400, { error: `"kind" must be one of: ${KINDS.join(", ")}.` });
        const from = { movement: library.moves, prop: library.props }[k];
        if (typeof name === "string" && from.learned().has(name) && !from.given().has(name)) {
          const users = usedBy(k, name);
          if (users.length) return reply(res, 400, { error: `"${name}" is a building block of ${users.join(", ")}. Forget or change that first.` });
        }
        if (typeof name !== "string" || !from.forget(name)) return reply(res, 400, { error: typeof name === "string" && from.given().has(name) ? `Every Cog starts with "${name}", so it can't be forgotten.` : `Cog hasn't learned a ${k} by that name.` });
        tellLife();
        return reply(res, 200, status());
      }

      if (route === "POST /api/care") {
        const { how } = body as { how?: Care };
        if (!how || !CARE.includes(how)) return reply(res, 400, { error: `"how" must be one of: ${CARE.join(", ")}.` });
        live(() => library.life.cared(how));
        tellLife();
        return reply(res, 200, {});
      }

      if (job) job.heard = Date.now();

      if (route === "POST /api/wear") {
        const { wear } = body as { wear?: unknown };
        const { props } = learned();
        const spots = new Set<string>();
        if (!Array.isArray(wear)) return reply(res, 400, { error: '"wear" must be a list of names.' });
        for (const name of wear as unknown[]) {
          const on = typeof name === "string" ? props.get(name)?.on : undefined;
          if (!on) return reply(res, 400, { error: `Cog has nothing to wear called "${String(name)}".` });
          if (spots.has(on)) return reply(res, 400, { error: `Only one thing fits on the ${on}.` });
          spots.add(on);
        }
        library.life.wear(wear as string[]);
        tellLife();
        return reply(res, 200, status());
      }

      if (route === "POST /api/prop") {
        const made = parseProp(body);
        if (!made.ok) return reply(res, 400, { error: made.error });
        library.props.save(made.prop);
        tellLife();
        return reply(res, 200, status());
      }

      if (route === "POST /api/teach") {
        const { keep = true, play = true, ...rest } = body as Record<string, unknown>;
        if (typeof keep !== "boolean" || typeof play !== "boolean") return reply(res, 400, { error: '"keep" and "play" must be true or false.' });
        const known = learned();
        const taught = parseMove(rest, Object.fromEntries(known.props));
        if (!taught.ok) return reply(res, 400, { error: taught.error });
        let { move } = taught;
        // Try it out on paper first, so a step that doesn't exist is caught before it's saved.
        const tried = parseCommand({ do: move.name }, { ...known, moves: new Map(known.moves).set(move.name, move) });
        if (!tried.ok) return reply(res, 400, { error: tried.error });
        if (keep) {
          // Props drawn for one movement become blocks of their own, for any other to pick up.
          if ("frames" in move && move.props) {
            const kept: NonNullable<typeof move.props> = {};
            for (const [name, d] of Object.entries(move.props)) {
              const have = known.props.get(name);
              const made = parseProp({ name, ...d });
              if (!have && made.ok) library.props.save(made.prop);
              else if (!have || JSON.stringify([have.rows, have.colours, have.grip]) !== JSON.stringify([d.rows, d.colours, d.grip])) kept[name] = d;
            }
            const { props: _, ...bare } = move;
            move = Object.keys(kept).length ? { ...bare, props: kept } : bare;
          }
          library.moves.save(move);
        }
        if (play) send(tried.command);
        tellLife();
        return reply(res, 200, status());
      }

      const known = learned();
      const parsed = parseCommand(body, known);
      if (!parsed.ok) return reply(res, 400, { error: known.problem ? `${parsed.error} Some of what Cog learned is unavailable: ${known.problem}` : parsed.error });
      const { work } = parsed.command;
      const starting = work !== undefined && work !== false && !working();
      if (work === false) job = undefined;
      else if (work !== undefined) job = { task: work, since: working() ? job!.since : Date.now(), heard: Date.now() };
      send(parsed.command);
      live(() => {
        if (starting) library.life.worked();
        note([body, ...((body as { then?: unknown[] }).then ?? [])], known.moves);
      });
      tellLife();
      reply(res, 200, status());
    } catch (e) {
      reply(res, e instanceof BrainError ? 400 : 500, { error: e instanceof Error ? e.message : "Something went wrong." });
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

/** Hand a request to something that speaks the web's Request and Response. */
async function forward(req: IncomingMessage, res: ServerResponse, url: string, to: (r: Request) => Promise<Response>): Promise<void> {
  const body = req.method === "POST" ? await readJson(req) : undefined;
  if (req.method === "POST" && body === undefined) return reply(res, 400, { error: "Not JSON, or too long." });
  const gone = new AbortController();
  res.on("close", () => gone.abort());
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && k !== "content-length") headers.set(k, String(v));
  try {
    const r = await to(new Request(url, { method: req.method!, headers, signal: gone.signal, ...(body !== undefined && { body: JSON.stringify(body) }) }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    if (!r.body) { res.end(); return; }
    Readable.fromWeb(r.body as Parameters<typeof Readable.fromWeb>[0]).on("error", () => res.end()).pipe(res);
  } catch {
    if (!res.headersSent) reply(res, 500, { error: "Something went wrong." }); else res.end();
  }
}
