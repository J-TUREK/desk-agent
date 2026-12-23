import type { Animation } from "./animation.ts";

/**
 * The shared moves that others are built from. All are written as if the target is on the
 * right; aimed at something on the left, the whole movement is mirrored.
 *   "target"  towards whatever the move is `at`
 *   "hand"    where that outstretched hand is
 *   "with"    the prop the move was given, or nothing
 */
const LIST: readonly Animation[] = [
  { name: "look", about: "at: turn to it", frames: [{ at: 0, look: "target" }, { at: 0.3, lean: 3 }, { at: 1.1, lean: 3 }] },
  { name: "listen", vibes: ["calm"], about: "at: lean in to someone speaking, and nod", frames: [
    { at: 0, look: "target", lean: 0 }, { at: 0.4, lean: 4, antenna: 0.5 }, { at: 1.2, squash: 0 }, { at: 1.4, squash: 0.08 }, { at: 1.6, squash: 0 }, { at: 1.8, squash: 0.08 }, { at: 2.1, squash: 0, lean: 3 },
  ] },
  { name: "talk", about: "at: speak with the hands", frames: [
    { at: 0, look: "target", left: [4, 4], right: [6, 2] }, { at: 0.35, right: [8, -5], lean: 2 }, { at: 0.7, right: [6, 2], left: [8, -3], lean: -1 }, { at: 1.1, left: [5, 4], right: [9, -2], lean: 2 }, { at: 1.6, left: [4, 4], right: [5, 4], lean: 0 },
  ] },
  { name: "point", about: "at: point it out", frames: [
    { at: 0, look: "target", right: [4, 5], lean: -2 }, { at: 0.25, right: "target", lean: 4 }, { at: 1.3, right: "target", lean: 4 },
  ] },
  { name: "present", vibes: ["show"], about: "at: show it off to the user", frames: [
    { at: 0, look: "target", left: [3, 7], right: [-3, 3] }, { at: 0.5, right: "target", left: [7, 0], lean: 4 }, { at: 0.8, look: [0, 0], eyes: "arch", emote: "spark" }, { at: 1.9, right: "target" },
  ] },
  { name: "press", vibes: ["making"], about: "at: push buttons on it", frames: [
    { at: 0, look: "target", right: [5, 0] }, { at: 0.25, right: "target", lean: 5, sound: "pop" }, { at: 0.45, right: [6, 0], lean: 1 }, { at: 0.65, right: "target", lean: 5, sound: "pop" },
    { at: 0.85, right: [6, 0], lean: 1 }, { at: 1.05, right: "target", lean: 6, sound: "chirp" }, { at: 1.4, right: [5, 3], lean: 0 },
  ] },
  { name: "type", vibes: ["science"], about: "at: work a keyboard or screen", repeat: 4, frames: [
    { at: 0, look: "target", left: [-6, 3], right: [-6, 1], lean: 1 }, { at: 0.15, left: [-6, 1], right: [-6, 3] }, { at: 0.3, left: [-5, 3], right: [-7, 1] }, { at: 0.45, left: [-6, 1], right: [-6, 3] }, { at: 0.6, left: [-6, 3], right: [-6, 1] },
  ] },
  { name: "take", about: "at, with: pick the prop up from there", frames: [
    { at: 0, look: "target", right: [5, 5] }, { at: 0.4, right: "target", lean: 5, crouch: 3 }, { at: 0.6, holdRight: "with", sound: "pop", tiltRight: 20 }, { at: 1, right: [7, -9], lean: 0, crouch: -1, tiltRight: 0, look: [1, -1], eyes: "arch", emote: "spark" }, { at: 1.7, right: [7, -9] },
  ] },
  { name: "give", about: "at, with: hold the prop out to someone", frames: [
    { at: 0, holdRight: "with", right: [2, 2], look: "target" }, { at: 0.5, right: "target", lean: 5 }, { at: 1.3, right: "target", eyes: "arch" }, { at: 1.6, right: [4, 5], lean: 0 },
  ] },
  { name: "equip", vibes: ["making"], about: "with: put one on each hand and power up", frames: [
    { at: 0, left: [-5, 4], right: [-5, 4], crouch: 4, squash: 0.12, look: [0, 1] }, { at: 0.5, holdLeft: "with", holdRight: "with", left: [9, -3], right: [9, -3], crouch: -3, squash: -0.12, look: [0, 0], eyes: "tall", glow: "#b8f6ff", bulb: "#5fe0ff", sound: "trill", emote: "spark", jump: 60 },
    { at: 1.1, look: [-1, 0], left: [9, -9], right: [8, 2], crouch: 0, squash: 0 }, { at: 1.6, look: [1, 0], left: [8, 2], right: [9, -9], eyes: "arch" }, { at: 2.1, right: [9, -4], left: [9, -4] },
  ] },
  { name: "zap", vibes: ["science"], about: "at, with: fire a beam, from the prop if given", frames: [
    { at: 0, holdLeft: "none", holdRight: "with", look: "target", right: [6, 0], tiltRight: 0, crouch: 2, lean: 2, eyes: "bar" }, { at: 0.45, right: "target", tiltRight: "target", itemAt: "hand", itemTilt: "target" },
    { at: 0.6, item: "beam", itemAt: "hand", lean: -6, crouch: 4, sound: "chirp", emote: "spark", eyes: "ring", bulb: "#5fe0ff" }, { at: 0.85, item: "none", itemAt: "target" }, { at: 1.4, right: "target", lean: 0, crouch: 0 }, { at: 1.8, right: [5, 4], tiltRight: 0 },
  ] },
  { name: "throw", vibes: ["sport"], about: "at, with: throw the prop to it", frames: [
    { at: 0, holdRight: "with", right: [6, 2], look: "target" }, { at: 0.4, right: [2, -12], lean: -5, crouch: 2 }, { at: 0.6, holdRight: "none", item: "with", itemAt: "hand", itemTilt: 0, right: "target", lean: 6, crouch: 0, sound: "pop" }, { at: 1, itemAt: "target", itemTilt: 360 }, { at: 1.2, item: "none" }, { at: 1.6, lean: 0 },
  ] },
  { name: "catch", vibes: ["sport"], about: "at, with: catch the prop coming from there", frames: [
    { at: 0, look: "target", item: "with", itemAt: "target", itemTilt: -360, eyes: "tall", right: [5, 0], crouch: 2 }, { at: 0.6, item: "none", holdRight: "with", itemAt: "hand", itemTilt: 0, right: "target", lean: -4, sound: "pop" }, { at: 0.9, right: [7, -8], lean: 0, crouch: 0, eyes: "arch", emote: "spark" }, { at: 1.6, right: [7, -8] },
  ] },
  { name: "inspect", vibes: ["science", "discovery"], about: "at: study it through a magnifier", frames: [
    { at: 0, holdRight: "magnifier", look: "target", right: [3, 0] }, { at: 0.5, right: "target", lean: 6, eyes: ["tall", "small"] }, { at: 1.2, lean: 3, crouch: 2 }, { at: 1.8, lean: 7, crouch: 0, emote: "question" }, { at: 2.5, lean: 4 },
  ] },
  { name: "admire", vibes: ["calm"], about: "at: be amazed by it", frames: [
    { at: 0, look: "target", eyes: "ring", left: [5, 0], right: [5, 0] }, { at: 0.4, left: [-4, -3], right: [-4, -3], crouch: -2, squash: -0.1 }, { at: 1.3, eyes: "arch", emote: "heart", sound: "trill" }, { at: 2.1, lean: 3 },
  ] },
  { name: "recoil", about: "at, with: jump back from it", frames: [
    { at: 0, holdRight: "with", look: "target", eyes: "ring", lean: -7, left: [8, -7], right: [8, -7], jump: 60, emote: "bang", sound: "chirp" }, { at: 0.6, lean: -6, crouch: 3 }, { at: 1.3, lean: -2, crouch: 1, eyes: ["tall", "small"] },
  ] },
  { name: "nod", about: "Yes", repeat: 2, frames: [{ at: 0, look: [0, -1], squash: 0 }, { at: 0.25, look: [0, 1], squash: 0.12 }, { at: 0.5, look: [0, -1], squash: 0 }] },
  { name: "refuse", about: "No", repeat: 2, frames: [{ at: 0, look: [-1, 0], lean: -3, left: [-3, 3], right: [-3, 3] }, { at: 0.3, look: [1, 0], lean: 3 }, { at: 0.6, look: [-1, 0], lean: -3 }] },
  { name: "think", vibes: ["science"], about: "Ponder", frames: [{ at: 0, right: [-9, -1], look: [1, -1], lean: 2, antenna: 0.7 }, { at: 1, look: [-1, -1], lean: -2, emote: "question" }, { at: 2, look: [0, -1], lean: 0 }] },
  { name: "shrug", about: "Who knows?", frames: [{ at: 0, left: [4, 6], right: [4, 6] }, { at: 0.3, left: [9, -3], right: [9, -3], crouch: -2, squash: -0.06, look: [0, -1] }, { at: 0.9, left: [9, -3], right: [9, -3] }, { at: 1.2, left: [4, 6], right: [4, 6], crouch: 0, squash: 0 }] },
  { name: "salute", vibes: ["adventure"], about: "Respect", frames: [{ at: 0, right: [4, 4], crouch: 0 }, { at: 0.3, right: [-1, -10], crouch: -2 }, { at: 1.1, right: [-1, -10] }, { at: 1.3, right: [8, -6], eyes: "arch" }, { at: 1.6, right: [4, 6] }] },
  { name: "cheer", vibes: ["show"], about: "Celebrate", repeat: 2, frames: [{ at: 0, left: [7, -11], right: [7, -11], eyes: "arch", jump: 90, emote: "note" }, { at: 0.35, left: [9, -5], right: [9, -5] }, { at: 0.7, left: [7, -11], right: [7, -11] }] },
  { name: "laugh", vibes: ["show"], about: "Find it funny", repeat: 5, frames: [{ at: 0, eyes: "arch", squash: 0, left: [-5, 3], right: [-5, 3], look: [0, 0] }, { at: 0.12, squash: 0.12 }, { at: 0.24, squash: 0 }] },
  { name: "munch", vibes: ["snacks", "mess"], about: "with: eat it with gusto, pizza if nothing is given", repeat: 3, frames: [
    { at: 0, holdRight: "pizza", right: [2, 2], look: [0.6, 0.6], squash: 0 }, { at: 0.3, right: [-7, -4], eyes: "arch", squash: 0.06 }, { at: 0.45, squash: 0 }, { at: 0.6, squash: 0.1, sound: "pop" }, { at: 0.75, squash: 0 }, { at: 1.1, right: [2, 2] },
  ] },
  { name: "meditate", vibes: ["peace", "calm", "nature"], about: "Breathe slowly and rise a little", frames: [
    { at: 0, crouch: 5, left: [6, 2], right: [6, 2], eyes: "shut", squash: 0.08 }, { at: 1.3, squash: -0.08, antenna: 0.2 }, { at: 2.6, squash: 0.08, antenna: -0.2, emote: "note" }, { at: 3.9, squash: -0.08 }, { at: 5, squash: 0, crouch: 0, eyes: "arch" },
  ] },
  { name: "polish", vibes: ["elegance"], about: "Buff the shell to a shine", repeat: 3, frames: [
    { at: 0, holdRight: "cloth", right: [-8, 0], look: [0.4, 0.7], lean: 1 }, { at: 0.3, right: [-3, -3], emote: "spark" }, { at: 0.6, right: [-8, 0], lean: -1 },
  ] },
];
export const MOVES: ReadonlyMap<string, Animation> = new Map(LIST.map((m) => [m.name, m]));
