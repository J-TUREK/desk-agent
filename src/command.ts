import { ACTIONS, actionOf, type ActionName } from "./actions.ts";
import { lengthOf, pack, parseAnimation, propsIn, type Animation, type LearnedProp } from "./animation.ts";
import { MOVES } from "./moves.ts";
import { PROPS } from "./props.ts";
import { MOODS, type MoodName } from "./moods.ts";
import { SOUNDS, type SoundName } from "./sounds.ts";

/** The vocabulary comes straight from the data files, so adding an entry there is enough. */
export const VOCABULARY = {
  do: Object.keys(ACTIONS) as ActionName[],
  mood: Object.keys(MOODS) as MoodName[],
  sound: Object.keys(SOUNDS) as SoundName[],
};
export const MAX_SAY = 140;
/** Beats that may follow the first, and how many that may come to once moves are spelled out. */
export const MAX_THEN = 12;
export const MAX_BEATS = 48;
export const MAX_TASK = 40;
/** A job nobody has mentioned for this long is taken to be over. */
export const QUIET_SECONDS = 600;

/** One moment of a performance. Plain data: nothing in here is ever run as code. */
export interface Beat {
  do?: ActionName;
  /** A learned movement. Agents name it in "do"; the server fills in the frames. */
  animate?: Animation;
  /** What the movement is aimed at: [right, down] from the middle. */
  at?: readonly [number, number];
  /** The prop it uses. */
  with?: string;
  mood?: MoodName;
  say?: string;
  sound?: SoundName;
  /** Keep the mood until something changes it, instead of for a few seconds. */
  stay?: boolean;
}
/** What an agent asks of Cog: one beat, and perhaps more that follow it in turn. */
export interface Command extends Beat {
  then?: Beat[];
  /** Start or rename a longer job, which Cog acts out until told false. */
  work?: string | false;
  /** Seconds the job has already been going, for a window that opens part-way through. */
  workedFor?: number;
}

/** How long a beat's movement lasts. */
export const moveSeconds = (b: Beat) => (b.animate ? lengthOf(b.animate) : b.do ? actionOf(b.do).dur : 0);

export type Parsed = { ok: true; command: Command } | { ok: false; error: string };

const KEYS = ["do", "mood", "say", "sound", "stay", "at", "with"];
/** A move made of others, each step written like a beat. */
export interface Routine { name: string; about?: string; vibes?: string[]; steps: object[] }
export type Move = Animation | Routine;
export const MAX_STEPS = 12;

/** What agents have added, which can be asked for by name. */
export interface Learned { moves: ReadonlyMap<string, Move>; props?: ReadonlyMap<string, LearnedProp> }
const NOTHING: Learned = { moves: new Map() };
const BLANKS = /[\p{Cc}\p{Zl}\p{Zp}\s]+/gu;
const fail = (error: string): Parsed => ({ ok: false, error });

/** Checks a command. Learned movements given by name are swapped for their data. */
export function parseCommand(input: unknown, learned: Learned = NOTHING): Parsed {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return fail("A command must be a JSON object.");
  const { then, work, workedFor, ...first } = input as Record<string, unknown>;
  const job: Pick<Command, "work" | "workedFor"> = {};
  if (work !== undefined) {
    const task = typeof work === "string" ? work.replace(BLANKS, " ").trim() : work;
    if (task !== false && (typeof task !== "string" || !task || [...task].length > MAX_TASK)) return fail(`"work" must be a few words, ${MAX_TASK} characters at most, or false when done.`);
    job.work = task;
  }
  if (workedFor !== undefined) {
    if (typeof workedFor !== "number" || !(workedFor >= 0) || !Number.isFinite(workedFor)) return fail('"workedFor" must be a number of seconds.');
    job.workedFor = workedFor;
  }
  if (work !== undefined && then === undefined && !Object.keys(first).length) return { ok: true, command: job };
  const beats: Beat[] = [];
  if (then !== undefined && (!Array.isArray(then) || !then.length || then.length > MAX_BEATS)) return fail(`"then" must be a list of 1 to ${MAX_THEN} beats.`);
  for (const [i, raw] of [first, ...((then as unknown[] | undefined) ?? [])].entries()) {
    const some = parseBeat(raw, learned);
    if (!some.ok) return fail(i ? `Beat ${i + 1}: ${some.error}` : some.error);
    beats.push(...some.beats);
  }
  if (beats.length > MAX_BEATS) return fail(`That comes to ${beats.length} beats. The most is ${MAX_BEATS}.`);

  const [head, ...rest] = beats;
  return { ok: true, command: { ...head!, ...job, ...(rest.length ? { then: rest } : {}) } };
}

type Beats = { ok: true; beats: Beat[] } | { ok: false; error: string };

/** One beat as written may be several to play, if it names a move made of others. */
function parseBeat(input: unknown, learned: Learned, depth = 0): Beats {
  const fail = (error: string): Beats => ({ ok: false, error });
  if (typeof input !== "object" || input === null || Array.isArray(input)) return fail("A beat must be a JSON object.");
  const raw = { ...input } as Record<string, unknown>;
  const unknown = Object.keys(raw).filter((k) => k !== "animate" && !KEYS.includes(k));
  if (unknown.length) return fail(`Unknown field: ${unknown.join(", ")}. Use ${KEYS.join(", ")}.`);

  if (raw.do !== undefined && raw.animate !== undefined) return fail('Give "do" or "animate", not both.');
  const known = typeof raw.do === "string" ? learned.moves.get(raw.do) ?? MOVES.get(raw.do) : undefined;
  let steps: Beat[] | undefined;
  if (known && "steps" in known) {
    if (depth > 4) return fail(`"${known.name}" goes round in circles.`);
    steps = [];
    for (const [i, step] of known.steps.entries()) {
      const some = parseBeat(step, learned, depth + 1);
      if (!some.ok) return fail(`"${known.name}", step ${i + 1}: ${some.error}`);
      steps.push(...some.beats);
      if (steps.length > MAX_BEATS) return fail(`"${known.name}" is too long.`);
    }
    delete raw.do;
  } else if (known) {
    delete raw.do;
    raw.animate = known;
  } else if (raw.animate !== undefined) {
    // Shared moves come back from the server spelled out, under names no one else may use.
    const { name: called, props: packed } = (typeof raw.animate === "object" && raw.animate !== null ? raw.animate : {}) as { name?: unknown; props?: unknown };
    const own = MOVES.get(String(called));
    if (own) {
      // Only its props can differ, so those are all that need checking.
      const p = parseAnimation({ name: "packed", frames: [{ at: 0 }, { at: 1 }], ...(packed === undefined ? {} : { props: packed }) });
      if (!p.ok) return fail(p.error);
      raw.animate = p.animation.props ? { ...own, props: p.animation.props } : own;
    }
    else {
      const a = parseAnimation(raw.animate);
      if (!a.ok) return fail(a.error);
    }
  }
  if (raw.at !== undefined && !(Array.isArray(raw.at) && raw.at.length === 2 && raw.at.every((n) => typeof n === "number" && Math.abs(n) <= 200))) {
    return fail('"at" must be [right, down] from the middle, such as [40, -20].');
  }
  if (raw.with !== undefined && !(typeof raw.with === "string" && (Object.hasOwn(PROPS, raw.with) || learned.props?.has(raw.with) || Object.hasOwn((raw.animate as Animation | undefined)?.props ?? {}, raw.with)))) {
    return fail(`"with" must be one of: ${[...Object.keys(PROPS), ...(learned.props?.keys() ?? [])].join(", ")}.`);
  }
  for (const key of ["do", "mood", "sound"] as const) {
    const v = raw[key];
    if (v !== undefined && !(VOCABULARY[key] as unknown[]).includes(v)) {
      const options = key === "do" ? [...VOCABULARY.do, ...MOVES.keys(), ...learned.moves.keys()] : VOCABULARY[key];
      return fail(`"${key}" must be one of: ${options.join(", ")}.`);
    }
  }
  if (raw.stay !== undefined && typeof raw.stay !== "boolean") return fail('"stay" must be true or false.');
  if (raw.stay && !raw.mood) return fail('"stay" only makes sense with a mood.');

  const beat = raw as Beat;
  if (raw.say !== undefined) {
    if (typeof raw.say !== "string") return fail('"say" must be text.');
    const say = raw.say.replace(BLANKS, " ").trim();
    if (!say) return fail('"say" is empty.');
    if ([...say].length > MAX_SAY) return fail(`"say" must be ${MAX_SAY} characters or fewer.`);
    beat.say = say;
  }
  if (steps) {
    // Target and prop carry through to every step without its own; the rest belongs to the first.
    const { at, with: prop, ...rest } = beat;
    return { ok: true, beats: steps.map((s, i) => finish({ ...(at === undefined ? {} : { at }), ...(prop === undefined ? {} : { with: prop }), ...s, ...(i ? {} : rest) }, learned)) };
  }
  if (!beat.do && !beat.animate && !beat.mood && !beat.say && !beat.sound) return fail("Give at least one of do, mood, say, sound or work.");
  return { ok: true, beats: [finish(beat, learned)] };
}

/** Packs learned props into the movement that shows them. */
function finish(beat: Beat, { props }: Learned): Beat {
  if (!props?.size) return beat;
  const { with: prop, ...rest } = beat;
  if (prop !== undefined && props.has(prop) && !(beat.animate && propsIn(beat.animate).includes("with"))) return finish(rest, { ...NOTHING, props });
  return beat.animate ? { ...beat, animate: pack(beat.animate, props, prop) } : beat;
}

/** Checks a movement to be learned: key poses in `frames`, or other moves in `steps`. */
export function parseMove(input: unknown, props: object = {}): { ok: true; move: Move } | { ok: false; error: string } {
  if (typeof input !== "object" || input === null || !("steps" in input)) {
    const a = parseAnimation(input, props);
    return a.ok ? { ok: true, move: a.animation } : a;
  }
  const { name, about, vibes, steps, ...rest } = input as Record<string, unknown>;
  // The name and description follow the same rules as any animation's.
  const label = parseAnimation({ name, ...(about === undefined ? {} : { about }), ...(vibes === undefined ? {} : { vibes }), frames: [{ at: 0 }, { at: 1 }] });
  if (!label.ok) return label;
  if (Object.keys(rest).length) return { ok: false, error: `A move made of steps can't also have ${Object.keys(rest).join(", ")}.` };
  if (!Array.isArray(steps) || !steps.length || steps.length > MAX_STEPS || !steps.every((s) => typeof s === "object" && s !== null && !("animate" in s))) {
    return { ok: false, error: `"steps" must be a list of 1 to ${MAX_STEPS} beats, such as {"do": "zap", "with": "wand"}.` };
  }
  return { ok: true, move: input as Routine };
}

/** What a Cog window tells the server about itself. */
export interface WindowState { visible: boolean; mood: MoodName; asleep: boolean; muted: boolean }

export function parseWindowState(input: unknown): WindowState | undefined {
  const s = input as Partial<WindowState> | null;
  if (typeof s !== "object" || s === null) return undefined;
  if (typeof s.visible !== "boolean" || typeof s.asleep !== "boolean" || typeof s.muted !== "boolean") return undefined;
  if (!s.mood || !VOCABULARY.mood.includes(s.mood)) return undefined;
  return { visible: s.visible, mood: s.mood, asleep: s.asleep, muted: s.muted };
}
