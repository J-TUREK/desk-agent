import type { Shown } from "./props.ts";

/**
 * A tiny software pixel buffer. No DOM, so drawing can be tested in Node. Each of its pixels can be
 * made of `fine` by `fine` smaller ones: everything here still counts in whole pixels, and `close`
 * is the same picture counted in the small ones, for slopes and curves to be drawn on.
 */
export class Pixels {
  readonly data: Uint32Array;
  readonly close: Pixels;
  constructor(readonly w: number, readonly h: number, readonly fine = 1, data?: Uint32Array) {
    this.data = data ?? new Uint32Array(w * h * fine * fine);
    this.close = fine === 1 ? this : new Pixels(w * fine, h * fine, 1, this.data);
  }

  /** Colours are 0xRRGGBB; stored as opaque ABGR to match canvas ImageData. */
  set(x: number, y: number, rgb: number): void {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    if (this.fine > 1) return this.setRaw(x, y, (0xff000000 | ((rgb & 0xff) << 16) | (rgb & 0xff00) | (rgb >>> 16)) >>> 0);
    this.data[y * this.w + x] =
      (0xff000000 | ((rgb & 0xff) << 16) | (rgb & 0xff00) | (rgb >>> 16)) >>> 0;
  }

  /** Raw stored value; 0 means transparent. */
  raw(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.data[(y * this.w * this.fine + x) * this.fine] ?? 0;
  }

  setRaw(x: number, y: number, v: number): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const f = this.fine;
    if (f === 1) { this.data[y * this.w + x] = v; return; }
    for (let j = 0; j < f; j++) { const at = ((y * f + j) * this.w + x) * f; this.data.fill(v, at, at + f); }
  }

  rect(x: number, y: number, w: number, h: number, rgb: number): void {
    x = Math.round(x);
    y = Math.round(y);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, rgb);
  }

  /** Mix a colour over what is there: 0 leaves it, 1 replaces it. */
  blend(x: number, y: number, rgb: number, a: number): void {
    if (this.fine > 1) return this.fill(x, y, 1, 1, rgb, a);
    if (a >= 1) return this.set(x, y, rgb);
    if (a <= 0 || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const v = this.data[y * this.w + x]!;
    const r = v & 255, g = (v >>> 8) & 255, b = (v >>> 16) & 255;
    this.data[y * this.w + x] = (0xff000000 | (Math.round(b + ((rgb & 255) - b) * a) << 16)
      | (Math.round(g + (((rgb >>> 8) & 255) - g) * a) << 8) | Math.round(r + ((rgb >>> 16) - r) * a)) >>> 0;
  }

  /** A block of whole pixels, mixed in, and cut off at the edges of the buffer. */
  fill(x: number, y: number, w: number, h: number, rgb: number, a = 1): void {
    if (this.fine > 1) return this.close.fill(x * this.fine, y * this.fine, w * this.fine, h * this.fine, rgb, a);
    const x1 = Math.min(this.w, x + w), y1 = Math.min(this.h, y + h);
    if (a >= 1) {
      const v = (0xff000000 | ((rgb & 0xff) << 16) | (rgb & 0xff00) | (rgb >>> 16)) >>> 0, x0 = Math.max(0, x);
      if (x1 > x0) for (let j = Math.max(0, y); j < y1; j++) this.data.fill(v, j * this.w + x0, j * this.w + x1);
      return;
    }
    for (let j = Math.max(0, y); j < y1; j++) for (let i = Math.max(0, x); i < x1; i++) this.blend(i, j, rgb, a);
  }

  /** Add light to one pixel. */
  light(x: number, y: number, rgb: number, a: number): void {
    if (a <= 0 || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const v = this.data[y * this.w + x]!;
    const up = (now: number, add: number) => Math.min(255, Math.round(now + add * a));
    this.data[y * this.w + x] = (0xff000000 | (up((v >>> 16) & 255, rgb & 255) << 16) | (up((v >>> 8) & 255, (rgb >>> 8) & 255) << 8) | up(v & 255, rgb >>> 16)) >>> 0;
  }

  /** A soft pool of light. */
  glow(cx: number, cy: number, r: number, rgb: number, a = 1): void {
    for (let y = Math.ceil(cy - r); y <= cy + r; y++) for (let x = Math.ceil(cx - r); x <= cx + r; x++) {
      const d = Math.hypot(x - cx, y - cy) / r;
      if (d < 1) this.light(x, y, rgb, a * (1 - d) ** 2);
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, rgb: number, thick = 1): void {
    const f = this.fine;
    if (f > 1) return this.close.line(x0 * f, y0 * f, x1 * f, y1 * f, rgb, thick * f);
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) {
      this.rect(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, thick, thick, rgb);
    }
  }

  /** Draw rows of text where any character except "." or space is a pixel. */
  stamp(rows: readonly string[], x: number, y: number, rgb: number, mirror = false): void {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = row[mirror ? row.length - 1 - i : i];
        if (c !== "." && c !== " ") this.set(Math.round(x) + i, Math.round(y) + j, rgb);
      }
    });
  }

  /** Draw a sprite turned about its grip, which lands on x, y. */
  sprite({ prop, tilt }: Shown, x: number, y: number, mirror = false, k = 1): void {
    const f = this.fine;
    if (f > 1) return this.close.sprite({ prop, tilt }, Math.round(x) * f + (f - 1) / 2, Math.round(y) * f + (f - 1) / 2, mirror, f);
    const { rows, colours, grip: [gx, gy] } = prop;
    const angle = (tilt * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const reach = (Math.ceil(Math.hypot(rows[0]?.length ?? 0, rows.length)) + 1) * k;
    // With an even number of small pixels to a whole one, its middle falls between two of them.
    const off = k % 2 ? 0 : 0.5;
    const left = Math.round(x + off), top = Math.round(y + off);
    // Ask each screen pixel which part of the sprite it shows, so turning leaves no holes.
    for (let j = -reach; j <= reach; j++) {
      for (let i = -reach; i <= reach; i++) {
        const u = (i + off) / k, v = (j + off) / k;
        const c = rows[Math.round(gy + v * cos - u * sin)]?.[Math.round(gx + u * cos + v * sin)];
        const rgb = c === undefined ? undefined : colours[c];
        if (rgb !== undefined) this.set(left + (mirror ? -i - 2 * off : i), top + j, rgb);
      }
    }
  }

  clear(): void {
    this.data.fill(0);
  }
}
