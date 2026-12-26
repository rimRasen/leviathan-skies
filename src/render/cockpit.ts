import * as THREE from 'three';
import type { Hud } from '../hud/hud';
import type { World } from '../sim/world';
import { SUN } from './atmosphere';
import type { ChaseCamera } from './camera';
import { part, partNames } from './models';

/** The cockpit round the pilot (model: art/cockpit.py). It has a scene of its own, drawn over the finished world,
 *  so it stays rock steady far from the map's centre and nothing outside can poke into it. */
export class Cockpit {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(66, 1, 0.03, 10);
  private sun = new THREE.DirectionalLight(0xffffff, 3);
  private soft = new THREE.HemisphereLight(0xffffff, 0x555555, 1);
  private stick: THREE.Object3D | null = null;
  private throttle: THREE.Object3D | null = null;
  private screens: { ctx: CanvasRenderingContext2D; map: THREE.CanvasTexture; kind: 'radar' | 'flight' | 'weapons' }[] = [];
  private frame = 0;
  private last = new THREE.Quaternion(); private pull = 0; private roll = 0;

  constructor() {
    const own = new Map<THREE.Material, THREE.Material>();
    for (const name of partNames('cockpit')) {
      const node = part('cockpit', name, own);
      node.traverse((o) => { o.castShadow = o.receiveShadow = true; });
      if (name === 'stick') this.stick = node;
      if (name === 'throttle') this.throttle = node;
      this.scene.add(node);
    }
    // Same place and tilt as in art/cockpit.py.
    const panel = new THREE.Group();
    panel.position.set(0, -0.36, -0.74); panel.rotation.x = (-24 * Math.PI) / 180;
    ([['radar', -0.255, 0], ['flight', 0, -0.035], ['weapons', 0.255, 0]] as const).forEach(([kind, x, y]) => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 384;
      const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.205, 0.205), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
      glass.position.set(x, y, 0);
      panel.add(glass); this.screens.push({ ctx: canvas.getContext('2d')!, map, kind });
    });
    // The head-up display's glass: a faint green tint.
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.165), new THREE.MeshBasicMaterial({ color: 0x4dff9a, transparent: true, opacity: 0.035, depthWrite: false }));
    pane.position.set(0, -0.085, -0.84);
    const light = new THREE.PointLight(0x9fe8d0, 0.05, 1.2); light.position.set(0, -0.3, -0.45); // from the screens
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(1024, 1024); this.sun.shadow.normalBias = 0.004;
    Object.assign(this.sun.shadow.camera, { left: -1.3, right: 1.3, top: 1.3, bottom: -1.3, near: 0.5, far: 6 });
    this.scene.add(panel, pane, light, this.sun, this.sun.target, this.soft);
  }

  update(world: World, hud: Hud, chase: ChaseCamera, jetRot: THREE.Quaternion, sun: THREE.DirectionalLight, soft: THREE.HemisphereLight, env: THREE.Texture | null, dt: number, low: boolean): void {
    const jet = world.jet, back = jetRot.clone().invert(), c = this.camera;
    c.fov = chase.camera.fov; c.aspect = chase.camera.aspect; c.updateProjectionMatrix();
    c.quaternion.copy(back).multiply(chase.camera.quaternion);
    // The body sinks into the seat under load.
    c.position.set(0, -0.012 * Math.max(0, Math.min(2.5, (jet.gLoad - 1) / 3)), 0.02 * jet.throttle);
    this.sun.position.copy(SUN).applyQuaternion(back).multiplyScalar(3);
    this.sun.color.copy(sun.color); this.sun.intensity = sun.intensity * (1 - 0.8 * world.player.cover); this.sun.castShadow = !low;
    this.soft.color.copy(soft.color); this.soft.groundColor.copy(soft.groundColor); this.soft.intensity = soft.intensity;
    this.scene.environment = env; this.scene.environmentIntensity = 0.35;
    if (dt > 0) {
      // Stick and throttle follow what the jet is doing.
      const turn = this.last.invert().multiply(jetRot), k = (2 * Math.sign(turn.w || 1)) / dt, e = Math.min(1, dt * 8);
      if (dt < 0.2) { this.pull += (THREE.MathUtils.clamp(turn.x * k * 0.35, -0.22, 0.22) - this.pull) * e; this.roll += (THREE.MathUtils.clamp(turn.z * k * 0.1, -0.25, 0.25) - this.roll) * e; }
      this.last.copy(jetRot);
    }
    this.stick?.rotation.set(this.pull, 0, this.roll);
    if (this.throttle) this.throttle.rotation.x = 0.45 - jet.throttle * 0.9;
    // One screen per frame is plenty.
    const s = this.screens[this.frame++ % 3];
    hud.screen(s.ctx, s.kind, world); s.map.needsUpdate = true;
  }
  draw(r: THREE.WebGLRenderer): void {
    const auto = r.autoClear;
    r.autoClear = false; r.clearDepth();
    r.render(this.scene, this.camera);
    r.autoClear = auto;
  }
}
