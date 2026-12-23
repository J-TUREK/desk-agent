import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import * as z from "zod/v4";
import { AREAS, BrainError, change, freshBrain, PLACES, SIZES, viewOf, WEIGHTS, WHEELS, type Brain, type BrainView, type Op, type Who } from "../src/brain.ts";
import { exampleBrain } from "../src/example.ts";

/** One line of plain text: no line breaks or control characters, whoever sends it. */
const line = (max: number) => z.string().max(max * 2).transform((s) => s.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim()).pipe(z.string().min(1).max(max));
const id = z.string().min(1).max(60);
export const fields = {
  id, name: line(48), section: line(28), text: line(160), source: line(80), why: line(240), evidence: line(240), changed: line(120), question: line(120), answer: line(60),
  area: z.enum(AREAS), place: z.enum(PLACES), size: z.enum(SIZES), weight: z.enum(["decisive", "helped"]),
};
export const link = z.strictObject({ detail: fields.id, weight: fields.weight, changed: fields.changed });
const f = fields;
const gap = z.strictObject({ question: f.question, answers: z.array(f.answer).max(4).default([]) });

const op = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("item"), id: f.id.optional(), name: f.name.optional(), area: f.area.optional(), place: f.place.optional(), size: f.size.optional(), ongoing: z.boolean().optional(), why: f.why.optional(), evidence: f.evidence.optional(), links: z.array(link).max(40).optional() }),
  z.strictObject({ op: z.literal("finish"), id }),
  z.strictObject({ op: z.literal("drop-item"), id }),
  z.strictObject({ op: z.literal("weigh"), id, detail: id, weight: z.enum(WEIGHTS) }),
  z.strictObject({ op: z.literal("detail"), section: f.section, text: f.text, id: id.optional(), source: f.source.optional(), answers: z.boolean().optional() }),
  z.strictObject({ op: z.literal("forget"), id }),
  z.strictObject({ op: z.literal("section"), name: f.section, gap: gap.nullable().optional() }),
  z.strictObject({ op: z.literal("drop-section"), name: f.section }),
  z.strictObject({ op: z.literal("undo"), id }),
]);
const request = z.strictObject({ who: z.enum(["you", "agent"]), change: op });

// The file can be edited by hand, so it is checked as strictly as anything else.
const item = z.strictObject({ id, name: z.string(), area: f.area, place: f.place, size: f.size.optional(), ongoing: z.boolean(), why: z.string(), evidence: z.string(), links: z.array(z.strictObject({ detail: id, weight: z.enum(WEIGHTS), changed: z.string(), yours: z.boolean().optional() })) });
const detail = z.strictObject({ id, text: z.string(), source: z.string() });
const oldGap = z.strictObject({ question: z.string(), answers: z.array(z.string()) });
const section = z.strictObject({ name: z.string(), wheel: z.number().int().min(0).max(WHEELS - 1), details: z.array(detail), gap: oldGap.optional() });
const at = z.iso.datetime();
const file = z.strictObject({
  version: z.literal(1), made: z.number().int().min(0), items: z.array(item), sections: z.array(section),
  done: z.array(z.strictObject({ id, name: z.string(), area: f.area, at })),
  log: z.array(z.strictObject({
    id, at, who: z.enum(["you", "agent"]), text: z.string(),
    target: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("item"), id, before: item.optional() }),
      z.strictObject({ kind: z.literal("detail"), id, section: z.string(), index: z.number(), before: detail.optional(), gap: oldGap.optional() }),
      z.strictObject({ kind: z.literal("section"), id, index: z.number(), before: section.optional() }),
    ]),
  })),
});

const explain = (e: z.ZodError) => { const i = e.issues[0]!; return `${i.path.join(".") || "It"}: ${i.message}.`; };

export interface BrainStore {
  view(): BrainView;
  /** Make a change sent as JSON. Throws a BrainError, written for people, if it isn't allowed. */
  change(input: unknown): { view: BrainView; id: string };
  /** Swap in made-up data to look around, without touching what's saved. */
  example(on: boolean): BrainView;
}

/**
 * The brain, in one JSON file on this computer. It is read afresh each time, so it can be edited by
 * hand. If it can't be understood this throws, so a typo never leads to it being overwritten.
 */
export function createBrain(path: string, clock: () => Date = () => new Date()): BrainStore {
  let pretend: Brain | undefined;

  function read(): Brain {
    let text: string;
    try { text = readFileSync(path, "utf8"); } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return freshBrain();
      throw new Error(`Can't read ${path}.`);
    }
    let json: unknown;
    try { json = JSON.parse(text); } catch { throw new Error(`${path} is not valid JSON.`); }
    const parsed = file.safeParse(json);
    if (!parsed.success) throw new Error(`${path} has a mistake in it. ${explain(parsed.error)}`);
    return parsed.data as Brain;
  }
  function write(b: Brain): void {
    mkdirSync(dirname(path), { recursive: true });
    // Replaced in one go, so a crash can't leave half a file. Only this user may read it.
    writeFileSync(`${path}.tmp`, JSON.stringify(b, null, 1), { mode: 0o600 });
    renameSync(`${path}.tmp`, path);
  }

  return {
    view: () => (pretend ? viewOf(pretend, true) : viewOf(read())),
    change(input) {
      const parsed = request.safeParse(input);
      if (!parsed.success) throw new BrainError(explain(parsed.error));
      const { who, change: wanted } = parsed.data as { who: Who; change: Op };
      // An agent is always talking about the real thing, so the example steps aside.
      if (who === "agent") pretend = undefined;
      const { brain, id: touched } = change(pretend ?? read(), wanted, who, clock());
      if (pretend) pretend = brain; else write(brain);
      return { view: viewOf(brain, !!pretend), id: touched };
    },
    example(on) {
      pretend = on ? exampleBrain() : undefined;
      return this.view();
    },
  };
}
