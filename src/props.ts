/**
 * Something Cog can hold, drawn as it looks upright in the hand on screen right; the other
 * hand mirrors it. "." is see-through, any other character is looked up in `colours`.
 */
export interface Prop {
  rows: readonly string[];
  colours: Readonly<Record<string, number>>;
  /** The pixel that sits in the hand, and that it turns around: [across, down]. */
  grip: readonly [number, number];
}
/** A prop being shown. Tilt is in degrees; + leans outward, away from the body. */
export interface Shown { prop: Prop; tilt: number }

const STEEL = 0xb9c4d6, STEEL_LO = 0x7f8ba3, WOOD = 0xb98352, CREAM = 0xf4ead2;
const CORAL = 0xff7b6b, SKY = 0x9bd7ff, BLUE = 0x3f78b8, AMBER = 0xffd166;

export const PROPS = {
  racket: {
    grip: [4, 12], colours: { r: CORAL, w: CREAM, h: WOOD },
    rows: ["..rrrrr..", ".rw.w.wr.", "rwwwwwwwr", "r.w.w.w.r", "rwwwwwwwr", "r.w.w.w.r", ".rwwwwwr.", "..rrrrr..", "...rrr...", "...hhh...", "...hhh...", "...hhh...", "...hhh...", "...hhh..."],
  },
  ball: { grip: [2, 4], colours: { y: 0xd8f24a, w: CREAM }, rows: [".yyy.", "yyywy", "yywyy", "ywyyy", ".yyy."] },
  wrench: {
    grip: [3, 10], colours: { s: STEEL, d: STEEL_LO },
    rows: [".s...s.", "ss...ss", "ss...ss", "sssssss", ".sssss.", "..ssd..", "..ssd..", "..ssd..", "..ssd..", "..ssd..", "..ssd..", "..ssd.."],
  },
  hammer: {
    grip: [4, 10], colours: { s: STEEL, d: STEEL_LO, h: WOOD },
    rows: ["sssssss..", "sssssssss", "ddddddd..", "...hhh...", "...hhh...", "...hhh...", "...hhh...", "...hhh...", "...hhh...", "...hhh...", "...hhh...", "...hhh..."],
  },
  broom: {
    grip: [4, 9], colours: { h: WOOD, b: CORAL, y: AMBER, d: 0xd9a441 },
    rows: [...Array<string>(15).fill("...hh...."), "..bbbb...", ".yyyyyy..", ".ydyydy..", "yydyydyy.", "yydyydyy.", "ydyydyyd."],
  },
  "oil-can": {
    grip: [3, 8], colours: { s: STEEL, d: STEEL_LO, r: CORAL },
    rows: ["...........s", "..........s.", ".ss......s..", "s..s....s...", "s.rrrr.s....", "s.rrrrss....", ".srrrrs.....", "..rrrr......", ".dddddd....."],
  },
  cloth: {
    grip: [4, 0], colours: { s: SKY, w: 0xffffff },
    rows: ["...sss...", "..sssss..", ".sssssss.", "ssssssws.", "sssssswss", "sssssswss", "swsssswss", "swsssssss", "ssss.ssss", ".ss...ss."],
  },
  mug: { grip: [1, 5], colours: { w: CREAM, r: CORAL, c: 0x6b4430 }, rows: ["...cccccc", "...wwwwww", ".wwwwwwww", "w..wrrrrw", "w..wwwwww", ".wwwwwwww", "...wwwwww"] },
  blueprint: {
    grip: [1, 5], colours: { b: BLUE, w: 0xdcefff },
    rows: ["bbbbbbbbbbbbbb", "bwwwwwbbbbwwbb", "bwbbbwbbbwbbwb", "bwbbbwwwwwbbwb", "bwbbbwbbbwbbwb", "bwwwwwbbbbwwbb", "bbbbbbbbbbbbbb", "bwwwwbwwwbwwbb", "bbbbbbbbbbbbbb"],
  },
  magnifier: {
    grip: [4, 11], colours: { d: STEEL_LO, g: 0xcdeeff, w: 0xffffff, h: WOOD },
    rows: ["..ddddd..", ".dggggwd.", "dggggwggd", "dgggggggd", "dgggggggd", "dgggggggd", ".dgggggd.", "..ddddd..", "...hhh...", "...hhh...", "...hhh...", "...hhh...", "...hhh..."],
  },
} as const satisfies Record<string, Prop>;
export type PropName = keyof typeof PROPS;
