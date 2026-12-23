import type { EmoteName, EyeName } from "./sprites.ts";
import type { SoundName } from "./sounds.ts";

/** A hand position in pixels, relative to its shoulder. +x is outward, +y is down. */
export type Hand = readonly [number, number];

/** Everything that distinguishes one mood from another. Adding a mood = adding an entry. */
export interface Mood {
  /** Left and right eye, as seen on screen. */
  eyes: readonly [EyeName, EyeName];
  glow: number;
  bulb: number;
  /** Antenna lean in radians. Bigger = droopier. */
  antenna: number;
  /** Wind-up key speed, turns per second. */
  key: number;
  /** Pixels of knee bend. */
  crouch: number;
  /** Sideways lean of the top of the body, in pixels. */
  lean: number;
  /** Breathing: size and speed. */
  bob: readonly [size: number, hz: number];
  hands: readonly [Hand, Hand];
  /** Seconds between blinks, min and max. */
  blink: readonly [number, number];
  emote?: EmoteName;
  sound?: SoundName;
}

const AMBER = 0xffd166;
const MINT = 0x9ff5d2;
const CORAL = 0xff7b6b;
const SKY = 0x9bd7ff;
const LILAC = 0xd0b3ff;

const DOWN: Hand = [3, 8];

const define = <K extends string>(m: Record<K, Mood>): Readonly<Record<K, Mood>> => m;

export const MOODS = define({
  calm: {
    eyes: ["open", "open"], glow: MINT, bulb: AMBER, antenna: 0.15, key: 0.35,
    crouch: 0, lean: 0, bob: [0.025, 0.3], hands: [DOWN, DOWN], blink: [2.5, 5.5],
  },
  happy: {
    eyes: ["arch", "arch"], glow: MINT, bulb: AMBER, antenna: -0.1, key: 1.1,
    crouch: 0, lean: 0, bob: [0.06, 1.3], hands: [[7, -5], [7, -5]], blink: [9, 12],
    emote: "note", sound: "trill",
  },
  curious: {
    eyes: ["tall", "small"], glow: SKY, bulb: SKY, antenna: 0.6, key: 0.6,
    crouch: 0, lean: 4, bob: [0.02, 0.4], hands: [DOWN, [2, -3]], blink: [2, 4],
    emote: "question", sound: "chirp",
  },
  alert: {
    eyes: ["tall", "tall"], glow: AMBER, bulb: CORAL, antenna: 0, key: 1.6,
    crouch: -1, lean: 0, bob: [0.015, 1.6], hands: [[6, 3], [6, 3]], blink: [4, 7],
    emote: "bang", sound: "chirp",
  },
  sleepy: {
    eyes: ["half", "half"], glow: LILAC, bulb: 0x8a6b4d, antenna: 1.15, key: 0.08,
    crouch: 3, lean: -1, bob: [0.05, 0.16], hands: [[2, 9], [2, 9]], blink: [1.2, 2.6],
  },
  playful: {
    eyes: ["open", "arch"], glow: MINT, bulb: 0xff9fd0, antenna: -0.45, key: 1.5,
    crouch: 1, lean: -3, bob: [0.07, 1.6], hands: [[8, -2], [5, -7]], blink: [3, 5],
    emote: "spark", sound: "trill",
  },
  smug: {
    eyes: ["flat", "flat"], glow: AMBER, bulb: AMBER, antenna: -0.3, key: 0.5,
    crouch: -1, lean: -2, bob: [0.02, 0.35], hands: [[-3, 4], [-3, 4]], blink: [4, 7],
    emote: "spark",
  },
  startled: {
    eyes: ["ring", "ring"], glow: 0xffffff, bulb: CORAL, antenna: -0.05, key: 2.6,
    crouch: -2, lean: 0, bob: [0.02, 5], hands: [[8, -7], [8, -7]], blink: [8, 9],
    emote: "bang", sound: "chirp",
  },
  grumpy: {
    eyes: ["cross", "cross"], glow: CORAL, bulb: CORAL, antenna: 0.85, key: 0.25,
    crouch: 2, lean: 1, bob: [0.03, 0.5], hands: [[-4, 5], [-4, 5]], blink: [4, 7],
    emote: "huff", sound: "uhoh",
  },
  focused: {
    eyes: ["bar", "bar"], glow: SKY, bulb: MINT, antenna: 0.3, key: 0.9,
    crouch: 1, lean: 0, bob: [0.015, 0.5], hands: [[-6, 6], [-6, 6]], blink: [5, 9],
  },
  pleased: {
    eyes: ["cup", "cup"], glow: MINT, bulb: 0xff9fd0, antenna: 0.35, key: 0.7,
    crouch: 1, lean: 1, bob: [0.045, 0.6], hands: [[-5, 1], [-5, 1]], blink: [9, 12],
    emote: "heart", sound: "trill",
  },
  worried: {
    eyes: ["fret", "fret"], glow: SKY, bulb: LILAC, antenna: 0.95, key: 0.8,
    crouch: 2, lean: 0, bob: [0.02, 2.4], hands: [[-5, -1], [-5, -1]], blink: [1.2, 2.5],
    emote: "sweat", sound: "uhoh",
  },
});

export type MoodName = keyof typeof MOODS;
export const MOOD_NAMES = Object.keys(MOODS) as MoodName[];
