import * as THREE from 'three';
import { rocks, type Rock } from '../sim/landmarks';
import { CLOUD_SHADOW, REGION, shared } from './atmosphere';
import { LAND_LIGHT, SHADED_LIGHTS } from './landmap';
import { shapeOf } from './models';
import { CLIFF, pictures } from './terrain';

/** Coloured like the cliffs of the ground they stand on, with snow on top up high. */
function stone(): THREE.Material {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uNoise: shared.uNoise, uShadow: shared.uShadow, uLand: shared.uLand, uRegion: shared.uRegion, uRock: pictures().uRock });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt, vUp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvAt = (instanceMatrix * vec4(transformed, 1.0)).xyz; vUp = mat3(instanceMatrix) * objectNormal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uNoise, uRock; varying vec3 vAt, vUp;\nvec3 rgb(float r, float g, float b) { return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }\n' + REGION)
      .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${CLOUD_SHADOW}\n${LAND_LIGHT}`)
      .replace('#include <color_fragment>', `
        vec3 up = normalize(vUp); float h = vAt.y, high = smoothstep(450.0, 950.0, h);
        vec3 fine = texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * vAt.xz / 290.0).rgb, mid = texture2D(uNoise, vAt.zx / 1130.0).rgb, wide = texture2D(uNoise, vAt.xz / 9700.0).rgb;
        vec4 land = regionOf(vAt.xz);
        ${CLIFF}
        vec3 c = mix(cliff, rock, high) * (0.1 + light * 1.2);
        vec2 na = (ra.rg - 0.5) * 1.5 + (ra2.rg - 0.5) * 1.3, nb = (rb.rg - 0.5) * 1.5 + (rb2.rg - 0.5) * 1.3;
        vec3 push = side.x * vec3(0.0, -na.y, na.x) + side.y * vec3(nb.x, -nb.y, 0.0);
        c = mix(c, rgb(118.0, 112.0, 72.0) * (0.6 + fine.r * 0.7), smoothstep(0.72, 0.9, up.y) * (1.0 - high) * 0.8 * (1.0 - land.a) * (1.0 - land.b * 0.8));
        c = mix(c, vec3(0.80, 0.85, 0.92), smoothstep(1050.0, 1350.0, h + smoothstep(0.1, 0.9, land.g) * 1500.0 - land.b * 700.0 - land.a * 2500.0) * smoothstep(0.45, 0.7, up.y));
        c *= 0.75 + 0.35 * clamp(up.y + 0.5, 0.0, 1.0);
        c = mix(c * 0.35, c, smoothstep(-1.0, 4.0, h)); // wet at the waterline
        vec2 landSky = landLight(vAt); landSky.y = mix(0.35, 1.0, landSky.y);
        diffuseColor.rgb = c;`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(normalize(up + push), 0.0)).xyz);')
      .replace('#include <lights_fragment_begin>', SHADED_LIGHTS);
  };
  return m;
}

/** Draws the formations around the player. Small ones stop sooner. */
export class Rocks {
  readonly group = new THREE.Group();
  low = false;
  private kinds = new Map<string, { mesh: THREE.InstancedMesh; list: Rock[]; reach: number }>();
  private at = new THREE.Vector3(Infinity, 0, 0);

  constructor() {
    const material = stone();
    for (const kind of ['crag', 'crag2', 'spire', 'mesa', 'arch']) {
      const list = rocks.filter((r) => r.kind === kind), mesh = new THREE.InstancedMesh(shapeOf('rocks', kind).geometry, material, list.length);
      mesh.frustumCulled = false; mesh.count = 0;
      this.kinds.set(kind, { mesh, list, reach: kind === 'mesa' || kind === 'arch' ? 30000 : kind === 'spire' ? 12000 : 9000 });
      this.group.add(mesh);
    }
  }
  update(eye: THREE.Vector3): void {
    if (Math.hypot(eye.x - this.at.x, eye.z - this.at.z) < 250) return;
    this.at.copy(eye);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    for (const { mesh, list, reach } of this.kinds.values()) {
      let n = 0; const far = this.low ? reach * 0.5 : reach;
      for (const r of list) {
        if (Math.hypot(r.x - eye.x, r.z - eye.z) > far) continue;
        mesh.setMatrixAt(n++, m.compose(p.set(r.x, r.y, r.z), q.setFromEuler(e.set(r.lean, r.turn, 0, 'YXZ')), s.setScalar(r.size)));
      }
      mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
