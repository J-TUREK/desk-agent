/** Each sound is a list of short gliding tones, so new ones are data too. */
interface Tone { at: number; dur: number; from: number; to: number; wave: OscillatorType; gain: number }

export const SOUNDS = {
  chirp: [
    { at: 0, dur: 0.07, from: 880, to: 1480, wave: "square", gain: 0.5 },
    { at: 0.09, dur: 0.06, from: 1320, to: 1760, wave: "square", gain: 0.4 },
  ],
  trill: [
    { at: 0, dur: 0.06, from: 784, to: 800, wave: "square", gain: 0.4 },
    { at: 0.07, dur: 0.06, from: 988, to: 1000, wave: "square", gain: 0.4 },
    { at: 0.14, dur: 0.06, from: 1175, to: 1190, wave: "square", gain: 0.4 },
    { at: 0.21, dur: 0.13, from: 1568, to: 1620, wave: "square", gain: 0.45 },
  ],
  uhoh: [
    { at: 0, dur: 0.13, from: 392, to: 370, wave: "square", gain: 0.5 },
    { at: 0.18, dur: 0.22, from: 294, to: 240, wave: "square", gain: 0.5 },
  ],
  pop: [{ at: 0, dur: 0.06, from: 620, to: 180, wave: "triangle", gain: 1 }],
} as const satisfies Record<string, readonly Tone[]>;
export type SoundName = keyof typeof SOUNDS;

const VOLUME = 0.09;

export class Speaker {
  private ctx?: AudioContext;
  private out?: GainNode;
  muted = false;

  /** Browsers only allow audio after a click or key press, so call this from one. */
  unlock(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      const soften = this.ctx.createBiquadFilter();
      soften.type = "lowpass";
      soften.frequency.value = 3200;
      this.out = this.ctx.createGain();
      this.out.gain.value = VOLUME;
      this.out.connect(soften).connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    // Also silences anything already playing.
    if (this.out) this.out.gain.value = muted ? 0 : VOLUME;
  }

  play(name: SoundName): void {
    const { ctx, out } = this;
    if (this.muted || !ctx || !out || ctx.state !== "running") return;
    const pitch = 0.94 + Math.random() * 0.12;
    for (const t of SOUNDS[name] as readonly Tone[]) {
      const start = ctx.currentTime + t.at;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = t.wave;
      osc.frequency.setValueAtTime(t.from * pitch, start);
      osc.frequency.exponentialRampToValueAtTime(t.to * pitch, start + t.dur);
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(t.gain, start + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, start + t.dur);
      osc.connect(env).connect(out);
      osc.start(start);
      osc.stop(start + t.dur + 0.02);
    }
  }
}
