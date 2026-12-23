type Pair = readonly [number, number];

/** A picture as rows of characters. "." is see-through; others are looked up in `colours`. */
export interface Picture { rows: string[]; colours: Record<string, string> }

/**
 * One thing in the background, or many alike. It is exactly one of a sprite, circle, rect or
 * hills. Positions are scene pixels from the point between Cog's feet: [right, down], so
 * -40 is 40 above the desk. Sprites and rects stand on that point; circles are centred on it.
 */
export interface Layer {
  sprite?: string;
  /** Radius. */
  circle?: number;
  /** [wide, tall] */
  rect?: Pair;
  /** Rolling ground right across the view: [height, width of each hill]. */
  hills?: Pair;
  /** For everything but sprites. */
  colour?: string;
  at?: Pair;
  /** Repeat across the whole view, this many pixels apart. */
  every?: number;
  /** Or sprinkle about this many over each 100 by 100 pixels, nowhere lower than `at`. */
  scatter?: number;
  /** Pixels per second: [right, down]. What leaves one side comes back at the other. */
  drift?: Pair;
  /** Rock back and forth: [right, down, seconds for one round trip]. */
  sway?: readonly [number, number, number];
  /** Blink off briefly, once in this many seconds. */
  twinkle?: number;
  /** Behind the floor (the usual), on it, or in front of Cog. */
  place?: "back" | "floor" | "front";
}

export interface Scene {
  name: string;
  about?: string;
  /** One to eight colours, from the top down to the floor. */
  sky: string[];
  /** Colours of what Cog stands on, or "none" for open air. */
  floor: { top: string; edge: string; low: string } | "none";
  /** Cog hovers, as in space or water. */
  float?: boolean;
  /** Cog keeps to the middle, for scenes built around it, such as a boat. */
  stay?: boolean;
  sprites?: Record<string, Picture>;
  layers: Layer[];
}

export const SCENE_LIMITS = {
  sky: 8, sprites: 12, colours: 12, wide: 64, tall: 48, layers: 40, scatter: 40, allScatter: 120, scatterSize: 20,
  circle: [1, 60], rectWide: [1, 200], rectTall: [1, 120], hillTall: [1, 80], hillWide: [8, 300],
  atX: [-200, 200], atY: [-160, 40], every: [4, 400], drift: [-60, 60], sway: [-30, 30], swaySeconds: [1, 60], twinkle: [1, 60],
} as const;
const L = SCENE_LIMITS;
const NAME = /^[a-z][a-z0-9-]{0,23}$/;

export type ParsedScene = { ok: true; scene: Scene } | { ok: false; error: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const within = (v: unknown, [lo, hi]: Pair) => typeof v === "number" && v >= lo && v <= hi;
const isColour = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const strays = (o: object, allowed: string[]) => Object.keys(o).filter((k) => !allowed.includes(k)).join(", ");
const tuple = (v: unknown, ...ranges: Pair[]) => Array.isArray(v) && v.length === ranges.length && ranges.every((r, i) => within(v[i], r));

export function parseScene(input: unknown): ParsedScene {
  const fail = (error: string): ParsedScene => ({ ok: false, error });
  if (!isObject(input)) return fail("A scene must be a JSON object.");
  const extra = strays(input, ["name", "about", "sky", "floor", "float", "stay", "sprites", "layers"]);
  if (extra) return fail(`Unknown scene field: ${extra}.`);
  const { name, about, sky, floor, float, stay, sprites = {}, layers } = input;
  if (typeof name !== "string" || !NAME.test(name)) return fail('"name" must be 1 to 24 lowercase letters, digits or dashes, starting with a letter.');
  if (about !== undefined && (typeof about !== "string" || about.length > 80 || /\p{Cc}/u.test(about))) return fail('"about" must be one line of at most 80 characters.');
  if (!Array.isArray(sky) || !sky.length || sky.length > L.sky || !sky.every(isColour)) return fail(`"sky" must be 1 to ${L.sky} colours like "#9ff5d2".`);
  if (floor !== "none" && !(isObject(floor) && !strays(floor, ["top", "edge", "low"]) && [floor.top, floor.edge, floor.low].every(isColour))) {
    return fail('"floor" must be "none", or have colours for top, edge and low.');
  }
  for (const [key, v] of Object.entries({ float, stay })) if (v !== undefined && typeof v !== "boolean") return fail(`"${key}" must be true or false.`);

  if (!isObject(sprites) || Object.keys(sprites).length > L.sprites) return fail(`"sprites" must be an object with at most ${L.sprites} pictures.`);
  for (const [key, p] of Object.entries(sprites)) {
    const problem = NAME.test(key) ? checkPicture(p) : "needs a name in lowercase letters, digits or dashes.";
    if (problem) return fail(`Sprite "${key}" ${problem}`);
  }

  if (!Array.isArray(layers) || layers.length > L.layers) return fail(`"layers" must be a list of at most ${L.layers}.`);
  let scattered = 0;
  for (const [i, layer] of layers.entries()) {
    const problem = checkLayer(layer, sprites as Record<string, Picture>);
    if (problem) return fail(`Layer ${i + 1}: ${problem}`);
    scattered += (layer as Layer).scatter ?? 0;
  }
  if (scattered > L.allScatter) return fail(`Scatter at most ${L.allScatter} in all.`);
  return { ok: true, scene: input as unknown as Scene };
}

/** Completes the sentence "Sprite x ...". */
function checkPicture(p: unknown): string | undefined {
  if (!isObject(p) || strays(p, ["rows", "colours"])) return "must have only rows and colours.";
  const { rows, colours } = p;
  if (!Array.isArray(rows) || !rows.length || rows.length > L.tall || !rows.every((r) => typeof r === "string" && r.length > 0 && r.length <= L.wide)) {
    return `needs 1 to ${L.tall} rows of at most ${L.wide} characters.`;
  }
  if (!isObject(colours) || Object.keys(colours).length > L.colours || !Object.entries(colours).every(([k, v]) => /^[!-~]$/.test(k) && k !== "." && isColour(v))) {
    return `needs up to ${L.colours} colours, each one character to a colour like "#9ff5d2".`;
  }
  const stray = [...rows.join("")].find((c) => c !== "." && !Object.hasOwn(colours, c));
  return stray && `uses "${stray}" without giving it a colour.`;
}

function checkLayer(l: unknown, sprites: Record<string, Picture>): string | undefined {
  if (!isObject(l)) return "must be a JSON object.";
  const extra = strays(l, ["sprite", "circle", "rect", "hills", "colour", "at", "every", "scatter", "drift", "sway", "twinkle", "place"]);
  if (extra) return `unknown field ${extra}.`;
  if (["sprite", "circle", "rect", "hills"].filter((k) => l[k] !== undefined).length !== 1) return "must be exactly one of sprite, circle, rect or hills.";
  if (l.sprite !== undefined) {
    if (typeof l.sprite !== "string" || !Object.hasOwn(sprites, l.sprite)) return `"sprite" must be one of those drawn in "sprites".`;
    if (l.colour !== undefined) return "a sprite has its own colours.";
  } else if (!isColour(l.colour)) return 'needs a "colour" like "#9ff5d2".';
  if (l.circle !== undefined && !within(l.circle, L.circle)) return `"circle" must be a radius from ${L.circle.join(" to ")}.`;
  if (l.rect !== undefined && !tuple(l.rect, L.rectWide, L.rectTall)) return `"rect" must be [${L.rectWide.join(" to ")}, ${L.rectTall.join(" to ")}].`;
  if (l.hills !== undefined && !tuple(l.hills, L.hillTall, L.hillWide)) return `"hills" must be [${L.hillTall.join(" to ")}, ${L.hillWide.join(" to ")}].`;
  if (l.at !== undefined && !tuple(l.at, L.atX, L.atY)) return `"at" must be [${L.atX.join(" to ")}, ${L.atY.join(" to ")}].`;
  if (l.drift !== undefined && !tuple(l.drift, L.drift, L.drift)) return `"drift" must be two speeds from ${L.drift.join(" to ")}.`;
  if (l.sway !== undefined && !tuple(l.sway, L.sway, L.sway, L.swaySeconds)) return `"sway" must be [${L.sway.join(" to ")}, ${L.sway.join(" to ")}, ${L.swaySeconds.join(" to ")} seconds].`;
  if (l.twinkle !== undefined && !within(l.twinkle, L.twinkle)) return `"twinkle" must be ${L.twinkle.join(" to ")} seconds.`;
  if (l.place !== undefined && !["back", "floor", "front"].includes(l.place as string)) return '"place" must be back, floor or front.';
  if (l.every !== undefined && l.scatter !== undefined) return 'use "every" or "scatter", not both.';
  const [w, h] = sizeOf(l as Layer, sprites);
  if (l.every !== undefined && (!within(l.every, L.every) || (l.every as number) < w / 2)) return `"every" must be ${L.every.join(" to ")}, and at least half the thing's width.`;
  if (l.scatter !== undefined) {
    if (!Number.isInteger(l.scatter) || !within(l.scatter, [1, L.scatter])) return `"scatter" must be a whole number from 1 to ${L.scatter}.`;
    if (w > L.scatterSize || h > L.scatterSize) return `only things up to ${L.scatterSize} pixels across can be scattered.`;
  }
  if (l.hills !== undefined && (l.every ?? l.scatter ?? l.twinkle) !== undefined) return "hills already fill the view, so they can't repeat or twinkle.";
  return undefined;
}

export function sizeOf(l: Layer, sprites: Record<string, Picture> = {}): Pair {
  if (l.circle !== undefined) return [l.circle * 2 + 1, l.circle * 2 + 1];
  if (l.rect) return l.rect;
  const rows = l.sprite === undefined ? undefined : sprites[l.sprite]?.rows;
  return rows ? [Math.max(...rows.map((r) => r.length)), rows.length] : [0, 0];
}
