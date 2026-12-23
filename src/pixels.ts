import type { Shown } from "./props.ts";

/** A tiny software pixel buffer. No DOM, so drawing can be tested in Node. */
export class Pixels {
  readonly data: Uint32Array;
  constructor(readonly w: number, readonly h: number) {
    this.data = new Uint32Array(w * h);
  }

  /** Colours are 0xRRGGBB; stored as opaque ABGR to match canvas ImageData. */
  set(x: number, y: number, rgb: number): void {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.data[y * this.w + x] =
      (0xff000000 | ((rgb & 0xff) << 16) | (rgb & 0xff00) | (rgb >>> 16)) >>> 0;
  }

  /** Raw stored value; 0 means transparent. */
  raw(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.data[y * this.w + x] ?? 0;
  }

  setRaw(x: number, y: number, v: number): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.data[y * this.w + x] = v;
  }

  rect(x: number, y: number, w: number, h: number, rgb: number): void {
    x = Math.round(x);
    y = Math.round(y);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, rgb);
  }

  line(x0: number, y0: number, x1: number, y1: number, rgb: number, thick = 1): void {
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

  /** Draw a sprite turned about its grip, which lands on x, y. Turns snap to 15 degrees, so edges stay crisp. */
  sprite({ prop, tilt }: Shown, x: number, y: number, mirror = false): void {
    const { rows, colours, grip: [gx, gy] } = prop;
    const angle = (Math.round(tilt / 15) * 15 * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const reach = Math.ceil(Math.hypot(rows[0]?.length ?? 0, rows.length)) + 1;
    // Ask each screen pixel which part of the sprite it shows, so turning leaves no holes.
    for (let j = -reach; j <= reach; j++) {
      for (let i = -reach; i <= reach; i++) {
        const c = rows[Math.round(gy + j * cos - i * sin)]?.[Math.round(gx + i * cos + j * sin)];
        const rgb = c === undefined ? undefined : colours[c];
        if (rgb !== undefined) this.set(Math.round(x) + (mirror ? -i : i), Math.round(y) + j, rgb);
      }
    }
  }

  clear(): void {
    this.data.fill(0);
  }
}
