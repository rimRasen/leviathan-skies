import * as THREE from 'three';
import { SUN } from './atmosphere';
import type { Look } from './mood';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Models made in Blender by the scripts in art/. Loaded once, before the game starts.

const JETS = ['kestrel', 'swift', 'hammer', 'kite', 'jackal', 'bolt', 'ace', 'lancer', 'ox', 'dart'];
const files = new Map<string, THREE.Group>();

const loader = new GLTFLoader(), loading = new Map<string, Promise<void>>();
/** Loads one file, once. A failed download can be tried again. */
export function loadModel(n: string): Promise<void> {
  let job = loading.get(n);
  if (!job) {
    job = loader.loadAsync(`${import.meta.env.BASE_URL}models/${n}.glb`).then(({ scene }) => {
      scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (m?.map) m.map.anisotropy = 8;
      });
      files.set(n, scene);
    });
    job.catch(() => loading.delete(n));
    loading.set(n, job);
  }
  return job;
}
export const hasModel = (n: string): boolean => files.has(n);

/** What every flight needs. Leviathans after the first load when their mission is picked. */
export async function loadModels(progress: (share: number) => void): Promise<void> {
  const names = [...JETS.map((j) => `jet-${j}`), 'ground', 'flagship', 'nature', 'cockpit', 'scenery', 'rocks', 'wonders'];
  let done = 0;
  await Promise.all(names.map(async (n) => {
    await loadModel(n);
    progress(++done / names.length);
  }));
}

/** A copy of one named part. Materials called `lamp` or `inner` carry their own light, and the sun doesn't reach them.
 * Shapes and pictures are shared; materials are its own, so it can flash or burn alone. */
export function part(file: string, name: string, own = new Map<THREE.Material, THREE.Material>()): THREE.Object3D {
  const found = files.get(file)?.getObjectByName(name);
  if (!found) throw new Error(`Model ${file}/${name} is missing. Run the scripts in art/.`);
  const copy = found.clone(true);
  copy.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const from = mesh.material as THREE.MeshStandardMaterial;
    if (!own.has(from)) own.set(from, /^(lamp|inner)/.test(from.name) ? new THREE.MeshBasicMaterial({ name: from.name, color: from.color, map: from.map, vertexColors: from.vertexColors }) : from.clone());
    mesh.material = own.get(from)!;
  });
  return copy;
}
export const partNames = (file: string): string[] => files.get(file)!.children.map((c) => c.name);
export const shapeOf = (file: string, name: string): THREE.Mesh => {
  let mesh: THREE.Mesh | null = null;
  files.get(file)!.getObjectByName(name)!.traverse((o) => { if ((o as THREE.Mesh).isMesh) mesh ??= o as THREE.Mesh; });
  return mesh!;
};

/** What shiny surfaces reflect: sky above, haze at the horizon, land below, and the sun. Call `dispose` on the old one. */
export function skyReflections(renderer: THREE.WebGLRenderer, l: Look): THREE.Texture {
  const scene = new THREE.Scene(), make = new THREE.PMREMGenerator(renderer), colour = (hex: number): { value: THREE.Color } => ({ value: new THREE.Color(hex) });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { sun: { value: SUN }, horizon: colour(l.horizon), zenith: colour(l.zenith), glow: colour(l.light), land: colour(l.groundLight), size: { value: Math.min(1, l.size) } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 sun, horizon, zenith, glow, land; uniform float size; void main() {
      vec3 n = normalize(d);
      vec3 c = n.y > 0.0 ? mix(horizon * 1.15, zenith, pow(n.y, 0.55)) : mix(horizon * 0.7, land, pow(-n.y, 0.4));
      float s = max(dot(n, sun), 0.0);
      gl_FragColor = vec4(c + glow * size * (pow(s, 8.0) * 0.5 + pow(s, 900.0) * 60.0), 1.0);
    }`,
  }));
  scene.add(ball);
  const out = make.fromScene(scene, 0.01).texture;
  make.dispose(); ball.geometry.dispose(); (ball.material as THREE.Material).dispose();
  return out;
}
