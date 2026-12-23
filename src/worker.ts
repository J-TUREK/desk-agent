import type { Animation, Drawing } from "./animation.ts";
import type { Cog } from "./cog.ts";
import { QUIET_SECONDS } from "./command.ts";
import type { Performer } from "./performer.ts";

const WOOD = "#b98352", DARK = "#93502f", CREAM = "#f4ead2";
const frameRow = (inside: string) => `w${inside.repeat(14).slice(0, 14)}w`;
/** A piece of scenery at three stages: bare frame, half painted, done. Stands beside Cog. */
const flat = (paint: string[]): Drawing => ({
  grip: [8, 21],
  colours: { w: WOOD, d: DARK, c: CREAM, s: "#8fd0f0", g: "#7bbf5a", y: "#ffd166" },
  rows: ["wwwwwwwwwwwwwwww", ...paint, "wwwwwwwwwwwwwwww", "..dd........dd..", "..dd........dd..", ".dd..........dd."],
});
const blank = Array<string>(17).fill(frameRow("c"));
const sky = Array<string>(8).fill(frameRow("s"));
const FLATS = [
  flat(blank),
  flat([...sky, ...blank.slice(8)]),
  flat([frameRow("s"), "wsssssssssyyyssw", "wsssssssssyyyssw", "wsssssssssyyyssw", ...sky.slice(4), "wssssggssssssssw", "wsssggggsssggssw", "wssggggggsggggsw", ...Array<string>(6).fill(frameRow("g"))]),
];
const BRUSH: Drawing = { grip: [1, 9], colours: { b: "#ff7b6b", s: "#b9c4d6", h: WOOD }, rows: ["bbb", "bbb", "bbb", "sss", ".h.", ".h.", ".h.", ".h.", ".h.", ".h.", ".h."] };

/** Silent on purpose: these may loop for minutes. Seen from behind, with the work on Cog's far side. */
export const ROUTINES: readonly Animation[] = [
  { name: "plan", frames: [
    { at: 0, holdLeft: "blueprint", left: [7, -10], right: [4, 4], look: [-1, 0], lean: -2 }, { at: 1.2, left: [8, -12], lean: -4, right: [2, -12] },
    { at: 1.8, right: [4, -13] }, { at: 2.2, right: [2, -11] }, { at: 2.6, right: [4, -13] }, { at: 3.4, lean: 0, left: [7, -10], right: [4, 4] },
  ] },
  { name: "hammer", repeat: 6, frames: [
    { at: 0, holdRight: "hammer", right: [6, -12], tiltRight: -25, left: [6, 2], crouch: 0, lean: -2 },
    { at: 0.3, right: [9, -2], tiltRight: 55, crouch: 2, lean: 3, emote: "spark" }, { at: 0.75, right: [6, -12], tiltRight: -25, crouch: 0, lean: -2 },
  ] },
  { name: "paint", repeat: 3, props: { brush: BRUSH }, frames: [
    { at: 0, holdRight: "brush", right: [9, -11], tiltRight: 40, left: [4, 6], lean: 1, crouch: -1 }, { at: 0.6, right: [10, 2], tiltRight: 80, lean: 4, crouch: 3 },
    { at: 1.2, right: [9, -11], tiltRight: 40, lean: 1, crouch: -1 },
  ] },
  { name: "wrench", repeat: 3, frames: [
    { at: 0, holdLeft: "wrench", left: [9, -3], tiltLeft: 20, right: [6, 3], lean: 0 }, { at: 0.5, left: [9, 3], tiltLeft: 100, lean: -4, crouch: 2 },
    { at: 1, left: [9, -3], tiltLeft: 20, lean: 0, crouch: 0 },
  ] },
  { name: "step-back", frames: [
    { at: 0, left: [-2, 3], right: [2, -8], lean: 0, crouch: 0 }, { at: 0.8, lean: -4, right: [0, -10] }, { at: 1.8, lean: 4 }, { at: 2.6, lean: 0, emote: "question" }, { at: 3, right: [2, -8] },
  ] },
];

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/**
 * Keeps Cog visibly busy while an agent gets on with a longer job. Runs entirely in the
 * window, so the agent only has to say when the job starts and when it ends.
 */
export class Worker {
  task?: string;
  private elapsed = 0;
  /** Seconds since an agent last said anything. */
  private quiet = 0;
  private routine = 0;
  private nextNote = 25;
  constructor(private cog: Cog, private performer: Performer) {}

  /** Start or rename the job, or end it with false. `already` is how long it has been going. */
  set(task: string | false, already = 0): void {
    this.quiet = 0;
    if (task === false) return this.stop();
    if (this.task === undefined) {
      this.elapsed = already;
      this.nextNote = already < 25 ? 25 : already + 60;
      this.routine = 0;
    }
    this.task = task;
    this.cog.setWorking(true);
  }

  /** An agent is still there. */
  heard(): void { this.quiet = 0; }

  /** For the page: what Cog is doing, and for how long. */
  get label(): string { return this.task === undefined ? "" : `${this.task} · ${clock(this.elapsed)}`; }

  update(dt: number): void {
    if (this.task === undefined) return;
    this.elapsed += dt;
    this.quiet += dt;
    if (this.quiet > QUIET_SECONDS) {
      this.stop();
      this.performer.add({ do: "peek", say: "I haven't heard anything for a while, so I'll stop here." });
      return;
    }
    // Anything the agent asks for comes first: Cog turns round for it, then goes back to work.
    if (this.performer.busy) { this.cog.facingAway = false; return; }
    if (this.elapsed >= this.nextNote) {
      const minutes = Math.floor(this.elapsed / 60);
      this.nextNote = this.elapsed + (minutes ? 120 : 45);
      this.performer.add({ do: "wave", say: minutes ? `${minutes} minute${minutes > 1 ? "s" : ""} in, and still going.` : "This one's taking a little while." });
      return;
    }
    this.cog.facingAway = true;
    if (this.cog.currentAction) return;
    const { frames, props, ...rest } = ROUTINES[this.routine % ROUTINES.length]!;
    const stage = FLATS[Math.floor(this.routine / 2) % FLATS.length]!;
    this.routine += 1;
    const [first, ...others] = frames;
    this.cog.animate({ ...rest, name: ROUTINE + rest.name, props: { ...props, flat: stage }, frames: [{ ...first!, item: "flat", itemAt: [30, 0] }, ...others] });
  }

  private stop(): void {
    this.task = undefined;
    this.cog.setWorking(false);
  }
}
/** No taught movement can contain a colon, so these are never mistaken for one. */
export const ROUTINE = "work:";
