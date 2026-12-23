/** A part of the corner window that should catch the mouse, in its own pixels. Clicks anywhere else pass through. */
export type Zone = { x: number; y: number; r: number } | { x: number; y: number; w: number; h: number };
export interface Point { x: number; y: number }

/** What the desktop app offers its two windows. Missing in a plain browser, where the pages still work. */
export interface Desk {
  /** Open the brain, or close it if it's open. */
  toggle(): void;
  zones(z: Zone[]): void;
  /** Move the character with the mouse, from the moment it's called until `drag(false)`. */
  drag(on: boolean): void;
  /** The brain has finished folding away. */
  closed(): void;
  /** Where the mouse is on the whole screen, measured from the corner window. */
  onCursor(f: (p: Point) => void): void;
  /** Open or close, from this point in the brain's window. */
  onOpen(f: (from: Point) => void): void;
  onClose(f: (to: Point) => void): void;
  /** True while there is no need to look lively: on battery, or locked. */
  onCalm(f: (calm: boolean) => void): void;
}
export const desk = (window as { desk?: Desk }).desk;
