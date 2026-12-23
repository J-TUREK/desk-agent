import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/**
 * What one Cog has been through. Names, counts and dates only: never what anyone said, nor
 * what a job was about. It lives in one file on this computer, which is safe to read, change
 * or delete.
 */
export interface Life {
  born: string;
  /** How often each movement was played, and each prop was used. */
  moves: Record<string, number>;
  props: Record<string, number>;
  /** From when Cog had places to go. Nothing adds to it now; it is kept for the brain to show. */
  places: Record<string, { minutes: number; visits: number; fondness: number; seen: number }>;
  care: { pokes: number; strokes: number; winds: number };
  jobs: number;
  vibes: Record<string, number>;
  /** Everything learned, oldest first, as "kind:name". */
  learned: string[];
  /** Names of the props it has on. */
  wearing: string[];
}
export type Care = "poke" | "stroke" | "wind";
export const CARE: readonly Care[] = ["poke", "stroke", "wind"];

const fresh = (): Life => ({
  born: new Date().toISOString().slice(0, 10), moves: {}, props: {}, places: {}, care: { pokes: 0, strokes: 0, winds: 0 }, jobs: 0, vibes: {}, learned: [], wearing: [],
});
const add = (counts: Record<string, number>, name: string, n = 1) => { counts[name] = (Object.hasOwn(counts, name) ? counts[name]! : 0) + n; };

export function createLife(file: string) {
  function read(): Life {
    let text: string;
    try { text = readFileSync(file, "utf8"); } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return fresh();
      throw new Error(`Can't read ${file}.`);
    }
    try {
      // The rest is left over from when Cog grew into looks.
      const { stage: _s, look: _l, chosen: _c, ...kept } = JSON.parse(text) as Life & { stage?: number; look?: string; chosen?: boolean };
      const l: Life = { ...fresh(), ...kept };
      if (![l.moves, l.props, l.places, l.care, l.vibes].every((o) => typeof o === "object" && o !== null) || !Array.isArray(l.learned) || !Array.isArray(l.wearing)) throw new Error();
      return l;
    } catch { throw new Error(`${file} isn't a life Cog can read. Mend it, or delete it to start afresh.`); }
  }
  const change = (how: (l: Life) => void) => {
    const life = read();
    const before = JSON.stringify(life);
    how(life);
    if (JSON.stringify(life) === before) return;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, `${JSON.stringify(life, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
  };
  const feel = (l: Life, vibes: readonly string[] = [], n = 1) => { for (const v of vibes) add(l.vibes, v, Math.round(n * 100) / 100); };

  return {
    read,
    moved: (name: string, vibes?: readonly string[]) => change((l) => { add(l.moves, name); feel(l, vibes); }),
    held: (name: string) => change((l) => add(l.props, name)),
    worked: () => change((l) => { l.jobs += 1; feel(l, ["making"], 0.25); }),
    cared: (how: Care) => change((l) => { l.care[`${how}s`] += 1; }),
    wear: (names: string[]) => change((l) => { l.wearing = names; }),
    /** Keep the list of what is known in the order it was learned. `blocks` are "kind:name". */
    learn(blocks: readonly string[]): Life {
      change((l) => {
        const kept = l.learned.filter((b) => blocks.includes(b));
        l.learned = [...kept, ...blocks.filter((b) => !kept.includes(b))];
      });
      return read();
    },
  };
}
export const describeLife = (l: Life) => ({ wearing: l.wearing, learned: l.learned.length, jobs: l.jobs, born: l.born });
