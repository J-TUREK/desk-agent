import type { Area } from "../brain.ts";

export type Rgb = readonly [number, number, number];
export const TAU = Math.PI * 2;
export const FONT = '"Hanken Grotesk", ui-sans-serif, system-ui, sans-serif';
export const IVORY: Rgb = [226, 224, 212];
export const TINTS: Record<Area, string> = { "Deep work": "#8cbcff", Issues: "#ffa03c", Questions: "#8fecd0", "Open items": "#c3aefc" };

export const fromNumber = (n: number): Rgb => [n >> 16, (n >> 8) & 255, n & 255];
export const rgb = (hex: string): Rgb => fromNumber(parseInt(hex.slice(1), 16));
export const ink = (c: Rgb, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const pale = (c: Rgb, k: number) => mixRgb(c, [255, 255, 255], k);
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** The shorter way round from one angle to another. */
export const turnTo = (from: number, to: number) => { const d = (to - from) % TAU; return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d; };
