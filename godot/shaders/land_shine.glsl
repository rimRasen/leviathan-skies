#[compute]
#version 450
// For the whole map: where mountains leave the sun free (red), and how much open sky each place sees (green).
layout(local_size_x = 8, local_size_y = 8) in;
layout(set = 0, binding = 0, rgba8) uniform restrict writeonly image2D result;
layout(set = 0, binding = 1) uniform sampler2D height;
layout(push_constant) uniform Ask { vec3 sun; float span; } ask;
float at(vec2 p) { return textureLod(height, p, 0.0).r; }
void main() {
	ivec2 p = ivec2(gl_GlobalInvocationID.xy), n = imageSize(result);
	if (p.x >= n.x || p.y >= n.y) return;
	vec2 uv = (vec2(p) + 0.5) / vec2(n), way = normalize(ask.sun.xz);
	float here = at(uv) + 6.0, sun = 1.0, t = 50.0, rise = ask.sun.y / length(ask.sun.xz);
	for (int i = 0; i < 60; i++) { sun = min(sun, 0.5 + (here + t * rise - at(uv + way * t / ask.span)) / (t * 0.035 + 10.0)); t *= 1.095; }
	float shut = 0.0;
	for (int k = 0; k < 8; k++) {
		float a = float(k) * 0.7854 + 0.3, top = 0.0, r = 70.0; vec2 d = vec2(cos(a), sin(a));
		for (int i = 0; i < 6; i++) { top = max(top, (at(uv + d * r / ask.span) - here) / r); r *= 1.9; }
		shut += top / sqrt(1.0 + top * top);
	}
	imageStore(result, p, vec4(smoothstep(0.0, 1.0, sun), clamp(1.0 - shut / 8.0 * 1.35, 0.0, 1.0), 0.0, 1.0));
}
