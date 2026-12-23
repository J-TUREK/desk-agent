import type { Cog, Zone } from "./cog";
import { Pixels } from "./pixels";
import { SPOTS, type Shown, type Worn } from "./props";
import { EMOTES, EYES } from "./sprites";

const C = {
  line: 0x142c38,
  shellHi: 0x86dcc4, shell: 0x3fa798, shellLo: 0x277a7c,
  trimHi: 0xf6bf85, trim: 0xd4824c, trimLo: 0x93502f,
  visor: 0x10212c, visorHi: 0x24404d,
};

const ROWS = 27;
/** Half-width of each row of the shell: copper cap, teal belly, copper base. */
const HALF = [5, 8, 10, 12, 13, 14, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 14, 14, 13, 13, 12, 11, 9];
const MID = 16;
const LEG = 7;
const shell = new Pixels(MID * 2 + 1, ROWS);

export const groundLine = (h: number) => Math.round(h * 0.8);

/** 1 facing us, -1 facing away, and in between while turning. */
const facing = (cog: Cog) => Math.cos(cog.turn * Math.PI);

interface Anatomy { bottom: number; top: number; height: number; wide: number; feet: number; lean: number; x: number }

function anatomy(cog: Cog, ground: number): Anatomy {
  const s = Math.max(-0.3, Math.min(0.4, cog.squash.x));
  const feet = ground - Math.round(cog.height);
  const leg = Math.max(2, LEG - Math.round(cog.crouch.x));
  const step = cog.walking ? Math.round(Math.abs(Math.sin(cog.walkPhase * Math.PI))) : 0;
  const bottom = feet - leg - step;
  const height = Math.round(ROWS * (1 - s));
  return { bottom, height, top: bottom - height, wide: (1 + s * 0.6) * Math.max(0.6, Math.abs(facing(cog))), feet, lean: cog.lean.x, x: Math.round(cog.x) };
}

/** Which part of Cog is at this scene pixel, if any. Slightly generous, so it is easy to click. */
export function hitTest(cog: Cog, ground: number, x: number, y: number): Zone | undefined {
  const a = anatomy(cog, ground);
  const dx = x - a.x;
  if (y < a.top - 1 && y > a.top - 18 && Math.abs(dx - a.lean) < 10) return "antenna";
  if (dx > 15 && dx < 26 && y > a.top + 1 && y < a.top + 16) return "key";
  if (Math.abs(dx) > 18 || y < a.top - 2 || y > a.feet + 1) return undefined;
  return y < a.top + a.height * 0.62 ? "face" : "body";
}

/** Centre of the face in scene pixels, used to work out where Cog should look. */
export const faceY = (cog: Cog, ground: number) => {
  const a = anatomy(cog, ground);
  return a.top + a.height * 0.4;
};

/** Top of the antenna in scene pixels, so a speech bubble can sit above it. */
export const headTop = (cog: Cog, ground: number) => anatomy(cog, ground).top - 14;

function drawShell(cog: Cog): void {
  const m = cog.face;
  shell.clear();
  for (let y = 0; y < ROWS; y++) {
    const half = HALF[y]!;
    const copper = y < 4 || y > 21;
    const seam = y === 4 || y === 21;
    for (let i = -half; i <= half; i++) {
      const edge = Math.abs(i) === half || y === 0 || y === ROWS - 1 || Math.abs(i) > (HALF[y - 1] ?? 0) || Math.abs(i) > (HALF[y + 1] ?? 0);
      const t = i / half;
      let c = copper ? C.trim : C.shell;
      if (t < -0.62) c = copper ? C.trimHi : C.shellHi;
      if (t > 0.5) c = copper ? C.trimLo : C.shellLo;
      if (seam) c = C.trimLo;
      if (edge) c = C.line;
      shell.set(MID + i, y, c);
    }
  }
  // Rivets on the base.
  for (const i of [-8, 0, 8]) shell.set(MID + i, 23, C.trimHi);

  if (facing(cog) < 0) return drawBackPanel();

  // Visor.
  for (let y = 6; y <= 16; y++) {
    const inset = y === 6 || y === 16 ? 2 : y === 7 || y === 15 ? 1 : 0;
    shell.rect(MID - 11 + inset, y, 23 - inset * 2, 1, C.visor);
  }
  shell.rect(MID - 8, 7, 4, 1, C.visorHi);

  // Eyes.
  const lx = Math.round(cog.lookX.x * 2);
  const ly = Math.round(cog.lookY.x * 1.4);
  m.eyes.forEach((name, side) => {
    const shape = cog.asleep || cog.blink > 0.75 ? EYES.shut : EYES[name];
    // Half-way through a blink, only the lower part of the eye still shows.
    const lid = cog.blink > 0.3 && !cog.asleep ? 3 : 0;
    const rows = shape.map((r, j) => (j < lid ? "......" : r));
    const ex = side === 0 ? MID - 8 : MID + 3;
    // The look offset may push eyes to the rim, so keep them inside the glass.
    const top = Math.max(7, Math.min(9, 8 + ly));
    shell.stamp(rows, ex + lx, top, m.glow, side === 1);
  });

  // Speaker grille: lights up when Cog makes a noise.
  for (let i = 0; i < 4; i++) shell.rect(MID + 3 + i * 2, 18, 1, 2, cog.talking > 0 ? m.glow : C.line);
  // A dent and scratch on the other side; this shell has seen some desks.
  shell.stamp(["##...", ".###."], MID - 10, 18, C.shellLo);
  shell.set(MID - 8, 20, C.shellHi);
}

/** Seen from behind: a screwed-on hatch, cooling slots, and a sticker someone was fond of. */
function drawBackPanel(): void {
  shell.rect(MID - 9, 7, 19, 12, C.shellLo);
  shell.rect(MID - 8, 8, 17, 10, C.shell);
  for (const x of [-7, 7]) for (const y of [9, 16]) shell.set(MID + x, y, C.trimHi);
  for (let i = 0; i < 3; i++) shell.rect(MID - 4, 10 + i * 2, 6, 1, C.line);
  shell.stamp([".#.#.", "#####", ".###.", "..#.."], MID + 3, 12, 0xff7f9e);
}

function drawKey(px: Pixels, cog: Cog, x: number, y: number, side: number): void {
  // Everything is measured outward from the shell, on whichever side the key is.
  const out = (from: number, wide: number) => (side > 0 ? x + from : x - from - wide + 1);
  px.rect(out(0, 4), y, 4, 2, C.trimLo);
  // The wings turn around the shaft, so seen from the front their height changes.
  const turn = Math.cos(cog.keyPhase * Math.PI * 2);
  const r = Math.round(Math.abs(turn) * 5);
  const face = turn > 0 ? C.trim : C.trimLo;
  for (const dir of [-1, 1]) {
    for (let j = 0; j <= r; j++) {
      const yy = dir < 0 ? y - j : y + 1 + j;
      const wide = j === r ? 4 : 5;
      px.rect(out(3, wide), yy, wide, 1, face);
      if (j > 1 && j < r) px.set(out(5, 1), yy, C.line);
    }
  }
  px.rect(out(3, 5), y, 5, 2, C.trimHi);
}

function drawAntenna(px: Pixels, cog: Cog, x: number, y: number): void {
  px.rect(x - 2, y - 1, 5, 2, C.trimLo);
  let ax = x;
  let ay = y - 1;
  const bend = Math.max(-2, Math.min(2, cog.antenna.x));
  for (let i = 1; i <= 9; i++) {
    const a = (bend * i) / 6;
    ax += Math.sin(a);
    ay -= Math.cos(a);
    px.set(ax, ay, i % 2 ? C.trimHi : C.trim);
  }
  const bx = Math.round(ax);
  const by = Math.round(ay);
  const bulb = cog.asleep ? 0x6b5a5e : cog.face.bulb;
  px.rect(bx - 1, by - 3, 3, 5, bulb);
  px.rect(bx - 2, by - 2, 5, 3, bulb);
  if (!cog.asleep) px.set(bx - 1, by - 2, 0xffffff);
}

function drawArm(px: Pixels, sx: number, sy: number, dir: number, hx: number, hy: number, held?: Shown): void {
  const x = sx + dir * hx;
  const y = sy + hy;
  // Elbow sags outward, so the arm reads as a bendy cable.
  const ex = (sx + x) / 2 + dir * 2;
  const ey = (sy + y) / 2 + 1;
  px.line(sx, sy, ex, ey, C.trimLo, 2);
  px.line(ex, ey, x, y, C.trimLo, 2);
  // The hand goes on last, so its fingers close over the grip.
  if (held) px.sprite(held, x, y, dir < 0);
  px.rect(x - 2, y - 1, 5, 4, C.line);
  px.rect(x - 1, y - 2, 3, 6, C.line);
  px.rect(x - 1, y - 1, 3, 4, C.trimHi);
  px.set(x + dir * 1, y + 2, C.trim);
}

function drawLeg(px: Pixels, x: number, top: number, feet: number, dir: number): void {
  px.rect(x - 1, top - 1, 3, Math.max(1, feet - top), C.trimLo);
  px.rect(x - 3 + (dir > 0 ? 1 : 0), feet - 3, 6, 3, C.line);
  px.rect(x - 2 + (dir > 0 ? 1 : 0), feet - 3, 4, 2, C.trim);
}

/** See-through, so it suits whatever is behind the window. */
function drawShadow(to: Pixels, x: number, ground: number, spread: number): void {
  const px = to.close, f = to.fine;
  x *= f; ground *= f; spread *= f;
  for (let j = -2 * f; j <= 2 * f; j++) {
    const w = Math.round(spread * Math.sqrt(1 - (j / (3 * f)) ** 2));
    for (let i = -w; i <= w; i++) px.setRaw(x + i, ground + j, 0x42000000);
  }
}

/** Scarves and badges go on the shell itself, so they stretch, turn and lean with it. */
function drawFitted({ prop, on }: Worn, away: boolean): void {
  const [gx, gy] = prop.grip;
  prop.rows.forEach((line, j) => [...line].forEach((c, i) => {
    const rgb = prop.colours[c];
    if (rgb !== undefined) shell.set(MID + (away ? gx - i : i - gx), SPOTS[on].row + j - gy, rgb);
  }));
}

/** Hats and packs hang on Cog just as a prop hangs in its hand. */
function drawHung(px: Pixels, cog: Cog, a: Anatomy, on: "head" | "back"): void {
  const { row } = SPOTS[on];
  for (const w of cog.wearing) if (w.on === on) {
    const y = Math.round((row * a.height) / ROWS);
    px.sprite({ prop: w.prop, tilt: 0 }, a.x + Math.round(a.lean * (1 - y / a.height)), a.top + y, facing(cog) < 0);
  }
}

/** Cog and whatever it holds, on nothing: the window shows through everywhere else. */
export function drawCog(px: Pixels, cog: Cog): void {
  px.clear();
  const ground = groundLine(px.h);

  const a = anatomy(cog, ground);
  drawShadow(px, a.x, ground, Math.max(4, 17 - cog.height / 5));

  if (facing(cog) >= 0) drawHung(px, cog, a, "back");
  // Legs first, then everything behind the shell.
  const stride = cog.walking ? Math.sin(cog.walkPhase * Math.PI * 2) : 0;
  const dangle = cog.held ? Math.round(Math.sin(cog.walkPhase + cog.x) + 1) : 0;
  drawLeg(px, a.x - 6, a.bottom, a.feet - Math.max(0, Math.round(stride * 2)) + dangle, -1);
  drawLeg(px, a.x + 6, a.bottom, a.feet - Math.max(0, Math.round(-stride * 2)), 1);
  const shift = (row: number) => Math.round(a.lean * (1 - row / a.height));
  const side = Math.round(15 * a.wide);
  const keyRow = Math.round(a.height * 0.3);
  const armRow = Math.round(a.height * 0.66);
  const drawArms = () => {
    const [lhx, lhy, rhx, rhy] = cog.hands;
    const ax = a.x + shift(armRow);
    const { holdLeft, holdRight, item } = cog.props;
    // From behind, the work is on Cog's far side, so it goes on before the arms.
    if (item && away) px.sprite(item, a.x + item.x, ground + item.y);
    drawArm(px, ax - side, a.top + armRow, -1, lhx.x, lhy.x, holdLeft);
    drawArm(px, ax + side - 1, a.top + armRow, 1, rhx.x, rhy.x, holdRight);
    if (item && !away) px.sprite(item, a.x + item.x, ground + item.y);
  };
  const away = facing(cog) < 0;
  if (away) drawArms();
  // The key swings round the back as Cog turns, and comes out on the other side.
  drawKey(px, cog, a.x + Math.round(side * facing(cog)) + shift(keyRow), a.top + keyRow, away ? -1 : 1);
  drawAntenna(px, cog, a.x + shift(0), a.top);

  drawShell(cog);
  for (const w of cog.wearing) if (w.on === "neck" || (w.on === "chest" && !away)) drawFitted(w, away);
  for (let row = 0; row < a.height; row++) {
    const sy = Math.floor((row * ROWS) / a.height);
    const half = Math.round(MID * a.wide);
    for (let i = -half; i <= half; i++) {
      const v = shell.raw(MID + Math.round(i / a.wide), sy);
      if (v) px.setRaw(a.x + i + shift(row), a.top + row, v);
    }
  }

  if (away) drawHung(px, cog, a, "back");
  drawHung(px, cog, a, "head");

  // Turned away, a rucksack would hide the arms, and with them all signs of work.
  // Draw them again on top, then put back what is in front of the shell.
  if (away && cog.wearing.some((w) => w.on === "back")) {
    const half = Math.round(MID * a.wide), wide = 2 * half + 1, left = Math.max(0, a.x + shift(0) - half);
    const f = px.fine, across = px.w * f;
    const kept = Array.from({ length: a.height * f }, (_, i) => {
      const row = a.top * f + i, from = row * across + left * f;
      return row < 0 || row >= px.h * f ? undefined : { from, was: px.data.slice(from, from + Math.min(wide, px.w - left) * f) };
    });
    drawArms();
    for (const k of kept) if (k) px.data.set(k.was, k.from);
  }

  // Facing us, arms go in front, so Cog can fold them or fiddle with its own panel.
  if (!away) drawArms();

  for (const p of cog.particles) {
    const e = EMOTES[p.name];
    // Blink out at the end rather than fading: there are no half-transparent pixels here.
    if (p.age > 1.4 && Math.floor(p.age * 16) % 2) continue;
    px.stamp(e.rows, p.x + p.drift * p.age - 2, ground - p.y - 46 - p.age * 7, e.color);
  }
}
