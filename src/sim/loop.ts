/**
 * Runs the game rules at a fixed rate whatever the monitor's refresh rate.
 * Returns how far we are (0..1) into the next step, for smooth drawing.
 */
export class FixedLoop {
  private left = 0;
  constructor(readonly step: number, readonly maxFrame = 0.1) {}

  advance(frameSeconds: number, tick: () => void): number {
    // After a long pause, slow down rather than trying to catch up.
    this.left += Math.min(Math.max(0, frameSeconds), this.maxFrame);
    while (this.left >= this.step - 1e-9) {
      tick();
      this.left -= this.step;
    }
    return Math.min(1, Math.max(0, this.left / this.step));
  }
}
