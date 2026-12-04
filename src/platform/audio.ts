/**
 * The optional soundtrack (plan §3 "Music is feasible in the browser").
 *
 * Instead of shipping an audio file, an original soft loop is synthesized on-device with Web Audio
 * when the viewer taps Sound on: a muted bass note, a brushed pulse and a short ascending phrase
 * for reveals. Nothing loads until requested, there are no rights to clear, and it stops cleanly.
 */

const BPM = 84;
const BEAT = 60 / BPM;
const LOOKAHEAD = 0.12;
// A minor → F major → C major → G major, one bar each (bass roots in Hz).
const ROOTS = [55, 43.65, 65.41, 49];
const PAD = [
  [220, 261.63, 329.63],
  [174.61, 220, 261.63],
  [196, 261.63, 329.63],
  [196, 246.94, 293.66],
];
const PHRASE = [440, 523.25, 659.25, 880];

type AudioCtor = typeof AudioContext;

class Soundtrack {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextBeat = 0;
  private beatIndex = 0;
  private volume = 0.6;
  playing = false;

  /** Must be called from a user gesture. Resolves false if the browser refuses to play. */
  async start(volume: number): Promise<boolean> {
    this.volume = volume;
    try {
      if (!this.ctx) {
        const Ctor: AudioCtor | undefined =
          typeof window !== 'undefined' ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext) : undefined;
        if (!Ctor) return false;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0;
        const lowpass = this.ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = 5200;
        this.master.connect(lowpass).connect(this.ctx.destination);
        this.noise = this.makeNoise(this.ctx);
      }
      await this.ctx.resume();
      if (this.ctx.state !== 'running') return false;
      const now = this.ctx.currentTime;
      this.master!.gain.cancelScheduledValues(now);
      this.master!.gain.setValueAtTime(this.master!.gain.value, now);
      this.master!.gain.linearRampToValueAtTime(this.gainFor(volume), now + 0.8);
      if (!this.timer) {
        this.nextBeat = now + 0.05;
        this.timer = setInterval(() => this.schedule(), 25);
      }
      this.playing = true;
      return true;
    } catch {
      this.playing = false;
      return false;
    }
  }

  setVolume(v: number) {
    this.volume = v;
    if (!this.ctx || !this.master || !this.playing) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.gainFor(v), now, 0.08);
  }

  /** Fade down and stop scheduling. */
  stop(fadeMs = 450) {
    this.playing = false;
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(0, now + fadeMs / 1000);
    const ctx = this.ctx;
    setTimeout(() => {
      if (this.playing) return;
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      ctx.suspend().catch(() => {});
    }, fadeMs + 60);
  }

  /** The short ascending phrase that marks a reveal. */
  cue() {
    if (!this.ctx || !this.master || !this.playing) return;
    const t0 = this.ctx.currentTime + 0.02;
    PHRASE.forEach((f, i) => this.tone(f, t0 + i * 0.085, 0.42, 'triangle', 0.11));
  }

  private gainFor(v: number) {
    return Math.max(0, Math.min(1, v)) * 0.55;
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      data[i] = (seed / 0x7fffffff) * 2 - 1;
    }
    return buf;
  }

  private schedule() {
    if (!this.ctx) return;
    while (this.nextBeat < this.ctx.currentTime + LOOKAHEAD) {
      this.playBeat(this.beatIndex, this.nextBeat);
      this.nextBeat += BEAT / 2; // eighth notes
      this.beatIndex = (this.beatIndex + 1) % 32;
    }
  }

  private playBeat(i: number, t: number) {
    const bar = Math.floor(i / 8) % 4;
    const eighth = i % 8;
    // Brushed pulse on every eighth, accented on the beat.
    this.brush(t, eighth % 2 === 0 ? 0.07 : 0.035);
    // Muted bass on beats one and three.
    if (eighth === 0 || eighth === 4) this.tone(ROOTS[bar]!, t, 0.55, 'sine', 0.42, 220);
    if (eighth === 7) this.tone(ROOTS[bar]! * 2, t, 0.18, 'sine', 0.12, 300);
    // A slow pad at the start of each bar.
    if (eighth === 0) for (const f of PAD[bar]!) this.tone(f, t, BEAT * 4 * 0.95, 'sine', 0.035, 1400, 0.6);
  }

  private tone(freq: number, t: number, dur: number, type: OscillatorType, level: number, cutoff = 2400, attack = 0.008) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(filter).connect(g).connect(this.master!);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private brush(t: number, level: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3200;
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    src.connect(bp).connect(g).connect(this.master!);
    src.start(t, Math.random() * 0.8, 0.16);
  }
}

export const soundtrack = new Soundtrack();
