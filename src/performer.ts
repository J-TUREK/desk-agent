import type { Cog } from "./cog";
import { bind } from "./animation";
import { ROUTINE } from "./worker";
import { moveSeconds, type Beat, type Command } from "./command";

/** Nobody can read a backlog, so only the newest few waiting commands are kept. */
const MAX_WAITING = 5;
const LETTERS_PER_SECOND = 45;
/** Shortest time between the beats of one command, in seconds. */
const MIN_BEAT = 1.2;

export interface Bubble { text: string; age: number; least: number; life: number }

/**
 * Plays commands on Cog. They run at once, unless a speech bubble is still being read,
 * in which case they wait their turn. A command with several beats plays them in order,
 * giving each time to be seen.
 */
export class Performer {
  bubble?: Bubble;
  private waiting: Command[] = [];
  /** Beats left in the command being played. */
  private beats: Beat[] = [];
  /** Seconds before the next beat may start. */
  private hold = 0;
  constructor(private cog: Cog) {}

  /** Something an agent asked for is still playing or being read. */
  get busy(): boolean {
    const move = this.cog.currentAction;
    return this.occupied || (move !== undefined && !move.startsWith(ROUTINE));
  }

  /** The same, but leaving out movements, which may be Cog's own fidgeting. */
  get occupied(): boolean { return !!this.bubble || this.hold > 0 || this.beats.length > 0 || this.waiting.length > 0; }

  add(command: Command): void {
    this.waiting.push(command);
    if (this.waiting.length > MAX_WAITING) this.waiting.shift();
    this.next();
  }

  update(dt: number): void {
    this.hold = Math.max(0, this.hold - dt);
    if (this.bubble) {
      this.bubble.age += dt;
      if (this.bubble.age >= this.bubble.life) this.bubble = undefined;
    }
    this.next();
  }

  /** The user has seen it. */
  dismiss(): void { this.bubble = undefined; }

  /** The part of the text typed out so far. */
  get spoken(): string {
    if (!this.bubble) return "";
    return [...this.bubble.text].slice(0, Math.ceil(this.bubble.age * LETTERS_PER_SECOND)).join("");
  }

  private next(): void {
    while (this.hold === 0 && (!this.bubble || this.bubble.age >= this.bubble.least)) {
      if (!this.beats.length) {
        const c = this.waiting.shift();
        if (!c) return;
        const { then = [], ...first } = c;
        this.beats = [first, ...then];
      }
      this.play(this.beats.shift()!);
    }
  }

  private play(b: Beat): void {
    const moving = moveSeconds(b);
    if (this.cog.currentAction?.startsWith(ROUTINE)) this.cog.rest();
    let seconds = Math.max(5, moving);
    this.bubble = undefined;
    if (b.say) {
      const letters = [...b.say].length;
      const least = 1.2 + letters * 0.045;
      this.bubble = { text: b.say, age: 0, least, life: least + 3.5 };
      seconds = Math.max(this.bubble.life, moving);
    }
    if (this.beats.length) this.hold = Math.max(moving ? 0 : MIN_BEAT, moving, this.bubble ? this.bubble.least + 0.6 : 0);
    const animate = b.animate && bind(b.animate, b.at && { x: b.at[0] - this.cog.fromMiddle, y: b.at[1] }, b.with);
    this.cog.perform({ ...b, animate }, seconds, b.say ? [...b.say].length / LETTERS_PER_SECOND : 0);
  }
}
