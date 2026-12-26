/** Battle music made in code: drums, a driving bass and slow chords. It thickens when a fight gets close. */
const BPM = 138, STEP = 60 / BPM / 4;
// Four bars, in semitones from D: minor chords that rise and fall back.
const CHORDS = [[0, 3, 7, 12], [-4, 0, 3, 8], [3, 7, 10, 15], [-2, 2, 5, 10]];
const BASS = [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1];
const LEAD = [[12, 0, 0, 15, 0, 0, 14, 0, 12, 0, 0, 0, 7, 0, 10, 0], [8, 0, 0, 12, 0, 0, 15, 0, 12, 0, 0, 0, 8, 0, 7, 0], [15, 0, 0, 19, 0, 0, 17, 0, 15, 0, 0, 0, 10, 0, 14, 0], [14, 0, 0, 17, 0, 0, 14, 0, 10, 0, 0, 0, 5, 0, 7, 0]];
const hz = (semitone: number): number => 73.42 * 2 ** (semitone / 12); // D2

export class Music {
  readonly out: GainNode;
  private step = 0;
  private next = 0;
  private heat = 0; // 0 quiet cruise, 1 full fight
  constructor(private c: AudioContext, private noise: AudioBuffer, to: AudioNode) {
    this.out = c.createGain(); this.out.gain.value = 0; this.out.connect(to);
  }

  /** Call every frame. `heat`: how intense the fight is, 0 to 1. */
  update(playing: boolean, heat: number, volume: number): void {
    const now = this.c.currentTime;
    this.out.gain.setTargetAtTime(playing ? volume : 0, now, 0.3);
    this.heat += (heat - this.heat) * 0.01;
    if (!playing || volume <= 0) { this.next = 0; return; }
    if (this.next < now) this.next = now + 0.05;
    while (this.next < now + 0.2) { this.play(this.next); this.next += STEP; this.step = (this.step + 1) % 128; }
  }

  private play(at: number): void {
    const s = this.step % 16, bar = Math.floor(this.step / 16) % 4, chord = CHORDS[bar], hot = this.heat;
    if (s === 0) for (const n of chord) this.note(hz(n + 12), at, STEP * 15, 0.035, 'sawtooth', 700 + 900 * hot, 0.25);
    if (hot > 0.25 && BASS[s]) this.note(hz(chord[0] - (chord[0] > 2 ? 12 : 0)), at, STEP * 0.9, 0.13, 'sawtooth', 320 + 500 * hot, 0.005);
    if (s === 0 || s === 8 || (hot > 0.6 && (s === 6 || s === 11))) this.kick(at);
    if (hot > 0.25 && s % 8 === 4) this.hiss(at, 0.16, 1700, 0.17);
    if (hot > 0.25 && s % 2 === 0) this.hiss(at, 0.035, 8000, s % 4 === 2 ? 0.07 : 0.035);
    const lead = LEAD[bar][s];
    if (hot > 0.6 && this.step >= 64 && lead) this.note(hz(lead + 24), at, STEP * 3, 0.05, 'square', 2200, 0.01);
  }
  private note(f: number, at: number, seconds: number, volume: number, type: OscillatorType, cutoff: number, attack: number): void {
    const c = this.c, o = c.createOscillator(), filter = c.createBiquadFilter(), g = c.createGain();
    o.type = type; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 10;
    filter.type = 'lowpass'; filter.frequency.value = cutoff;
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(volume, at + attack); g.gain.linearRampToValueAtTime(0.0001, at + seconds);
    o.connect(filter).connect(g).connect(this.out); o.start(at); o.stop(at + seconds + 0.02);
  }
  private kick(at: number): void {
    const c = this.c, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(150, at); o.frequency.exponentialRampToValueAtTime(42, at + 0.14);
    g.gain.setValueAtTime(0.42, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.24);
    o.connect(g).connect(this.out); o.start(at); o.stop(at + 0.25);
  }
  private hiss(at: number, seconds: number, cutoff: number, volume: number): void {
    const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'highpass'; f.frequency.value = cutoff;
    g.gain.setValueAtTime(volume, at); g.gain.exponentialRampToValueAtTime(0.001, at + seconds);
    s.connect(f).connect(g).connect(this.out); s.start(at, Math.random()); s.stop(at + seconds);
  }
}
