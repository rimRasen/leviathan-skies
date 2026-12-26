import * as THREE from 'three';
import type { World } from '../sim/world';

const NEXT = new THREE.Color(1.6, 1.05, 0.3), LATER = new THREE.Color(0.35, 0.55, 0.62);
/** The rings of a route: the next one bright, later ones dim, finished ones gone. */
export class RingView {
  readonly group = new THREE.Group();
  private shown: World['rings'] = [];
  update(world: World): void {
    if (this.shown !== world.rings) {
      this.shown = world.rings;
      for (const m of this.group.children as THREE.Mesh[]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
      this.group.clear();
      world.rings.forEach((r, i) => {
        const m = new THREE.Mesh(new THREE.TorusGeometry(r.size * 0.92, 3.5, 8, 64), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false }));
        // Faces along the route: from the ring before to the ring after.
        const a = world.rings[i - 1]?.pos ?? r.pos, b = world.rings[i + 1]?.pos ?? r.pos;
        m.position.set(r.pos.x, r.pos.y, r.pos.z); m.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
        m.userData.free = world.rings.length === 1; // a single ring turns to face you
        this.group.add(m);
      });
    }
    this.group.children.forEach((m, i) => {
      m.visible = i >= world.ringsDone;
      ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).color.copy(i === world.ringsDone ? NEXT : LATER);
      if (m.userData.free) m.rotation.y = Math.atan2(world.jet.pos.x - m.position.x, world.jet.pos.z - m.position.z);
    });
  }
}
