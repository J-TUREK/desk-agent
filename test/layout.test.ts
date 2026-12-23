import { describe, expect, it } from "vitest";
import { AREAS, PLACES, SIZES, type Item } from "../src/brain";
import { crowded, EDGE, layOut } from "../src/desk/layout";

const week = (n: number) => Array.from({ length: n }, (_, i): Item => {
  const area = AREAS[i % 4]!, open = area === "Open items";
  return { id: `i${i}`, name: `Task ${i}`, area, place: open ? PLACES[1 + (i % 2)]! : PLACES[i % 3]!, ...(!open && { size: SIZES[i % SIZES.length]! }), links: [] } as unknown as Item;
});
const at = (s: { r: number; a: number }) => [s.r * Math.sin(s.a), -s.r * Math.cos(s.a)] as const;

describe("the dial's layout", () => {
  for (const n of [0, 1, 6, 20, 43]) it(`gives each of ${n} items a place inside its own band`, () => {
    const items = week(n), { spots, edges, arcs } = layOut(items);
    expect(spots.size).toBe(n);
    expect(arcs.reduce((sum, [, length]) => sum + length, 0)).toBeLessThan(Math.PI * 2);
    for (const x of items) {
      const { r, size } = spots.get(x.id)!;
      expect(r - (x.place === "Now" ? 0 : size), x.name).toBeGreaterThanOrEqual(0);
      if (x.place === "Now") expect(r + size, x.name).toBeLessThanOrEqual(edges[0] + 0.001);
      else expect(r, x.name).toBeGreaterThan(edges[0]);
      expect(r, x.name).toBeLessThan(EDGE);
    }
  });
  it("keeps the clusters in Now apart", () => {
    const items = week(20).filter((x) => x.place === "Now"), { spots } = layOut(items), all = [...spots.values()];
    expect(all.length).toBeGreaterThan(3);
    all.forEach((p, i) => all.slice(i + 1).forEach((q) => {
      const [a, b] = at(p), [c, d] = at(q);
      expect(Math.hypot(a - c, b - d)).toBeGreaterThan(p.size + q.size);
    }));
  });
  it("gives an opened area more room", () => {
    const items = week(43);
    expect(crowded(items)).toBe(true);
    expect(layOut(items, "Issues").arcs[AREAS.indexOf("Issues")]![1]).toBeGreaterThan(layOut(items).arcs[AREAS.indexOf("Issues")]![1]);
  });
});
