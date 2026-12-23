import { actionOf, type Action, type ActionName, type Offset } from "./actions";
import { toAction, type Animation } from "./animation";
import type { Worn } from "./props";
import { MOODS, type MoodName } from "./moods";
import type { Beat } from "./command";
import type { EmoteName } from "./sprites";
import type { SoundName } from "./sounds";

/** A value that chases its target with a bit of bounce. This is what makes Cog feel organic. */
export class Spring {
  v = 0;
  constructor(public x: number, private stiff: number, private damp: number) {}
  step(target: number, dt: number): number {
    this.v += ((target - this.x) * this.stiff - this.v * this.damp) * dt;
    this.x += this.v * dt;
    return this.x;
  }
}

export type Zone = "antenna" | "face" | "key" | "body";
export interface Particle { name: EmoteName; x: number; y: number; drift: number; age: number }

const GRAVITY = 420;
/** Seconds without attention before the key runs down completely. */
const WIND_DOWN = 100;
const SLEEPY_BELOW = 0.35;
const TURN_SECONDS = 0.45;
const MAX_STEP = 1 / 60;

/**
 * Cog's reflexes and body state. No drawing, no DOM and no model calls: time and
 * randomness come in from outside so behaviour can be tested.
 * Positions are scene pixels; x is the centre of the feet, `height` is how far off the desk.
 */
export class Cog {
  x: number;
  height = 0;
  vx = 0;
  vy = 0;
  held = false;
  walkPhase = 0;
  /** What Cog has on. */
  wearing: Worn[] = [];
  /** How long props stay in hand after a move, so one move can follow another. */
  private linger = 0;
  /** Busy with an agent's job: awake, focused, and not to be disturbed. */
  working = false;
  /** Whether Cog should have its back to us, and how far round it is: 0 front, 1 back. */
  facingAway = false;
  turn = 0;
  walking = false;

  readonly lean = new Spring(0, 160, 13);
  readonly squash = new Spring(0, 260, 13);
  readonly crouch = new Spring(0, 140, 16);
  readonly antenna = new Spring(0.15, 120, 5);
  readonly lookX = new Spring(0, 220, 26);
  readonly lookY = new Spring(0, 220, 26);
  readonly hands = [new Spring(3, 150, 15), new Spring(8, 150, 15), new Spring(3, 150, 15), new Spring(8, 150, 15)] as const;

  keyPhase = 0;
  /** 1 = freshly wound, 0 = run down and asleep. */
  energy = 1;
  asleep = false;
  /** 0 = eyes open, 1 = shut. */
  blink = 0;
  /** Counts down while the speaker grille is lit. */
  talking = 0;
  particles: Particle[] = [];

  private base: MoodName = "calm";
  private reaction?: { mood: MoodName; left: number };
  private action?: { name: string; act: Action; t: number };
  private offset: Offset = {};
  private time = 0;
  private nextBlink = 2;
  private blinkT = -1;
  /** Seconds between little movements of its own: at least, and up to this much more. */
  restless: [number, number] = [4, 6];
  private nextFidget = 5;
  private walkTo?: number;
  private glance: [number, number] = [0, 0];
  private nextGlance = 1;
  private nextEmote = 0;
  private pokes = 0;
  private pokeCool = 0;
  private strokes = 0;
  private strokeDir = 0;
  private cursor?: { x: number; y: number };
  private cursorIdle = 99;
  private flinchCool = 0;
  private bounds: [number, number] = [24, 72];

  constructor(
    x: number,
    private onSound: (s: SoundName) => void = () => {},
    private random: () => number = Math.random,
    private reducedMotion = false,
  ) {
    this.x = x;
  }

  get mood(): MoodName {
    if (this.reaction) return this.reaction.mood;
    if (this.working) return "focused";
    if (this.asleep || this.energy < SLEEPY_BELOW) return "sleepy";
    return this.base;
  }
  /** How far right of the middle of the view Cog is standing. */
  get fromMiddle(): number { return this.x - (this.bounds[0] + this.bounds[1]) / 2; }
  /** Seconds since Cog appeared, which stands still for anyone who prefers less motion. */
  get clock(): number { return this.reducedMotion ? 0 : this.time; }
  get currentAction(): string | undefined { return this.action?.name; }
  /** Eyes and lights: the mood's, unless the current action has its own. */
  get face() {
    const m = MOODS[this.mood];
    const o = this.offset;
    return { eyes: o.eyes ?? m.eyes, glow: o.glow ?? m.glow, bulb: o.bulb ?? m.bulb };
  }

  /** Whatever the current action has Cog holding, or has put on the desk. */
  get props(): Pick<Offset, "holdLeft" | "holdRight" | "item"> { return this.offset; }

  // ---- things the outside world can ask for ----

  setWorking(on: boolean): void {
    if (on === this.working) return;
    this.working = on;
    this.facingAway = false;
    this.wake();
    this.release();
    this.reaction = undefined;
    this.rest();
  }

  /** Stop the current movement. */
  rest(): void {
    this.action = undefined;
    this.walkTo = undefined;
  }

  do(name: ActionName): void { this.start(name, actionOf(name)); }

  /** Play a movement that arrived as data. */
  animate(a: Animation): void { this.start(a.name, toAction(a)); }

  private start(name: string, act: Action): void {
    this.action = { name, act, t: 0 };
    this.walkTo = undefined;
    if (act.jump) this.leap(act.jump);
    this.cue(act, -1, 0);
  }

  private leap(speed: number): void {
    if (this.height > 0 || this.held) return;
    this.vy = speed;
    this.squash.v -= 2;
  }

  /** Fire whatever falls after `from`, up to and including `to`. */
  private cue(act: Action, from: number, to: number): void {
    for (const c of act.cues ?? []) {
      if (c.at <= from || c.at > to) continue;
      if (c.emote) this.spawn(c.emote);
      if (c.sound) this.sound(c.sound);
      if (c.jump) this.leap(c.jump);
    }
  }

  /** Carry out an agent's command. The mood lasts for `seconds` unless it says to stay. */
  perform(c: Beat, seconds: number, talk = 0): void {
    this.wake();
    // A named sound replaces the mood's own, so the two never play over each other.
    if (c.mood && c.stay) {
      this.base = c.mood;
      this.reaction = undefined;
      this.enter(c.mood, !c.sound);
    } else if (c.mood) this.react(c.mood, seconds, !c.sound);
    if (c.do && !this.held) this.do(c.do);
    if (c.animate && !this.held) this.animate(c.animate);
    if (c.sound) this.sound(c.sound);
    this.talking = Math.max(this.talking, talk);
  }

  setBounds(width: number): void {
    const margin = Math.min(26, width / 2);
    this.bounds = [margin, width - margin];
    this.x = this.clampX(this.x);
  }

  // ---- senses ----

  /** Cursor in scene pixels; `speed` in pixels per second; `zone` is the part under it. */
  sense(x: number, y: number, speed: number, zone?: Zone): void {
    if (this.working) { this.cursor = undefined; return; }
    const prev = this.cursor;
    this.cursor = { x, y };
    this.cursorIdle = 0;
    if (this.held) return;

    if (this.asleep) {
      if (zone) this.wakeUp(speed > 250);
      return;
    }
    // Merely moving the mouse about elsewhere doesn't wind Cog up, but visiting does.
    if (zone) this.energy = Math.max(this.energy, 0.6);

    if (zone && speed > 900 && this.flinchCool <= 0) {
      this.flinchCool = 6;
      this.react("startled", 0.9);
      this.do("hop");
    } else if ((zone === "face" || zone === "antenna") && prev) {
      // Stroking = changing horizontal direction repeatedly over the head.
      const dir = Math.sign(x - prev.x);
      if (dir && dir !== this.strokeDir) {
        if (this.strokeDir) this.strokes += 1;
        this.strokeDir = dir;
      }
      if (this.strokes >= 4) {
        this.strokes = 0;
        this.pokes = 0;
        this.energy = 1;
        this.react("pleased", 3);
      }
    }
  }

  cursorLeft(): void { this.cursor = undefined; }

  poke(zone: Zone): void {
    if (this.working) return;
    if (this.asleep) return this.wakeUp(true);
    this.energy = Math.max(this.energy, 0.8);
    this.pokes += 1;
    this.pokeCool = 2.2;
    this.sound("pop");

    if (zone === "key") {
      this.energy = 1;
      this.keyPhase += 0.25;
      this.squash.v += 1.5;
      if (this.pokes >= 3) {
        this.pokes = 0;
        this.react("happy", 2.4);
        this.do("hop");
      }
      return;
    }
    if (zone === "antenna") this.antenna.v += this.random() < 0.5 ? 16 : -16;

    if (this.pokes >= 8) {
      this.react("grumpy", 4);
      this.do("shake");
    } else if (this.mood === "grumpy") {
      this.do("shake");
    } else if (this.pokes >= 4) {
      this.react("playful", 2.2);
      this.do("wiggle");
    } else {
      this.do("boop");
      if (zone === "face") {
        this.react("startled", 0.7);
      } else if (this.pokes === 1) {
        this.react(zone === "antenna" ? "curious" : "happy", 1.6);
      }
    }
  }

  grab(): void {
    if (this.working) return;
    this.wake();
    this.held = true;
    this.action = undefined;
    this.walkTo = undefined;
    this.react("startled", 0.8);
  }

  dragTo(x: number, height: number, dt: number): void {
    if (!this.held) return;
    const nx = this.clampX(x);
    const nh = Math.max(0, height);
    if (dt > 0) {
      const k = Math.min(1, dt * 20);
      this.vx += (Math.max(-300, Math.min(300, (nx - this.x) / dt)) - this.vx) * k;
      this.vy += (Math.max(-200, Math.min(220, (nh - this.height) / dt)) - this.vy) * k;
    }
    this.x = nx;
    this.height = nh;
  }

  release(): void { this.held = false; }

  // ---- time ----

  update(dt: number): void {
    // Small fixed-size steps keep the springs stable if a frame is slow.
    let left = Math.min(dt, 0.25);
    while (left > 1e-6) {
      const h = Math.min(left, MAX_STEP);
      this.step(h);
      left -= h;
    }
  }

  private step(dt: number): void {
    this.time += dt;
    this.cursorIdle += dt;
    this.flinchCool -= dt;
    this.talking = Math.max(0, this.talking - dt);
    if (this.pokeCool > 0 && (this.pokeCool -= dt) <= 0) this.pokes = 0;
    this.strokes = Math.max(0, this.strokes - dt * 0.8);

    if (this.reaction && (this.reaction.left -= dt) <= 0) this.reaction = undefined;
    if (this.action) {
      const { act, t } = this.action;
      this.action.t += dt;
      this.cue(act, t, Math.min(this.action.t, act.dur));
      if (this.action.t >= act.dur) this.action = undefined;
    }

    if (this.working) this.energy = 1;
    else if (!this.held) this.energy = Math.max(0, this.energy - dt / WIND_DOWN);
    if (this.energy === 0 && !this.asleep && !this.reaction) {
      this.asleep = true;
      this.action = undefined;
      this.walkTo = undefined;
    }

    this.fidget(dt);
    this.move(dt);
    this.blinking(dt);
    this.pose(dt);
    this.emit(dt);
  }

  private fidget(dt: number): void {
    if (this.working || this.held || this.asleep || this.action || this.reaction || this.walkTo !== undefined || this.height > 0) return;
    if ((this.nextFidget -= dt) > 0) return;
    this.nextFidget = this.restless[0] + this.random() * this.restless[1];
    if (this.mood === "sleepy") return this.do("stretch");
    const r = this.random();
    if (r < 0.3 && !this.reducedMotion) {
      const step = (12 + this.random() * 26) * (this.random() < 0.5 ? -1 : 1);
      this.walkTo = this.clampX(this.x + step);
    } else if (r < 0.5) this.do("tinker");
    else if (r < 0.7) this.do("peek");
    else if (r < 0.85) this.do("stretch");
    else this.do("wave");
  }

  private move(dt: number): void {
    this.walking = false;
    if (this.held) {
      // Bleed off speed so holding still, then letting go, is a drop and not a throw.
      this.vx *= Math.exp(-dt * 6);
      this.vy *= Math.exp(-dt * 6);
      return;
    }
    if (this.height > 0 || this.vy > 0) {
      this.vy -= GRAVITY * dt;
      this.height += this.vy * dt;
      this.x += this.vx * dt;
      if (this.x !== this.clampX(this.x)) {
        this.x = this.clampX(this.x);
        this.vx *= -0.6;
      }
      if (this.height <= 0) this.land();
      return;
    }
    if (this.walkTo !== undefined) {
      const d = this.walkTo - this.x;
      if (Math.abs(d) < 0.5) this.walkTo = undefined;
      else {
        this.walking = true;
        this.x += Math.sign(d) * Math.min(Math.abs(d), 14 * dt);
        this.walkPhase += dt * 2.6;
      }
    }
  }

  private land(): void {
    const impact = -this.vy;
    this.height = 0;
    this.vy = 0;
    this.vx = 0;
    this.squash.v += Math.min(7, impact / 28);
    this.antenna.v += (this.random() - 0.5) * impact * 0.12;
    if (impact > 150) {
      this.sound("uhoh");
      this.react("worried", 1.8);
    } else if (impact > 100) this.sound("pop");
  }

  private blinking(dt: number): void {
    if (this.asleep) { this.blink = 1; return; }
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const p = this.blinkT / 0.16;
      this.blink = p < 1 ? Math.sin(p * Math.PI) : 0;
      if (p >= 1) this.blinkT = -1;
      return;
    }
    this.blink = 0;
    if ((this.nextBlink -= dt) <= 0) {
      this.blinkT = 0;
      const [lo, hi] = MOODS[this.mood].blink;
      // Now and then a quick double blink.
      this.nextBlink = this.random() < 0.15 ? 0.1 : lo + this.random() * (hi - lo);
    }
  }

  private pose(dt: number): void {
    const step = dt / TURN_SECONDS;
    this.turn = this.facingAway ? Math.min(1, this.turn + step) : Math.max(0, this.turn - step);
    const m = MOODS[this.mood];
    this.linger = this.action ? 0.15 : Math.max(0, this.linger - dt);
    const { holdLeft, holdRight } = this.offset;
    const o = this.offset = this.action ? this.action.act.pose(this.action.t / this.action.act.dur) : this.linger ? { holdLeft, holdRight } : {};
    const calmer = this.reducedMotion ? 0.3 : 1;

    const breath = Math.sin(this.time * m.bob[1] * Math.PI * 2) * m.bob[0] * calmer;
    const airborne = this.height > 0 ? -Math.min(0.12, Math.abs(this.vy) / 1200) : 0;
    this.squash.step((this.asleep ? 0.06 : 0) + breath + airborne + (o.squash ?? 0) * calmer, dt);
    this.crouch.step((this.asleep ? 5 : m.crouch) + (o.crouch ?? 0), dt);

    const swing = this.held ? Math.max(-9, Math.min(9, -this.vx * 0.07)) : 0;
    this.lean.step(m.lean + swing + (o.lean ?? 0) * calmer, dt);

    const kick = this.held ? Math.sin(this.time * 14) * 2 : 0;
    const h = this.hands;
    const left = this.held ? ([7, -4 + kick] as const) : (o.left ?? m.hands[0]);
    const right = this.held ? ([7, -4 - kick] as const) : (o.right ?? m.hands[1]);
    h[0].step(left[0], dt); h[1].step(left[1], dt);
    h[2].step(right[0], dt); h[3].step(right[1], dt);

    this.antenna.step((o.antenna ?? m.antenna) - this.lean.v * 0.012 - this.vx * 0.004, dt);
    this.keyPhase += (this.asleep ? 0 : m.key * (this.energy < SLEEPY_BELOW ? 0.4 : 1)) * dt;

    const [lx, ly] = o.look ?? this.gaze(dt);
    this.lookX.step(lx, dt);
    this.lookY.step(ly, dt);
  }

  private gaze(dt: number): readonly [number, number] {
    if (this.asleep) return [0, 1];
    if (this.walkTo !== undefined) return [Math.sign(this.walkTo - this.x), 0];
    if (this.cursor && this.cursorIdle < 4) {
      const dx = this.cursor.x - this.x;
      const dy = this.cursor.y;
      const clamp = (n: number) => Math.max(-1, Math.min(1, n));
      // When grumpy, pointedly look the other way.
      const s = this.mood === "grumpy" ? -1 : 1;
      return [clamp(dx / 22) * s, clamp(dy / 22)];
    }
    if ((this.nextGlance -= dt) <= 0) {
      this.nextGlance = 0.8 + this.random() * 2.5;
      this.glance = this.random() < 0.4 ? [0, 0] : [this.random() * 2 - 1, this.random() * 1.4 - 0.7];
    }
    return this.glance;
  }

  private emit(dt: number): void {
    for (const p of this.particles) p.age += dt;
    this.particles = this.particles.filter((p) => p.age < 1.8);
    if ((this.nextEmote -= dt) > 0) return;
    if (this.asleep) {
      this.nextEmote = 1.6;
      this.spawn("zed");
    } else {
      const e = MOODS[this.mood].emote;
      this.nextEmote = 2.6;
      if (e) this.spawn(e);
    }
  }

  // ---- helpers ----

  private spawn(name: EmoteName): void {
    const side = this.random() < 0.5 ? -1 : 1;
    this.particles.push({ name, x: this.x + side * (12 + this.random() * 5), y: this.height, drift: side * 3, age: 0 });
  }

  private react(mood: MoodName, seconds: number, audible = true): void {
    const changed = this.mood !== mood;
    this.walkTo = undefined;
    this.reaction = { mood, left: seconds };
    if (changed) this.enter(mood, audible);
  }

  private enter(mood: MoodName, audible = true): void {
    const s = MOODS[mood].sound;
    if (s && audible) this.sound(s);
    this.nextEmote = 0.05;
    this.nextBlink = Math.max(this.nextBlink, 0.6);
  }

  private wake(): void {
    this.asleep = false;
    this.energy = 1;
  }

  private wakeUp(rudely: boolean): void {
    this.wake();
    if (rudely) {
      this.react("startled", 1);
      this.do("hop");
    } else {
      this.react("curious", 1.8);
      this.do("stretch");
    }
  }

  private sound(s: SoundName): void {
    this.talking = 0.35;
    this.onSound(s);
  }

  private clampX(x: number): number {
    return Math.max(this.bounds[0], Math.min(this.bounds[1], x));
  }
}
