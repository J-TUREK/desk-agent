import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseAnimation, type Animation } from "../src/animation.ts";
import { parseScene, type Scene } from "../src/scene.ts";

const MAX_SAVED = 100;

interface Kind<T> {
  /** What to call one of these in a message. */
  noun: string;
  /** The list inside each item that is written one entry to a line. */
  list: keyof T & string;
  check(input: unknown): T | { error: string };
}
const MOVES: Kind<Animation> = {
  noun: "movement", list: "frames",
  check: (i) => { const p = parseAnimation(i); return p.ok ? p.animation : p; },
};
const SCENES: Kind<Scene> = {
  noun: "scene", list: "layers",
  check: (i) => { const p = parseScene(i); return p.ok ? p.scene : p; },
};

/**
 * Things Cog has been taught, in one JSON file that is safe to edit by hand.
 * It is read afresh each time. If it can't be understood, this throws rather than
 * carrying on, so a typo never leads to the file being overwritten.
 */
function createLibrary<T extends { name: string }>(file: string, { noun, list, check }: Kind<T>) {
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
    for (const [i, item] of items.entries()) {
      const a = check(item);
      if ("error" in a) throw new Error(`Number ${i + 1} in ${file}: ${a.error}`);
      found.set(a.name, a);
    }
    return found;
  }

  function write(items: Map<string, T>): void {
    mkdirSync(dirname(file), { recursive: true });
    const body = [...items.values()].map((a) => {
      const head = Object.entries(a).filter(([k]) => k !== list).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ");
      return `  {${head}, "${list}": [\n${(a[list] as unknown[]).map((f) => `    ${JSON.stringify(f)}`).join(",\n")}\n  ]}`;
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

export const createLibraries = (folder: string) => ({
  moves: createLibrary(join(folder, "animations.json"), MOVES),
  scenes: createLibrary(join(folder, "scenes.json"), SCENES),
});
export type Libraries = ReturnType<typeof createLibraries>;
