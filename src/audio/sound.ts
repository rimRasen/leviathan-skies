import { Music } from './music';

/** Warning tones and weapon sounds made in code. Starts on the first click or key, as browsers require. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private nextBeep = 0;
  private music: Music | null = null;
  private master!: GainNode;
  private engine: { gain: GainNode; tone: BiquadFilterNode; whine: OscillatorNode; whineGain: GainNode } | null = null;

  start(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    this.ctx = new AudioContext();
    this.out = this.ctx.createGain();
    this.out.gain.value = 0.5;
    // Loud moments are squeezed instead of crackling.
    const squeeze = this.ctx.createDynamicsCompressor();
    this.master = this.ctx.createGain();
    this.out.connect(squeeze).connect(this.master).connect(this.ctx.destination);
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    this.music = new Music(this.ctx, this.noise, squeeze);

    // Engine: rumbling noise plus a faint turbine whine.
    const c = this.ctx, src = c.createBufferSource(), tone = c.createBiquadFilter(), gain = c.createGain(), whine = c.createOscillator(), whineGain = c.createGain();
    src.buffer = this.noise; src.loop = true; tone.type = 'lowpass'; gain.gain.value = whineGain.gain.value = 0;
    src.connect(tone).connect(gain).connect(this.out); whine.connect(whineGain).connect(this.out);
    src.start(); whine.start();
    this.engine = { gain, tone, whine, whineGain };
  }

  setLevels(playing: boolean, heat: number, volume: number, music: number): void {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.05);
    this.music?.update(playing, heat, music * 0.8);
  }

  /** `on`: flying, not paused. */
  setEngine(on: boolean, throttle: number, speed: number): void {
    if (!this.ctx || !this.engine) return;
    const now = this.ctx.currentTime, e = this.engine, burner = Math.max(0, throttle - 0.55) * 2;
    e.gain.gain.setTargetAtTime(on ? 0.16 + 0.1 * throttle + 0.25 * burner : 0, now, 0.12);
    e.tone.frequency.setTargetAtTime(180 + 500 * throttle + 500 * burner + speed * 0.5, now, 0.15);
    e.whine.frequency.setTargetAtTime(500 + 700 * throttle, now, 0.25);
    e.whineGain.gain.setTargetAtTime(on ? 0.008 : 0, now, 0.12);
  }

  /** Your shot landed. */
  hit(missile: boolean): void { if (this.ctx) { this.tone(missile ? 1500 : 2100, 0.05, 0.16); if (missile) this.burst(2600, 0.35, 0.8); } }
  kill(): void { if (this.ctx) { this.tone(880, 0.09, 0.15); setTimeout(() => this.tone(1320, 0.16, 0.15), 90); this.burst(500, 1.4, 1.1); } }
  hurt(): void { if (this.ctx) this.burst(1500, 0.5, 1.2); }
  ring(): void { if (this.ctx) { this.tone(660, 0.08, 0.13); setTimeout(() => this.tone(990, 0.14, 0.13), 70); } }
  radio(): void { if (this.ctx) this.burst(5000, 0.07, 0.25); }

  /** `pan`: -1 left, 1 right. */
  private fade(volume: number, seconds: number, pan = 0): GainNode {
    const c = this.ctx!, g = c.createGain(), side = c.createStereoPanner();
    side.pan.value = pan;
    g.gain.setValueAtTime(volume, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + seconds);
    g.connect(side).connect(this.out);
    return g;
  }
  private tone(hz: number, seconds: number, volume: number): void {
    const c = this.ctx!, o = c.createOscillator();
    o.type = 'square'; o.frequency.value = hz;
    o.connect(this.fade(volume, seconds)); o.start(); o.stop(c.currentTime + seconds);
  }
  private burst(hz: number, seconds: number, volume: number, pan = 0): void {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(hz, c.currentTime); f.frequency.exponentialRampToValueAtTime(hz / 8, c.currentTime + seconds);
    s.connect(f).connect(this.fade(volume, seconds, pan)); s.start(0, Math.random()); s.stop(c.currentTime + seconds);
  }

  gun(): void { if (this.ctx) { this.burst(2400, 0.06, 0.35); this.burst(260, 0.09, 0.5); } }
  /** Another jet tearing past. */
  flyby(pan: number): void { if (this.ctx) this.burst(3800, 0.9, 0.9, pan); }
  /** Mission won. */
  fanfare(): void { if (this.ctx) [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, i === 3 ? 0.6 : 0.18, 0.12), i * 150)); }
  launch(): void { if (this.ctx) this.burst(3000, 0.9, 0.5); }
  /** Far explosions arrive later, duller and quieter. */
  boom(distance: number, pan = 0): void {
    if (!this.ctx) return;
    const volume = Math.max(0.08, 1.3 - distance / 2500);
    setTimeout(() => { this.burst(Math.max(250, 1100 - distance / 4), 1.6, volume, pan); if (distance < 1200) this.burst(140, 2.2, volume, pan); }, Math.min(900, distance / 3));
  }

  /** Thunder: later and duller the further away. Quicker than real sound, or it would arrive half a minute late. */
  thunder(distance: number, pan = 0): void {
    if (!this.ctx) return;
    const near = 1 - distance / 11000;
    setTimeout(() => { this.burst(260 + near * 500, 2.2, 0.25 + near * 0.6, pan); this.burst(110, 4.5, 0.4 + near * 0.5, pan * 0.5); }, distance / 2.2);
  }

  /** Lock tone, and a missile alarm that quickens as it closes. */
  update(missileDistance: number | null, lock: number): void {
    const now = this.ctx?.currentTime ?? 0;
    if (!this.ctx || now < this.nextBeep) return;
    if (missileDistance !== null) {
      this.tone(1150, 0.07, 0.3);
      this.nextBeep = now + Math.min(0.4, Math.max(0.09, missileDistance / 4500));
    } else if (lock >= 1) { this.tone(820, 0.11, 0.07); this.nextBeep = now + 0.12; }
    else if (lock > 0.05) { this.tone(620, 0.05, 0.07); this.nextBeep = now + 0.24; }
  }
}
