import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHub } from "../server/hub";
import { createLibraries } from "../server/library";
import { Cog } from "../src/cog";
import { parseCommand } from "../src/command";
import { Performer } from "../src/performer";

describe("command checking", () => {
  it("accepts the example from the brief's shape", () => {
    const c = { do: "hop", mood: "alert", say: "Build failed", sound: "chirp" };
    expect(parseCommand(c)).toEqual({ ok: true, command: c });
  });
  it.each([
    [null], [[]], ["hop"], [{}], [{ do: "explode" }], [{ mood: "toString" }], [{ html: "<b>hi</b>" }],
    [{ say: "" }], [{ say: 5 }], [{ say: "x".repeat(141) }], [{ stay: true }], [{ mood: "calm", stay: "yes" }],
  ])("rejects %j", (bad) => expect(parseCommand(bad).ok).toBe(false));
  it("flattens line breaks and control characters", () => {
    expect(parseCommand({ say: " a\n\n\u0007b " })).toEqual({ ok: true, command: { say: "a b" } });
  });
});

describe("performing", () => {
  const setup = () => {
    const sounds: string[] = [];
    const cog = new Cog(48, (s) => sounds.push(s), () => 0.5);
    cog.setBounds(96);
    const p = new Performer(cog);
    const run = (s: number) => { for (let t = 0; t < s; t += 1 / 60) { cog.update(1 / 60); p.update(1 / 60); } };
    return { sounds, cog, p, run };
  };

  it("acts at once, plays only the named sound, then returns to calm", () => {
    const { sounds, cog, p, run } = setup();
    p.add({ do: "hop", mood: "worried", say: "Build failed", sound: "chirp" });
    expect(cog.mood).toBe("worried");
    expect(cog.currentAction).toBe("hop");
    expect(sounds).toEqual(["chirp"]);
    run(0.5);
    expect(p.spoken).toBe("Build failed");
    run(6);
    expect(p.bubble).toBeUndefined();
    expect(cog.mood).toBe("calm");
  });
  it("keeps a mood that should stay", () => {
    const { cog, p, run } = setup();
    p.add({ mood: "focused", stay: true });
    run(20);
    expect(cog.mood).toBe("focused");
  });
  it("lets each message be read, and drops the oldest of a flood", () => {
    const { p, run } = setup();
    for (let i = 0; i < 10; i++) p.add({ say: `m${i}` });
    expect(p.bubble?.text).toBe("m0");
    run(1.5);
    expect(p.bubble?.text).toBe("m5");
  });
  it("plays the beats of one command in order, then moves on", () => {
    const { cog, p, run } = setup();
    p.add({ do: "peek", then: [{ do: "tinker" }, { say: "Done" }] });
    p.add({ do: "wave" });
    expect(cog.currentAction).toBe("peek");
    run(2);
    expect(cog.currentAction).toBe("peek");
    run(0.5);
    expect(cog.currentAction).toBe("tinker");
    run(2.3);
    expect(p.bubble?.text).toBe("Done");
    run(1.6);
    expect(cog.currentAction).toBe("wave");
  });
  it("wakes Cog up", () => {
    const { cog, p, run } = setup();
    run(110);
    expect(cog.asleep).toBe(true);
    p.add({ say: "Tests pass" });
    expect(cog.asleep).toBe(false);
  });
});

describe("server and MCP", () => {
  let http: Server;
  let base = "";
  let port = 0;
  let client: Client;
  const dir = mkdtempSync(join(tmpdir(), "cog-"));
  const file = join(dir, "data", "animations.json");
  beforeAll(async () => {
    const hub = createHub(createLibraries(join(dir, "data")));
    http = createServer((q, s) => void hub(q, s, () => s.writeHead(404).end()));
    await new Promise<void>((r) => http.listen(0, "127.0.0.1", r));
    port = (http.address() as AddressInfo).port;
    base = `http://127.0.0.1:${port}`;
    client = new Client({ name: "test", version: "1" });
    await client.connect(new StdioClientTransport({ command: "node", args: ["mcp/server.ts"], env: { ...process.env, COG_URL: base } as Record<string, string> }));
  });
  afterAll(async () => {
    await client.close();
    http.closeAllConnections();
    http.close();
    rmSync(dir, { recursive: true });
  });

  const post = (headers: Record<string, string>, body = '{"do":"hop"}') =>
    new Promise<number>((resolve, reject) => {
      const r = request({ port, host: "127.0.0.1", path: "/api/command", method: "POST", headers }, (s) => { s.resume(); resolve(s.statusCode!); });
      r.on("error", reject);
      r.end(body);
    });
  const json = { "content-type": "application/json" };

  it("refuses other sites, other host names, forms and oversized bodies", async () => {
    expect(await post(json)).toBe(200);
    expect(await post({ ...json, origin: "https://evil.example" })).toBe(403);
    expect(await post({ ...json, host: "evil.example" })).toBe(403);
    expect(await post({ "content-type": "text/plain" })).toBe(415);
    expect(await post(json, JSON.stringify({ say: "x".repeat(9000) }))).toBe(400);
  });

  it("offers the vocabulary and carries a command from agent to window", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["cog", "cog_forget", "cog_paint", "cog_status", "cog_teach"]);
    expect(JSON.stringify(tools)).toContain("tinker");

    const closed = await client.callTool({ name: "cog", arguments: { do: "hop" } });
    expect(JSON.stringify(closed.content)).toContain("no Cog window is open");

    const stop = new AbortController();
    const events = await fetch(`${base}/api/events?id=w1`, { signal: stop.signal });
    const reader = events.body!.pipeThrough(new TextDecoderStream()).getReader();
    await reader.read();
    await fetch(`${base}/api/state?id=w1`, { method: "POST", headers: json, body: JSON.stringify({ visible: true, mood: "calm", asleep: false, muted: false }) });

    const sent = await client.callTool({ name: "cog", arguments: { mood: "happy", say: "Hello" } });
    expect(JSON.stringify(sent.content)).toContain("Sent to Cog");
    expect((await reader.read()).value).toBe('data: {"mood":"happy","say":"Hello"}\n\n');

    const bad = await client.callTool({ name: "cog", arguments: { do: "explode" } });
    expect(bad.isError).toBe(true);
    stop.abort();
  });

  it("learns a movement, plays it by name, and forgets it", async () => {
    const use = async (name: string, args: object) => {
      const r = await client.callTool({ name, arguments: args as Record<string, unknown> });
      return { text: JSON.stringify(r.content), bad: r.isError === true };
    };
    const nod = { name: "nod", about: "Yes", frames: [{ at: 0, look: [0, -1] }, { at: 0.4, look: [0, 1] }] };

    expect((await use("cog_teach", { ...nod, name: "draft", keep: false })).text).toContain("Not saved");
    expect((await use("cog", { do: "draft" })).bad).toBe(true);
    expect((await use("cog_teach", { ...nod, name: "hop" })).text).toContain("built in");
    expect((await use("cog_teach", nod)).text).toContain("Learned");
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual([nod]);
    expect((await use("cog_status", {})).text).toContain("nod");

    const stop = new AbortController();
    const events = await fetch(`${base}/api/events?id=w2`, { signal: stop.signal });
    const reader = events.body!.pipeThrough(new TextDecoderStream()).getReader();
    await reader.read();
    expect((await use("cog", { say: "Well?", then: [{ do: "nod" }] })).bad).toBe(false);
    const wire = (await reader.read()).value!;
    expect(JSON.parse(wire.slice(6))).toEqual({ say: "Well?", then: [{ animate: nod }] });
    expect(parseCommand(JSON.parse(wire.slice(6))).ok).toBe(true);
    stop.abort();

    expect((await use("cog_forget", { name: "nod" })).bad).toBe(false);
    expect((await use("cog", { do: "nod" })).bad).toBe(true);
  });

  it("paints scenes, and carries a job over to a window that opens later", async () => {
    const use = async (name: string, args: object) => {
      const r = await client.callTool({ name, arguments: args as Record<string, unknown> });
      return { text: JSON.stringify(r.content), bad: r.isError === true };
    };
    const dusk = { name: "dusk", sky: ["#402050"], floor: "none", layers: [{ circle: 5, colour: "#ffffff" }] };
    expect((await use("cog", { scene: "dusk" })).bad).toBe(true);
    expect((await use("cog_paint", { ...dusk, play: false })).text).toContain("Not shown yet");
    expect((await use("cog", { scene: "dusk", work: "Painting the sky" })).bad).toBe(false);
    expect((await use("cog_status", {})).text).toContain("Painting the sky, 0s");

    const stop = new AbortController();
    const events = await fetch(`${base}/api/events?id=w3`, { signal: stop.signal });
    const reader = events.body!.pipeThrough(new TextDecoderStream()).getReader();
    let got = "";
    while (!got.includes("workedFor")) got += (await reader.read()).value;
    expect(got).toContain('{"work":"Painting the sky","workedFor":0}');
    await use("cog", { scene: "dusk", work: false });
    expect(JSON.parse((await reader.read()).value!.slice(6))).toEqual({ scenery: dusk, work: false });
    stop.abort();
    expect((await use("cog_status", {})).text).toContain("Job: none");
    expect((await use("cog_forget", { name: "dusk", kind: "scene" })).bad).toBe(false);
  });

  it("never overwrites a library it can't read, and still does everything else", async () => {
    writeFileSync(file, "[oops");
    const nod = { name: "nod", frames: [{ at: 0 }, { at: 0.4, lean: 2 }] };
    expect((await client.callTool({ name: "cog_teach", arguments: nod })).isError).toBe(true);
    expect((await client.callTool({ name: "cog", arguments: { do: "hop" } })).isError).toBe(false);
    expect(JSON.stringify(await client.callTool({ name: "cog_status", arguments: {} }))).toContain("not valid JSON");
    expect(readFileSync(file, "utf8")).toBe("[oops");
  });
});
