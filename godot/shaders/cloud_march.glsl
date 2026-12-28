#[compute]
#version 450
// Clouds you can fly through, at half size: for each point a ray is walked through the same balls of cloud that hide jets from missiles
// in the rules (sim/Clouds.cs). Also how much sunlight the air along the way gets, which makes sunbeams, and curtains of rain.
layout(local_size_x = 8, local_size_y = 8) in;
#include "cloud_data.glslinc"
#include "air.glslinc"
layout(set = 0, binding = 1) uniform sampler2D depth_map;
layout(set = 0, binding = 2) uniform sampler3D field;  // how deep inside a ball of cloud, 0..1
layout(set = 0, binding = 3) uniform sampler3D gap;    // clear metres to the nearest cloud, 0..1
layout(set = 0, binding = 4) uniform sampler3D detail; // red: billows, green: wisps
layout(set = 0, binding = 5) uniform sampler2D shadow_map;
layout(set = 0, binding = 6, rgba16f) uniform restrict writeonly image2D front; // light, and what still shows through
layout(set = 0, binding = 7, rgba16f) uniform restrict writeonly image2D where; // metres to the solid thing behind, metres to the cloud, sunlit share of the air, rain

float shape(vec3 p) { return textureLod(field, (p - u.box_from.xyz) / u.box_size.xyz, 0.0).r; }
// The balls themselves are too round: noise pushes their outline about.
vec3 bend(vec3 p, float far) { vec4 n = textureLod(detail, p.zxy / 2300.0, clamp(far / 9000.0, 0.0, 2.0)); return p + (vec3(n.r, n.g * 0.5, n.r * 0.6 + n.g * 0.4) - vec3(0.42, 0.22, 0.42)) * vec3(210.0, 120.0, 210.0); }
float density(vec3 p, float far) {
	vec3 q = bend(p, far);
	float v = shape(q);
	if (v <= 0.002) return 0.0;
	float lod = clamp(far / 6000.0, 0.0, 3.0);
	vec2 n = textureLod(detail, p / 870.0, lod).rg;
	float fine = textureLod(detail, p / 210.0, lod + 0.5).r, finest = far < 2500.0 ? textureLod(detail, p / 57.0, 0.0).r : 0.5;
	// The edges are eaten away in billows, the middle stays whole. Underneath they fray, on top they are crisp.
	float worn = v - (1.0 - n.r) * 0.42 - (1.0 - n.g) * 0.10 - (1.0 - fine) * 0.17 * (1.0 - smoothstep(4000.0, 14000.0, far)) - (1.0 - finest) * 0.08 * (1.0 - smoothstep(900.0, 2500.0, far));
	return clamp(worn * 5.5, 0.0, 1.0);
}
float phase(float c, float g) { float k = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (k * sqrt(k)); }
vec3 spin(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
// Does a leviathan stand between here and the sun? `p` is relative to the eye.
float hull_shade(vec3 p) {
	if (u.hull_at.w < 0.5) return 1.0;
	vec3 o = spin(u.hull_turn, p - u.hull_at.xyz), d = spin(u.hull_turn, u.sun.xyz), a = (-u.hull_half.xyz - o) / d, b = (u.hull_half.xyz - o) / d, lo = min(a, b), hi = max(a, b);
	float into = max(max(lo.x, lo.y), max(lo.z, 0.0)), out_ = min(hi.x, min(hi.y, hi.z));
	return 1.0 - smoothstep(0.0, 60.0, out_ - into) * smoothstep(9000.0, 5000.0, into);
}
// Sunlight that gets here: light bounces about inside a cloud, so deep places are dim, not black.
vec3 lit(vec3 p, float towards) {
	float thick = 0.0, t = 0.0, stride = 26.0;
	for (int i = 0; i < 6; i++) { t += stride; thick += clamp((shape(bend(p + u.sun.xyz * t, 6000.0)) - 0.15) * 4.0, 0.0, 1.0) * stride; stride *= 1.75; }
	// Billows shade each other: without this a cloud in full sun is a flat white patch.
	thick = thick * 0.034 + density(p + u.sun.xyz * 45.0, 5000.0) * 0.9;
	float sum = 0.0, a = 1.0, b = 1.0, g = 0.8;
	for (int i = 0; i < 4; i++) { sum += a * exp(-thick * b) * mix(phase(towards, g), phase(towards, -0.25 * g), 0.5); a *= 0.52; b *= 0.30; g *= 0.6; }
	return u.sun_light.xyz * sum * 0.42;
}
// Under the clouds, seen from here towards the sun. `w` is on the map.
float under(vec3 w) {
	if (w.y > 2000.0) return 0.0;
	vec2 up = w.xz + u.sun.xz / max(u.sun.y, 0.3) * (2000.0 - w.y);
	return textureLod(shadow_map, up / 76000.0 + 0.5, 0.0).r;
}

void main() {
	ivec2 to = ivec2(gl_GlobalInvocationID.xy), n = imageSize(front);
	if (to.x >= n.x || to.y >= n.y) return;
	// Of the four real points under this one, the nearest and the furthest by turns, so that both sides of an edge are kept.
	ivec2 big = textureSize(depth_map, 0) - 1;
	float a4 = texelFetch(depth_map, min(to * 2, big), 0).r, b4 = texelFetch(depth_map, min(to * 2 + ivec2(1, 0), big), 0).r, c4 = texelFetch(depth_map, min(to * 2 + ivec2(0, 1), big), 0).r, d4 = texelFetch(depth_map, min(to * 2 + 1, big), 0).r;
	float d = ((to.x + to.y) & 1) == 0 ? max(max(a4, b4), max(c4, d4)) : min(min(a4, b4), min(c4, d4));
	vec3 way = ray((vec2(to) + 0.5) / vec2(n)), dir = normalize(way), eye = u.eye.xyz;
	float reach = d <= 0.0 ? 1e6 : deep(d) * length(way);
	float jitter = fract(52.9829189 * fract(dot(vec2(to) + 5.588238 * mod(u.eye.w, 64.0), vec2(0.06711056, 0.00583715))));

	vec3 colour = vec3(0.0);
	float clear = 1.0, at = 0.0, weight = 0.0;
	// Between the floor and the roof of the cloud layer.
	float dy = abs(dir.y) < 1e-5 ? 1e-5 : dir.y, a = (u.box_from.y - eye.y) / dy, b = (u.box_from.y + u.box_size.y - eye.y) / dy;
	float t = max(min(a, b), 0.0), end = min(max(a, b), min(reach, 38000.0));
	int steps = int(u.box_size.w);
	if (t < end) {
		float towards = dot(dir, u.sun.xyz);
		t += jitter * (9.0 + t * 0.013);
		for (int i = 0; i < steps && t < end && clear > 0.012; i++) {
			vec3 p = eye + dir * t;
			float open = textureLod(gap, (p - u.box_from.xyz) / u.box_size.xyz, 0.0).r * u.box_from.w - 130.0; // the outline may be pushed out this far
			float stride = 9.0 + t * 0.0125;
			if (open > stride) { t += open; continue; }
			float thick = density(p, t);
			if (thick > 0.0) {
				float high = clamp((p.y - u.box_from.y) / u.box_size.y, 0.0, 1.0), through = exp(-thick * stride * 0.034);
				float deep_in = shape(p); // little open sky reaches the inside
				vec3 light = lit(p, towards) * hull_shade(dir * t) * (1.0 - 0.55 * exp(-thick * 3.5)) + mix(u.ground_light.xyz, u.sky_light.xyz, 0.3 + 0.7 * high) * mix(1.0, 0.5, smoothstep(0.15, 0.8, deep_in));
				for (int k = 0; k < 8; k++) { if (u.lamp_at[k].w <= 0.0) continue; vec3 off = u.lamp_at[k].xyz - dir * t; float near = dot(off, off) / (u.lamp_at[k].w * u.lamp_at[k].w); light += u.lamp[k].xyz * exp(-near * 5.0) / (0.12 + near * 6.0); }
				colour += light * clear * (1.0 - through);
				at += t * clear * (1.0 - through); weight += clear * (1.0 - through);
				clear *= through;
			}
			t += stride;
		}
	}
	float cloud_at = weight > 0.0 ? at / weight : 1e6;
	if (weight > 0.0) colour = mix(colour, haze_colour(dir) * weight, haze_amount(dir * cloud_at, eye.y));

	// The air in between: which part of it does the sun reach? And how much rain is falling through it?
	float far = min(min(reach, cloud_at), 22000.0), sunny = 0.0, total = 0.0, rain = 0.0;
	for (int i = 0; i < 14; i++) {
		float f0 = float(i) / 14.0, f1 = float(i + 1) / 14.0, f = (float(i) + jitter) / 14.0, s = f * f * far, wide = (f1 * f1 - f0 * f0) * far;
		vec3 p = dir * s; float w = exp(-max(eye.y + p.y, 0.0) / 1700.0) * wide, cover = under(eye + p);
		sunny += w * (1.0 - cover) * hull_shade(p); total += w;
		if (u.haze_how.w > 0.0 && eye.y + p.y < 1900.0) rain += wide * smoothstep(0.25, 0.9, textureLod(shadow_map, (eye.xz + p.xz + vec2(0.25, 0.1) * (2000.0 - eye.y - p.y)) / 76000.0 + 0.5, 0.0).r);
	}
	imageStore(front, to, vec4(colour, clear));
	imageStore(where, to, vec4(min(reach, 60000.0), min(cloud_at, 60000.0), total > 0.0 ? sunny / total : 1.0, 1.0 - exp(-rain * u.haze_how.w / 6500.0)));
}
