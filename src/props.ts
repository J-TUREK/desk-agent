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
/**
 * Where a prop can be worn. Its grip pixel goes on the middle of this row of the shell, which has
 * 27, and the whole drawing must stay inside the box: [left, top, right, bottom], counted from the
 * middle of the shell's top row. The glass is rows 6 to 16, so nothing in front can touch the
 * eyes, and nothing worn can make Cog bigger than the largest box.
 */
export const SPOTS = {
  head: { row: 0, box: [-16, -14, 16, 5] },
  neck: { row: 18, box: [-16, 17, 16, 26] },
  chest: { row: 21, box: [-16, 17, 16, 26] },
  back: { row: 12, box: [-22, -6, 22, 30] },
} as const;
export type Spot = keyof typeof SPOTS;
export interface Worn { prop: Prop; on: Spot }

/** A prop being shown. Tilt is in degrees; + leans outward, away from the body. */
export interface Shown { prop: Prop; tilt: number }

const STEEL = 0xb9c4d6, STEEL_LO = 0x7f8ba3, WOOD = 0xb98352, CREAM = 0xf4ead2;
const CORAL = 0xff7b6b, SKY = 0x9bd7ff, BLUE = 0x3f78b8, AMBER = 0xffd166;

export const PROPS = {
  racket: {
    grip: [4, 12], colours: { r: CORAL, w: CREAM, h: WOOD },
    rows: ["..rrrrr..", ".rw.w.wr.", "rwwwwwwwr", "r.w.w.w.r", "rwwwwwwwr", "r.w.w.w.r", ".rwwwwwr.", "..rrrrr..", "...rrr...", "...hhh...", "...hhh...", "...hhh...", "...hhh...", "...hhh..."],
  },
  gauntlet: {
    grip: [4, 7], colours: { r: 0xd8433f, y: 0xffc94f, c: 0xb8f6ff, w: 0xffffff },
    rows: ["...ccc...", "..cwwwc..", "..cwwwc..", ".rrcccrr.", "rrrrrrrrr", "rrrrrrrrr", "yyyyyyyyy", "rrrrrrrrr", "rrrrrrrrr", ".yyyyyyy."],
  },
  pizza: { grip: [4, 9], colours: { c: 0xe0a04a, y: 0xffd873, r: 0xe2574c, g: 0x5fae5a }, rows: ["ccccccccc", "cyyyyyyyc", ".yrryyyy.", ".yrryyry.", "..yygyr..", "..yyyyy..", "...yry...", "...yyy...", "....y....", "....y...."] },
  beam: { grip: [3, 9], colours: { c: 0x5fe0ff, w: 0xffffff }, rows: ["...w...", "..www..", ".cwwwc.", ".cwwwc.", "..www..", "..www..", "..ccc..", "..ccc..", "...c...", "...c..."] },
  tablet: { grip: [2, 5], colours: { d: 0x2a3450, c: 0x5fe0ff, w: 0xdff6ff }, rows: ["ddddddddddddd", "dcccdcwcwccdd", "dccwdccccccdd", "dcwcdwwwcccdd", "dwcccccccccdd", "dcccwwwwwccdd", "dcccccccccwdd", "ddddddddddddd"] },
  wand: { grip: [1, 11], colours: { k: 0x2a2036, e: 0x6f6690, w: 0xffffff }, rows: ["www", "www", ...Array<string>(11).fill("eke")] },
  flag: { grip: [1, 14], colours: { h: CREAM, t: 0x3fa798, m: 0x9ff5d2 }, rows: ["hh...........", ...["ttttttttttt", "ttttmmmtttt", "tttmmtmmttt", "ttttmmmtttt", "ttttttttttt"].map((r) => `hh${r}`), ...Array<string>(12).fill("hh...........")] },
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
