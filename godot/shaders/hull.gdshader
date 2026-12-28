shader_type spatial;
// A leviathan's skin: painted steel plates that have been out in the weather for years. The model's own pictures give rivets, seams and dirt;
// this adds what shows from further off: plates painted at different times, rust and water running down, soot by the engines.
#include "air.gdshaderinc"
uniform sampler2D plates : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D bumps : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D orm : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D noise : filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec3 paint : source_color;       // sides
uniform vec3 paint_top : source_color;   // bleached by the sun
uniform vec3 paint_belly : source_color; // in its own shadow
uniform vec3 rust : source_color;
uniform float stern = 520.0; // where the engines are
varying vec3 spot;
varying vec3 out_way;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void vertex() { spot = VERTEX; out_way = NORMAL; }

void fragment() {
	vec3 own = texture(plates, UV).rgb * COLOR.rgb, o = texture(orm, UV).rgb;
	vec3 side = abs(normalize(out_way));
	// Along the hull, and up it (or across, on top and below).
	vec2 at = side.x > max(side.y, side.z) ? spot.zy : side.y > side.z ? spot.zx : spot.xy;
	bool upright = side.y < 0.6;

	// Big plates in rows, each row shifted; some were replaced later.
	vec2 q = at / vec2(31.0, 13.0); q.x += floor(q.y) * 0.37;
	vec2 id = floor(q), e = min(fract(q), 1.0 - fract(q)) * vec2(31.0, 13.0);
	float tone = hash(id), px = fwidth(at.x) + fwidth(at.y), newer = step(0.9, hash(id + 7.0));
	float seam = (1.0 - smoothstep(0.12, 0.35 + px, min(e.x, e.y))) * (1.0 - smoothstep(0.6, 3.0, px));

	vec3 base = mix(paint, normalize(out_way).y > 0.0 ? paint_top : paint_belly, smoothstep(0.35, 0.85, side.y));
	base *= 0.86 + 0.26 * tone + 0.16 * newer;
	// The model's picture keeps its marks but not its own grey.
	float marks = dot(own, vec3(0.3, 0.6, 0.1));
	vec3 tint = own / max(marks, 0.02);
	vec3 c = base * mix(1.0, clamp(marks / 0.20, 0.35, 1.9), 0.75) * mix(vec3(1.0), tint, 0.8);

	vec3 broad = texture(noise, at / 170.0).rgb, small = texture(noise, at / 21.0).rgb;
	// Water runs down from every seam and carries rust with it.
	float run = texture(noise, vec2(at.x / 9.0, at.y / 210.0)).r * 0.6 + texture(noise, vec2(at.x / 3.1, at.y / 120.0)).r * 0.4;
	float from_seam = fract(q.y);
	float streak = upright ? smoothstep(0.52, 0.78, run + from_seam * 0.12 + (broad.r - 0.5) * 0.35) : smoothstep(0.62, 0.85, small.r * 0.5 + broad.r * 0.5);
	c = mix(c, rust * (0.6 + 0.8 * small.r), streak * 0.42);
	c *= 1.0 - 0.45 * seam;
	float soot = smoothstep(stern - 170.0, stern + 10.0, spot.z + (broad.g - 0.5) * 90.0);
	c = mix(c, vec3(0.012), soot * 0.7);

	ALBEDO = c;
	NORMAL_MAP = texture(bumps, UV).rgb;
	NORMAL_MAP_DEPTH = 1.0;
	AO = o.r;
	METALLIC = 0.25 * (1.0 - streak) * (1.0 - soot);
	ROUGHNESS = clamp(mix(0.44 + 0.22 * tone, 0.85, max(streak * 0.7, soot)) + (o.g - 0.6) * 0.4 - 0.22 * weather.y, 0.18, 0.95);
	SPECULAR = 0.5;
}
