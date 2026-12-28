#[compute]
#version 450
// Lays haze, sunbeams, rain and clouds over the finished solid scene, at full size. Edges stay sharp, because each point takes cloud only from neighbours at its own distance.
layout(local_size_x = 8, local_size_y = 8) in;
#include "cloud_data.glslinc"
#include "air.glslinc"
layout(set = 0, binding = 1) uniform sampler2D depth_map;
layout(set = 0, binding = 2) uniform sampler2D front;
layout(set = 0, binding = 3) uniform sampler2D where;
layout(set = 0, binding = 4, rgba16f) uniform restrict image2D scene;
void main() {
	ivec2 to = ivec2(gl_GlobalInvocationID.xy), n = imageSize(scene), half_ = textureSize(front, 0);
	if (to.x >= n.x || to.y >= n.y) return;
	vec2 uv = (vec2(to) + 0.5) / vec2(n); vec3 way = ray(uv), dir = normalize(way);
	float d = texelFetch(depth_map, to, 0).r, reach = d <= 0.0 ? 60000.0 : min(deep(d) * length(way), 60000.0);
	vec2 q = uv * vec2(half_) - 0.5, f = fract(q); ivec2 i = ivec2(floor(q));
	vec4 c = vec4(0.0), w = vec4(0.0); float sum = 0.0;
	for (int k = 0; k < 4; k++) {
		ivec2 o = ivec2(k & 1, k >> 1), t = clamp(i + o, ivec2(0), half_ - 1); vec2 g = mix(1.0 - f, f, vec2(o));
		vec4 z = texelFetch(where, t, 0); float good = (g.x * g.y + 0.001) / (0.02 + abs(z.x - reach) / reach);
		c += texelFetch(front, t, 0) * good; w += z * good; sum += good;
	}
	c /= sum; w /= sum;
	vec3 s = imageLoad(scene, to).rgb; vec3 air = haze_colour(dir);
	// Where cloud or a hull keeps the sun out, the air glows less: that is what makes beams visible.
	float dim = 1.0 - (1.0 - w.z) * u.sun.w;
	if (d <= 0.0) {
		float low = haze_amount(dir * 16000.0, u.eye.y);
		s *= mix(1.0, dim, low);
	} else {
		float much = haze_depth(dir * reach, u.eye.y), last = smoothstep(27000.0, 38000.0, reach);
		// Blue light is scattered most: far shapes turn blue in shade, and what is bright turns warm.
		vec3 left = exp(-much * vec3(0.82, 1.0, 1.28)) * (1.0 - last);
		s = s * left + air * dim * (1.0 - left);
	}
	s = mix(s, u.haze_horizon.xyz * 0.62, w.w * 0.75);
	imageStore(scene, to, vec4(s * c.a + c.rgb, 1.0));
}
