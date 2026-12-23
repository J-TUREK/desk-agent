import "@fontsource/hanken-grotesk/latin-400.css";
import "@fontsource/hanken-grotesk/latin-500.css";
import "./corner.css";
import { focusOf, type BrainView } from "../brain.ts";
import { Cog } from "../cog.ts";
import { Link } from "../link.ts";
import { Performer } from "../performer.ts";
import { Speaker } from "../sounds.ts";
import { Worker } from "../worker.ts";
import { desk, type Zone } from "./bridge.ts";
import { easeEye, EYES, Glass, type Look } from "./glass.ts";
import { clamp, fromNumber, mixRgb, rgb, TINTS } from "./look.ts";

/**
 * The character in the corner of the screen. His reflexes, moods and movements are the same as the
 * pixel character's (`Cog`); only the drawing differs. Props are pixel drawings, so he can't hold them yet.
 */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const button = $<HTMLButtonElement>("cog"), bubble = $("bubble"), job = $("job"), announce = $("announce");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const speaker = new Speaker();
// He sits among other work, so he's quiet unless asked.
speaker.setMuted(localStorage.getItem("cog.desk.sound") !== "on");
addEventListener("storage", () => speaker.setMuted(localStorage.getItem("cog.desk.sound") !== "on"));

const cog = new Cog(26, (s) => speaker.play(s), Math.random, still.matches);
cog.setBounds(52);
cog.restless = [30, 60];
const performer = new Performer(cog);
const worker = new Worker(cog, performer);
const glass = new Glass($<HTMLCanvasElement>("glass"));
const look: Look = { eyes: [EYES.open, EYES.open], light: rgb(TINTS["Deep work"]) };
let brain: BrainView | undefined;

const link = new Link(({ work, workedFor, ...beats }) => {
  awake = 0;
  if (work !== undefined) worker.set(work, workedFor);
  else worker.heard();
  if (Object.keys(beats).length) performer.add(beats);
}, undefined, (b) => { brain = b; });

// ---- the mouse, wherever it is on the screen ----
/** Seconds since anything happened. He stays awake while you're about, and dozes when you've gone. */
let awake = 0;
const DOZE = 300;
let last = { x: 0, y: 0, t: 0 };
function cursor(p: { x: number; y: number }): void {
  const box = button.getBoundingClientRect();
  const x = p.x - box.left - box.width / 2, y = p.y - box.top - box.height / 2;
  const now = performance.now(), dt = Math.max(0.001, (now - last.t) / 1000);
  const speed = Math.hypot(x - last.x, y - last.y) / dt;
  last = { x, y, t: now };
  awake = 0;
  const over = Math.hypot(x, y) < 80;
  // The further away it is, the less he has to turn to follow it.
  const far = Math.max(1, Math.hypot(x, y)), k = Math.min(1, far / 260) * 22 / far;
  cog.sense(cog.x + x * k, y * k, dt < 0.2 ? speed / 4 : 0, over ? "face" : undefined);
}
if (desk) desk.onCursor(cursor);
else addEventListener("pointermove", (e) => cursor({ x: e.clientX, y: e.clientY }));

// ---- click to open, drag to move ----
let press: { x: number; y: number } | undefined, dragging = false;
button.addEventListener("pointerdown", (e) => {
  speaker.unlock();
  if (e.button !== 0) return;
  press = { x: e.screenX, y: e.screenY };
  dragging = false;
  button.setPointerCapture(e.pointerId);
});
button.addEventListener("pointermove", (e) => {
  if (!press || dragging || Math.hypot(e.screenX - press.x, e.screenY - press.y) < 5) return;
  dragging = true;
  desk?.drag(true);
});
const letGo = () => { if (dragging) desk?.drag(false); press = undefined; };
button.addEventListener("pointerup", letGo);
button.addEventListener("pointercancel", letGo);
button.addEventListener("click", () => {
  if (dragging) { dragging = false; return; }
  performer.dismiss();
  if (!cog.working) cog.poke("body");
  link.tell("care", { how: "poke" });
  if (desk) desk.toggle(); else location.href = "/brain.html";
});
bubble.addEventListener("click", () => performer.dismiss());

// ---- drawing ----
let calm = false;
desk?.onCalm((c) => { calm = c; });
let said: unknown, zones = "", clock = 0, before = performance.now(), blink = 0;

function words(): void {
  const b = performer.bubble;
  if (b !== said) {
    said = b;
    bubble.hidden = !b;
    if (b) announce.textContent = b.text;
  }
  // textContent, never innerHTML: whatever the agent sends is only ever shown as text.
  if (b) { const text = still.matches ? b.text : performer.spoken; if (bubble.textContent !== text) bubble.textContent = text; }
  if (job.textContent !== worker.label) job.textContent = worker.label;
  job.hidden = !worker.label;
}

/** Tell the app which parts are him, so clicks beside him reach whatever is behind. */
function outline(): void {
  const c = button.getBoundingClientRect();
  const list: Zone[] = [{ x: c.left + c.width / 2, y: c.top + c.height / 2, r: 92 }];
  if (!bubble.hidden) { const b = bubble.getBoundingClientRect(); list.push({ x: b.left, y: b.top, w: b.width, h: b.height }); }
  const now = JSON.stringify(list);
  if (now === zones) return;
  zones = now;
  desk?.zones(list);
}

function draw(dt: number): void {
  awake += dt;
  if (awake < DOZE) cog.energy = 1;
  performer.update(dt);
  worker.update(dt);
  cog.update(dt);
  // He has no back to turn, so he works facing you.
  if (!still.matches) clock += dt;

  const k = Math.min(1, dt * 9), mood = cog.mood, face = cog.face;
  const [l, r] = cog.asleep ? ["shut", "shut"] as const : face.eyes;
  look.eyes = [easeEye(look.eyes[0], EYES[l], k), easeEye(look.eyes[1], EYES[r], k)];
  // At rest his light is the colour of whatever has your focus; a mood of its own brings its own light.
  const focus = brain && focusOf(brain.items);
  look.light = mixRgb(look.light, mood === "calm" ? rgb(focus ? TINTS[focus] : TINTS["Deep work"]) : fromNumber(face.glow), k * 0.5);
  blink = cog.asleep ? 0 : cog.blink;

  const [lx, ly, rx, ry] = cog.hands.map((s) => s.x) as [number, number, number, number];
  const out = (v: number) => clamp((v - 3) * 0.022, -0.2, 0.14), up = (v: number) => clamp((8 - v) * 0.036, -0.12, 0.72);
  glass.draw(look, [cog.lookX.x, cog.lookY.x], [out(lx), up(ly), out(rx), up(ry)], blink, clock);

  const s = clamp(cog.squash.x, -0.2, 0.25) * 0.6;
  button.style.transform = `translate(${(cog.fromMiddle * 1.2).toFixed(2)}px, ${(-cog.height * 0.9 + cog.crouch.x * 1.2).toFixed(2)}px) rotate(${(cog.lean.x * 1.4).toFixed(2)}deg) scale(${(1 + s * 0.5).toFixed(3)}, ${(1 - s).toFixed(3)})`;
  words();
  outline();
  link.report({ visible: !document.hidden, mood, asleep: cog.asleep, muted: speaker.muted });
}

// He's on screen all day, so he draws only as often as there's something to see.
const rate = () => (cog.asleep && !performer.busy ? 5 : performer.busy || cog.held || cog.height > 0 ? 60 : awake < 2 ? 30 : calm || awake > 20 ? 10 : 20);
function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = (now - before) / 1000;
  if (dt < 1 / rate() - 0.004) return;
  before = now;
  draw(Math.min(dt, 0.25));
}
requestAnimationFrame(frame);
document.addEventListener("visibilitychange", () => link.report({ visible: !document.hidden, mood: cog.mood, asleep: cog.asleep, muted: speaker.muted }));
if (import.meta.env.DEV) Object.assign(window, { cog, worker, performer, draw });
