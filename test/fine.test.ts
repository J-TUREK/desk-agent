import { describe, expect, it } from "vitest";
import { Pixels } from "../src/pixels";

describe("finer pixels", () => {
  it("keeps whole pixels square and in the same place", () => {
    const px = new Pixels(8, 8, 2);
    px.set(3, 2, 0xff0000);
    px.fill(5, 5, 2, 1, 0x00ff00);
    expect(px.raw(3, 2)).toBe(0xff0000ff);
    const red = [...px.close.data].flatMap((v, i) => (v === 0xff0000ff ? [[i % 16, Math.floor(i / 16)]] : []));
    expect(red).toEqual([[6, 4], [7, 4], [6, 5], [7, 5]]);
    expect(px.close.data.filter((v) => v === 0xff00ff00).length).toBe(8);
  });
  it.each([[1], [2]])("turns a prop about its grip without holes or a wobble, %i to a pixel", (fine) => {
    const prop = { rows: ["r", "r", "r", "r", "r"], colours: { r: 0xff0000 }, grip: [0, 2] as const };
    for (const mirror of [false, true]) for (const tilt of [0, 37, 90, 180]) {
      const px = new Pixels(20, 20, fine);
      px.sprite({ prop, tilt } as never, 10, 10, mirror);
      expect(px.raw(10, 10)).toBe(0xff0000ff);
      const n = px.data.filter(Boolean).length / fine ** 2;
      expect(n).toBeGreaterThan(3.4);
      expect(n).toBeLessThan(6.6);
    }
  });
});
