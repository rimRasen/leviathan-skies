import * as THREE from 'three';

/** Light spilling out of bright things (sun, flames, explosions) and slightly darker corners.
 *  Works on the finished picture, because haze here is mixed in after tone mapping. */
export class Glow {
  private frame: THREE.FramebufferTexture | null = null;
  private half = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }));
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private size = new THREE.Vector2();
  private pick = this.shader(`vec3 c = vec3(0.0);
    for (int i = 0; i < 4; i++) { vec2 o = vec2(i % 2 == 0 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0) * step_; vec3 s = texture2D(tex, vUv + o).rgb; c += s * smoothstep(0.80, 1.0, max(s.r, s.g)) * (0.25 + 1.6 * clamp(max(s.r, s.g) - s.b, 0.0, 1.0)); }
    gl_FragColor = vec4(c * 0.25, 1.0);`);
  private blur = this.shader(`vec3 c = texture2D(tex, vUv).rgb * 0.204;
    for (int i = 1; i < 5; i++) { float w = i == 1 ? 0.180 : i == 2 ? 0.124 : i == 3 ? 0.066 : 0.028; vec2 o = step_ * float(i); c += (texture2D(tex, vUv + o).rgb + texture2D(tex, vUv - o).rgb) * w; }
    gl_FragColor = vec4(c, 1.0);`);
  private mix = this.shader(`vec3 g = min(texture2D(tex, vUv).rgb * 0.38 + texture2D(wide, vUv).rgb * 0.28, vec3(0.45));
    vec2 q = vUv - 0.5; float dark = smoothstep(0.35, 0.95, length(q) * 1.25) * 0.30;
    gl_FragColor = vec4(g, dark);`, true);

  private shader(body: string, over = false): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: { tex: { value: null }, wide: { value: null }, step_: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false, transparent: over,
      ...(over ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : { blending: THREE.NoBlending }),
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D tex, wide; uniform vec2 step_; void main() { ${body} }`,
    });
  }
  private pass(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, from: THREE.Texture, to: THREE.WebGLRenderTarget | null, x: number, y: number): void {
    m.uniforms.tex.value = from; m.uniforms.step_.value.set(x, y);
    this.quad.material = m;
    r.setRenderTarget(to);
    r.render(this.quad, this.camera);
  }
  draw(r: THREE.WebGLRenderer): void {
    r.getDrawingBufferSize(this.size);
    const { x: w, y: h } = this.size;
    if (!this.frame || this.frame.image.width !== w || this.frame.image.height !== h) {
      this.frame?.dispose();
      this.frame = new THREE.FramebufferTexture(w, h);
      this.frame.minFilter = this.frame.magFilter = THREE.LinearFilter;
      this.half.forEach((t, i) => { const k = i < 2 ? 4 : 16; t.setSize(Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k))); });
    }
    const auto = r.autoClear, [a, b, c, d] = this.half;
    r.autoClear = false;
    r.copyFramebufferToTexture(this.frame);
    this.pass(r, this.pick, this.frame, a, 1 / w, 1 / h);
    this.pass(r, this.blur, a.texture, b, 1 / a.width, 0); this.pass(r, this.blur, b.texture, a, 0, 1 / a.height);
    this.pass(r, this.blur, a.texture, c, 1 / c.width, 0); this.pass(r, this.blur, c.texture, d, 0, 1 / c.height);
    this.mix.uniforms.wide.value = d.texture;
    this.pass(r, this.mix, a.texture, null, 0, 0);
    r.autoClear = auto;
  }
}
