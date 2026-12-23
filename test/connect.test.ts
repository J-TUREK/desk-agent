import { mkdtempSync, rmSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHub } from "../server/hub";
import { createLibraries } from "../server/library";
import type { BrainView } from "../src/brain";

/** The same tools, whether Claude starts a program or connects straight to the app. */
describe.each(["stdio", "http"])("the brain over %s", (how) => {
  let http: Server;
  let base = "";
  let client: Client;
  const dir = mkdtempSync(join(tmpdir(), "cog-"));
  beforeAll(async () => {
    const hub = createHub(createLibraries(dir));
    http = createServer((q, s) => void hub(q, s, () => s.writeHead(404).end()));
    await new Promise<void>((r) => http.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
    client = new Client({ name: "test", version: "1" });
    await client.connect(how === "http"
      ? new StreamableHTTPClientTransport(new URL(`${base}/mcp`))
      : new StdioClientTransport({ command: "node", args: ["mcp/server.ts"], env: { ...process.env, COG_URL: base } as Record<string, string> }));
  });
  afterAll(async () => {
    await client.close();
    http.closeAllConnections();
    http.close();
    rmSync(dir, { recursive: true });
  });
  const use = async (name: string, args: object = {}) => {
    const r = await client.callTool({ name, arguments: args as Record<string, unknown> });
    return { text: (r.content as { text: string }[])[0]!.text, bad: r.isError === true };
  };
  const post = (path: string, body: object) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  it("tells agents how long things may be", async () => {
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(10);
    const { properties } = tools.find((t) => t.name === "brain_item")!.inputSchema as { properties: Record<string, { type?: string; description?: string }> };
    expect(properties.evidence).toMatchObject({ type: "string" });
    expect(client.getInstructions()).toContain("if you took the detail away");
  });

  it("learns, connects, moves, finishes and undoes, and windows hear of it", async () => {
    const stop = new AbortController();
    const reader = (await fetch(`${base}/api/events?id=b1`, { signal: stop.signal })).body!.pipeThrough(new TextDecoderStream()).getReader();
    let heard = "";
    const until = async (what: string) => { while (!heard.includes(what)) heard += (await reader.read()).value; };
    await until("event: brain");

    const detail = /detail is (\w+)/.exec((await use("brain_ring", { section: "Meetings", detail: "Planning on Mondays", source: "From your calendar" })).text)![1]!;
    const role = /detail is (\w+)/.exec((await use("brain_ring", { section: "My role", detail: "Decides what gets built", answers: true })).text)![1]!;
    const item = { name: "Priya needs a decision", area: "Questions", place: "Next", size: "S", why: "She is waiting.", evidence: "She asked in Teams.", links: [{ detail, weight: "helped", changed: "When" }, { detail: role, weight: "decisive", changed: "Whose it is" }] };
    expect((await use("brain_item", { ...item, evidence: undefined })).bad).toBe(true);
    const id = /id is (\w+)/.exec((await use("brain_item", item)).text)![1]!;
    await until("Priya needs a decision joined Next");

    expect(await use("brain_item", { id, place: "Now" })).toMatchObject({ bad: true });
    expect((await use("brain_item", { id, place: "Now", evidence: "She is away from Thursday." })).text).toContain("moved to Now");
    const seen = JSON.parse((await use("brain_look")).text) as { items: object[]; ring: { section: string; asking?: string }[] };
    expect(seen.items).toMatchObject([{ id, place: "Now", links: [{ weight: "helped" }, { weight: "decisive" }] }]);
    expect(seen.ring.find((s) => s.section === "My role")!.asking).toBeUndefined();
    expect(seen.ring.find((s) => s.section === "Goals")!.asking).toBeDefined();

    const change = /change is (\w+)/.exec((await use("brain_item", { id, done: true })).text)![1]!;
    expect((await use("brain_look")).text).toContain('"items":[]');
    expect((await use("brain_remove", { kind: "undo", id: change })).bad).toBe(false);
    expect(((await (await fetch(`${base}/api/brain`)).json()) as BrainView).items).toHaveLength(1);
    expect((await use("brain_remove", { kind: "item", id: "nope" })).text).toContain('no item "nope"');
    stop.abort();
  });

  it("asks questions, and hides made-up data from agents", async () => {
    expect((await use("brain_ring", { section: "Goals", ask: { question: "Which goal wins?", answers: ["The first", "The second"] } })).bad).toBe(false);
    expect((await use("brain_look")).text).toContain("Which goal wins?");
    await post("/api/example", { on: true });
    expect((await use("brain_look")).text).toContain("made-up");
    expect((await (await post("/api/example", { on: false })).json() as BrainView).example).toBe(false);
  });

  it("is closed to other websites and other host names", async () => {
    const status = (headers: Record<string, string>) => new Promise<number>((done) => {
      const r = request(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers } }, (s) => { s.resume(); done(s.statusCode!); });
      r.end('{"jsonrpc":"2.0","id":1,"method":"tools/list"}');
    });
    expect(await status({ origin: "https://evil.example" })).toBe(403);
    expect(await status({ host: "evil.example" })).toBe(403);
  });
});
