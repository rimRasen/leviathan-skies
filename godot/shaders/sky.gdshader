shader_type sky;
// The sky: haze at the horizon, blue above, a glow round the sun or moon, high thin cloud or a closed grey ceiling, and stars. The same picture lights every surface.
#include "air.gdshaderinc"
uniform vec3 zenith : source_color;
uniform vec3 veil : source_color;
uniform vec3 disc : source_color;
uniform float cover = 0.65;
uniform float deck = 0.0;
uniform float stars = 0.0;
uniform float power = 1.0;
uniform float size = 1.0;
uniform sampler2D noise : filter_linear_mipmap, repeat_enable;

vec3 star_field(vec3 d) {
	vec3 o = vec3(0.0);
	for (int layer = 0; layer < 2; layer++) {
		vec3 p = d * (layer == 0 ? 110.0 : 230.0), c = floor(p), f = fract(p) - 0.5;
		vec3 r = fract(sin(vec3(dot(c, vec3(127.1, 311.7, 74.7)), dot(c, vec3(269.5, 183.3, 246.1)), dot(c, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
		if (r.x > (layer == 0 ? 0.055 : 0.09)) continue;
		float near = length(f - (r.yzx - 0.5) * 0.6), bright = pow(r.z, 5.0) * 3.0 + 0.25;
		o += mix(vec3(1.0, 0.82, 0.66), vec3(0.72, 0.84, 1.0), r.y) * smoothstep(0.17, 0.02, near) * bright;
	}
	// The band of the galaxy.
	float band = exp(-pow(dot(d, normalize(vec3(0.42, 0.35, 0.84))) * 3.6, 2.0));
	vec2 q = vec2(atan(d.z, d.x), d.y) * 1.3;
	return o * (1.0 + band) + vec3(0.10, 0.12, 0.17) * band * smoothstep(0.25, 0.85, texture(noise, q * 0.5).r * 0.6 + texture(noise, q * 1.7).r * 0.4);
}

void sky() {
	vec3 d = EYEDIR;
	float up = max(d.y, 0.0), s = max(dot(d, sun_dir), 0.0);
	vec3 low = haze_colour(normalize(vec3(d.x, d.y * 0.6, d.z)));
	vec3 c = mix(low, zenith * power, 1.0 - pow(1.0 - up, 3.6));
	c = mix(c, low, exp(-up * 8.0));
	c += haze_glow * (pow(s, 8.0) * 0.10 + pow(s, 90.0) * 0.35) * haze_how.z;
	if (stars > 0.0 && d.y > 0.0) c += star_field(d) * stars * 0.32 * smoothstep(0.02, 0.35, d.y);
	if (d.y > 0.01) {
		vec2 p = d.xz / (d.y + 0.08);
		if (cover > 0.0) {
			// Cirrus: a flat sheet far above, drawn out by the wind in long hooked strands.
			vec2 wind = vec2(0.86, 0.51), q = vec2(dot(p, wind), dot(p, vec2(-wind.y, wind.x)));
			vec2 bend = (texture(noise, q * 0.023).gb - 0.5) * 0.45;
			float strands = texture(noise, (q + bend) * vec2(0.035, 0.21)).r * 0.5 + texture(noise, (q + bend * 1.7) * vec2(0.09, 0.62)).r * 0.3 + texture(noise, (q + bend) * vec2(0.4, 1.9)).r * 0.2;
			float patches = texture(noise, q * 0.027 + 0.37).r, thin = smoothstep(0.42, 0.78, strands) * smoothstep(1.0 - cover, 1.25 - cover * 0.7, patches + 0.12);
			// Small rippled heaps between them.
			float ripple = texture(noise, (q + bend * 0.5) * 1.15).r * texture(noise, q * 0.05 + 0.71).r;
			thin += smoothstep(0.30, 0.52, ripple) * smoothstep(0.55, 0.9, cover) * 0.5;
			c = mix(c, veil * power * (0.72 + 1.9 * pow(s, 7.0)), clamp(thin, 0.0, 1.0) * smoothstep(0.03, 0.28, d.y) * 0.72);
		}
		if (deck > 0.0) {
			// A closed ceiling of cloud, hanging in heavy folds, lighter where it is thin.
			vec2 bend = (texture(noise, p * 0.045).gb - 0.5) * 0.8;
			float folds = texture(noise, (p + bend) * 0.07).r * 0.5 + texture(noise, (p + bend * 1.4) * 0.19).r * 0.3 + texture(noise, (p - bend) * 0.47).r * 0.2;
			vec3 roof = mix(zenith * 0.72, veil * 1.08, smoothstep(0.22, 0.78, folds)) * power * (1.0 + 0.5 * pow(s, 3.0));
			c = mix(c, roof, deck * smoothstep(0.0, 0.22, d.y));
		}
	}
	if (size > 0.0) c += disc * (smoothstep(1.0 - 1.5e-4 * size * size, 1.0 - 0.7e-4 * size * size, s) * mix(24.0, 3.2, stars) + pow(s, 1500.0 / size) * mix(3.0, 0.35, stars)) * smoothstep(-0.02, 0.02, d.y);
	// Lightning brightens the sky round where it strikes.
	c += vec3(0.62, 0.70, 0.95) * flash.w * (0.10 + 0.9 * pow(max(dot(normalize(vec3(d.x, d.y * 0.7, d.z)), flash.xyz), 0.0), 5.0));
	COLOR = c;
}
