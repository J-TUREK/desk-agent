import type { Pixels } from "./pixels.ts";
import { sizeOf, type Layer, type Scene } from "./scene.ts";
import { DESK } from "./scenes.ts";

const CHANGE_SECONDS = 1.6;
/** New scenery arrives in blocks this many pixels across. */
const BLOCK = 4;
const TILE = 100;

const rgb = (hex: string) => parseInt(hex.slice(1), 16);
const mod = (n: number, m: number) => ((n % m) + m) % m;
/** The same "random" number from 0 to 1 every time, so scattered things stay put. */
function noise(a: number, b: number, c = 0): number {
  let h = 0x9e3779b9;
  for (const n of [a, b, c]) {
    h = Math.imul(h ^ n, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return (h >>> 0) / 4294967296;
}

/** The scenery around Cog: draws it, moves it, and builds up a new scene over the old one. */
export class Stage {
  scene: Scene = DESK;
  private before?: Scene;
  private changing = 0;
  private time = 0;
  constructor(private still = false) {}

  show(scene: Scene): void {
    if (JSON.stringify(scene) === JSON.stringify(this.scene)) return;
    this.before = this.scene;
    this.scene = scene;
    this.changing = CHANGE_SECONDS;
  }

  update(dt: number): void {
    if (!this.still) this.time += dt;
    this.changing = Math.max(0, this.changing - dt);
    if (!this.changing) this.before = undefined;
  }

  /** Everything behind Cog. `ground` is the row its feet stand on. */
  drawBack(px: Pixels, ground: number): void {
    this.paint(px, this.scene, ground);
    if (!this.before) return;
    // Put blocks of the old scene back wherever the new one hasn't arrived yet.
    const fresh = px.data.slice();
    this.paint(px, this.before, ground);
    const done = 1 - this.changing / CHANGE_SECONDS;
    for (let y = 0; y < px.h; y++) {
      for (let x = 0; x < px.w; x++) {
        if (noise(Math.floor(x / BLOCK), Math.floor(y / BLOCK)) < done) px.data[y * px.w + x] = fresh[y * px.w + x]!;
      }
    }
  }

  drawFront(px: Pixels, ground: number): void {
    if (this.changing < CHANGE_SECONDS / 2) this.layers(px, this.scene, ground, "front");
  }

  private paint(px: Pixels, s: Scene, ground: number): void {
    const horizon = s.floor === "none" ? px.h : ground - 4;
    s.sky.forEach((c, i) => {
      const top = Math.round((horizon * i) / s.sky.length);
      px.rect(0, top, px.w, Math.round((horizon * (i + 1)) / s.sky.length) - top, rgb(c));
    });
    this.layers(px, s, ground, "back");
    if (s.floor !== "none") {
      px.rect(0, horizon, px.w, px.h - horizon, rgb(s.floor.top));
      px.rect(0, horizon, px.w, 1, rgb(s.floor.edge));
      px.rect(0, ground + 8, px.w, px.h - ground - 8, rgb(s.floor.low));
    }
    this.layers(px, s, ground, "floor");
  }

  private layers(px: Pixels, s: Scene, ground: number, place: Layer["place"]): void {
    s.layers.forEach((l, i) => { if ((l.place ?? "back") === place) this.layer(px, s, l, i, ground); });
  }

  private layer(px: Pixels, s: Scene, l: Layer, seed: number, ground: number): void {
    const [w, h] = sizeOf(l, s.sprites);
    const [vx, vy] = l.drift ?? [0, 0];
    const [sx, sy, period] = l.sway ?? [0, 0, 1];
    const rock = Math.sin((this.time / period) * Math.PI * 2);
    const dx = vx * this.time + sx * rock;
    const dy = vy * this.time + sy * rock;
    const [ax, ay] = l.at ?? [0, 0];
    const x = px.w / 2 + ax;
    const y = ground + ay;

    if (l.hills) return hills(px, l.hills, x + dx, y + sy * rock, rgb(l.colour!));

    const put = (cx: number, cy: number, n: number) => {
      if (l.twinkle && !this.still && mod(this.time / l.twinkle + noise(seed, n, 7), 1) > 0.8) return;
      this.stamp(px, s, l, Math.round(cx), Math.round(cy), w, h);
    };

    if (l.scatter) {
      // Each tile has its own arrangement, so the pattern never visibly repeats as it drifts.
      for (let ty = Math.floor((-dy - h) / TILE); ty * TILE + dy < y + h; ty++) {
        for (let tx = Math.floor((-dx - w) / TILE); tx * TILE + dx < px.w + w; tx++) {
          for (let i = 0; i < l.scatter; i++) {
            const cy = (ty + noise(tx, ty, seed * 97 + i * 2)) * TILE + dy;
            if (cy <= y) put((tx + noise(tx, ty, seed * 97 + i * 2 + 1)) * TILE + dx, cy, tx * 31 + ty * 17 + i);
          }
        }
      }
      return;
    }

    const tall = px.h + h * 2;
    const cy = vy ? mod(y + dy + h, tall) - h : y + dy;
    if (l.every) {
      const first = mod(x + dx + w, l.every) - w;
      for (let cx = first, n = 0; cx < px.w + w; cx += l.every, n++) put(cx, cy, n);
    } else {
      const across = px.w + w * 2;
      put(vx ? mod(x + dx + w, across) - w : x + dx, cy, 0);
    }
  }

  private stamp(px: Pixels, s: Scene, l: Layer, x: number, y: number, w: number, h: number): void {
    if (l.circle !== undefined) {
      for (let j = -l.circle; j <= l.circle; j++) {
        const half = Math.floor(Math.sqrt((l.circle + 0.3) ** 2 - j * j));
        px.rect(x - half, y + j, half * 2 + 1, 1, rgb(l.colour!));
      }
    } else if (l.rect) px.rect(x - Math.floor(w / 2), y - h, w, h, rgb(l.colour!));
    else {
      const { rows, colours } = s.sprites![l.sprite!]!;
      const left = x - Math.floor(w / 2);
      rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          const c = colours[row[i]!];
          if (c) px.set(left + i, y - h + j, rgb(c));
        }
      });
    }
  }
}

function hills(px: Pixels, [tall, wide]: readonly [number, number], x0: number, base: number, colour: number): void {
  for (let x = 0; x < px.w; x++) {
    const a = ((x - x0) / wide) * Math.PI * 2;
    // Two waves that don't line up, so no two hills are quite the same.
    const top = Math.round(base - tall * (0.5 + 0.35 * Math.cos(a) + 0.15 * Math.cos(a * 2.3 + 1)));
    px.rect(x, Math.max(0, top), 1, px.h - Math.max(0, top), colour);
  }
}
