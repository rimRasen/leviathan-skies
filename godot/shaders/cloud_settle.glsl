#[compute]
#version 450
// Blends this frame's clouds with the last ones, so that few steps per ray still give a calm picture.
layout(local_size_x = 8, local_size_y = 8) in;
#include "cloud_data.glslinc"
layout(set = 0, binding = 1) uniform sampler2D front;
layout(set = 0, binding = 2) uniform sampler2D where;
layout(set = 0, binding = 3) uniform sampler2D front_was;
layout(set = 0, binding = 4) uniform sampler2D where_was;
layout(set = 0, binding = 5, rgba16f) uniform restrict writeonly image2D front_new;
layout(set = 0, binding = 6, rgba16f) uniform restrict writeonly image2D where_new;
void main() {
	ivec2 to = ivec2(gl_GlobalInvocationID.xy), n = imageSize(front_new);
	if (to.x >= n.x || to.y >= n.y) return;
	vec4 c = texelFetch(front, to, 0), w = texelFetch(where, to, 0), mean = vec4(0.0), square = vec4(0.0); vec2 air = vec2(0.0); float near = 1e9;
	for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
		ivec2 q = clamp(to + ivec2(x, y), ivec2(0), n - 1); vec4 v = texelFetch(front, q, 0), z = texelFetch(where, q, 0);
		mean += v; square += v * v; air += z.zw; near = min(near, z.y);
	}
	mean /= 9.0; square /= 9.0; air /= 9.0;
	vec3 way = ray((vec2(to) + 0.5) / vec2(n));
	float far = min(near, w.x);
	vec4 p = u.was * vec4(normalize(way) * far + u.moved.xyz, 1.0);
	vec2 uv = vec2(p.x, -p.y) / p.w * 0.5 + 0.5;
	bool usable = u.moved.w > 0.5 && p.w > 0.0 && all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0)));
	if (usable) {
		vec4 before = textureLod(front_was, uv, 0.0), air_before = textureLod(where_was, uv, 0.0), spread = sqrt(max(square - mean * mean, 0.0)) * 1.25 + 0.004;
		before = clamp(before, mean - spread, mean + spread);
		// Inside a cloud everything changes fast: trust the new picture more.
		float take = mix(0.09, 0.22, smoothstep(700.0, 60.0, near));
		c = mix(before, c, take);
		w.y = min(w.y, 60000.0);
		w.zw = mix(clamp(air_before.zw, air - 0.15, air + 0.15), air, 0.1);
	} else w.zw = air;
	imageStore(front_new, to, c); imageStore(where_new, to, w);
}
