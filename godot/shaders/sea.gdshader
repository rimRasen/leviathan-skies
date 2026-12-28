shader_type spatial;
render_mode cull_disabled;
// The sea: swell and wind waves as lean only, with foam along the shores and on breaking crests.
// Waves too small to see from where you are turn into roughness, so the sun's path widens with distance and nothing glitters.
#include "air.gdshaderinc"
uniform sampler2D noise : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D height_map : filter_linear, repeat_disable; // whole map, metres
uniform vec3 deep : source_color;
varying vec3 at;

void vertex() { at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz + origin; }

void fragment() {
	vec3 off = at - CAMERA_POSITION_WORLD - origin;
	float px = max(fwidth(at.x), fwidth(at.z)), wind = 0.55 + 0.75 * weather.y;
	vec3 wide = texture(noise, at.xz / 5300.0).rgb, mid = texture(noise, at.zx / 700.0 + TIME * 0.0015).rgb;

	// Seven rows of waves from different sides, each shorter and flatter than the last.
	vec2 lean = vec2(0.0), p = at.xz + (mid.gb - 0.5) * 60.0;
	float lost = 0.0, crest = 0.0, size = 210.0, turn = 0.5;
	for (int i = 0; i < 7; i++) {
		vec2 way = vec2(cos(turn), sin(turn));
		float k = TAU / size, steep = 0.075 * wind, seen = 1.0 - smoothstep(size * 0.12, size * 0.45, px);
		float wave = dot(p, way) * k - sqrt(9.8 * k) * TIME + wide.r * 9.0;
		lean += way * cos(wave) * steep * seen;
		crest += sin(wave) * seen * (i < 4 ? 0.25 : 0.0);
		lost += steep * steep * 0.5 * (1.0 - seen);
		size *= 0.61; turn += 2.1 + float(i) * 0.37;
	}
	// Gusts leave calmer and rougher patches.
	float gust = 0.55 + 0.9 * smoothstep(0.3, 0.7, wide.g * 0.6 + mid.r * 0.4);
	vec2 ripple = (texture(noise, at.xz / 23.0 + TIME * vec2(0.03, 0.017)).gb + texture(noise, at.zx / 57.0 - TIME * vec2(0.011, 0.02)).gb - 1.0) * 0.4 * wind;
	float near = 1.0 - smoothstep(0.25, 2.0, px);
	lean = (lean + ripple * near) * gust;
	lost = (lost + 0.012 * wind * (1.0 - near)) * gust * gust;

	// Paler where the ground is close below.
	vec2 map = at.xz / 82000.0;
	float depth = max(abs(map.x), abs(map.y)) < 0.499 ? max(0.0, -texture(height_map, map + 0.5).r) : 300.0;
	float shallow = exp(-depth / 9.0);
	vec3 c = mix(deep, deep * 1.6 + vec3(0.010, 0.050, 0.048) * (0.35 + 0.65 * (1.0 - weather.x)), shallow * 0.85);

	// Foam: rows rolling in to the shore, and white crests when the wind is up.
	vec3 lace = texture(noise, at.xz / 31.0 + lean * 0.12).rgb, lace2 = texture(noise, at.zx / 97.0 - TIME * 0.002).rgb;
	float torn = lace.r * 0.55 + lace2.r * 0.45;
	float rows = 0.5 + 0.5 * sin(depth * 1.7 + TIME * 0.55 + mid.r * 14.0);
	float shore = smoothstep(5.0, 0.5, depth + (mid.g - 0.5) * 3.0) * smoothstep(0.60 - rows * 0.22, 0.90 - rows * 0.22, torn + shallow * 0.12);
	float caps = smoothstep(1.13 - 0.34 * wind, 1.40 - 0.34 * wind, crest * 0.6 + torn * 0.95 + (gust - 1.0) * 0.12);
	float foam = clamp(shore * 0.8 + caps * 0.7 * (1.0 - smoothstep(3.0, 14.0, px)), 0.0, 1.0);

	ALBEDO = mix(c, vec3(0.62, 0.66, 0.68), foam);
	NORMAL = normalize((VIEW_MATRIX * vec4(normalize(vec3(-lean.x, 1.0, -lean.y)), 0.0)).xyz);
	ROUGHNESS = mix(clamp(sqrt(0.0025 + lost * 2.2), 0.06, 0.42), 0.9, foam);
	SPECULAR = mix(0.5, 0.2, foam);
}
