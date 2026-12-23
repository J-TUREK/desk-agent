import { describe, expect, it } from "vitest";
import { parseAnimation } from "../src/animation";
import { Cog } from "../src/cog";
import { parseCommand, QUIET_SECONDS } from "../src/command";
import { drawScene } from "../src/draw";
import { Performer } from "../src/performer";
import { Pixels } from "../src/pixels";
import { ROUTINES, Worker } from "../src/worker";

const setup = () => {
  const cog = new Cog(48, () => {}, () => 0.5);
  cog.setBounds(96);
  const p = new Performer(cog);
  const w = new Worker(cog, p);
  const run = (s: number) => { for (let t = 0; t < s; t += 1 / 30) { p.update(1 / 30); w.update(1 / 30); cog.update(1 / 30); } };
  return { cog, p, w, run };
};

describe("working", () => {
  it("has routines that pass the same checks as taught movements", () => {
    for (const r of ROUTINES) expect(parseAnimation(r), r.name).toMatchObject({ ok: true });
  });
  it.each([[""], [true], ["x".repeat(41)], [null]])("rejects %j as a job", (work) => expect(parseCommand({ work }).ok).toBe(false));

  it("turns its back, stays awake, and turns round again when done", () => {
    const { cog, w, run } = setup();
    w.set("Building");
    run(20);
    expect(cog.turn).toBe(1);
    expect(cog.mood).toBe("focused");
    expect(w.label).toBe("Building · 0:20");
    const px = new Pixels(96, 96);
    expect(() => drawScene(px, cog)).not.toThrow();
    run(100);
    expect(cog.asleep).toBe(false);
    w.set(false);
    run(1);
    expect(cog.turn).toBe(0);
    expect(cog.currentAction).toBeUndefined();
  });

  it("can't be disturbed by the mouse until the job is done", () => {
    const { cog, w, run } = setup();
    cog.grab();
    w.set("Building");
    expect(cog.held).toBe(false);
    run(2);
    cog.poke("face"); cog.sense(48, 0, 5000, "face"); cog.grab();
    expect(cog.mood).toBe("focused");
    expect(cog.held).toBe(false);
    expect(cog.currentAction).toMatch(/^work:/);
    w.set(false);
    cog.poke("body");
    expect(cog.mood).toBe("happy");
  });

  it("faces us to perform, then goes back to work", () => {
    const { cog, p, w, run } = setup();
    w.set("Building");
    run(3);
    p.add({ do: "wave", say: "Hi" });
    expect(cog.currentAction).toBe("wave");
    run(1);
    expect(cog.turn).toBe(0);
    run(8);
    expect(cog.turn).toBe(1);
  });

  it("says so when a job takes a while, and stops if it hears nothing more", () => {
    const { cog, p, w, run } = setup();
    w.set("Building");
    run(26);
    expect(p.bubble?.text).toContain("little while");
    run(QUIET_SECONDS - 24);
    expect(w.task).toBeUndefined();
    expect(cog.working).toBe(false);
    expect(p.bubble?.text).toContain("stop here");
  });
});
