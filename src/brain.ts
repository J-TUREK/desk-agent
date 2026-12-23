/**
 * What the brain holds, and the only ways it can change. No drawing, no files and no clock:
 * a change goes in, a new brain comes out, so every rule here can be tested on its own.
 *
 * The outer ring is background about the user: sections, each holding details. It never ranks.
 * Inside is the work: items in an area, placed in Now, Next or Later.
 */
export const AREAS = ["Deep work", "Issues", "Questions", "Open items"] as const;
export const PLACES = ["Now", "Next", "Later"] as const;
export const SIZES = ["S", "M", "L", "XL"] as const;
/** How much a detail changed about one item. "none" is only ever the user's own verdict. */
export const WEIGHTS = ["decisive", "helped", "none"] as const;
export const WHEELS = 3;

export type Area = (typeof AREAS)[number];
export type Place = (typeof PLACES)[number];
export type Size = (typeof SIZES)[number];
export type Weight = (typeof WEIGHTS)[number];
export type Who = "you" | "agent";

export interface Detail { id: string; text: string; source: string }
/** A detail worth asking for, with suggested answers if there are any. */
export interface Gap { question: string; answers: string[] }
export interface Section { name: string; wheel: number; details: Detail[]; gap?: Gap }
/** One detail that made a difference to one item, and what it changed. */
export interface Link { detail: string; weight: Weight; changed: string; yours?: boolean }
export interface Item {
  id: string; name: string; area: Area; place: Place;
  /** Open items have no size: they aren't tasks yet. */
  size?: Size;
  ongoing: boolean;
  /** What it is. */
  why: string;
  /** Why it sits where it does. */
  evidence: string;
  links: Link[];
}
export interface Done { id: string; name: string; area: Area; at: string }

type Target =
  | { kind: "item"; id: string; before?: Item }
  | { kind: "detail"; id: string; section: string; index: number; before?: Detail; gap?: Gap }
  | { kind: "section"; id: string; index: number; before?: Section };
export interface Change { id: string; at: string; who: Who; text: string; target: Target }
export interface Brain { version: 1; made: number; items: Item[]; sections: Section[]; done: Done[]; log: Change[] }

export type LinkInput = { detail: string; weight: "decisive" | "helped"; changed: string };
export type Op =
  | { op: "item"; id?: string; name?: string; area?: Area; place?: Place; size?: Size; ongoing?: boolean; why?: string; evidence?: string; links?: LinkInput[] }
  | { op: "finish"; id: string }
  | { op: "drop-item"; id: string }
  | { op: "weigh"; id: string; detail: string; weight: Weight }
  | { op: "detail"; section: string; text: string; id?: string; source?: string; answers?: boolean }
  | { op: "forget"; id: string }
  | { op: "section"; name: string; gap?: Gap | null }
  | { op: "drop-section"; name: string }
  | { op: "undo"; id: string };

export const LIMITS = { items: 300, sections: 30, details: 40, done: 60, log: 200, logDays: 14 };

/** Something the user or agent can fix. The message is written for people. */
export class BrainError extends Error {}
const fail = (message: string): never => { throw new BrainError(message); };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const findSection = (b: Brain, name: string) => b.sections.find((s) => same(s.name, name));
export const findDetail = (b: Pick<Brain, "sections">, id: string) => {
  for (const section of b.sections) {
    const detail = section.details.find((d) => d.id === id);
    if (detail) return { section, detail };
  }
  return undefined;
};

export interface Influence { section: string; detail: Detail; link: Link }
/** Every detail that changed something about this item, strongest first. There is no limit. */
export function influences(b: Pick<Brain, "sections">, item: Item): Influence[] {
  return item.links
    .flatMap((link) => {
      const found = link.weight === "none" ? undefined : findDetail(b, link.detail);
      return found ? [{ section: found.section.name, detail: found.detail, link }] : [];
    })
    .sort((p, q) => WEIGHTS.indexOf(p.link.weight) - WEIGHTS.indexOf(q.link.weight));
}
/** The other way round: what a section of the outer ring touches, and how strongly. */
export function touched(b: Pick<Brain, "sections" | "items">, section: string): { item: Item; weight: Weight }[] {
  return b.items
    .flatMap((item) => {
      const first = influences(b, item).find((i) => i.section === section);
      return first ? [{ item, weight: first.link.weight }] : [];
    })
    .sort((p, q) => WEIGHTS.indexOf(p.weight) - WEIGHTS.indexOf(q.weight) || PLACES.indexOf(p.item.place) - PLACES.indexOf(q.item.place));
}

/** A starting set of sections, none of them required. Each begins with one question. */
const START: [string, string][] = [
  ["Who I am", "How would you describe yourself in a sentence?"],
  ["My role", "What is your role, and what do you decide?"],
  ["Goals", "What are you aiming for at the moment?"],
  ["My company", "What does your company do?"],
  ["People I work with", "Who do you work with most?"],
  ["Where I work", "Which days are you in the office?"],
  ["Family", "Who should always be able to get through to you?"],
  ["Hobbies", "What do you do outside work?"],
  ["Regular routines", "When do you need quiet?"],
];
export const freshBrain = (): Brain => ({
  version: 1, made: 0, items: [], done: [], log: [],
  sections: START.map(([name, question], i) => ({ name, wheel: Math.floor(i / 3), details: [], gap: { question, answers: [] } })),
});

/**
 * Make one change. Only the thing named ever moves: nothing here re-ranks, resizes or pushes
 * out anything else, which is what keeps planned work safe from new arrivals.
 */
export function change(old: Brain, op: Op, who: Who, now: Date): { brain: Brain; id: string } {
  const b = structuredClone(old);
  const at = now.toISOString();
  const newId = (letter: string) => `${letter}${(b.made += 1)}`;
  const note = (text: string, target: Target) => {
    const oldest = now.getTime() - LIMITS.logDays * 86_400_000;
    // Undo needs what was there before, so removed details do stay here for a while, but not for ever.
    b.log = [{ id: newId("c"), at, who, text, target }, ...b.log].filter((c) => Date.parse(c.at) > oldest).slice(0, LIMITS.log);
  };
  const itemOf = (id: string) => b.items.find((x) => x.id === id) ?? fail(`There is no item "${id}".`);
  const replace = (item: Item) => { b.items = b.items.map((x) => (x.id === item.id ? item : x)); };
  const done = (id: string) => ({ brain: b, id });

  switch (op.op) {
    case "item": {
      const was = op.id === undefined ? undefined : itemOf(op.id);
      if (!was && !op.name) fail("A new item needs a name.");
      if (!was && b.items.length >= LIMITS.items) fail("The brain is full. Finish or remove something first.");
      const twin = !was && b.items.find((x) => same(x.name, op.name!));
      if (twin) fail(`"${twin.name}" is already there, as ${twin.id}. Change that one instead.`);
      if (!was && who === "agent" && (!op.why || !op.area || !op.place)) fail("A new item needs an area, a place, and a sentence on what it is.");

      const place = op.place ?? was?.place ?? "Later";
      // Giving an open item a size, or the user placing it, is what turns it into a task.
      const promoted = was?.area === "Open items" && op.area === undefined && op.size !== undefined;
      const area = op.area ?? (promoted ? "Issues" : was?.area ?? "Open items");
      const open = area === "Open items";
      if (open && op.size) fail("An open item has no size. Give it another area to make it a task.");
      const next: Item = {
        id: was?.id ?? newId("i"), name: op.name ?? was!.name, area, place, ongoing: open ? false : op.ongoing ?? was?.ongoing ?? false,
        why: op.why ?? was?.why ?? "", evidence: op.evidence ?? was?.evidence ?? "", links: was?.links ?? [],
      };
      if (!open) next.size = op.size ?? was?.size ?? "S";
      const moved = !was || was.place !== place || was.area !== area || was.size !== next.size || was.ongoing !== next.ongoing;
      if (moved && who === "agent" && !op.evidence) fail("Say what the evidence is: what the user said or wrote that shows this.");
      if (moved && who === "you" && !op.evidence && (!was || was.place !== place || was.area !== area)) next.evidence = was ? "You put it there." : "You added it here.";

      if (op.links) {
        for (const l of op.links) if (!findDetail(b, l.detail)) fail(`There is no detail "${l.detail}" on the outer ring. Add it first.`);
        // What the user said about a detail stands, however often an agent looks again.
        const yours = next.links.filter((l) => l.yours);
        const fresh = op.links.filter((l, i) => op.links!.findIndex((m) => m.detail === l.detail) === i);
        next.links = [...fresh.map((l): Link => { const y = yours.find((m) => m.detail === l.detail); return y ? { ...y, changed: l.changed } : { ...l }; }), ...yours.filter((y) => !fresh.some((l) => l.detail === y.detail))];
      }
      if (was) replace(next); else b.items.push(next);
      const text = !was ? `${next.name} joined ${place}`
        : was.place !== place ? `${next.name} moved to ${place}`
        : was.area !== area ? `${next.name} is now in ${area}`
        : `${next.name} was updated`;
      note(text, { kind: "item", id: next.id, ...(was && { before: was }) });
      return done(next.id);
    }
    case "finish": {
      const was = itemOf(op.id);
      b.items = b.items.filter((x) => x.id !== was.id);
      b.done = [{ id: was.id, name: was.name, area: was.area, at }, ...b.done].slice(0, LIMITS.done);
      note(`${was.name} is done`, { kind: "item", id: was.id, before: was });
      return done(was.id);
    }
    case "drop-item": {
      const was = itemOf(op.id);
      b.items = b.items.filter((x) => x.id !== was.id);
      note(`${was.name} was removed`, { kind: "item", id: was.id, before: was });
      return done(was.id);
    }
    case "weigh": {
      if (who !== "you") fail("Only the user can overrule a weight. Send the item's links instead.");
      const was = itemOf(op.id);
      if (!findDetail(b, op.detail)) fail(`There is no detail "${op.detail}".`);
      const link = was.links.find((l) => l.detail === op.detail) ?? { detail: op.detail, weight: op.weight, changed: "You connected it" };
      const next = { ...link, weight: op.weight, yours: true };
      replace({ ...was, links: was.links.some((l) => l.detail === op.detail) ? was.links.map((l) => (l.detail === op.detail ? next : l)) : [...was.links, next] });
      note(`You weighed a detail for ${was.name}`, { kind: "item", id: was.id, before: was });
      return done(was.id);
    }
    case "detail": {
      const source = op.source ?? (who === "you" ? (op.id ? "You corrected it" : "You added it here") : "You told Claude");
      if (op.id !== undefined) {
        const found = findDetail(b, op.id) ?? fail(`There is no detail "${op.id}".`);
        const { section, detail } = found;
        const index = section.details.indexOf(detail);
        section.details[index] = { ...detail, text: op.text, source };
        note(`${section.name} was corrected`, { kind: "detail", id: detail.id, section: section.name, index, before: detail });
        return done(detail.id);
      }
      let section = findSection(b, op.section);
      if (!section) {
        section = newSection(b, op.section);
        note(`${section.name} joined your ring`, { kind: "section", id: section.name, index: b.sections.length - 1 });
      }
      if (section.details.length >= LIMITS.details) fail(`${section.name} is full. Correct or remove a detail first.`);
      const twin = section.details.find((d) => same(d.text, op.text));
      if (twin) fail(`${section.name} already says that, as ${twin.id}.`);
      const detail: Detail = { id: newId("d"), text: op.text, source };
      const index = section.details.push(detail) - 1;
      const gap = op.answers ? section.gap : undefined;
      if (gap) delete section.gap;
      note(`${section.name} learned a detail`, { kind: "detail", id: detail.id, section: section.name, index, ...(gap && { gap }) });
      return done(detail.id);
    }
    case "forget": {
      const { section, detail } = findDetail(b, op.id) ?? fail(`There is no detail "${op.id}".`);
      const index = section.details.indexOf(detail);
      section.details.splice(index, 1);
      note(`${section.name} lost a detail`, { kind: "detail", id: detail.id, section: section.name, index, before: detail });
      return done(detail.id);
    }
    case "section": {
      const was = findSection(b, op.name);
      if (was) {
        if (op.gap === undefined) fail(`"${was.name}" is already on the ring.`);
        const before = structuredClone(was);
        if (op.gap) was.gap = op.gap; else delete was.gap;
        note(op.gap ? `${was.name} has a question` : `${was.name} has no question now`, { kind: "section", id: was.name, index: b.sections.indexOf(was), before });
        return done(was.name);
      }
      const made = newSection(b, op.name);
      if (op.gap) made.gap = op.gap;
      note(`${made.name} joined your ring`, { kind: "section", id: made.name, index: b.sections.length - 1 });
      return done(made.name);
    }
    case "drop-section": {
      const was = findSection(b, op.name) ?? fail(`There is no section "${op.name}".`);
      const index = b.sections.indexOf(was);
      b.sections.splice(index, 1);
      note(`${was.name} left your ring`, { kind: "section", id: was.name, index, before: was });
      return done(was.name);
    }
    case "undo": {
      const i = b.log.findIndex((c) => c.id === op.id);
      if (i < 0) fail("That change can't be undone any more.");
      const { target } = b.log[i]!;
      restore(b, target);
      // Going back to before this change also undoes whatever was done to the same thing since.
      b.log = b.log.filter((c, n) => n > i || c.target.kind !== target.kind || c.target.id !== target.id);
      return done(target.id);
    }
  }
}

function newSection(b: Brain, name: string): Section {
  if (b.sections.length >= LIMITS.sections) fail("The outer ring is full. Remove a section first.");
  // Join the emptiest wheel. The others stay where they are.
  const count = Array.from({ length: WHEELS }, (_, w) => b.sections.filter((s) => s.wheel === w).length);
  const section: Section = { name: name.trim(), wheel: count.indexOf(Math.min(...count)), details: [] };
  b.sections.push(section);
  return section;
}

function restore(b: Brain, t: Target): void {
  if (t.kind === "item") {
    b.done = b.done.filter((d) => d.id !== t.id);
    const i = b.items.findIndex((x) => x.id === t.id);
    if (!t.before) b.items = b.items.filter((x) => x.id !== t.id);
    else if (i < 0) b.items.push(t.before);
    else b.items[i] = t.before;
  } else if (t.kind === "detail") {
    const s = findSection(b, t.section) ?? fail(`${t.section} is no longer on the ring. Undo that first.`);
    s.details = s.details.filter((d) => d.id !== t.id);
    if (t.before) s.details.splice(t.index, 0, t.before);
    if (t.gap) s.gap = t.gap;
  } else {
    // Details added since are kept: undoing a question shouldn't lose what was learned.
    const now = findSection(b, t.id);
    b.sections = b.sections.filter((s) => s !== now);
    if (!t.before) return;
    const section = { ...t.before, details: now?.details ?? t.before.details };
    b.sections.splice(t.index, 0, section);
  }
}

/** What windows and agents may see: changes by name, without the old contents behind them. */
export type LogView = Omit<Change, "target"> & { on: { kind: Target["kind"]; id: string } };
export type BrainView = Omit<Brain, "log" | "made" | "version"> & { log: LogView[]; example: boolean };
export const viewOf = ({ items, sections, done, log }: Brain, example = false): BrainView => ({
  items, sections, done, example,
  log: log.map(({ target, ...c }) => ({ ...c, on: target.kind === "detail" ? { kind: "section", id: target.section } : { kind: target.kind, id: target.id } })),
});

/** The area with the most going on in Now, counting bigger tasks for more. */
export function focusOf(items: readonly Item[]): Area | undefined {
  const load = AREAS.map((a) => items.reduce((n, x) => n + (x.area === a && x.place === "Now" ? 1 + (x.size ? SIZES.indexOf(x.size) : 0) : 0), 0));
  const most = Math.max(...load);
  return most ? AREAS[load.indexOf(most)] : undefined;
}
