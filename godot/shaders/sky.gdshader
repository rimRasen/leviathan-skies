shader_type sky;
// Dawn sky: haze at the horizon, blue above, a glow round the sun and high thin cloud. The same picture lights every surface.
#include "air.gdshaderinc"
uniform vec3 zenith : source_color;
uniform vec3 veil : source_color;
uniform vec3 disc : source_color;
uniform float cover = 0.65;
uniform float power = 1.0;
uniform sampler2D noise : filter_linear_mipmap, repeat_enable;

void sky() {
	vec3 d = EYEDIR;
	float up = max(d.y, 0.0), s = max(dot(d, sun_dir), 0.0);
	vec3 low = haze_colour(normalize(vec3(d.x, d.y * 0.6, d.z)));
	vec3 c = mix(low, zenith, 1.0 - pow(1.0 - up, 3.2));
	c = mix(c, low, exp(-up * 9.0));
	c += haze_glow * (pow(s, 6.0) * 0.14 + pow(s, 60.0) * 0.3);
	if (d.y > 0.01) {
		// Cirrus: a flat sheet far above, drawn out by the wind.
		vec2 p = d.xz / (d.y + 0.08);
		vec2 bend = (texture(noise, p * 0.031).gb - 0.5) * 0.25;
		float streak = texture(noise, (p + bend) * vec2(0.045, 0.16)).r * 0.55 + texture(noise, (p.yx + bend) * vec2(0.21, 0.09)).r * 0.3 + texture(noise, p * 0.5 + bend).r * 0.15;
		float thin = smoothstep(1.02 - cover * 0.75, 1.2 - cover * 0.35, streak + 0.18) * smoothstep(0.02, 0.22, d.y);
		c = mix(c, veil * (0.85 + 1.5 * pow(s, 5.0)), thin * 0.62);
	}
	c += disc * (smoothstep(0.99985, 0.99993, s) * 24.0 + pow(s, 1500.0) * 3.0) * smoothstep(-0.02, 0.02, d.y);
	COLOR = c * power;
}
