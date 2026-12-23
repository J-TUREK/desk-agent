import { describe, expect, it } from "vitest";
import { parseAnimation, toAction, type Animation } from "../src/animation";
import { Cog } from "../src/cog";
import { drawCog } from "../src/draw";
import { MOODS } from "../src/moods";
import { Pixels } from "../src/pixels";
import { PROPS } from "../src/props";

const make = (extra: object = {}) => ({ name: "test", frames: [{ at: 0 }, { at: 1 }], ...extra });
const framed = (...frames: object[]) => make({ frames });

describe("animation checking", () => {
  it("accepts a full frame", () => {
    const a = framed({ at: 0, lean: 2, look: [0, 1], left: [7, -10], eyes: ["shut", "open"], glow: "#FFffff", emote: "heart", sound: "pop", jump: 95 }, { at: 1 });
    expect(parseAnimation(a)).toEqual({ ok: true, animation: a });
  });
  it.each([
    ["not an object", null], ["a built-in name", make({ name: "hop" })], ["a bad name", make({ name: "../x" })],
    ["an unknown field", make({ html: "x" })], ["one frame", framed({ at: 0 })], ["a late start", framed({ at: 0.5 }, { at: 1 })],
    ["frames out of order", framed({ at: 0 }, { at: 1 }, { at: 0.5 })], ["too many repeats", make({ repeat: 11 })],
    ["a part repeat", make({ repeat: 1.5 })], ["an unknown frame field", framed({ at: 0, spin: 1 }, { at: 1 })],
    ["too much lean", framed({ at: 0, lean: 99 }, { at: 1 })], ["not-a-number", framed({ at: 0, lean: NaN }, { at: 1 })],
    ["an inherited eye name", framed({ at: 0, eyes: "toString" }, { at: 1 })], ["a bad colour", framed({ at: 0, glow: "red" }, { at: 1 })],
    ["null frames", framed({ at: 0 }, null as never)], ["a two-line about", make({ about: "a\nb" })],
  ])("rejects %s", (_, bad) => expect(parseAnimation(bad).ok).toBe(false));
  it("rejects fast flashing, including across repeats", () => {
    const f = (gap: number, repeat = 1) => make({ repeat, frames: [{ at: 0, bulb: "#ffffff" }, { at: gap, bulb: "#000000" }, { at: gap * 2, bulb: "#ffffff" }] });
    expect(parseAnimation(f(0.1)).ok).toBe(false);
    expect(parseAnimation(f(0.1, 4)).ok).toBe(false);
    expect(parseAnimation(f(0.2, 4)).ok).toBe(true);
  });
});

describe("props", () => {
  const flag = { rows: ["hr", "h."], colours: { h: "#010203", r: "#fe0102" }, grip: [0, 1] };
  const holding = (props: object, frame: object = {}) => make({ props, frames: [{ at: 0, ...frame }, { at: 1 }] });

  it("draws built-in props cleanly", () => {
    for (const [name, p] of Object.entries(PROPS)) {
      const width = p.rows[0]!.length;
      expect(p.rows.every((r) => r.length === width), name).toBe(true);
      expect([...p.rows.join("")].every((c) => c === "." || c in p.colours), name).toBe(true);
      expect(p.grip[0] < width && p.grip[1] < p.rows.length, name).toBe(true);
    }
  });
  it("accepts an invented prop", () => expect(parseAnimation(holding({ flag }, { holdRight: "flag", tiltRight: 90, item: "ball", itemAt: [30, -20] })).ok).toBe(true));
  it.each([
    ["an unknown prop", {}, { holdLeft: "sword" }], ["an inherited name", {}, { holdLeft: "toString" }],
    ["a reserved name", { with: flag }, {}], ["another reserved name", { none: flag }, {}],
    ["a missing colour", { flag: { ...flag, colours: { h: "#010203" } } }, {}], ["a bad colour", { flag: { ...flag, colours: { h: "red", r: "#000000" } } }, {}],
    ["a huge drawing", { flag: { ...flag, rows: ["h".repeat(17)] } }, {}], ["a grip outside", { flag: { ...flag, grip: [40, 0] } }, {}],
    ["extra fields", { flag: { ...flag, html: "x" } }, {}], ["too many", Object.fromEntries([..."abcdefghijklm"].map((n) => [n, flag])), {}],
  ])("rejects %s", (_, props, frame) => expect(parseAnimation(holding(props, frame)).ok).toBe(false));
  it("shows what is held and what is loose, then puts them away", () => {
    const c = new Cog(48, () => {}, () => 0.5);
    c.setBounds(96);
    const count = (rgb: number) => {
      const p = new Pixels(96, 96);
      drawCog(p, c);
      const one = new Pixels(1, 1);
      one.set(0, 0, rgb);
      return p.data.filter((v) => v === one.raw(0, 0)).length;
    };
    c.animate(holding({ flag }, { holdRight: "flag", item: "flag", itemAt: [35, -40] }) as Animation);
    c.update(0.1);
    expect(count(0xfe0102)).toBeGreaterThan(0);
    for (let i = 0; i < 70; i++) c.update(1 / 60);
    expect(count(0xfe0102)).toBe(0);
  });
  it("turns a prop outward on either side", () => {
    const { rows } = PROPS.racket;
    const spread = (mirror: boolean) => {
      const p = new Pixels(41, 41);
      p.sprite({ prop: PROPS.racket, tilt: 90 }, 20, 20, mirror);
      return [0, 40].map((edge) => [...Array(20).keys()].filter((i) => p.raw(edge ? 21 + i : 19 - i, 20)).length);
    };
    expect(spread(false)[1]).toBeGreaterThan(rows.length / 2);
    expect(spread(true)[0]).toBeGreaterThan(rows.length / 2);
  });
});

describe("animation playback", () => {
  it("glides between mentions, holds after the last, and leaves the rest to the mood", () => {
    const { pose } = toAction(framed({ at: 0, lean: 0 }, { at: 0.2, crouch: 2 }, { at: 0.5, lean: 4 }, { at: 1 }) as Animation);
    expect(pose(0.25).lean).toBeCloseTo(2);
    expect(pose(0.9).lean).toBe(4);
    expect(pose(0.1).crouch).toBeUndefined();
    expect(pose(0.5).left).toBeUndefined();
  });
  it("drives Cog, fires each cue once per repeat, then hands back to the mood", () => {
    const sounds: string[] = [];
    const c = new Cog(48, (s) => sounds.push(s), () => 0.5);
    c.setBounds(96);
    const run = (s: number) => { for (let t = 0; t < s; t += 1 / 60) c.update(1 / 60); };
    c.animate(make({ repeat: 2, frames: [{ at: 0, sound: "pop", eyes: "shut", bulb: "#010203" }, { at: 0.5, jump: 95, right: [7, -10] }, { at: 1 }] }) as Animation);
    expect(sounds).toEqual(["pop"]);
    run(0.6);
    expect(c.height).toBeGreaterThan(0);
    expect(c.face).toMatchObject({ eyes: ["shut", "shut"], bulb: 0x010203, glow: MOODS.calm.glow });
    run(1.6);
    expect(sounds).toEqual(["pop", "pop"]);
    expect(c.currentAction).toBeUndefined();
    expect(c.face.eyes).toEqual(MOODS.calm.eyes);
  });
});
