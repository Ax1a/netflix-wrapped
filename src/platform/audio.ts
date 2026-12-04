/**
 * The recap soundtrack (plan §3 "Music is feasible in the browser").
 *
 * An original, upbeat "Season Mode" loop is synthesized on-device with Web Audio: no audio files,
 * no rights to clear. 112 BPM in A minor (Am, F, C, G): a punchy kick, claps, ticking hats, a
 * bouncing octave bass, a sparkly echoing arpeggio and a soft pad. Each new episode gets a short
 * channel-flip whoosh and a two-note pluck; the finale gets a rising arpeggio.
 *
 * Browsers only allow sound after a user gesture, so the buttons that lead into the recap call
 * `unlock()` inside their click handlers; the player then starts the music as soon as it opens.
 */

const BPM = 112;
const STEP = 60 / BPM / 4; // sixteenth notes
const STEPS = 64; // four bars
const LOOKAHEAD = 0.15;

// Bass roots (Hz): A1, F1, C2, G1.
const ROOTS = [55, 43.65, 65.41, 49];
// Arpeggio chord tones per bar (Hz): Am, F, C, G.
const CHORDS = [
  [440, 523.25, 659.25],
  [349.23, 440, 523.25],
  [523.25, 659.25, 783.99],
  [392, 493.88, 587.33],
];
const PAD = [
  [220, 261.63, 329.63],
  [174.61, 220, 261.63],
  [196, 261.63, 329.63],
  [196, 246.94, 293.66],
];
// Semitone offsets for the bass on each eighth note of a bar.
const BASS = [0, 12, 0, 12, 0, 12, 7, 12];
// Which chord tone the arpeggio plays on each sixteenth (3 = top note an octave up).
const ARP = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 2, 3, 2, 1];
const KICK = new Set([0, 8, 10]);
const CLAP = new Set([4, 12]);

type AudioCtor = typeof AudioContext;

function audioCtor(): AudioCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
}

class Soundtrack {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private echo: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextStep = 0;
  private step = 0;
  playing = false;

  /**
   * Call synchronously inside a click or key handler. Creates the audio graph and resumes it while
   * the browser still counts the gesture, so music can start later without another tap.
   */
  unlock() {
    try {
      const ctx = this.ensure();
      if (!ctx) return;
      if (ctx.state !== 'running') void ctx.resume().catch(() => {});
      // A one-sample silent buffer: older Safari only unlocks once something has played.
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Sound is optional; the recap works without it.
    }
  }

  /** Fade the loop in. Resolves false if the browser will not play sound yet. */
  async start(volume: number): Promise<boolean> {
    try {
      const ctx = this.ensure();
      if (!ctx || !this.master) return false;
      if (ctx.state !== 'running') {
        // resume() can stay pending forever without a gesture, so give it a moment, not a promise.
        await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 350))]);
      }
      if (ctx.state !== 'running') return false;
      const now = ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(this.master.gain.value, now);
      this.master.gain.linearRampToValueAtTime(this.gainFor(volume), now + 1.2);
      if (!this.timer) {
        this.nextStep = now + 0.06;
        this.step = 0;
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
    }, fadeMs + 80);
  }

  /** Marks a new episode: a channel-flip whoosh and a pluck, or a rising run for the finale. */
  cue(kind: 'episode' | 'finale' = 'episode') {
    if (!this.ctx || !this.master || !this.playing) return;
    const t0 = this.ctx.currentTime + 0.02;
    this.whoosh(t0);
    if (kind === 'finale') {
      [440, 523.25, 659.25, 880, 1046.5].forEach((f, i) => this.tone(f, t0 + 0.1 + i * 0.07, 0.5, 'triangle', 0.09, 5000, 0.005, true));
    } else {
      this.tone(659.25, t0 + 0.08, 0.3, 'triangle', 0.09, 5000, 0.004, true);
      this.tone(880, t0 + 0.17, 0.42, 'triangle', 0.09, 5000, 0.004, true);
    }
  }

  private gainFor(v: number) {
    return Math.max(0, Math.min(1, v)) * 0.5;
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = audioCtor();
    if (!Ctor) return null;
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = 0;
    // Glue the mix together and keep peaks polite.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    comp.attack.value = 0.01;
    comp.release.value = 0.2;
    master.connect(comp).connect(ctx.destination);
    // A dotted-eighth echo for the arpeggio and cues.
    const echo = ctx.createGain();
    const delay = ctx.createDelay(1);
    delay.delayTime.value = STEP * 3;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    echo.connect(master);
    echo.connect(delay);
    delay.connect(feedback).connect(delay);
    delay.connect(wet).connect(master);
    this.ctx = ctx;
    this.master = master;
    this.echo = echo;
    this.noise = this.makeNoise(ctx);
    return ctx;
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
    while (this.nextStep < this.ctx.currentTime + LOOKAHEAD) {
      this.playStep(this.step, this.nextStep);
      this.nextStep += STEP;
      this.step = (this.step + 1) % STEPS;
    }
  }

  private playStep(i: number, t: number) {
    const bar = Math.floor(i / 16) % 4;
    const s = i % 16;
    if (KICK.has(s)) this.kick(t);
    if (CLAP.has(s)) this.clap(t);
    // Hats: offbeat eighths, ghosted sixteenths, an open hat into each new phrase.
    if (s % 4 === 2) this.hat(t, 0.06, 0.045);
    else if (s % 2 === 1) this.hat(t, 0.02, 0.03);
    if (bar === 3 && s === 14) this.hat(t, 0.05, 0.22);
    // Bouncing octave bass on the eighths.
    if (s % 2 === 0) this.tone(ROOTS[bar]! * 2 ** (BASS[s / 2]! / 12), t, STEP * 1.7, 'sawtooth', 0.16, 520, 0.005);
    // Sparkly arpeggio through the echo.
    const chord = CHORDS[bar]!;
    const n = ARP[s]!;
    this.tone(n === 3 ? chord[0]! * 2 : chord[n]!, t, STEP * 1.4, 'square', 0.022, 2600, 0.003, true);
    // A soft pad under each bar.
    if (s === 0) for (const f of PAD[bar]!) this.tone(f, t, STEP * 16 * 0.97, 'sawtooth', 0.012, 1100, 0.25);
  }

  private tone(freq: number, t: number, dur: number, type: OscillatorType, level: number, cutoff = 2400, attack = 0.008, echoed = false) {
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
    osc.connect(filter).connect(g).connect(echoed ? this.echo! : this.master!);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private kick(t: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.7, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    osc.connect(g).connect(this.master!);
    osc.start(t);
    osc.stop(t + 0.36);
  }

  private noiseHit(t: number, type: BiquadFilterType, freq: number, level: number, decay: number, q = 0.8) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t, Math.random() * 0.8, decay + 0.05);
  }

  private clap(t: number) {
    // Three quick bursts read as hands clapping.
    for (const d of [0, 0.011, 0.023]) this.noiseHit(t + d, 'bandpass', 1500, 0.22, 0.13, 1.1);
  }

  private hat(t: number, level: number, decay: number) {
    this.noiseHit(t, 'highpass', 7200, level, decay, 0.7);
  }

  private whoosh(t: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(380, t);
    f.frequency.exponentialRampToValueAtTime(5200, t + 0.26);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t, 0, 0.36);
  }
}

export const soundtrack = new Soundtrack();
