import { describe, expect, it } from "vitest";
import { ACTIONS, type ActionName } from "../src/actions";
import { Cog } from "../src/cog";
import { drawCog, groundLine, hitTest } from "../src/draw";
import { MOOD_NAMES } from "../src/moods";
import { Pixels } from "../src/pixels";
import { EMOTES, EYES } from "../src/sprites";

/** Repeatable randomness. */
const seeded = (s = 1) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const make = (sounds: string[] = []) => {
  const c = new Cog(48, (s) => sounds.push(s), seeded());
  c.setBounds(96);
  return c;
};
const run = (c: Cog, seconds: number) => { for (let t = 0; t < seconds; t += 1 / 60) c.update(1 / 60); };

describe("reflexes", () => {
  it("blinks on its own", () => {
    const c = make();
    let blinked = false;
    for (let i = 0; i < 600; i++) { c.update(1 / 60); blinked ||= c.blink > 0.8; }
    expect(blinked).toBe(true);
  });

  it("likes one poke, giggles at several, sulks at many, then forgives", () => {
    const c = make();
    c.poke("body");
    expect(c.mood).toBe("happy");
    for (let i = 0; i < 3; i++) { run(c, 0.2); c.poke("body"); }
    expect(c.mood).toBe("playful");
    for (let i = 0; i < 4; i++) { run(c, 0.2); c.poke("body"); }
    expect(c.mood).toBe("grumpy");
    run(c, 5);
    expect(c.mood).toBe("calm");
  });

  it("enjoys having its head stroked", () => {
    const c = make();
    for (let i = 0; i < 12; i++) { c.sense(48 + (i % 2 ? 4 : -4), 0, 60, "face"); run(c, 0.1); }
    expect(c.mood).toBe("pleased");
  });

  it("runs down, sleeps, and wakes when visited", () => {
    const c = make();
    run(c, 80);
    expect(c.mood).toBe("sleepy");
    run(c, 30);
    expect(c.asleep).toBe(true);
    c.sense(48, 0, 20, "body");
    expect(c.asleep).toBe(false);
    expect(c.mood).toBe("curious");
  });

  it("falls and lands when dropped, and complains about a big drop", () => {
    const sounds: string[] = [];
    const c = make(sounds);
    c.grab();
    c.dragTo(60, 50, 0.1);
    run(c, 1);
    c.release();
    run(c, 1);
    expect(c.height).toBe(0);
    expect(sounds).toContain("uhoh");
  });

  it("stays on the desk and finite through a long idle and slow frames", () => {
    const c = make();
    for (let i = 0; i < 4000; i++) {
      c.update(i % 7 ? 1 / 60 : 3);
      if (i % 300 === 0) c.poke("key");
      expect(c.x).toBeGreaterThanOrEqual(26);
      expect(c.x).toBeLessThanOrEqual(70);
      expect(Number.isFinite(c.lean.x + c.squash.x + c.antenna.x)).toBe(true);
    }
  });
});

describe("drawing", () => {
  it("gives every mood its own look", () => {
    const looks = MOOD_NAMES.map((m) => {
      const c = make();
      c.perform({ mood: m, stay: true }, 5);
      run(c, 0.5);
      const px = new Pixels(96, 96);
      drawCog(px, c);
      return px.data.join();
    });
    expect(new Set(looks).size).toBe(MOOD_NAMES.length);
  });

  it("can draw every action", () => {
    for (const a of Object.keys(ACTIONS) as ActionName[]) {
      const c = make();
      c.do(a);
      const px = new Pixels(96, 96);
      for (let i = 0; i < 30; i++) { c.update(0.05); drawCog(px, c); }
      expect(px.data.filter((v) => v !== 0).length).toBeGreaterThan(500);
      // Nothing around Cog, so the window can show through.
      expect(px.raw(0, 0)).toBe(0);
    }
  });

  it("has rectangular sprites", () => {
    for (const e of Object.values(EYES)) expect(e.every((r) => r.length === 6) && e.length === 7).toBe(true);
    for (const e of Object.values(EMOTES)) expect(new Set(e.rows.map((r) => r.length)).size).toBe(1);
  });

  it("finds the parts you can click", () => {
    const c = make();
    const g = groundLine(96);
    expect(hitTest(c, g, 48, g - 25)).toBe("face");
    expect(hitTest(c, g, 48, g - 9)).toBe("body");
    expect(hitTest(c, g, 48, g - 42)).toBe("antenna");
    expect(hitTest(c, g, 68, g - 25)).toBe("key");
    expect(hitTest(c, g, 5, g - 25)).toBeUndefined();
  });
});
