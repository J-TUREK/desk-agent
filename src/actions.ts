import type { Hand } from "./moods.ts";
import type { Shown } from "./props.ts";
import type { SoundName } from "./sounds.ts";
import type { EmoteName, EyeName } from "./sprites.ts";

/** What an action adds on top of the current mood, at progress p from 0 to 1. */
export interface Offset {
  lean?: number;
  squash?: number;
  crouch?: number;
  look?: readonly [number, number];
  left?: Hand;
  right?: Hand;
  /** These replace the mood's own while the action lasts. */
  antenna?: number;
  eyes?: readonly [EyeName, EyeName];
  glow?: number;
  bulb?: number;
  holdLeft?: Shown;
  holdRight?: Shown;
  /** Something loose on the desk or in the air, from the point between Cog's feet. */
  item?: Shown & { x: number; y: number };
}
/** Something that happens once, `at` seconds in. */
export interface Cue { at: number; emote?: EmoteName; sound?: SoundName; jump?: number }
export interface Action {
  dur: number;
  /** Upward speed given at the start, in pixels per second. */
  jump?: number;
  cues?: readonly Cue[];
  pose(p: number): Offset;
}

const wave = (p: number, cycles: number) => Math.sin(p * cycles * Math.PI * 2);
const swell = (p: number) => Math.sin(p * Math.PI);

export const ACTIONS = {
  hop: { dur: 0.5, jump: 95, pose: () => ({ left: [7, -3], right: [7, -3] }) },
  wiggle: { dur: 0.9, pose: (p) => ({ lean: wave(p, 4) * 4 * (1 - p) }) },
  wave: { dur: 1.5, pose: (p) => ({ lean: -2 * swell(p), right: [7 + wave(p, 4) * 3, -10] }) },
  stretch: {
    dur: 1.8,
    pose: (p) => ({
      squash: -0.16 * swell(p), crouch: -2 * swell(p), look: [0, -1],
      left: [3, 8 - 21 * swell(p)], right: [3, 8 - 21 * swell(p)],
    }),
  },
  tinker: {
    dur: 2.4,
    pose: (p) => ({
      look: [0, 1], crouch: 1, lean: wave(p, 2),
      left: [-7, 4 + wave(p, 9)], right: [-7, 4 - wave(p, 9)],
    }),
  },
  peek: {
    dur: 2.2,
    pose: (p) => (p < 0.5 ? { look: [-1, 0], lean: -4 * swell(p * 2) } : { look: [1, 0], lean: 4 * swell(p * 2 - 1) }),
  },
  shake: { dur: 0.6, pose: (p) => ({ look: [wave(p, 2), 0], lean: wave(p, 2) * 3 }) },
  boop: { dur: 0.3, pose: (p) => ({ squash: 0.28 * (1 - p) }) },
} satisfies Record<string, Action>;
export type ActionName = keyof typeof ACTIONS;
export const actionOf = (n: ActionName): Action => ACTIONS[n];
