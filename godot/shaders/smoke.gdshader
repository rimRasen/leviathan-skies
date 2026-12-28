shader_type spatial;
render_mode unshaded, depth_draw_never, blend_premul_alpha, cull_disabled, shadows_disabled, fog_disabled;
// Smoke, fire and sparks: many soft balls. INSTANCE_CUSTOM: glow (0 smoke, 1 fire), turn, brightness of the fire.
#include "air.gdshaderinc"
uniform sampler2D noise : filter_linear_mipmap, repeat_enable;
uniform sampler2D depth_map : hint_depth_texture, filter_nearest, repeat_disable;
uniform vec3 sun_light;
uniform vec3 sky_light;
varying vec4 tint;
varying vec4 more;
varying vec3 sun_seen;
varying vec3 off;
varying float size;

void vertex() {
	float c = cos(INSTANCE_CUSTOM.y), s = sin(INSTANCE_CUSTOM.y);
	size = length(MODEL_MATRIX[0].xyz);
	vec3 middle = MODEL_MATRIX[3].xyz, side = INV_VIEW_MATRIX[0].xyz, up = INV_VIEW_MATRIX[1].xyz;
	vec3 w = middle + (side * VERTEX.x + up * VERTEX.y) * size;
	off = w - CAMERA_POSITION_WORLD;
	UV = VERTEX.xy;
	tint = COLOR; more = INSTANCE_CUSTOM;
	sun_seen = vec3(dot(sun_dir, side), dot(sun_dir, up), dot(sun_dir, INV_VIEW_MATRIX[2].xyz));
	POSITION = PROJECTION_MATRIX * VIEW_MATRIX * vec4(w, 1.0);
}
void fragment() {
	float d = length(UV);
	if (d > 1.0) discard;
	float c = cos(more.y), s = sin(more.y);
	vec2 q = mat2(vec2(c, s), vec2(-s, c)) * UV;
	vec3 n1 = texture(noise, q * 0.17 + more.y).rgb, n2 = texture(noise, q * 0.42 + more.y * 1.7).rgb;
	float a = smoothstep(1.0, 0.2, d + (n1.r - 0.5) * 0.75 + (n2.r - 0.5) * 0.35) * smoothstep(1.0, 0.75, d) * tint.a;
	// Round, bumpy and lit by the sun.
	vec3 round = normalize(vec3(UV + (n1.gb - 0.5) * 0.9 + (n2.gb - 0.5) * 0.6, sqrt(max(0.05, 1.0 - d * d))));
	float facing = 0.5 + 0.5 * dot(round, sun_seen), rim = pow(max(0.0, -sun_seen.z), 3.0) * (1.0 - tint.a * 0.5);
	vec3 smoke = tint.rgb * (sun_light * (facing * facing * 0.42 + rim * 0.3) + sky_light * 0.55);
	vec3 fire = tint.rgb * more.z * (0.45 + 1.4 * smoothstep(0.75, 0.1, d + (n2.r - 0.5) * 0.8));
	vec3 colour = mix(smoke, fire, more.x);
	// Soft where it meets something solid.
	float far = texture(depth_map, SCREEN_UV).r;
	vec4 v = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, max(far, 1e-7), 1.0);
	float room = length(v.xyz / v.w) - length(off);
	a *= clamp(room / max(size * 0.5, 0.5) + 0.5, 0.0, 1.0);
	a *= past_cloud(SCREEN_UV, length(off));
	float haze = haze_amount(off, CAMERA_POSITION_WORLD.y + origin.y);
	colour = mix(colour, haze_colour(normalize(off)), haze);
	ALBEDO = colour * a;
	ALPHA = a * (1.0 - 0.85 * more.x * (1.0 - haze));
}
