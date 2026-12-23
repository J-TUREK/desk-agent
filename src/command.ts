import { ACTIONS, actionOf, type ActionName } from "./actions.ts";
import { parseAnimation, toAction, type Animation } from "./animation.ts";
import { MOODS, type MoodName } from "./moods.ts";
import { DESK } from "./scenes.ts";
import { parseScene, type Scene } from "./scene.ts";
import { SOUNDS, type SoundName } from "./sounds.ts";

/** The vocabulary comes straight from the data files, so adding an entry there is enough. */
export const VOCABULARY = {
  do: Object.keys(ACTIONS) as ActionName[],
  mood: Object.keys(MOODS) as MoodName[],
  sound: Object.keys(SOUNDS) as SoundName[],
};
export const MAX_SAY = 140;
/** Beats that may follow the first. */
export const MAX_THEN = 8;
export const MAX_TASK = 40;
/** A job nobody has mentioned for this long is taken to be over. */
export const QUIET_SECONDS = 600;

/** One moment of a performance. Plain data: nothing in here is ever run as code. */
export interface Beat {
  do?: ActionName;
  /** A learned movement. Agents name it in "do"; the server fills in the frames. */
  animate?: Animation;
  mood?: MoodName;
  say?: string;
  sound?: SoundName;
  /** Keep the mood until something changes it, instead of for a few seconds. */
  stay?: boolean;
  /** Change the background. Agents name it in "scene"; the server fills in the drawing. */
  scenery?: Scene;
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
export const moveSeconds = (b: Beat) => (b.animate ? toAction(b.animate).dur : b.do ? actionOf(b.do).dur : 0);

export type Parsed = { ok: true; command: Command } | { ok: false; error: string };

const KEYS = ["do", "mood", "say", "sound", "stay", "scene"];
/** What agents have added, which can be asked for by name. */
export interface Learned { moves: ReadonlyMap<string, Animation>; scenes: ReadonlyMap<string, Scene> }
const NOTHING: Learned = { moves: new Map(), scenes: new Map() };
const BLANKS = /[\p{Cc}\p{Zl}\p{Zp}\s]+/gu;
const fail = (error: string): Parsed => ({ ok: false, error });

/** Checks a command. Learned movements and scenes given by name are swapped for their data. */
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
  const parsed = parseBeat(first, learned);
  if (!parsed.ok) return parsed;
  if (then === undefined) return { ok: true, command: { ...parsed.command, ...job } };
  if (!Array.isArray(then) || !then.length || then.length > MAX_THEN) return fail(`"then" must be a list of 1 to ${MAX_THEN} beats.`);
  const beats: Beat[] = [];
  for (const [i, raw] of then.entries()) {
    const beat = parseBeat(raw, learned);
    if (!beat.ok) return fail(`Beat ${i + 2}: ${beat.error}`);
    beats.push(beat.command);
  }
  return { ok: true, command: { ...parsed.command, ...job, then: beats } };
}

function parseBeat(input: unknown, learned: Learned): Parsed {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return fail("A beat must be a JSON object.");
  const raw = { ...input } as Record<string, unknown>;
  const unknown = Object.keys(raw).filter((k) => k !== "animate" && k !== "scenery" && !KEYS.includes(k));
  if (unknown.length) return fail(`Unknown field: ${unknown.join(", ")}. Use ${KEYS.join(", ")}.`);

  if (raw.do !== undefined && raw.animate !== undefined) return fail('Give "do" or "animate", not both.');
  const known = typeof raw.do === "string" ? learned.moves.get(raw.do) : undefined;
  if (known) {
    delete raw.do;
    raw.animate = known;
  } else if (raw.animate !== undefined) {
    const a = parseAnimation(raw.animate);
    if (!a.ok) return fail(a.error);
  }

  if (raw.scene !== undefined) {
    const found = typeof raw.scene !== "string" ? undefined : learned.scenes.get(raw.scene) ?? (raw.scene === DESK.name ? DESK : undefined);
    if (!found) return fail(`"scene" must be one of: ${[...new Set([DESK.name, ...learned.scenes.keys()])].join(", ")}.`);
    delete raw.scene;
    raw.scenery = found;
  } else if (raw.scenery !== undefined) {
    const s = parseScene(raw.scenery);
    if (!s.ok) return fail(s.error);
  }

  for (const key of ["do", "mood", "sound"] as const) {
    const v = raw[key];
    if (v !== undefined && !(VOCABULARY[key] as unknown[]).includes(v)) {
      const options = key === "do" ? [...VOCABULARY.do, ...learned.moves.keys()] : VOCABULARY[key];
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
  if (!beat.do && !beat.animate && !beat.mood && !beat.say && !beat.sound && !beat.scenery) return fail("Give at least one of do, mood, say, sound, scene or work.");
  return { ok: true, command: beat };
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
