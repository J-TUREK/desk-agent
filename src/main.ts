import "./style.css";
import { Cog } from "./cog";
import { drawCog, faceY, headTop, groundLine, hitTest } from "./draw";
import { Link } from "./link";
import { Performer } from "./performer";
import { Pixels } from "./pixels";
import { Speaker } from "./sounds";
import { Worker } from "./worker";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("stage");
const ctx = canvas.getContext("2d")!;
const speaker = new Speaker();
const still = matchMedia("(prefers-reduced-motion: reduce)");
const cog = new Cog(48, (s) => speaker.play(s), Math.random, still.matches);

// ---- canvas: one of Cog's pixels is a whole number of screen pixels ----
let px = new Pixels(1, 1);
let image = new ImageData(1, 1);
let scale = 1;
/** Small pixels to a whole one, for tilted props and arms to have finer edges. */
const FINE = 2;
let placed = false;

function resize(): void {
  const w = innerWidth;
  const h = innerHeight;
  scale = Math.max(1, Math.floor(Math.min(w / 84, h / 84)));
  // On an ordinary screen, only an even scale can be halved without some pixels coming out wider.
  if (devicePixelRatio % 2 && scale > FINE) scale -= scale % FINE;
  px = new Pixels(Math.ceil(w / scale), Math.ceil(h / scale), scale < FINE ? 1 : FINE);
  image = new ImageData(new Uint8ClampedArray(px.data.buffer as ArrayBuffer), px.close.w, px.close.h);
  canvas.width = px.close.w;
  canvas.height = px.close.h;
  canvas.style.width = `${px.w * scale}px`;
  canvas.style.height = `${px.h * scale}px`;
  if (!placed) cog.x = px.w / 2;
  placed = true;
  cog.setBounds(px.w);
}
addEventListener("resize", resize);
resize();

// ---- pointer: hover, stroke, poke, drag ----
const DRAG_AFTER = 4;
let press: { x: number; y: number; dx: number; dh: number } | undefined;
let last = { x: 0, y: 0, t: 0 };

const at = (e: PointerEvent) => ({ x: e.clientX / scale, y: e.clientY / scale });

canvas.addEventListener("pointerdown", (e) => {
  speaker.unlock();
  const p = at(e);
  const ground = groundLine(px.h);
  if (cog.working || e.button !== 0 || !hitTest(cog, ground, p.x, p.y)) return;
  press = { ...p, dx: cog.x - p.x, dh: cog.height - (ground - p.y) };
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener("pointermove", (e) => {
  const p = at(e);
  const ground = groundLine(px.h);
  const dt = Math.max(0.001, (e.timeStamp - last.t) / 1000);
  const speed = Math.hypot(p.x - last.x, p.y - last.y) / dt;
  last = { ...p, t: e.timeStamp };
  if (press && !cog.held && Math.hypot(p.x - press.x, p.y - press.y) > DRAG_AFTER) cog.grab();
  if (press && cog.held) cog.dragTo(p.x + press.dx, ground - p.y + press.dh, dt);
  const zone = hitTest(cog, ground, p.x, p.y);
  cog.sense(p.x, p.y - faceY(cog, ground), dt < 0.1 && !press ? speed : 0, zone);
  canvas.style.cursor = cog.working ? "default" : cog.held ? "grabbing" : zone ? "grab" : "default";
});

canvas.addEventListener("pointerup", () => {
  if (!press) return;
  if (cog.working) { press = undefined; return; }
  const zone = hitTest(cog, groundLine(px.h), press.x, press.y);
  if (cog.held) cog.release();
  else {
    performer.dismiss();
    cog.poke(zone ?? "body");
    link.tell("care", { how: zone === "key" ? "wind" : "poke" });
  }
  press = undefined;
});
canvas.addEventListener("pointercancel", () => {
  cog.release();
  press = undefined;
});
canvas.addEventListener("pointerleave", () => cog.cursorLeft());
canvas.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  e.preventDefault();
  speaker.unlock();
  if (cog.working) return;
  performer.dismiss();
  cog.poke("body");
});

// ---- controls ----
const mute = $<HTMLButtonElement>("mute");
function setMuted(m: boolean): void {
  speaker.setMuted(m);
  mute.textContent = m ? "Sound off" : "Sound on";
  mute.setAttribute("aria-pressed", String(m));
  localStorage.setItem("cog.muted", m ? "1" : "0");
}
setMuted(localStorage.getItem("cog.muted") === "1");
mute.addEventListener("click", () => {
  speaker.unlock();
  setMuted(!speaker.muted);
});

// ---- agent commands and speech ----
const performer = new Performer(cog);
const worker = new Worker(cog, performer);
const link = new Link(({ work, workedFor, ...beats }) => {
  if (work !== undefined) worker.set(work, workedFor);
  else worker.heard();
  if (Object.keys(beats).length) performer.add(beats);
}, (wearing) => { cog.wearing = wearing; });

const bubble = $("bubble");
const announce = $("announce");
const job = $("job");
let said: unknown;
bubble.addEventListener("click", () => performer.dismiss());

function showBubble(): void {
  const b = performer.bubble;
  if (b !== said) {
    said = b;
    bubble.hidden = !b;
    // Full text once for screen readers; the visible bubble types itself out.
    if (b) announce.textContent = b.text;
  }
  if (!b) return;
  // textContent, never innerHTML: whatever the agent sends is only ever shown as text.
  const text = still.matches ? b.text : performer.spoken;
  if (bubble.textContent !== text) bubble.textContent = text;
  const ground = groundLine(px.h);
  const x = cog.x * scale;
  const w = bubble.offsetWidth;
  const left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2));
  const top = Math.max(8, headTop(cog, ground) * scale - bubble.offsetHeight - 12);
  bubble.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  bubble.style.setProperty("--tail", `${Math.round(Math.max(14, Math.min(w - 14, x - left)))}px`);
}

const report = () => link.report({ visible: !document.hidden, mood: cog.mood, asleep: cog.asleep, muted: speaker.muted });

// ---- loop ----
let before = performance.now();
let shown = "";
function frame(now: number): void {
  const dt = (now - before) / 1000;
  performer.update(dt);
  worker.update(dt);
  cog.update(dt);
  before = now;
  drawCog(px, cog);
  ctx.putImageData(image, 0, 0);
  showBubble();
  report();
  if (job.textContent !== worker.label) job.textContent = worker.label;
  job.hidden = !worker.label;
  const label = worker.task ? `busy with: ${worker.task}` : cog.asleep ? "asleep" : `feeling ${cog.mood}`;
  if (label !== shown) {
    shown = label;
    canvas.setAttribute("aria-label", `Cog, a small wind-up automaton, ${label}.${worker.task ? "" : " Press Enter to poke."}`);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// No frames are drawn while the tab is hidden, so say so straight away.
document.addEventListener("visibilitychange", () => {
  report();
});

// Lets me poke at Cog from the dev console; stripped from production builds.
if (import.meta.env.DEV) Object.assign(window, { cog, worker, performer });
