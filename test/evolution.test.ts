import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseProp, wornFrom, type LearnedProp } from "../src/animation";
import { createLibraries, type Libraries } from "../server/library";
import { Cog } from "../src/cog";
import { parseCommand } from "../src/command";
import { drawCog } from "../src/draw";
import { Performer } from "../src/performer";
import { Pixels } from "../src/pixels";
import { Worker } from "../src/worker";

const red = (on: LearnedProp["on"], w: number, h: number, grip: [number, number]): LearnedProp => ({ name: "thing", on, rows: Array<string>(h).fill("r".repeat(w)), colours: { r: "#ff0000" }, grip });
const leaf = { name: "leaf", rows: ["g"], colours: { g: "#00ff00" }, grip: [0, 0] as const };
const nod = (extra: object = {}) => ({ name: "long-nod", frames: [{ at: 0, look: [0, -1] as const }, { at: 0.4, look: [0, 1] as const }], ...extra });

let dir: string;
let lib: Libraries;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "cog-life-")); lib = createLibraries(dir); });
afterEach(() => rmSync(dir, { recursive: true }));

describe("one universe of building blocks", () => {
  it("adds what this Cog learned to what every Cog has, without touching it", () => {
    lib.moves.save(nod());
    expect(lib.moves.share("long-nod")).toBe(true);
    lib.moves.save(nod({ about: "Mine" }));
    expect(lib.moves.all().get("long-nod")!.about).toBe("Mine");
    expect(lib.moves.given().get("long-nod")!.about).toBeUndefined();
    lib.moves.forget("long-nod");
    expect(lib.moves.all().get("long-nod")!.about).toBeUndefined();
  });
  it("lets any movement use a learned prop, packed in for the window", () => {
    lib.props.save({ ...leaf, grip: [0, 0] });
    const wave = nod({ frames: [{ at: 0, holdRight: "leaf" }, { at: 0.5 }] });
    lib.moves.save(wave as never);
    const known = { moves: lib.moves.all(), props: lib.props.all() };
    for (const beat of [{ do: "long-nod" }, { do: "give", with: "leaf" }]) {
      const c = parseCommand(beat, known);
      if (!c.ok) throw new Error(c.error);
      expect(c.command.animate!.props).toHaveProperty("leaf");
      expect(parseCommand(JSON.parse(JSON.stringify(c.command)))).toMatchObject({ ok: true });
    }
  });
});

describe("the life record", () => {
  it("keeps no words, and nothing at all until something happens", () => {
    expect(lib.life.read()).toMatchObject({ learned: [], wearing: [] });
    expect(existsSync(join(dir, "local"))).toBe(false);
    lib.life.moved("nod", ["nature"]);
    expect(lib.life.learn(["move:b", "move:a"]).learned).toEqual(["move:b", "move:a"]);
    expect(lib.life.learn(["move:a", "move:c", "move:b"]).learned).toEqual(["move:b", "move:a", "move:c"]);
    expect(Object.keys(JSON.parse(readFileSync(join(dir, "local", "life.json"), "utf8"))).sort()).toEqual(["born", "care", "jobs", "learned", "moves", "places", "props", "vibes", "wearing"]);
  });
  it("reads a life from before, without the looks, and keeps its places", () => {
    mkdirSync(join(dir, "local"));
    writeFileSync(join(dir, "local", "life.json"), JSON.stringify({ born: "2026-01-01", stage: 2, look: "hippy", chosen: true, jobs: 6, places: { moon: { minutes: 3, visits: 1, fondness: 5, seen: 1 } } }));
    const life = lib.life.read();
    expect(life).toMatchObject({ born: "2026-01-01", jobs: 6, wearing: [] });
    expect(life).not.toHaveProperty("look");
    lib.life.cared("stroke");
    expect(lib.life.read().places.moon!.minutes).toBe(3);
  });
});

describe("clothes", () => {
  const dressed = (p: LearnedProp, away = false) => {
    const cog = new Cog(48, () => {}, () => 0.5, true);
    cog.setBounds(96);
    const draw = () => { const px = new Pixels(96, 96); drawCog(px, cog); return px.data; };
    if (away) { cog.working = cog.facingAway = true; for (let i = 0; i < 10; i++) cog.update(0.25); }
    const bare = draw();
    cog.wearing = wornFrom(p);
    const after = draw();
    return { reds: after.filter((v) => v === 0xff0000ff).length, changed: after.reduce((n, v, i) => n + (v === bare[i] ? 0 : 1), 0), after, bare };
  };
  // The largest thing that fits each spot: if this leaves the eyes alone, everything does.
  const largest = [red("head", 33, 20, [16, 14]), red("neck", 33, 10, [16, 1]), red("chest", 33, 10, [16, 4]), red("back", 45, 37, [22, 18])];
  it.each(largest.map((p) => [p.on, p] as const))("on the %s never cover the glass, even at their largest", (_, p) => {
    expect(parseProp(p)).toMatchObject({ ok: true });
    const { after, bare, reds } = dressed(p);
    expect(reds).toBeGreaterThan(0);
    const glass = [...bare].flatMap((v, i) => (v === 0xff2c2110 ? [i] : []));
    expect(glass.length).toBeGreaterThan(80);
    for (const i of glass) expect(after[i]).toBe(bare[i]);
  });
  it("are refused when they would reach the face or leave their spot", () => {
    for (const p of [red("head", 3, 7, [1, 0]), red("neck", 3, 4, [1, 3]), red("chest", 40, 1, [20, 0]), { ...red("head", 1, 1, [0, 0]), on: "face" }]) expect(parseProp(p).ok).toBe(false);
    expect(parseProp({ ...red("head", 20, 1, [10, 0]), on: undefined }).ok).toBe(false);
  });
  it("show from behind, all but a badge", () => {
    const seen = Object.fromEntries(largest.map((p) => [p.on, dressed(p, true).reds > 20]));
    expect(seen).toEqual({ head: true, neck: true, chest: false, back: true });
  });
  it("keep arms and tools in sight while Cog works in a rucksack", () => {
    const cog = new Cog(48, () => {}, () => 0.5);
    cog.setBounds(96);
    cog.wearing = wornFrom(largest[3]!);
    const p = new Performer(cog);
    const w = new Worker(cog, p);
    w.set("Sewing");
    const beside = () => {
      const px = new Pixels(96, 96);
      drawCog(px, cog);
      let n = 0;
      for (let y = 50; y < 70; y++) for (let i = 17; i < 21; i++) if (px.data[y * 96 + Math.round(cog.x) + i] !== 0xff0000ff) n += 1;
      return n;
    };
    let most = 0;
    for (let i = 0; i < 300; i++) {
      p.update(1 / 30); w.update(1 / 30); cog.update(1 / 30);
      if (i > 60 && i % 10 === 0) most = Math.max(most, beside());
    }
    expect(most).toBeGreaterThan(8);
  });
});
