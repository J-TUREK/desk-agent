import { AREAS, focusOf, influences, PLACES, touched, WHEELS, type Area, type BrainView, type Item, type Weight } from "../brain.ts";
import { crowded, EDGE, layOut, pointsIn, type Layout } from "./layout.ts";
import { clamp, FONT, ink, IVORY, mix, mixRgb, pale, rgb, TAU, TINTS, turnTo, type Rgb } from "./look.ts";

/** One thing on the dial. */
export type Pick = { kind: "item"; id: string } | { kind: "area"; id: Area } | { kind: "section"; id: string };
export interface View { brain: BrainView; chosen?: Pick; /** The area that is opened out, if any. */ opened?: Area }

const TOP = -Math.PI / 2;
/** Width of one outer wheel, and where the areas' arcs sit, as shares of the radius. */
const WHEEL = 0.078, ARC = 0.698;
/** Clusters in Now sit a little high, to leave room for their names. */
const LIFT = 0.045;
/** How brightly a connection shows. */
const GLOW: Record<Weight, number> = { decisive: 1, helped: 0.45, none: 0 };

type Xyz = readonly [number, number, number];
type Box = [left: number, top: number, right: number, bottom: number];
/** A star in a cluster, the dust around it, and how far it has come in from the outer ring. */
interface Star { p: Xyz; dust: Xyz[]; k: number; from: number }
interface Live { r: number; a: number; size: number; depth: number; hot: number; seen: number; loose: number; ongoing: number; tint: Rgb }

const is = (p: Pick | undefined, kind: Pick["kind"], id: string) => p?.kind === kind && p.id === id;

/** The dial: outer wheels of background about you, and inside them your work. Draws, and says what is under the mouse. */
export class Dial {
  hover?: Pick;
  /** Whatever the keyboard is on. */
  focus?: Pick;
  still = false;
  private view: View;
  private layout: Layout;
  private hits: { pick: Pick; x: number; y: number; rx: number; ry: number }[] = [];
  private boxes: Box[] = [];
  private live = new Map<string, Live>();
  private stars = new Map<string, Star[]>();
  private wheels = Array.from({ length: WHEELS }, () => 0);
  private offsets = new Map<string, number>();
  private lit = new Map<string, number>();
  private arcs: [number, number][] = AREAS.map(() => [0, 1]);
  private edges: [number, number] = [0.4, 0.55];
  private words = PLACES.map(() => Math.PI / 2);
  private light: Rgb = rgb(TINTS["Deep work"]);
  private inner = 0;
  private spin = 0;
  private time = 0;
  /** Seconds since something last changed, so a settled dial can draw less often. */
  private quiet = 0;
  private first = true;
  private cx = 0; private cy = 0; private R = 1; private wide = true; private alpha = 1;
  private c: CanvasRenderingContext2D;
  private seed = 11;

  constructor(private canvas: HTMLCanvasElement, view: View) {
    this.c = canvas.getContext("2d")!;
    this.view = view;
    this.layout = layOut(view.brain.items, view.opened);
  }

  show(view: View): void {
    this.view = view;
    this.layout = layOut(view.brain.items, view.opened);
    for (const id of this.stars.keys()) if (!view.brain.items.some((x) => x.id === id)) { this.stars.delete(id); this.live.delete(id); }
    this.stir();
  }
  stir(): void { this.quiet = 0; }
  get settled(): boolean { return this.quiet > 2.5; }

  /** What is at this point, if anything. */
  at(x: number, y: number): Pick | undefined {
    let best: Pick | undefined, nearest = 1;
    for (const h of this.hits) {
      const d = Math.max(Math.abs(x - h.x) / h.rx, Math.abs(y - h.y) / h.ry);
      if (d < nearest) { nearest = d; best = h.pick; }
    }
    return best;
  }

  /** `open` runs from 0, folded away, to 1. */
  draw(dt: number, open: number): void {
    const { canvas, c } = this, w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    this.quiet += dt;
    if (!this.still) { this.time += dt; this.spin += dt * 0.01; }
    const go = this.still || this.first ? 1 : Math.min(1, dt * 2.6);
    this.wide = w > 900;
    this.R = (this.wide ? Math.min(h * 0.44, w * 0.29) : w * 0.47) * mix(0.6, 1, open);
    this.cx = w * (this.wide ? 0.452 : 0.5);
    this.cy = this.wide ? h * 0.515 : w * 0.47 + 152;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    this.hits = [];
    this.boxes = [];
    this.alpha = clamp((open - 0.3) / 0.7, 0, 1);
    if (!this.alpha) return;
    c.globalAlpha = this.alpha;
    c.lineCap = c.lineJoin = "round";
    this.settle(go, dt);
    this.wheelsOut(go);
    this.inside(go);
    c.globalAlpha = 1;
    this.first = false;
  }

  // ---- easing towards where everything should be ----

  private get section(): string | undefined { return this.view.chosen?.kind === "section" ? this.view.chosen.id : undefined; }
  private get item(): Item | undefined { const p = this.view.chosen; return p?.kind === "item" ? this.view.brain.items.find((x) => x.id === p.id) : undefined; }

  private settle(go: number, dt: number): void {
    const { brain, opened, chosen } = this.view, { spots, arcs, edges } = this.layout, over = this.hover ?? this.focus;
    this.edges = [mix(this.edges[0], edges[0], go), mix(this.edges[1], edges[1], go)];
    this.arcs = this.first ? arcs : this.arcs.map(([f, l], i) => [mix(f, arcs[i]![0], go), mix(l, arcs[i]![1], go)]);
    const affected = new Map(this.section ? touched(brain, this.section).map((t) => [t.item.id, t.weight]) : []);
    for (const x of brain.items) {
      const { r, a, size } = spots.get(x.id)!, tint = rgb(TINTS[x.area]), depth = PLACES.indexOf(x.place), loose = x.size ? 0 : 1, ongoing = x.ongoing ? 1 : 0;
      const was = this.live.get(x.id) ?? { r, a, size, depth, hot: 0, seen: 1, loose, ongoing, tint };
      const weight = affected.get(x.id), hot = weight ? GLOW[weight] : is(chosen, "item", x.id) ? 1 : is(over, "item", x.id) ? 0.5 : 0;
      const aside = this.section ? !weight : opened !== undefined && x.area !== opened && x.place !== "Now";
      this.live.set(x.id, {
        r: mix(was.r, r, go), a: was.r < 0.02 && r > 0.02 && !this.first ? a : was.a + turnTo(was.a, a) * go, size: mix(was.size, size, go), depth: mix(was.depth, depth, go),
        hot: mix(was.hot, hot, go), seen: mix(was.seen, aside ? 0.45 : 1, go), loose: mix(was.loose, loose, go), ongoing: mix(was.ongoing, ongoing, go), tint: mixRgb(was.tint, tint, go),
      });
      // Growing a task sends new points in from the background ring.
      const stars = this.stars.get(x.id) ?? [], want = pointsIn(x);
      this.stars.set(x.id, stars);
      stars.length = Math.min(stars.length, want);
      for (let k = 0; stars.length < want; k++) stars.push({ p: this.speck(), dust: Array.from({ length: 7 }, () => this.speck()), k: this.first || this.still ? 1 : -k * 0.07, from: this.random() * 0.5 - 0.25 });
      for (const s of stars) if (s.k < 1) { s.k = Math.min(1, s.k + dt * 0.75); this.quiet = 0; }
    }
    const focus = focusOf(brain.items);
    this.light = mixRgb(this.light, focus ? rgb(TINTS[focus]) : IVORY, go);
  }

  private random(): number { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  /** A random place in a ball, a little denser in the middle. */
  private speck(): Xyz {
    const u = this.random() * 2 - 1, a = this.random() * TAU, s = Math.sqrt(1 - u * u), r = this.random() ** 0.55;
    return [s * Math.cos(a) * r, u * r, s * Math.sin(a) * r];
  }

  // ---- drawing ----

  private polar(r: number, a: number): [number, number] { return [this.cx + Math.cos(a) * r, this.cy + Math.sin(a) * r]; }
  private line(from: readonly [number, number], to: readonly [number, number], colour: Rgb, alpha: number): void {
    const { c } = this;
    c.beginPath(); c.moveTo(...from); c.lineTo(...to);
    c.strokeStyle = ink(colour, alpha); c.lineWidth = 1; c.stroke();
  }
  private ring(r: number, from: number, to: number, colour: Rgb, alpha: number, width: number): void {
    const { c } = this;
    c.beginPath(); c.arc(this.cx, this.cy, r, from, to);
    c.strokeStyle = ink(colour, alpha); c.lineWidth = width; c.stroke();
  }
  /** Text along a circle, turned the right way up on the lower half. Returns the angle it takes. */
  private curved(text: string, r: number, mid: number, size: number, colour: string, weight = 400): number {
    const { c } = this, flip = Math.sin(mid) > 0.12, dir = flip ? -1 : 1;
    c.font = `${weight} ${size}px ${FONT}`; c.fillStyle = colour; c.textAlign = "center"; c.textBaseline = "middle";
    const letters = [...text], ends = letters.map((_, i) => c.measureText(letters.slice(0, i + 1).join("")).width), total = (ends.at(-1) ?? 0) + (letters.length - 1) * 0.3;
    letters.forEach((letter, i) => {
      const start = i ? ends[i - 1]! : 0, a = mid + (dir * ((start + ends[i]!) / 2 + i * 0.3 - total / 2)) / r;
      c.save(); c.translate(...this.polar(r, a)); c.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2)); c.fillText(letter, 0, 0); c.restore();
    });
    c.textAlign = "left"; c.textBaseline = "alphabetic";
    return total / r;
  }

  /**
   * The outer wheels: who you are. Every section that changed something about the chosen item lights
   * up where it sits, brighter for more weight. Only the strongest one's wheel turns, to bring it to the top.
   */
  private wheelsOut(go: number): void {
    const { c, R } = this, { sections } = this.view.brain, S = this.wide ? 1 : 0.72, over = this.hover ?? this.focus, item = this.item;
    const strength = new Map<string, number>();
    const found = item ? influences(this.view.brain, item) : [];
    for (const i of found) strength.set(i.section, Math.max(strength.get(i.section) ?? 0, GLOW[i.link.weight]));
    if (this.section) strength.set(this.section, 1);
    const lead = this.section ?? found[0]?.section;

    for (let k = 0; k <= WHEELS; k++) this.ring(R * (1 - k * WHEEL), 0, TAU, IVORY, k % WHEELS ? 0.1 : 0.3, 1);
    for (let i = 0; i < 120; i++) { const a = (i / 120) * TAU + this.spin, long = i % 10 === 0; this.line(this.polar(R + 5, a), this.polar(R + 5 + (long ? 9 : 4) * S, a), IVORY, long ? 0.45 : 0.16); }
    for (let k = 0; k < WHEELS; k++) {
      const mine = sections.filter((s) => s.wheel === k), n = mine.length || 1, i = mine.findIndex((s) => s.name === lead), was = this.wheels[k]!;
      // Halfway between two names is a good place to rest: it keeps the line to Now clear.
      if (this.first) this.wheels[k] = i < 0 ? TOP + Math.PI / n : TOP - (i * TAU) / n;
      else if (i >= 0) this.wheels[k] = was + turnTo(was, TOP - (i * TAU) / n) * go * 0.85;
      mine.forEach((s, j) => {
        const goal = (j * TAU) / n, off = this.offsets.get(s.name) ?? goal, offset = off + turnTo(off, goal) * go;
        this.offsets.set(s.name, offset);
        const on = mix(this.lit.get(s.name) ?? 0, Math.max(strength.get(s.name) ?? 0, is(over, "section", s.name) ? 0.5 : 0), go);
        this.lit.set(s.name, on);
        const a = this.wheels[k]! + offset, r = R * (1 - (k + 0.5) * WHEEL), text = this.curved(s.name, r, a, Math.round(14.5 * S), ink(pale(IVORY, on), 0.66 + 0.34 * on), on > 0.7 ? 500 : 400) / 2, half = text + 0.07;
        // A small open circle marks a detail worth asking for.
        if (s.gap) { const [x, y] = this.polar(r, a + (Math.sin(a) > 0.12 ? -1 : 1) * (text + (9 * S) / r)); c.beginPath(); c.arc(x, y, 2.6 * S, 0, 7); c.strokeStyle = ink(IVORY, 0.7 + 0.3 * on); c.lineWidth = 1.2; c.stroke(); }
        if (on > 0.02) {
          c.beginPath(); c.arc(this.cx, this.cy, R * (1 - k * WHEEL), a - half, a + half); c.arc(this.cx, this.cy, R * (1 - (k + 1) * WHEEL), a + half, a - half, true); c.closePath();
          c.fillStyle = ink(IVORY, 0.1 * on); c.fill(); c.strokeStyle = ink(IVORY, 0.75 * on); c.lineWidth = 1; c.stroke();
        }
        const [x, y] = this.polar(r, a);
        this.hits.push({ pick: { kind: "section", id: s.name }, x, y, rx: mix(20, half * r, Math.abs(Math.sin(a))), ry: mix(20, half * r, Math.abs(Math.cos(a))) });
      });
    }
  }

  private inside(go: number): void {
    const { c, R } = this, { brain, opened, chosen } = this.view, { items } = brain, S = this.wide ? 1 : 0.72, over = this.hover ?? this.focus, item = this.item, full = crowded(items);
    // The day turns too, so the chosen item sits under the same line.
    const target = item && this.layout.spots.get(item.id)!, arc = chosen?.kind === "area" ? this.layout.arcs[AREAS.indexOf(chosen.id)] : undefined;
    const face = target ? (target.r > 0.02 ? TOP - target.a : 0) : arc ? TOP - arc[0] - arc[1] / 2 : this.inner;
    this.inner = this.first ? face : this.inner + turnTo(this.inner, face) * go * 0.85;

    const now = c.createRadialGradient(this.cx, this.cy, 0, this.cx, this.cy, R * this.edges[0]);
    now.addColorStop(0, ink(this.light, 0.15)); now.addColorStop(1, ink(this.light, 0.05));
    c.fillStyle = now; c.beginPath(); c.arc(this.cx, this.cy, R * this.edges[0], 0, 7); c.fill();
    this.ring(R * this.edges[0], 0, TAU, this.light, 0.6, 1.2);
    this.ring(R * this.edges[1], 0, TAU, IVORY, 0.13, 1);

    AREAS.forEach((name, i) => {
      const [start, length] = this.arcs[i]!, from = this.inner + start, mid = from + length / 2, tint = rgb(TINTS[name]), on = opened === name || is(over, "area", name);
      c.lineCap = "butt";
      this.ring(R * ARC, from, from + length, tint, on ? 1 : opened && !this.section ? 0.45 : 0.75, (on ? 5 : 4) * S);
      c.lineCap = "round";
      for (let a = from; a < from + length; a += 0.1) { const [x, y] = this.polar(R * 0.715, a); this.hits.push({ pick: { kind: "area", id: name }, x, y, rx: 17 * S, ry: 17 * S }); }
      // Step aside for the line at the top.
      const aside = item && Math.abs(turnTo(TOP, mid)) < 0.2 ? Math.min(0.24, length / 3) : 0;
      this.curved(full ? `${name} ${items.filter((x) => x.area === name).length}` : name, R * 0.734, mid + aside, Math.round(15 * S), ink(pale(tint, 0.35), 0.95), 500);
    });

    if (item) {
      const [x, y] = this.spot(item), live = this.live.get(item.id)!, top = this.cy - R * (1 - WHEELS * WHEEL), end = y - R * live.size - 7;
      if (end > top) {
        this.line([this.cx, top], [x, end], pale(live.tint, 0.3), 0.6 * live.hot);
        // Names keep off the line too.
        this.boxes.push([Math.min(this.cx, x) - 2, top, Math.max(this.cx, x) + 2, end]);
      }
    }
    const tip = this.cy - R;
    c.fillStyle = ink(IVORY, 0.95); c.beginPath(); c.moveTo(this.cx, tip - 14); c.lineTo(this.cx - 5, tip - 23); c.lineTo(this.cx + 5, tip - 23); c.closePath(); c.fill();

    const hot = (x: Item) => this.live.get(x.id)!.hot;
    for (const x of [...items].sort((p, q) => hot(p) - hot(q))) this.cluster(x);
    this.placeNames(S);
    new Names(c, this.boxes, this.cx, this.cy, R, this.edges[0], this.wide).draw(
      [...items].sort((p, q) => +(hot(q) > 0.4) - +(hot(p) > 0.4) || PLACES.indexOf(p.place) - PLACES.indexOf(q.place)).flatMap((x) => {
        const live = this.live.get(x.id)!, isHot = live.hot > 0.4, inNow = x.place === "Now";
        if (!isHot && !inNow && (!this.wide || (opened ? x.area !== opened : full))) return [];
        const [px, py] = this.spot(x);
        return [{ id: x.id, name: x.name, x: px, y: py, q: R * live.size, now: inNow, hot: isHot, must: is(chosen, "item", x.id) || is(over, "item", x.id), under: !!item, seen: live.seen, next: x.place === "Next" }];
      }),
      this.alpha,
      (id, x, y, rx, ry) => this.hits.push({ pick: { kind: "item", id }, x, y, rx, ry }),
    );
  }

  private spot(x: Item): [number, number] {
    const p = this.live.get(x.id)!, [u, v] = this.polar(this.R * p.r, this.inner + p.a);
    return [u, v - this.R * LIFT * Math.min(1, p.r / 0.15) * Math.max(0, 1 - p.depth)];
  }

  /** A task has a full rim, an ongoing one an open rim. An open item has none: it's a loose cloud until it becomes a task. */
  private cluster(x: Item): void {
    const { c, R } = this, p = this.live.get(x.id)!, [px, py] = this.spot(x), q = R * p.size, { tint, hot, seen } = p;
    const dim = p.depth < 1 ? mix(1, 0.8, p.depth) : mix(0.8, 0.6, p.depth - 1), bright = Math.max(dim, hot), firm = 1 - p.loose, turn = this.time * 0.06, cos = Math.cos(turn), sin = Math.sin(turn);
    const halo = c.createRadialGradient(px, py, 0, px, py, q * 1.45);
    halo.addColorStop(0, ink(tint, (0.3 + 0.12 * hot) * bright * seen)); halo.addColorStop(0.6, ink(tint, 0.12 * bright * seen)); halo.addColorStop(1, ink(tint, 0));
    c.fillStyle = halo; c.beginPath(); c.arc(px, py, q * 1.45, 0, 7); c.fill();

    // Small clusters show fewer, finer points.
    const room = clamp((p.size - 0.018) / 0.032, 0, 1), stars = this.stars.get(x.id)!, shown = Math.max(3, Math.round(stars.length * mix(0.4, 1, room)));
    const dot = (u: number, v: number, r: number, colour: string) => { c.fillStyle = colour; c.beginPath(); c.arc(u, v, r, 0, 7); c.fill(); };
    for (const s of stars.slice(0, shown)) {
      if (s.k <= 0) continue;
      const [sx, sy, sz] = s.p, X = sx * cos - sz * sin, Z = sx * sin + sz * cos, reach = 0.86 + 0.2 * p.loose;
      let u = px + X * q * reach, v = py + sy * q * reach;
      if (s.k < 1) { const k = 1 - (1 - s.k) ** 3, [fx, fy] = this.polar(R * 1.02, Math.atan2(py - this.cy, px - this.cx) + s.from); u = mix(fx, u, k); v = mix(fy, v, k); }
      dot(u, v, (2.1 + 0.7 * Z - 0.7 * p.loose) * mix(0.62, 1, room) * (this.wide ? 1 : 0.75), ink(pale(tint, 0.45 + 0.4 * (1 - s.k)), (0.6 + 0.35 * Z) * Math.max(0.7, bright) * seen));
      if (s.k >= 1 && room > 0.25) for (const [gx, gy, gz] of s.dust) dot(px + (gx * cos - gz * sin) * q * 0.95, py + gy * q * 0.95, 0.85, ink(pale(tint, 0.2), (0.38 + 0.25 * gz) * bright * seen));
    }

    const rim = (from: number, to: number, alpha: number, r: number, width: number) => {
      if (alpha < 0.02) return;
      c.strokeStyle = ink(pale(tint, 0.5), alpha * seen); c.lineWidth = width; c.beginPath(); c.arc(px, py, r, from, to); c.stroke();
    };
    const strong = (0.5 + 0.4 * hot) * Math.max(0.75, bright), edge = q + mix(1.5, 3, room);
    rim(0, 7, strong * firm * (1 - p.ongoing), edge, mix(1, 1.3, room));
    if (p.ongoing > 0.02) for (const k of [0, Math.PI]) rim(this.time * 0.12 + k, this.time * 0.12 + k + 2.35, strong * firm * p.ongoing, edge, mix(1.3, 1.8, room));
    if (p.loose > 0.05 && hot > 0.05) { c.setLineDash([2, 5]); rim(0, 7, 0.8 * hot * p.loose, q + 3, 1.3); c.setLineDash([]); }
    const reach = Math.max(p.size < 0.04 ? 13 : 20, q);
    this.hits.push({ pick: { kind: "item", id: x.id }, x: px, y: py, rx: reach, ry: reach });
    this.boxes.push([px - q * 0.8, py - q * 0.8, px + q * 0.8, py + q * 0.8]);
  }

  /** "Now", "Next" and "Later", written near the bottom wherever there is room. */
  private placeNames(S: number): void {
    const { R } = this, { items } = this.view.brain, { spots, arcs } = this.layout, full = crowded(items);
    PLACES.forEach((name, z) => {
      const r = z === 0 ? R * this.edges[0] - 15 * S : R * this.edges[1] + (z === 1 ? -13 : 17) * S;
      const free = (a: number) => items.every((x) => {
        if ((x.place === "Now") !== (z === 0)) return true;
        const s = spots.get(x.id)!, lift = z || s.r < 0.1 ? 0 : LIFT;
        return Math.hypot(Math.cos(this.inner + s.a) * s.r - (Math.cos(a) * r) / R, Math.sin(this.inner + s.a) * s.r - lift - (Math.sin(a) * r) / R) > s.size + 0.075;
      });
      let goal = Math.PI / 2;
      if (z && full) {
        // The only sure gap in a crowd is between two areas.
        goal = arcs.map(([start]) => this.inner + start - 0.085).sort((p, q) => Math.abs(turnTo(Math.PI / 2, p)) - Math.abs(turnTo(Math.PI / 2, q)))[0]!;
      } else for (let k = 0; k < 24; k++) { const a = Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.13; if (free(a)) { goal = a; break; } }
      const a = this.words[z] = this.first ? goal : this.words[z]! + turnTo(this.words[z]!, goal) * 0.08, [x, y] = this.polar(r, a);
      this.curved(name, r, a, Math.round((z ? 14 : 17) * S), z ? ink(IVORY, 0.7) : "#ffffff", 500);
      this.boxes.push([x - 22, y - 11, x + 22, y + 11]);
    });
  }
}

interface Label { id: string; name: string; x: number; y: number; /** The cluster's radius. */ q: number; now: boolean; hot: boolean; /** Chosen or pointed at: its name shows even if something has to be covered. */ must: boolean; /** The line to the top comes down to it. */ under: boolean; seen: number; next: boolean }
interface Try { lines: string[]; x: number; y: number; w: number; h: number }
interface Plan { label: Label; size: number; step: number; colour: string; tries: Try[] }

/** Finds each name a place where it covers nothing. Now's names are worked out together, so none is left without. */
class Names {
  constructor(private c: CanvasRenderingContext2D, private boxes: Box[], private cx: number, private cy: number, private R: number, private edge: number, private wide: boolean) {}

  draw(labels: Label[], alpha: number, onHit: (id: string, x: number, y: number, rx: number, ry: number) => void): void {
    const plans = labels.map((l) => this.plan(l));
    const inner = plans.filter((p) => p.label.now).map((p) => ({ p, good: p.tries.filter((t) => this.farthest(t) < Math.min(EDGE, this.edge) && this.clear(p, t)) })).sort((a, b) => a.good.length - b.good.length);
    let left = 600, best: [Plan, Try][] = [];
    const kept: [Plan, Try][] = [];
    const solve = (i: number): boolean => {
      if (kept.length > best.length) best = [...kept];
      if (i === inner.length) return true;
      if (left-- < 0) return false;
      for (const t of inner[i]!.good) {
        if (!this.clear(inner[i]!.p, t, kept.map(([, u]) => boxOf(u)))) continue;
        kept.push([inner[i]!.p, t]);
        if (solve(i + 1)) return true;
        kept.pop();
      }
      return false;
    };
    solve(0);
    const write = (p: Plan, t: Try) => {
      this.write(p, t, alpha);
      onHit(p.label.id, t.x + t.w / 2, t.y + t.h / 2, t.w / 2 + 8, t.h / 2 + 5);
    };
    for (const [p, t] of best) write(p, t);
    for (const p of plans) {
      if (best.some(([k]) => k === p)) continue;
      const { now, must } = p.label, ok = p.tries.filter((t) => this.clear(p, t) && this.farthest(t) < 0.685);
      const t = ok.find((t) => (now ? this.farthest(t) < this.edge : this.nearest(t) > this.edge + 0.012)) ?? ok.find((t) => now || must || this.nearest(t) > this.edge - 0.012) ?? (must || (now && this.wide) ? this.leastBad(p) : undefined);
      if (t) write(p, t);
    }
  }

  private plan(label: Label): Plan {
    const { c } = this, { name, x, y, q, now, hot } = label, size = Math.round((now ? 16 : hot ? 15 : 14) * (this.wide ? 1 : 0.8)), step = Math.round(size * 1.16);
    c.font = `${now || hot ? 500 : 400} ${size}px ${FONT}`;
    const words = name.split(" "), width = (s: string) => c.measureText(s).width, longest = (l: string[]) => Math.max(...l.map(width));
    const two = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]).sort((a, b) => longest(a) - longest(b))[0];
    const forms = !two ? [[name]] : now && name.length > 13 ? [two, [name]] : [[name], two], tries: Try[] = [];
    forms.forEach((lines, f) => {
      const w = longest(lines), h = lines.length * step, below = y + q + 9, above = y - q - 9 - h, right = x + q + 10, left = x - q - 10 - w, middle = y - h / 2, outward = x > this.cx;
      const add = (tx: number, ty: number) => tries.push({ lines, x: tx, y: ty, w, h });
      add(x - w / 2, below); add(x - w / 2, above);
      if (!now) for (const ty of [below, above]) for (const k of outward ? [0.8, 0.2] : [0.2, 0.8]) add(x - w * k, ty);
      // A long name on one line in Now only goes above or below: beside, it would reach too far.
      if (now && f === 1 && lines.length === 1) return;
      const sides = outward ? [left, right] : [right, left];
      for (const k of [0, -0.6, 0.6, -1, 1]) for (const tx of sides) add(tx, middle + k * q);
    });
    return { label, size, step, colour: now || hot ? "#ffffff" : ink(IVORY, label.next ? 0.8 : 0.66), tries };
  }

  private clear({ label: l }: Plan, t: Try, more: Box[] = []): boolean {
    if (l.hot && l.under && Math.abs(l.x - this.cx) < 12 && t.y < l.y - l.q) return false;
    return ![...this.boxes, ...more].some(([a, b, c, d]) => t.x - 4 < c && t.x + t.w + 4 > a && t.y - 1 < d && t.y + t.h + 1 > b);
  }

  /** Nowhere is free, but this name has to show: cover as little as possible. */
  private leastBad(p: Plan): Try | undefined {
    const covered = (t: Try) => this.boxes.reduce((sum, [a, b, c, d]) => sum + Math.max(0, Math.min(c, t.x + t.w) - Math.max(a, t.x)) * Math.max(0, Math.min(d, t.y + t.h) - Math.max(b, t.y)), 0);
    return p.tries.map((t) => ({ t, bad: covered(t) + (this.farthest(t) > 0.72 ? 1e4 : 0) })).sort((a, b) => a.bad - b.bad)[0]?.t;
  }

  private write({ label: l, size, step, colour }: Plan, t: Try, alpha: number): void {
    const { c } = this, side = t.x >= l.x ? "left" : t.x + t.w <= l.x ? "right" : "center", x = side === "left" ? t.x : side === "right" ? t.x + t.w : t.x + t.w / 2;
    this.boxes.push(boxOf(t));
    c.font = `${l.now || l.hot ? 500 : 400} ${size}px ${FONT}`;
    c.globalAlpha = alpha * (l.seen < 0.95 ? Math.max(0.55, l.seen) : 1);
    c.fillStyle = colour; c.textAlign = side; c.shadowColor = "rgba(6,11,14,.95)"; c.shadowBlur = 6;
    t.lines.forEach((s, i) => c.fillText(s, x, t.y + size * 0.86 + i * step));
    c.shadowBlur = 0; c.textAlign = "left"; c.globalAlpha = alpha;
  }

  private distances(t: Try): number[] { return [0, 1 / 3, 1 / 2, 2 / 3, 1].flatMap((u) => [0, 0.5, 1].map((v) => Math.hypot(t.x + t.w * u - this.cx, t.y + t.h * v - this.cy) / this.R)); }
  private farthest(t: Try): number { return Math.max(...this.distances(t)); }
  private nearest(t: Try): number { return Math.min(...this.distances(t)); }
}
const boxOf = (t: Try): Box => [t.x - 4, t.y - 1, t.x + t.w + 4, t.y + t.h + 1];
