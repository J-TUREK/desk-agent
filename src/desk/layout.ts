import { AREAS, PLACES, SIZES, type Area, type Item } from "../brain.ts";
import { clamp, TAU } from "./look.ts";

/** All lengths are shares of the dial's radius, and all angles are measured before the dial turns. */
export interface Spot { r: number; a: number; size: number }
export interface Layout {
  /** Where each area's arc starts, and how long it is. */
  arcs: [from: number, length: number][];
  spots: Map<string, Spot>;
  /** Outer edges of Now and Next. */
  edges: [now: number, next: number];
}

/** More than this outside Now, and only Now keeps its names until an area is opened. */
const CROWD = 9;
export const crowded = (items: readonly Item[]) => items.filter((x) => x.place !== "Now").length > CROWD;

/** Later's outer edge. The areas' arcs and names sit between here and the outer ring. */
export const EDGE = 0.682;
/** Now widens a little as it fills, and the other two give way. */
const edgesFor = (n: number): Layout["edges"] => (n < 2 ? [0.36, 0.525] : n < 4 ? [0.415, 0.557] : n < 5 ? [0.44, 0.572] : n < 7 ? [0.468, 0.587] : [0.505, 0.606]);
/** Bigger task, bigger cluster. The same task is drawn smaller the further it is from Now. */
const BIG = { S: 0.05, M: 0.068, L: 0.086, XL: 0.106 }, OPEN = 0.054, FAR = { Now: 1, Next: 0.82, Later: 0.68 };
const bulk = (x: Item) => (x.size ? BIG[x.size] : OPEN) * FAR[x.place];
/** Points in a cluster. */
export const pointsIn = (x: Item) => (x.size ? { S: 3, M: 6, L: 11, XL: 18 }[x.size] : 4);

/** Each area takes as much of the circle as it has items. Next and Later sit in their area; Now shares its room out evenly. */
export function layOut(items: readonly Item[], opened?: Area): Layout {
  const of = (a: Area) => items.filter((x) => x.area === a);
  const full = crowded(items), gap = full ? 0.085 : 0.04;
  const share = AREAS.map((a) => 0.9 + of(a).length);
  if (opened) {
    const i = AREAS.indexOf(opened), want = clamp(0.3 + 0.03 * of(opened).length, 0.3, 0.62);
    const rest = share.reduce((sum, v, j) => sum + (j === i ? 0 : v), 0);
    share[i] = Math.max(share[i]!, (rest * want) / (1 - want));
  }
  const total = share.reduce((p, q) => p + q, 0);
  let from = 0;
  const arcs = share.map((v): [number, number] => {
    const length = (v / total) * TAU, start = from;
    from += length;
    return [start + gap, length - gap * 2];
  });
  const now = AREAS.flatMap((a) => of(a).filter((x) => x.place === "Now"));
  const edges = edgesFor(now.length), spots: Layout["spots"] = new Map();

  for (const place of ["Next", "Later"] as const) {
    const [inner, outer] = place === "Next" ? edges : [edges[1], EDGE];
    const r = (inner + outer) / 2;
    if (full) crowdedLane(r, (outer - inner) / 2 - 0.006, (a) => of(a).filter((x) => x.place === place));
    else looseLane(r, place);
  }
  innerCircle();
  return { arcs, spots, edges };

  /** Every area keeps its items inside its own arc, drawn smaller if they have to be. */
  function crowdedLane(r: number, cap: number, lane: (a: Area) => Item[]): void {
    const between = 0.02, small = (x: Item) => cap * (x.size ? 0.5 + SIZES.indexOf(x.size) / 6 : 0.55);
    AREAS.forEach((area, i) => {
      const mine = lane(area), [start, length] = arcs[i]!;
      const need = mine.reduce((sum, x) => sum + 2 * small(x) + between, 0) / r;
      const fit = Math.min(1, length / need), spare = Math.max(0, length - need) / (mine.length || 1);
      let at = start;
      for (const x of mine) {
        const step = ((2 * small(x) + between) / r) * fit + spare;
        spots.set(x.id, { r, a: at + step / 2, size: small(x) * fit });
        at += step;
      }
    });
  }

  /** Room to spare: spread out within the area, then nudge apart anything that touches. */
  function looseLane(r: number, place: (typeof PLACES)[number]): void {
    const lane = AREAS.flatMap((area, i) => {
      const mine = of(area).filter((x) => x.place !== "Now"), [start, length] = arcs[i]!;
      return mine.map((x, n) => ({ x, a: start + (length * (n + 0.5)) / mine.length }));
    }).filter((q) => q.x.place === place);
    const half = (x: Item) => (bulk(x) + 0.05) / r;
    if (lane.length > 1) for (let k = 0; k < 120; k++) for (let i = 0; i < lane.length; i++) {
      const p = lane[i]!, q = lane[(i + 1) % lane.length]!;
      const over = half(p.x) + half(q.x) - (q.a - p.a + (i === lane.length - 1 ? TAU : 0));
      if (over > 0) { p.a -= over / 2; q.a += over / 2; }
    }
    for (const { x, a } of lane) spots.set(x.id, { r, a, size: bulk(x) });
  }

  function innerCircle(): void {
    const n = now.length, pad = n > 5 ? 0.13 : 0.05;
    const r = n < 2 ? 0 : n === 2 ? 0.2 : n < 4 ? 0.213 : n < 5 ? 0.24 : n < 7 ? 0.268 : 0.305;
    const room = (p: number) => now.reduce((sum, x) => sum + 2 * bulk(x) + p, 0);
    const fit = n < 2 ? 1 : (n > 5 ? 0.86 : 1) * Math.min(1, (TAU * r) / room(0.05)), all = room(pad);
    let at = 0;
    const angles = now.map((x) => { const len = ((2 * bulk(x) + pad) / all) * TAU, a = at + len / 2; at += len; return a; });
    // Turn the circle so that each item is as near its own area as it can be.
    let sin = 0, cos = 0.0001;
    now.forEach((x, i) => { const [s, len] = arcs[AREAS.indexOf(x.area)]!, d = s + len / 2 - angles[i]!; sin += Math.sin(d); cos += Math.cos(d); });
    const turn = Math.atan2(sin, cos);
    now.forEach((x, i) => spots.set(x.id, { r, a: angles[i]! + turn, size: bulk(x) * fit }));
  }
}
