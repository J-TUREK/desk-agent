import { ACTIONS, type Action, type Cue, type Offset } from "./actions.ts";
import { PROPS, type Prop, type Shown } from "./props.ts";
import { EMOTES, EYES, type EmoteName, type EyeName } from "./sprites.ts";
import { SOUNDS, type SoundName } from "./sounds.ts";

type Pair = readonly [number, number];

/**
 * One moment in an animation. Each field has its own timeline: a movement glides from one
 * frame that mentions it to the next, and holds after the last. A field that hasn't been
 * mentioned yet is left to Cog's mood.
 */
export interface Frame {
  /** Seconds from the start. */
  at: number;
  lean?: number;
  squash?: number;
  crouch?: number;
  antenna?: number;
  look?: Pair;
  left?: Pair;
  right?: Pair;
  /** Both eyes, or left and right as seen on screen. */
  eyes?: EyeName | readonly [EyeName, EyeName];
  /** Colours are "#rrggbb". */
  glow?: string;
  bulb?: string;
  /** A prop in either hand, or "none" to put it away. */
  holdLeft?: string;
  holdRight?: string;
  tiltLeft?: number;
  tiltRight?: number;
  /** A loose prop, such as a ball in the air. */
  item?: string;
  itemAt?: Pair;
  itemTilt?: number;
  /** These three happen once, as the frame is reached. */
  emote?: EmoteName;
  sound?: SoundName;
  jump?: number;
}

/** A prop as plain data. Colours are "#rrggbb". */
export interface Drawing { rows: string[]; colours: Record<string, string>; grip: Pair }

/** A movement as plain data, so an agent can invent one, along with any props it needs. */
export interface Animation { name: string; about?: string; repeat?: number; props?: Record<string, Drawing>; frames: Frame[] }

/** Lowest and highest value of each movement. Pairs are [across, down]. */
export const LIMITS = {
  lean: [-8, 8], squash: [-0.3, 0.4], crouch: [-4, 5], antenna: [-2, 2], jump: [0, 120],
  look: [[-1, 1], [-1, 1]], left: [[-10, 10], [-14, 10]], right: [[-10, 10], [-14, 10]],
  tiltLeft: [-360, 360], tiltRight: [-360, 360], itemTilt: [-720, 720], itemAt: [[-60, 60], [-80, 8]],
} as const;
export const MAX_FRAMES = 24;
export const MAX_SECONDS = 10;
export const MAX_ABOUT = 80;
export const MAX_PROPS = 4;
export const MAX_COLOURS = 8;
export const MAX_WIDE = 16;
export const MAX_TALL = 24;
export const NAME = /^[a-z][a-z0-9-]{0,23}$/;
const MIN_GAP = 0.05;
/** At most three flashes (six colour changes) a second, for photosensitive people. */
const MIN_COLOUR_GAP = 1 / 6;

const NUMBERS = ["lean", "squash", "crouch", "antenna", "jump", "tiltLeft", "tiltRight", "itemTilt"] as const;
const PAIRS = ["look", "left", "right", "itemAt"] as const;
const COLOURS = ["glow", "bulb"] as const;
const HOLDS = ["holdLeft", "holdRight", "item"] as const;
const FRAME_KEYS: string[] = ["at", ...NUMBERS, ...PAIRS, ...COLOURS, ...HOLDS, "eyes", "emote", "sound"];

export type ParsedAnimation = { ok: true; animation: Animation } | { ok: false; error: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const within = (v: unknown, [lo, hi]: Pair) => typeof v === "number" && v >= lo && v <= hi;
const isColour = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const oneOf = (v: unknown, options: object) => typeof v === "string" && Object.hasOwn(options, v);
const list = (options: object) => Object.keys(options).join(", ");

export function parseAnimation(input: unknown): ParsedAnimation {
  const fail = (error: string): ParsedAnimation => ({ ok: false, error });
  if (!isObject(input)) return fail("An animation must be a JSON object.");
  const { name, about, repeat = 1, props = {}, frames, ...rest } = input;
  if (Object.keys(rest).length) return fail(`Unknown animation field: ${Object.keys(rest).join(", ")}.`);
  if (typeof name !== "string" || !NAME.test(name)) return fail('"name" must be 1 to 24 lowercase letters, digits or dashes, starting with a letter.');
  if (Object.hasOwn(ACTIONS, name)) return fail(`"${name}" is built in. Choose another name.`);
  if (about !== undefined && (typeof about !== "string" || about.length > MAX_ABOUT || /\p{Cc}/u.test(about))) {
    return fail(`"about" must be one line of at most ${MAX_ABOUT} characters.`);
  }
  if (!Number.isInteger(repeat) || !within(repeat, [1, 20])) return fail('"repeat" must be a whole number from 1 to 20.');
  if (!isObject(props) || Object.keys(props).length > MAX_PROPS) return fail(`"props" must be an object with at most ${MAX_PROPS} drawings.`);
  for (const [key, drawing] of Object.entries(props)) {
    const problem = !NAME.test(key) || key === "none" || Object.hasOwn(PROPS, key) ? "needs a new name in lowercase letters, digits or dashes." : checkDrawing(drawing);
    if (problem) return fail(`Prop "${key}" ${problem}`);
  }
  if (!Array.isArray(frames) || frames.length < 2 || frames.length > MAX_FRAMES) return fail(`Give 2 to ${MAX_FRAMES} frames.`);

  for (const [i, frame] of frames.entries()) {
    const problem = checkFrame(frame, i ? frames[i - 1].at : undefined, props);
    if (problem) return fail(`Frame ${i + 1}: ${problem}`);
  }
  const animation = input as unknown as Animation;
  const seconds = lengthOf(animation);
  if (seconds > MAX_SECONDS) return fail(`It lasts ${seconds.toFixed(1)}s with repeats. The most is ${MAX_SECONDS}s.`);

  for (const key of [...COLOURS, ...HOLDS]) {
    const track = timeline(animation, key);
    const changes = track.filter((k, i) => i > 0 && k.v.toLowerCase() !== track[i - 1]!.v.toLowerCase());
    if (changes.some((k, i) => i > 0 && k.t - changes[i - 1]!.t < MIN_COLOUR_GAP - 1e-6)) {
      return fail(`"${key}" changes too fast. Leave at least 0.17s between changes.`);
    }
  }
  return { ok: true, animation };
}

/** Completes the sentence "Prop x ...". */
function checkDrawing(d: unknown): string | undefined {
  if (!isObject(d) || Object.keys(d).some((k) => !["rows", "colours", "grip"].includes(k))) return "must have only rows, colours and grip.";
  const { rows, colours, grip } = d;
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_TALL || !rows.every((r) => typeof r === "string" && r.length > 0 && r.length <= MAX_WIDE)) {
    return `needs 1 to ${MAX_TALL} rows of at most ${MAX_WIDE} characters.`;
  }
  if (!isObject(colours) || Object.keys(colours).length > MAX_COLOURS || !Object.entries(colours).every(([k, v]) => /^[!-~]$/.test(k) && k !== "." && isColour(v))) {
    return `needs up to ${MAX_COLOURS} colours, each one character to a colour like "#9ff5d2".`;
  }
  const stray = [...rows.join("")].find((c) => c !== "." && !Object.hasOwn(colours, c));
  if (stray) return `uses "${stray}" without giving it a colour.`;
  if (!Array.isArray(grip) || grip.length !== 2 || !within(grip[0], [0, MAX_WIDE - 1]) || !within(grip[1], [0, MAX_TALL - 1])) return "needs a grip inside the drawing: [across, down].";
  return undefined;
}

function checkFrame(f: unknown, previous: number | undefined, props: object): string | undefined {
  if (!isObject(f)) return "must be a JSON object.";
  const unknown = Object.keys(f).filter((k) => !FRAME_KEYS.includes(k));
  if (unknown.length) return `unknown field ${unknown.join(", ")}. Use ${FRAME_KEYS.join(", ")}.`;
  if (!within(f.at, [0, MAX_SECONDS])) return `"at" must be a time from 0 to ${MAX_SECONDS} seconds.`;
  if (previous === undefined ? f.at !== 0 : (f.at as number) - previous < MIN_GAP - 1e-6) {
    return previous === undefined ? '"at" must be 0 for the first frame.' : `must come at least ${MIN_GAP}s after the one before.`;
  }
  for (const key of NUMBERS) {
    if (f[key] !== undefined && !within(f[key], LIMITS[key])) return `"${key}" must be from ${LIMITS[key].join(" to ")}.`;
  }
  for (const key of PAIRS) {
    const v = f[key];
    const [x, y] = LIMITS[key];
    if (v !== undefined && !(Array.isArray(v) && v.length === 2 && within(v[0], x) && within(v[1], y))) {
      return `"${key}" must be [${x.join(" to ")}, ${y.join(" to ")}].`;
    }
  }
  for (const key of COLOURS) {
    const v = f[key];
    if (v !== undefined && !isColour(v)) return `"${key}" must be a colour like "#9ff5d2".`;
  }
  for (const key of HOLDS) {
    if (f[key] !== undefined && f[key] !== "none" && !oneOf(f[key], PROPS) && !oneOf(f[key], props)) {
      return `"${key}" must be none, one of ${list({ ...PROPS, ...props })}, or drawn in "props".`;
    }
  }
  if (f.eyes !== undefined) {
    const eyes = Array.isArray(f.eyes) ? f.eyes : [f.eyes, f.eyes];
    if (eyes.length !== 2 || !eyes.every((e) => oneOf(e, EYES))) return `"eyes" must be one or two of: ${list(EYES)}.`;
  }
  if (f.emote !== undefined && !oneOf(f.emote, EMOTES)) return `"emote" must be one of: ${list(EMOTES)}.`;
  if (f.sound !== undefined && !oneOf(f.sound, SOUNDS)) return `"sound" must be one of: ${list(SOUNDS)}.`;
  return undefined;
}

const once = (a: Animation) => a.frames.at(-1)!.at;
const lengthOf = (a: Animation) => once(a) * (a.repeat ?? 1);

interface Key<T> { t: number; v: T }

/** Every moment a field is mentioned, with repeats written out. */
function timeline<K extends keyof Frame>(a: Animation, field: K): Key<NonNullable<Frame[K]>>[] {
  return Array.from({ length: a.repeat ?? 1 }, (_, i) =>
    a.frames.flatMap((f) => (f[field] === undefined ? [] : [{ t: i * once(a) + f.at, v: f[field] as NonNullable<Frame[K]> }])),
  ).flat();
}

/** The last key reached by time t, and the one after it. */
function around<T>(keys: Key<T>[], t: number): [Key<T> | undefined, Key<T> | undefined] {
  const i = keys.findLastIndex((k) => k.t <= t + 1e-9);
  return [keys[i], keys[i + 1]];
}

function glide(keys: Key<readonly number[]>[], t: number, smooth = true): readonly number[] | undefined {
  const [from, to] = around(keys, t);
  if (!from || !to) return from?.v;
  const p = (t - from.t) / (to.t - from.t);
  const ease = smooth ? p * p * (3 - 2 * p) : p;
  return from.v.map((n, i) => n + (to.v[i]! - n) * ease);
}

const rgb = (hex: string) => parseInt(hex.slice(1), 16);

/** Turns checked data into something Cog can play, exactly like a built-in action. */
export function toAction(a: Animation): Action {
  const dur = lengthOf(a);
  const single = (k: Exclude<(typeof NUMBERS)[number], "jump">) => timeline(a, k).map(({ t, v }) => ({ t, v: [v] }));
  const lean = single("lean"), squash = single("squash"), crouch = single("crouch"), antenna = single("antenna");
  const look = timeline(a, "look"), left = timeline(a, "left"), right = timeline(a, "right");
  const eyes = timeline(a, "eyes"), glow = timeline(a, "glow"), bulb = timeline(a, "bulb");
  const colour = (keys: Key<string>[], t: number) => {
    const v = around(keys, t)[0]?.v;
    return v === undefined ? undefined : rgb(v);
  };

  const own = new Map(Object.entries(a.props ?? {}).map(([name, d]): [string, Prop] => [
    name, { rows: d.rows, grip: d.grip, colours: Object.fromEntries(Object.entries(d.colours).map(([k, v]) => [k, rgb(v)])) },
  ]));
  const shown = (hold: (typeof HOLDS)[number], tilt: "tiltLeft" | "tiltRight" | "itemTilt") => {
    const names = timeline(a, hold);
    const tilts = single(tilt);
    return (t: number): Shown | undefined => {
      const name = around(names, t)[0]?.v;
      const prop = name === undefined ? undefined : own.get(name) ?? (PROPS as Record<string, Prop>)[name];
      return prop && { prop, tilt: glide(tilts, t)?.[0] ?? 0 };
    };
  };
  const inLeft = shown("holdLeft", "tiltLeft"), inRight = shown("holdRight", "tiltRight"), loose = shown("item", "itemTilt");
  const itemAt = timeline(a, "itemAt");

  const cues: Cue[] = [
    ...timeline(a, "emote").map(({ t, v }) => ({ at: t, emote: v })),
    ...timeline(a, "sound").map(({ t, v }) => ({ at: t, sound: v })),
    ...timeline(a, "jump").map(({ t, v }) => ({ at: t, jump: v })),
  ];

  return {
    dur,
    cues,
    pose(p): Offset {
      const t = p * dur;
      const e = around(eyes, t)[0]?.v;
      const item = loose(t);
      // Things in flight keep their speed between frames instead of easing in and out.
      const [x, y] = glide(itemAt, t, false) ?? [0, 0];
      return {
        lean: glide(lean, t)?.[0], squash: glide(squash, t)?.[0], crouch: glide(crouch, t)?.[0], antenna: glide(antenna, t)?.[0],
        look: glide(look, t) as Pair | undefined, left: glide(left, t) as Pair | undefined, right: glide(right, t) as Pair | undefined,
        eyes: typeof e === "string" ? [e, e] : e, glow: colour(glow, t), bulb: colour(bulb, t),
        holdLeft: inLeft(t), holdRight: inRight(t), item: item && { ...item, x: x!, y: y! },
      };
    },
  };
}
