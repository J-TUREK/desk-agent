import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBrain } from "../server/brain";
import { change, findDetail, focusOf, freshBrain, influences, touched, viewOf, type Brain, type Op, type Who } from "../src/brain";
import { exampleBrain } from "../src/example";

const NOW = new Date("2026-12-23T10:00:00Z");
const after = (b: Brain, op: Op, who: Who = "you", now = NOW) => change(b, op, who, now).brain;
const TASK: Op = { op: "item", name: "Fix login", area: "Issues", place: "Now", size: "M", why: "Crews can't sign in.", evidence: "You wrote it in Teams." };

describe("connections", () => {
  it("counts every section, even several on the same wheel, strongest first", () => {
    const b = exampleBrain();
    const found = influences(b, b.items.find((x) => x.id === "priya")!);
    expect(found.map((i) => [i.section, i.link.weight])).toEqual([["People I work with", "decisive"], ["My role", "decisive"], ["Meetings", "helped"], ["Who I am", "helped"]]);
    expect(b.sections.filter((s) => ["My role", "Meetings", "Who I am"].includes(s.name)).map((s) => s.wheel)).toEqual([0, 0, 0]);
  });
  it("shows the other way round what a section touches", () => {
    expect(touched(exampleBrain(), "Goals").map((t) => [t.item.id, t.weight])).toEqual([["engine", "decisive"], ["leith", "decisive"], ["offline", "helped"]]);
  });
  it("lets the user overrule a weight, and an agent can't put it back", () => {
    let b = after(exampleBrain(), { op: "weigh", id: "priya", detail: "planning", weight: "none" });
    b = after(b, { op: "item", id: "priya", links: [{ detail: "planning", weight: "decisive", changed: "When" }, { detail: "away", weight: "decisive", changed: "When" }] }, "agent");
    expect(influences(b, b.items.find((x) => x.id === "priya")!).map((i) => i.detail.id)).toEqual(["away"]);
    expect(() => after(b, { op: "weigh", id: "priya", detail: "away", weight: "none" }, "agent")).toThrow(/Only the user/);
  });
  it("won't link to a detail that isn't there", () => {
    expect(() => after(exampleBrain(), { op: "item", id: "engine", links: [{ detail: "nope", weight: "helped", changed: "x" }] }, "agent")).toThrow(/no detail "nope"/);
  });
  it("a removed detail stops counting, and comes back with undo", () => {
    let b = after(exampleBrain(), { op: "forget", id: "away" });
    expect(influences(b, b.items.find((x) => x.id === "priya")!)[0]!.section).toBe("My role");
    b = after(b, { op: "undo", id: b.log[0]!.id });
    expect(influences(b, b.items.find((x) => x.id === "priya")!)[0]!.detail.id).toBe("away");
    expect(b.sections).toEqual(exampleBrain().sections);
  });
});

describe("items", () => {
  it("only ever touches the item it names", () => {
    const before = exampleBrain();
    const b = after(before, TASK, "agent");
    expect(b.items.slice(0, -1)).toEqual(before.items);
  });
  it("needs evidence before an agent may move something, but not before the user does", () => {
    const b = exampleBrain();
    expect(() => after(b, { op: "item", id: "search", place: "Now" }, "agent")).toThrow(/evidence/);
    expect(after(b, { op: "item", id: "search", place: "Now" }).items.find((x) => x.id === "search")!.evidence).toBe("You put it there.");
    const moved = after(b, { op: "item", id: "search", place: "Now", evidence: "Tom says it is urgent now." }, "agent");
    expect(moved.items.find((x) => x.id === "search")!.place).toBe("Now");
  });
  it("turns an open item into a task when it gets a size", () => {
    const b = after(exampleBrain(), { op: "item", id: "refund", size: "M", place: "Next", evidence: "Tom asked you to own it." }, "agent");
    expect(b.items.find((x) => x.id === "refund")).toMatchObject({ area: "Issues", size: "M", place: "Next" });
    expect(() => after(b, { op: "item", id: "move", area: "Open items", size: "S" })).toThrow(/no size/);
  });
  it("adds what the user types as an open item", () => {
    expect(after(freshBrain(), { op: "item", name: "Call the dentist" }).items[0]).toMatchObject({ area: "Open items", place: "Later", evidence: "You added it here." });
  });
  it("refuses a second item by the same name", () => {
    const b = after(freshBrain(), TASK, "agent");
    expect(() => after(b, { ...TASK, name: "fix LOGIN" }, "agent")).toThrow(/already there/);
  });
  it("remembers what was finished, and can take it back", () => {
    let b = after(exampleBrain(), { op: "finish", id: "watch" });
    expect(b.done[0]).toMatchObject({ name: "Watching the release" });
    b = after(b, { op: "undo", id: b.log[0]!.id });
    expect(b.done).toEqual([]);
    expect(b.items.some((x) => x.id === "watch")).toBe(true);
  });
  it("undoes a move together with later changes to the same item, and nothing else", () => {
    let b = after(exampleBrain(), { op: "item", id: "search", place: "Next" });
    b = after(b, { op: "item", id: "rota", place: "Now" });
    b = after(b, { op: "item", id: "search", place: "Now" });
    b = after(b, { op: "undo", id: b.log[2]!.id });
    expect(b.items.find((x) => x.id === "search")).toEqual(exampleBrain().items.find((x) => x.id === "search"));
    expect(b.items.find((x) => x.id === "rota")!.place).toBe("Now");
    expect(b.log.map((c) => c.text)).toEqual(["January rota moved to Now"]);
  });
  it("knows what has the user's focus", () => {
    expect(focusOf(exampleBrain().items)).toBe("Deep work");
    expect(focusOf([])).toBeUndefined();
  });
});

describe("the outer ring", () => {
  it("makes a section when a detail needs one, on the emptiest wheel", () => {
    const b = after(exampleBrain(), { op: "detail", section: "Travel", text: "Oban on 12 January" }, "agent");
    expect(b.sections.at(-1)).toMatchObject({ name: "Travel", wheel: 1, details: [{ text: "Oban on 12 January", source: "You told Claude" }] });
  });
  it("closes a question once it's answered, and undo asks it again", () => {
    let b = after(freshBrain(), { op: "detail", section: "goals", text: "Ship it", answers: true });
    expect(b.sections[2]).toMatchObject({ name: "Goals", details: [{ text: "Ship it" }] });
    expect(b.sections[2]!.gap).toBeUndefined();
    b = after(b, { op: "undo", id: b.log[0]!.id });
    expect(b.sections).toEqual(freshBrain().sections);
  });
  it("puts a removed section back where it was, with its details", () => {
    let b = after(exampleBrain(), { op: "drop-section", name: "Goals" });
    expect(touched(b, "Goals")).toEqual([]);
    b = after(b, { op: "undo", id: b.log[0]!.id });
    expect(b.sections).toEqual(exampleBrain().sections);
  });
  it("corrects a detail in place, so its connections stay", () => {
    const b = after(exampleBrain(), { op: "detail", section: "", id: "ship", text: "Ship it by 6 February" });
    expect(findDetail(b, "ship")!.detail).toMatchObject({ text: "Ship it by 6 February", source: "You corrected it" });
    expect(influences(b, b.items[0]!)[0]!.detail.text).toBe("Ship it by 6 February");
  });
  it("lets go of old changes, and never shows what they held", () => {
    let b = after(exampleBrain(), { op: "forget", id: "tennis" });
    expect(JSON.stringify(viewOf(b))).not.toContain("Tennis");
    b = after(b, { op: "finish", id: "watch" }, "you", new Date("2027-01-20T10:00:00Z"));
    expect(JSON.stringify(b)).not.toContain("Tennis");
  });
});

describe("the file", () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "brain-")); });
  afterEach(() => rmSync(dir, { recursive: true }));
  const path = () => join(dir, "local", "brain.json");

  it("saves changes for next time, readable only by this user", () => {
    createBrain(path()).change({ who: "agent", change: TASK });
    expect(createBrain(path()).view().items[0]!.name).toBe("Fix login");
    if (process.platform !== "win32") expect(statSync(path()).mode & 0o777).toBe(0o600);
  });
  it("won't overwrite a file with a mistake in it", () => {
    createBrain(path()).change({ who: "you", change: TASK });
    for (const bad of ["{oops", '{"version":1}']) {
      writeFileSync(path(), bad);
      expect(() => createBrain(path()).change({ who: "you", change: { op: "item", name: "Next" } })).toThrow(path());
      expect(readFileSync(path(), "utf8")).toBe(bad);
    }
  });
  it("reads back everything it writes", () => {
    const b = createBrain(path());
    b.change({ who: "agent", change: TASK });
    const { id } = b.change({ who: "agent", change: { op: "detail", section: "Travel", text: "Oban" } });
    b.change({ who: "agent", change: { op: "item", id: "i1", links: [{ detail: id, weight: "helped", changed: "Where" }] } });
    b.change({ who: "you", change: { op: "weigh", id: "i1", detail: id, weight: "decisive" } });
    b.change({ who: "you", change: { op: "forget", id } });
    b.change({ who: "you", change: { op: "drop-section", name: "Goals" } });
    b.change({ who: "you", change: { op: "finish", id: "i1" } });
    expect(createBrain(path()).view().log).toHaveLength(8);
  });
  it.each([[{}], [{ who: "boss", change: TASK }], [{ who: "you", change: { op: "wipe" } }], [{ who: "you", change: { ...TASK, html: "<b>" } }], [{ who: "you", change: { ...TASK, name: " \n " } }], [{ who: "agent", change: { ...TASK, name: "x".repeat(49) } }]])("rejects %j", (bad) => {
    expect(() => createBrain(path()).change(bad)).toThrow();
  });
  it("flattens line breaks", () => {
    expect(createBrain(path()).change({ who: "you", change: { op: "item", name: " a\n\u0007b " } }).view.items[0]!.name).toBe("a b");
  });
  it("keeps the example apart from the real thing, and drops it when an agent writes", () => {
    const b = createBrain(path());
    expect(b.example(true).items.length).toBeGreaterThan(5);
    b.change({ who: "you", change: { op: "finish", id: "watch" } });
    expect(b.view().example).toBe(true);
    expect(b.change({ who: "agent", change: TASK }).view).toMatchObject({ example: false, items: [{ name: "Fix login" }] });
  });
});
