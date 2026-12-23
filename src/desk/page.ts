import "@fontsource/hanken-grotesk/latin-400.css";
import "@fontsource/hanken-grotesk/latin-500.css";
import "./brain.css";
import { AREAS, findDetail, focusOf, influences, PLACES, SIZES, touched, type Area, type BrainView, type Item, type LogView, type Op, type Section, type Weight } from "../brain.ts";
import { desk, type Point } from "./bridge.ts";
import { Dial, type Pick } from "./dial.ts";
import { clamp, mix, TINTS } from "./look.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("dial"), room = $("room"), head = $("head"), note = $("note"), keys = $("keys"), who = $("who"), add = $<HTMLFormElement>("add");

// ---- what is on show ----
let brain: BrainView | undefined;
let chosen: Pick | undefined, opened: Area | undefined, editing = "", trouble = "";
let dial: Dial | undefined;

const exists = (p: Pick | undefined, b: BrainView) => !!p && (p.kind === "area" || (p.kind === "item" ? b.items.some((x) => x.id === p.id) : b.sections.some((s) => s.name === p.id)));
const firstOf = (b: BrainView): Pick | undefined => { const x = PLACES.flatMap((p) => b.items.filter((i) => i.place === p))[0]; return x && { kind: "item", id: x.id }; };

function choose(p: Pick | undefined): void {
  if (!p || !brain) return;
  editing = "";
  if (p.kind === "area") {
    // Choosing an open area again closes it.
    const again = opened === p.id && chosen?.kind === "area";
    opened = again ? undefined : p.id;
    chosen = again ? firstOf(brain) : p;
  } else if (p.kind === "section") chosen = chosen?.kind === "section" && chosen.id === p.id ? firstOf(brain) : p;
  else {
    if (brain.items.find((x) => x.id === p.id)?.area !== opened) opened = undefined;
    chosen = p;
  }
  render();
}

function receive(b: BrainView): void {
  const swapped = !!brain && brain.example !== b.example;
  brain = b;
  if (swapped || !exists(chosen, b)) { chosen = firstOf(b); opened = undefined; }
  trouble = "";
  render();
}

async function post(path: string, body: object): Promise<{ error?: string; id?: string; view?: BrainView }> {
  try {
    const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return (await r.json()) as { error?: string };
  } catch { return { error: "Cog's server isn't answering. Nothing was changed." }; }
}
/** Make a change, then look at `next`, or stay where we are. */
async function act(change: Op, next?: (id: string) => Pick | undefined): Promise<void> {
  const r = await post("/api/brain", { who: "you", change });
  if (r.error || !r.view) { trouble = r.error ?? "That didn't work. Nothing was changed."; render(); return; }
  editing = "";
  receive(r.view);
  const to = next?.(r.id!);
  if (to && exists(to, r.view)) { chosen = undefined; choose(to); }
}

// ---- small pieces of page ----
type Kid = Node | string | false | undefined;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Omit<HTMLElementTagNameMap[K], "style" | "dataset">> & { attrs?: Record<string, string> }, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const { attrs = {}, ...rest } = props, el = Object.assign(document.createElement(tag), rest);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  // Text always goes in as text, whoever wrote it.
  el.append(...kids.filter((k): k is Node | string => k !== false && k !== undefined));
  return el;
}
const button = (name: string, onclick: () => void, className = "link", attrs: Record<string, string> = {}) => h("button", { type: "button", onclick, className, attrs: { "data-k": `${name}`, ...attrs } }, name);
const group = (label: string, options: readonly string[], on: string | undefined, pick: (o: string) => void) =>
  h("div", { className: "row", attrs: { role: "group", "aria-label": label } }, h("span", {}, label), ...options.map((o) => button(o, () => { if (o !== on) pick(o); }, "", { "aria-pressed": String(o === on), "data-k": `${label}:${o}` })));
const field = (k: string, label: string, name: string, placeholder: string, value: string, save: (v: string) => void) => {
  const input = h("input", { value, placeholder, maxLength: 160, autocomplete: "off", attrs: { "aria-label": label, "data-k": k } });
  return h("form", { className: "field", onsubmit: (e: SubmitEvent) => { e.preventDefault(); const v = input.value.trim(); input.value = ""; if (v) save(v); } }, input, h("button", {}, name));
};
/** Pointing at a row shows where it is on the dial. */
const pick = (p: Pick, name: string, side: string) => h("button", {
  type: "button", className: "pick", onclick: () => choose(p), onmouseenter: () => look(p), onmouseleave: () => look(undefined), onfocus: () => look(p), onblur: () => look(undefined), attrs: { "data-k": `${p.kind}:${p.id}` },
}, h("span", { className: "name" }, name), h("span", {}, side));
function look(p: Pick | undefined): void { if (dial) { dial.focus = p; dial.stir(); } }
const tone = (el: HTMLElement, colour: string) => { el.style.color = colour; return el; };

// ---- the panels ----
const WEIGHT: Record<Weight, string> = { decisive: "Decisive", helped: "Helped", none: "Didn't matter" };
const SIZE = { S: "small", M: "medium", L: "large", XL: "extra large" };

function aboutItem(b: BrainView, x: Item): Kid[] {
  const set = (change: Partial<Omit<Extract<Op, { op: "item" }>, "op" | "id">>) => void act({ op: "item", id: x.id, ...change });
  const last = b.log.find((c) => c.on.kind === "item" && c.on.id === x.id), ties = influences(b, x), open = x.area === "Open items", many = b.items.filter((i) => i.area === x.area).length;
  return [
    h("h2", {}, x.name),
    tone(h("p", { className: "kind" }, open ? "Open item, not a task yet" : `${x.area}, ${SIZE[x.size ?? "S"]}${x.ongoing ? ", ongoing" : ""}`), TINTS[x.area]),
    !!x.why && h("p", {}, x.why),
    h("p", { className: "because" }, h("span", {}, open ? "Open because" : `In ${x.place} because`), x.evidence),
    last && last.who === "agent" && button("Undo this change", () => void act({ op: "undo", id: last.id }), "link", { title: last.text }),
    h("div", { attrs: { style: "margin-top:10px" } },
      // Placing an open item is how you say it's yours to do.
      group("Place", PLACES, open ? undefined : x.place, (p) => set({ place: p as Item["place"], ...(open && { size: "S" }) })),
      !open && group("Size", SIZES, x.size, (s) => set({ size: s as Item["size"] })),
      group("Kind", ["Deep work", "Issues", "Questions"], open ? undefined : x.area, (a) => set({ area: a as Area }))),
    h("div", { className: "actions" },
      button("Done", () => void act({ op: "finish", id: x.id }), "solid"),
      !open && button(x.ongoing ? "Not ongoing" : "Ongoing", () => set({ ongoing: !x.ongoing })),
      button("Remove", () => void act({ op: "drop-item", id: x.id }), "link soft")),
    h("div", { className: "label" }, ties.length ? "Connected to" : "No direct connections yet"),
    ...ties.map(({ section, detail, link }) => {
      const select = h("select", { onchange: () => void act({ op: "weigh", id: x.id, detail: detail.id, weight: select.value as Weight }), attrs: { "aria-label": `How much "${detail.text}" matters here`, "data-k": `weigh:${detail.id}` } },
        ...(Object.keys(WEIGHT) as Weight[]).map((w) => h("option", { value: w, selected: w === link.weight }, WEIGHT[w])));
      return h("div", { className: "tie", attrs: { "data-weight": link.weight } },
        h("div", {}, section, select),
        button(detail.text, () => choose({ kind: "section", id: section }), "link", { "data-k": `tie:${detail.id}` }),
        h("small", {}, link.changed, link.yours ? " · weighed by you" : ""));
    }),
    ties.length > 0 && h("p", { className: "soft", attrs: { style: "font-size:14px;margin-top:12px" } }, "Everything else on the ring was considered."),
    button(`All ${many} in ${x.area}`, () => { chosen = undefined; opened = undefined; choose({ kind: "area", id: x.area }); }, "link soft"),
  ];
}

function aboutArea(b: BrainView, area: Area): Kid[] {
  const mine = b.items.filter((x) => x.area === area), counts = PLACES.map((p) => [mine.filter((x) => x.place === p).length, p.toLowerCase()] as const).filter(([n]) => n);
  return [
    h("h2", {}, area),
    tone(h("p", { className: "kind" }, counts.map(([n, p]) => `${n} ${p}`).join(", ") || "Nothing here"), TINTS[area]),
    ...PLACES.flatMap((p): Kid[] => {
      const here = mine.filter((x) => x.place === p);
      return here.length ? [h("div", { className: "label" }, p), ...here.map((x) => pick({ kind: "item", id: x.id }, x.name, x.size ? `${x.size}${x.ongoing ? ", ongoing" : ""}` : ""))] : [];
    }),
    h("div", { className: "actions" }, button("Close section", () => choose({ kind: "area", id: area }))),
  ];
}

function aboutSection(b: BrainView, s: Section): Kid[] {
  const teach = (text: string, answers = false) => void act({ op: "detail", section: s.name, text, ...(answers && { answers }) });
  const hits = touched(b, s.name);
  return [
    h("h2", {}, s.name),
    !s.details.length && h("p", { className: "soft" }, "Nothing here yet."),
    ...s.details.map((d) => editing === d.id
      ? field(`fix:${d.id}`, "Correct this detail", "Save", "", d.text, (text) => (text === d.text ? (editing = "", render()) : void act({ op: "detail", section: s.name, id: d.id, text })))
      : h("div", { className: "detail" }, h("p", {}, d.text), h("div", {}, h("span", {}, d.source),
        button("Correct", () => { editing = d.id; render(); note.querySelector<HTMLInputElement>(`[data-k="fix:${d.id}"]`)?.select(); }, "link", { "aria-label": `Correct: ${d.text}`, "data-k": `correct:${d.id}` }),
        button("Remove", () => void act({ op: "forget", id: d.id }), "link", { "aria-label": `Remove: ${d.text}`, "data-k": `forget:${d.id}` })))),
    s.gap && h("div", { className: "gap" }, h("p", {}, s.gap.question), h("div", { className: "chips" }, ...s.gap.answers.map((a) => button(a, () => teach(a, true), "solid")))),
    field(`add:${s.name}`, s.gap ? s.gap.question : "Add a detail", s.gap ? "Answer" : "Add", s.gap ? "Your answer" : "Add a detail", "", (v) => teach(v, !!s.gap)),
    hits.length > 0 && h("div", { className: "label" }, "Changes something about"),
    ...hits.map(({ item, weight }) => pick({ kind: "item", id: item.id }, item.name, WEIGHT[weight])),
    h("div", { className: "actions" },
      button("Back", () => choose({ kind: "section", id: s.name })),
      s.gap && button("Skip question", () => void act({ op: "section", name: s.name, gap: null }), "link soft"),
      button("Remove section", () => void act({ op: "drop-section", name: s.name }), "link soft")),
  ];
}

const welcome = (): Kid[] => [
  h("h2", {}, "Nothing here yet"),
  h("p", {}, "Add something below, or connect Claude and tell it what you're working on. In Claude Code, run this once:"),
  h("code", {}, `claude mcp add --transport http --scope user cog ${location.origin}/mcp`),
  h("div", { className: "actions" }, button("Look at an example", () => void post("/api/example", { on: true }))),
];

const STAR = '<g fill="#c9ccc4" stroke="none"><circle cx="6" cy="6.5" r="1.1"/><circle cx="9.8" cy="7.6" r="1.3"/><circle cx="7.2" cy="10.4" r="1"/></g>';
const KEY: [string, string][] = [
  ["Task", `${STAR}<circle cx="8" cy="8" r="7" stroke-width="1.3"/>`],
  ["Ongoing", `${STAR}<circle cx="8" cy="8" r="7" stroke-width="1.7" stroke-dasharray="16.4 5.6"/>`],
  ["Open item", '<g fill="#c9ccc4" stroke="none"><circle cx="3" cy="6" r="1"/><circle cx="8.6" cy="3.4" r="1"/><circle cx="12.6" cy="8.6" r="1"/><circle cx="6.4" cy="11.6" r="1"/></g>'],
  ["Question for you", '<circle cx="8" cy="8" r="2.8" stroke-width="1.3"/>'],
];
function renderWho(): void {
  who.replaceChildren(
    ...KEY.map(([name, art]) => { const el = h("div", { className: "key" }); el.innerHTML = `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${art}</svg>`; el.append(name); return el; }),
    ...(desk ? [button("Close", () => desk!.toggle(), "link soft", { title: "Esc" })] : []));
}

const jump = (c: LogView): Pick | undefined => (c.on.kind === "item" ? { kind: "item", id: c.on.id } : { kind: "section", id: c.on.id });
function renderHead(b: BrainView): void {
  const now = b.items.filter((x) => x.place === "Now").length, focus = focusOf(b.items), gaps = b.sections.filter((s) => s.gap);
  head.replaceChildren(...([
    h("h1", {}, focus ? `${focus} ${focus === "Deep work" ? "has" : "have"} your focus` : "Nothing in Now"),
    h("p", { attrs: { style: "color:var(--mid);margin-bottom:4px" } }, now ? `${now} ${now === 1 ? "thing" : "things"} in Now` : b.items.length ? "Pick something and place it" : "Your day will show here"),
    b.example && h("p", { className: "trouble" }, "This is made-up example data. ", button("Leave the example", () => void post("/api/example", { on: false }))),
    gaps.length > 0 && button(gaps.length === 1 ? "Answer 1 question" : `Answer ${gaps.length} questions`, () => { const next = gaps.find((g) => !(chosen?.kind === "section" && chosen.id === g.name)); if (next) choose({ kind: "section", id: next.name }); }, "link", { "data-k": "gaps" }),
    b.log.length > 0 && h("div", { className: "moved" }, "What changed", ...b.log.slice(0, 3).map((c) => h("div", {},
      button(c.text, () => { const p = jump(c); if (exists(p, b)) { chosen = undefined; choose(p); } }, "", { "data-k": `log:${c.id}` }),
      button("Undo", () => void act({ op: "undo", id: c.id }, () => jump(c)), "link soft", { "aria-label": `Undo: ${c.text}`, "data-k": `undo:${c.id}` })))),
    !!trouble && h("p", { className: "trouble", attrs: { role: "alert" } }, trouble),
  ] as Kid[]).filter((k): k is Node => k instanceof Node));
}

/** Draw the panels afresh, keeping whatever was being typed or was in focus. */
let shown = "";
function render(): void {
  if (!brain) return;
  const b = brain, active = document.activeElement as HTMLElement | null, focused = active?.dataset.k;
  const typed = new Map([...note.querySelectorAll<HTMLInputElement>("input[data-k]")].filter((i) => i.value !== i.defaultValue || i === active).map((i) => [i.dataset.k!, [i.value, i.selectionStart, i.selectionEnd] as const]));
  const item = chosen?.kind === "item" ? b.items.find((x) => x.id === chosen!.id) : undefined, section = chosen?.kind === "section" ? b.sections.find((s) => s.name === chosen!.id) : undefined;
  const kids = item ? aboutItem(b, item) : section ? aboutSection(b, section) : chosen?.kind === "area" ? aboutArea(b, chosen.id) : welcome();
  const same = shown === JSON.stringify(chosen), scroll = note.scrollTop;
  shown = JSON.stringify(chosen);
  note.replaceChildren(...kids.filter((k): k is Node | string => k !== false && k !== undefined));
  note.scrollTop = same ? scroll : 0;
  renderHead(b);
  const all: Pick[] = [...b.items.map((x): Pick => ({ kind: "item", id: x.id })), ...AREAS.map((id): Pick => ({ kind: "area", id })), ...b.sections.map((s): Pick => ({ kind: "section", id: s.name }))];
  keys.replaceChildren(...all.map((p) => { const el = pick(p, p.kind === "item" ? b.items.find((x) => x.id === p.id)!.name : p.id, ""); el.dataset.k = `keys:${p.kind}:${p.id}`; return el; }));
  for (const i of note.querySelectorAll<HTMLInputElement>("input[data-k]")) { const t = typed.get(i.dataset.k!); if (t) i.value = t[0]; }
  if (focused && !document.activeElement?.isSameNode(active)) {
    const back = document.querySelector<HTMLElement>(`[data-k="${CSS.escape(focused)}"]`);
    back?.focus({ preventScroll: true });
    const t = typed.get(focused);
    if (t && back instanceof HTMLInputElement) back.setSelectionRange(t[1], t[2]);
  }
  const view = { brain: b, chosen, opened };
  if (dial) dial.show(view); else { dial = new Dial(canvas, view); dial.still = still.matches; }
}

add.addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>("new"), name = input.value.trim();
  if (!name) return;
  input.value = "";
  void act({ op: "item", name }, (id) => ({ kind: "item", id }));
});

// ---- the mouse on the dial ----
const at = (e: MouseEvent) => dial?.at(e.offsetX, e.offsetY);
canvas.addEventListener("pointermove", (e) => {
  if (!dial) return;
  const over = at(e);
  if (over?.id !== dial.hover?.id || over?.kind !== dial.hover?.kind) dial.stir();
  dial.hover = over;
  canvas.style.cursor = over ? "pointer" : "default";
});
canvas.addEventListener("pointerleave", () => { if (dial) { dial.hover = undefined; dial.stir(); } });
canvas.addEventListener("click", (e) => choose(at(e)));

// ---- news from the server ----
const events = new EventSource(`/api/events?id=${crypto.randomUUID()}`);
events.addEventListener("brain", (e) => receive(JSON.parse(e.data as string) as BrainView));
events.addEventListener("trouble", (e) => {
  head.replaceChildren(h("h1", {}, "The brain can't be read"), h("p", {}, JSON.parse(e.data as string) as string), h("p", { className: "soft" }, "Nothing has been overwritten. Fix the file, then open the brain again."));
});

// ---- opening out of the character, and folding back into him ----
const still = matchMedia("(prefers-reduced-motion: reduce)");
still.addEventListener("change", () => { if (dial) dial.still = still.matches; });
/** 0 folded away, 1 open. In a plain browser there's nothing to fold into. */
let open = desk ? 0 : 1, goal = open, from: Point = { x: 0, y: 0 };
desk?.onOpen((p) => { from = p; goal = 1; dial?.stir(); renderWho(); });
desk?.onClose((p) => { from = p; goal = 0; });
addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (editing) { editing = ""; render(); } else if (goal) desk?.toggle();
});

function unfold(dt: number): number {
  if (open !== goal) {
    open = still.matches ? goal : clamp(open + Math.sign(goal - open) * dt * (goal ? 1.25 : 1.9), 0, 1);
    if (open === 0) desk?.closed();
  }
  const e = open * open * (3 - 2 * open);
  room.style.clipPath = open === 1 ? "" : `circle(${mix(60, Math.hypot(innerWidth, innerHeight), e * e)}px at ${from.x}px ${from.y}px)`;
  room.style.opacity = String(open < 0.15 ? open / 0.15 : 1);
  return e;
}
let before = performance.now();
function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = (now - before) / 1000;
  // Once it has settled, only the slow turning is left, which needs no more than this.
  if (dial?.settled && open === goal && dt < 0.047) return;
  before = now;
  if (open === 0 && goal === 0) { room.style.opacity = "0"; return; }
  dial?.draw(Math.min(dt, 0.05), unfold(Math.min(dt, 0.05)));
}
renderWho();
requestAnimationFrame(frame);
if (import.meta.env.DEV || import.meta.env.MODE === "try") Object.assign(window, { page: { get dial() { return dial; }, get brain() { return brain; }, choose, findDetail } });
