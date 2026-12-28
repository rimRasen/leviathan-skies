import * as THREE from 'three';
import type { FeelTuning } from '../data/tuning';
import type { JetState } from '../sim/flight';
import { ease, lerp, smoothstep } from '../sim/math';
import { groundAt } from '../sim/world';

/** Follows behind the jet. It trails the nose. */
export class ChaseCamera {
  private view = new THREE.Quaternion();
  private distance = 0;
  private speed = 0;
  private fresh = true;
  /** V steps through these. 'nose' is the clear view: no jet and no cockpit. */
  mode: 'chase' | 'cockpit' | 'nose' = 'chase';
  get inside(): boolean { return this.mode !== 'chase'; }
  /** Where the pilot's eyes are in the jet. */
  readonly eye = new THREE.Vector3(0, 1, -5);
  /** Which way the head is turned, relative to the jet. */
  readonly head = new THREE.Quaternion();

  constructor(readonly camera: THREE.PerspectiveCamera, private feel: FeelTuning) {}

  private jolt = 0;

  private fromInside(jetPos: THREE.Vector3, jetRot: THREE.Quaternion, jet: JetState, lookX: number, lookY: number, time: number, dt: number, focus: THREE.Vector3 | null): void {
    const cam = this.camera, own = this.mode === 'cockpit', want = new THREE.Euler(0, 0, 0, 'YXZ');
    cam.position.copy(jetPos).add(this.eye.clone().applyQuaternion(jetRot));
    if (focus) {
      // Turn the head towards the target, as far as a neck goes.
      const d = focus.clone().sub(cam.position).applyQuaternion(jetRot.clone().invert());
      want.set(THREE.MathUtils.clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.6, 1.3), THREE.MathUtils.clamp(Math.atan2(-d.x, -d.z), -2.5, 2.5), 0, 'YXZ');
    }
    want.x = THREE.MathUtils.clamp(want.x - lookY * 1.1, -0.9, 1.4); want.y -= lookX * 2.6;
    // Angles, not the shortest turn, so the head never swings through the seat.
    const e = ease(dt, focus ? 0.12 : 0.07);
    this.neck.x += (want.x - this.neck.x) * e; this.neck.y += (want.y - this.neck.y) * e;
    this.head.setFromEuler(new THREE.Euler(this.neck.x, this.neck.y, 0, 'YXZ'));
    this.view.copy(jetRot); this.distance = this.feel.cameraDistance; this.speed = jet.speed;
    cam.quaternion.copy(jetRot).multiply(this.head);
    this.jolt *= 1 - ease(dt, 0.16);
    const shake = this.feel.shake * (0.013 * this.jolt + 0.001 * smoothstep(300, 600, jet.speed) + 0.003 * jet.highG + 0.005 * jet.stall);
    cam.rotateX(shake * (Math.sin(time * 47) + Math.sin(time * 71.3)));
    cam.rotateY(shake * (Math.sin(time * 53.7) + Math.sin(time * 83.1)));
    // A fixed-looking frame round you needs a steadier view than the chase camera's.
    cam.fov = own ? 66 + 6 * this.feel.speedFov * smoothstep(150, 600, jet.speed) : this.wide(jet.speed);
    cam.near = own ? 2.2 : 1; // from the cockpit, skips the jet's own canopy frame
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
  private neck = { x: 0, y: 0 };
  /** The view opens up with speed, as much as the player wants. */
  private wide(speed: number): number { return lerp(this.feel.fovSlow, this.feel.fovFast, this.feel.speedFov * smoothstep(120, 600, speed)); }

  reset(): void { this.fresh = true; this.jolt = 0; }
  /** Shake from an impact. 1 is a direct hit on you. */
  kick(amount: number): void { this.jolt = Math.min(1.5, Math.max(this.jolt, amount)); }

  update(jetPos: THREE.Vector3, jetRot: THREE.Quaternion, jet: JetState, lookX: number, lookY: number, time: number, dt: number, crashed: boolean, focus: THREE.Vector3 | null): void {
    if (this.inside && !crashed) { this.fromInside(jetPos, jetRot, jet, lookX, lookY, time, dt, focus); return; }
    const target = focus ? this.view.clone() : jetRot;
    if (this.fresh) { this.view.copy(target); this.speed = jet.speed; this.distance = this.feel.cameraDistance; this.fresh = false; }
    // In a post-stall flip the camera holds still, so you see the jet turn over in front of you.
    this.view.slerp(target, ease(dt, lerp(this.feel.cameraLag, 4, smoothstep(0, 0.5, jet.postStall))));

    if (focus && !crashed) {
      // Look past the jet at the target, keeping the horizon the way the jet has it.
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.view);
      const look = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(jetPos, focus, up));
      this.view.slerp(look, ease(dt, 0.09));
    }

    // Fall behind when speeding up, close in when braking.
    this.speed += (jet.speed - this.speed) * ease(dt, 0.6);
    const push = crashed ? 110 : THREE.MathUtils.clamp((jet.speed - this.speed) * 0.16, -5, 8);
    this.distance += (this.feel.cameraDistance + push - this.distance) * ease(dt, crashed ? 0.35 : 0.15);

    const cam = this.camera;
    cam.near = 1;
    cam.quaternion.copy(this.view);
    if (lookX || lookY) cam.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-lookY * 1.2, -lookX * 2.6, 0, 'YXZ')));
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    cam.position.copy(jetPos);
    cam.position.addScaledVector(back, this.distance).addScaledVector(up, this.feel.cameraHeight + (crashed ? this.distance * 0.25 : 0));
    cam.position.y = Math.max(cam.position.y, groundAt(cam.position.x, cam.position.z) + 3);

    const low = 1 - smoothstep(20, 220, jetPos.y - groundAt(jetPos.x, jetPos.z));
    this.jolt *= 1 - ease(dt, 0.16);
    const shake = crashed ? 0 : this.feel.shake * (0.013 * this.jolt + 0.0012 * smoothstep(300, 600, jet.speed) + 0.0016 * low * smoothstep(150, 350, jet.speed) + 0.004 * jet.highG + 0.005 * jet.stall);
    cam.rotateX(shake * (Math.sin(time * 47) + Math.sin(time * 71.3)));
    cam.rotateY(shake * (Math.sin(time * 53.7) + Math.sin(time * 83.1)));

    cam.fov = this.wide(jet.speed);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
