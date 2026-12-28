shader_type canvas_item;
// Water on the glass: beads that sit, and beads that the wind drives outwards in trails. Each bends the picture behind it like a lens.
uniform sampler2D screen : hint_screen_texture, filter_linear_mipmap, repeat_disable;
uniform float wet = 0.0;   // 0 dry, 1 streaming
uniform float speed = 0.0; // 0 to 1
uniform float clock = 0.0;
float rnd(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// xy: how the picture is bent, z: how much of a drop
vec3 beads(vec2 p, float cells, float share) {
	vec2 q = p * cells, id = floor(q), f = fract(q) - 0.5; float r = rnd(id);
	float t = fract(clock * (0.12 + r * 0.2) + r * 7.0), size = (0.12 + 0.26 * rnd(id + 3.7)) * smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.45, t);
	if (rnd(id + 9.1 + floor(clock * (0.12 + r * 0.2) + r * 7.0)) > share) return vec3(0.0);
	vec2 o = f - (vec2(rnd(id + 1.3), rnd(id + 5.9)) - 0.5) * 0.5; o.y *= 0.85; float d = length(o) / max(size, 0.001);
	return d < 1.0 ? vec3(-o / max(size, 0.001) * d, 1.0 - d * d * d) : vec3(0.0);
}
vec3 runs(vec2 p, float share) {
	// Lanes that point away from the middle, where the air comes from.
	float turn = atan(p.y, p.x), out_ = length(p), lanes = 74.0, lane = floor(turn / 6.2832 * lanes), r = rnd(vec2(lane, 3.0));
	if (r > share) return vec3(0.0);
	float across = (fract(turn / 6.2832 * lanes) - 0.5) * out_ * 6.2832 / lanes, wobble = sin(out_ * 40.0 + r * 40.0) * 0.004, x = across + wobble;
	float head = fract(clock * (0.35 + speed * 0.9) * (0.5 + r) + r * 13.0) * 1.5, behind = head - out_;
	float wide = 0.007 * smoothstep(0.32, 0.0, behind) * step(0.0, behind);
	float d = abs(x) / max(wide, 0.0001);
	return d < 1.0 ? vec3(-sign(x) * d * d, 0.0, (1.0 - d * d) * 0.8) : vec3(0.0);
}
void fragment() {
	vec2 size = 1.0 / SCREEN_PIXEL_SIZE, p = (SCREEN_UV - 0.5) * vec2(size.x / size.y, 1.0);
	vec3 b = beads(p, 26.0, wet * 0.30 * (1.0 - speed * 0.6)) + beads(p + 7.3, 60.0, wet * 0.34) + runs(p, wet * (0.15 + 0.45 * speed)) * smoothstep(0.12, 0.35, length(p));
	if (b.z <= 0.001) discard;
	vec2 to = SCREEN_UV + b.xy * vec2(0.022 * size.y / size.x, 0.022);
	vec3 c = textureLod(screen, clamp(to, 0.001, 0.999), 1.0).rgb;
	COLOR = vec4(c * (0.94 + 0.14 * b.z), smoothstep(0.0, 0.25, b.z) * 0.85);
}
