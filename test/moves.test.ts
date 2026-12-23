import { describe, expect, it } from "vitest";
import { createLibraries } from "../server/library";
import { bind, parseAnimation } from "../src/animation";
import { parseCommand, parseMove, type Learned, type Move } from "../src/command";
import { MOVES } from "../src/moves";

const learned = (moves: Move[] = []): Learned => ({ moves: new Map(moves.map((m) => [m.name, m])) });

describe("shared moves", () => {
  it("are all valid animations", () => {
    for (const m of MOVES.values()) expect(parseAnimation({ ...m, name: "copy" }), m.name).toMatchObject({ ok: true });
  });
  it("come with a starting set that is all valid", () => {
    const { moves, props } = createLibraries("data");
    for (const name of moves.given().keys()) expect(parseCommand({ do: name }, { moves: moves.given(), props: props.given() }), name).toMatchObject({ ok: true });
  });
  it("mirror for something on the left", () => {
    const right = bind(MOVES.get("point")!, { x: 40, y: -20 }).frames[1]!;
    const left = bind(MOVES.get("point")!, { x: -40, y: -20 }).frames[1]!;
    expect(left.left).toEqual(right.right);
    expect(left.lean).toBe(-right.lean!);
    expect(left.right).toBeUndefined();
  });
  it("use the prop they are given", () => {
    expect(bind(MOVES.get("give")!, undefined, "mug").frames[0]!.holdRight).toBe("mug");
  });
  it("can be chained into a new one, passing on target and prop", () => {
    const r = parseMove({ name: "suit-up", steps: [{ do: "equip", with: "gauntlet" }, { do: "zap" }] });
    if (!r.ok) throw new Error(r.error);
    const c = parseCommand({ do: "suit-up", at: [40, -20], say: "Ready." }, learned([r.move]));
    expect(c).toMatchObject({ ok: true, command: { say: "Ready.", with: "gauntlet", animate: { name: "equip" }, then: [{ at: [40, -20], animate: { name: "zap" } }] } });
    expect(c.ok && c.command.then![0]!.say).toBeUndefined();
  });
  it("cannot go round in circles", () => {
    const loop = { name: "loop", steps: [{ do: "loop" }] };
    expect(parseCommand({ do: "loop" }, learned([loop]))).toMatchObject({ ok: false });
  });
});
