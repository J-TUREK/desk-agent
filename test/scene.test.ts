import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseAnimation } from "../src/animation";
import { Cog } from "../src/cog";
import { drawScene } from "../src/draw";
import { Pixels } from "../src/pixels";
import { parseScene, type Scene } from "../src/scene";
import { DESK } from "../src/scenes";
import { Stage } from "../src/stage";

const make = (extra: object = {}) => ({ name: "test", sky: ["#010203"], floor: "none", layers: [], ...extra });
const layer = (l: object) => make({ sprites: { dot: { rows: ["x"], colours: { x: "#ffffff" } } }, layers: [l] });
const white = { circle: 2, colour: "#ffffff" };

describe("scene checking", () => {
  it("accepts the desk and a layer using everything", () => {
    expect(parseScene(DESK).ok).toBe(true);
    expect(parseScene(layer({ ...white, at: [1, -9], every: 30, drift: [5, 0], sway: [1, 1, 3], twinkle: 2, place: "front" }))).toMatchObject({ ok: true });
  });
  it.each([
    ["not an object", null], ["an unknown field", make({ html: "x" })], ["a bad name", make({ name: "../x" })], ["no sky", make({ sky: [] })],
    ["a bad colour", make({ sky: ["red"] })], ["a half floor", make({ floor: { top: "#000000" } })], ["two shapes", layer({ ...white, rect: [1, 1] })],
    ["no shape", layer({ colour: "#ffffff" })], ["an unknown sprite", layer({ sprite: "toString" })], ["a shape without colour", layer({ circle: 2 })],
    ["every and scatter", layer({ ...white, every: 20, scatter: 2 })], ["a crowded repeat", layer({ rect: [200, 9], colour: "#ffffff", every: 4 })],
    ["big things scattered", layer({ circle: 40, colour: "#ffffff", scatter: 2 })], ["fast twinkling", layer({ ...white, twinkle: 0.1 })],
    ["repeating hills", layer({ hills: [9, 40], colour: "#ffffff", every: 40 })], ["a missing sprite colour", make({ sprites: { a: { rows: ["x"], colours: {} } } })],
  ])("rejects %s", (_, bad) => expect(parseScene(bad).ok).toBe(false));
});

describe("scenery", () => {
  const draw = (s: object, seconds = 5, still = false) => {
    const stage = new Stage(still);
    stage.show(s as Scene);
    for (let t = 0; t < seconds; t += 0.1) stage.update(0.1);
    const px = new Pixels(100, 96);
    stage.drawBack(px, 77);
    return px;
  };
  const count = (px: Pixels) => px.data.filter((v) => v === 0xffffffff).length;

  it("covers the whole view, and builds a new scene over the old", () => {
    expect(draw(make()).data.every((v) => v === 0xff030201)).toBe(true);
    const part = draw(make(), 0.8).data.filter((v) => v === 0xff030201).length;
    expect(part).toBeGreaterThan(1000);
    expect(part).toBeLessThan(9000);
  });
  it("keeps drifting things on screen for ever, except with reduced motion", () => {
    const stars = layer({ rect: [1, 1], colour: "#ffffff", scatter: 20, at: [0, 40], drift: [3, 20] });
    for (const t of [3, 50, 400]) expect(count(draw(stars, t))).toBeGreaterThan(5);
    expect(draw(stars, 3).data).not.toEqual(draw(stars, 6).data);
    expect(draw(stars, 3, true).data).toEqual(draw(stars, 6, true).data);
  });
  it("keeps Cog in the middle when the scene needs it", () => {
    const c = new Cog(30, () => {}, () => 0.1);
    c.setBounds(96);
    c.spot = 48;
    for (let i = 0; i < 1800; i++) c.update(1 / 60);
    expect(c.x).toBeCloseTo(48);
  });
  it("draws front layers over Cog", () => {
    const stage = new Stage();
    stage.show(layer({ rect: [200, 120], colour: "#ffffff", at: [0, 40], place: "front" }) as Scene);
    stage.update(5);
    const px = new Pixels(96, 96);
    drawScene(px, new Cog(48), stage);
    expect(px.raw(48, 60)).toBe(0xffffffff);
  });
});

describe("what comes with Cog", () => {
  const read = (f: string) => JSON.parse(readFileSync(`data/${f}.json`, "utf8")) as unknown[];
  it("is all valid", () => {
    for (const a of read("animations")) expect(parseAnimation(a)).toMatchObject({ ok: true });
    for (const s of read("scenes")) expect(parseScene(s)).toMatchObject({ ok: true });
  });
});
