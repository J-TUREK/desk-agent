import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseProp, type LearnedProp } from "../src/animation.ts";
import { parseMove, type Move } from "../src/command.ts";
import { createBrain } from "./brain.ts";
import { createLife } from "./life.ts";

const MAX_SAVED = 100;

interface Kind<T> {
  /** What to call one of these in a message. */
  noun: string;
  /** Lists inside each item that are written one entry to a line. */
  lists: string[];
  check(): (input: unknown) => T | { error: string };
}
const movesUsing = (props: () => Map<string, LearnedProp>): Kind<Move> => ({
  noun: "movement", lists: ["frames", "steps"],
  check: () => {
    const known = Object.fromEntries(props());
    return (i) => { const p = parseMove(i, known); return p.ok ? p.move : p; };
  },
});
const PROPS: Kind<LearnedProp> = {
  noun: "prop", lists: ["rows"],
  check: () => (i) => { const p = parseProp(i); return p.ok ? p.prop : p; },
};
/**
 * Things Cog has been taught, in one JSON file that is safe to edit by hand.
 * It is read afresh each time. If it can't be understood, this throws rather than
 * carrying on, so a typo never leads to the file being overwritten.
 */
function createLibrary<T extends { name: string }>(file: string, { noun, lists, check }: Kind<T>) {
  function all(): Map<string, T> {
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return new Map();
      throw new Error(`Can't read ${file}.`);
    }
    let items: unknown;
    try { items = JSON.parse(text); } catch { throw new Error(`${file} is not valid JSON.`); }
    if (!Array.isArray(items)) throw new Error(`${file} must hold a list of ${noun}s.`);
    const found = new Map<string, T>();
    const examine = check();
    for (const [i, item] of items.entries()) {
      const a = examine(item);
      if ("error" in a) throw new Error(`Number ${i + 1} in ${file}: ${a.error}`);
      found.set(a.name, a);
    }
    return found;
  }

  function write(items: Map<string, T>): void {
    mkdirSync(dirname(file), { recursive: true });
    const body = [...items.values()].map((a) => {
      const list = lists.find((k) => k in a)!;
      const head = Object.entries(a).filter(([k]) => k !== list).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ");
      return `  {${head}, "${list}": [\n${((a as Record<string, unknown>)[list] as unknown[]).map((f) => `    ${JSON.stringify(f)}`).join(",\n")}\n  ]}`;
    });
    // Write beside it, then swap, so a crash can't leave half a file.
    writeFileSync(`${file}.tmp`, body.length ? `[\n${body.join(",\n")}\n]\n` : "[]\n");
    renameSync(`${file}.tmp`, file);
  }

  return {
    all,
    save(a: T): void {
      const items = all();
      if (!items.has(a.name) && items.size >= MAX_SAVED) throw new Error(`Cog knows ${MAX_SAVED} ${noun}s already. Forget one first.`);
      write(items.set(a.name, a));
    },
    /** False if there was nothing by that name. */
    forget(name: string): boolean {
      const items = all();
      if (!items.delete(name)) return false;
      write(items);
      return true;
    },
  };
}

interface Shelf<T> { all(): Map<string, T>; save(item: T): void; forget(name: string): boolean }
/**
 * What every Cog starts with, and what this one has learned. To anything that asks they are
 * one set of building blocks. Learning only ever adds to this Cog's own: where both have a
 * name, its own wins, and forgetting that brings the original back.
 */
function layered<T>(given: Shelf<T>, own: Shelf<T>) {
  return {
    all: () => new Map([...given.all(), ...own.all()]),
    learned: own.all,
    given: given.all,
    save: own.save,
    forget: own.forget,
    /** Only ever run by hand, by whoever looks after the set that every Cog starts with. */
    share(name: string): boolean {
      const item = own.all().get(name);
      if (!item) return false;
      given.save(item);
      return own.forget(name);
    },
  };
}

/** `folder` holds what every Cog starts with; `own` holds everything that belongs to this one. */
export function createLibraries(folder: string, own = join(folder, "local")) {
  const both = <T extends { name: string }>(file: string, kind: Kind<T>) => layered(createLibrary(join(folder, file), kind), createLibrary(join(own, file), kind));
  const props = both("props.json", PROPS);
  return {
    moves: both("animations.json", movesUsing(props.all)),
    props,
    life: createLife(join(own, "life.json")),
    brain: createBrain(join(own, "brain.json")),
  };
}
export type Libraries = ReturnType<typeof createLibraries>;
