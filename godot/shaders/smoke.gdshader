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
	vec3 smoke = tint.rgb * (sun_light * (facing * facing * 0.42 + rim * 0.3) + sky_light * 0.55 + vec3(0.62, 0.70, 0.95) * flash.w * 0.25);
	// Burning gas is hot in its folds and sooty on its outside: each spot has its own heat, and cools from white through orange to dark.
	vec3 n3 = texture(noise, q * 0.9 - more.y).rgb;
	float heat = more.x * clamp(1.32 - d * 0.75 + (n2.r - 0.5) * 1.5 + (n3.r - 0.5) * 0.9, 0.0, 1.5);
	vec3 burning = vec3(1.0, 0.0, 0.0) * smoothstep(0.12, 0.55, heat) + vec3(0.0, 0.36, 0.0) * smoothstep(0.35, 0.95, heat) + vec3(0.0, 0.42, 0.28) * smoothstep(0.85, 1.45, heat);
	float ember = smoothstep(0.12, 0.6, heat);
	vec3 fire = burning * (0.35 + heat * heat) * more.z * 0.27;
	vec3 colour = mix(smoke, vec3(0.012, 0.010, 0.009) + fire, more.x * (0.35 + 0.65 * ember));
	// Soft where it meets something solid.
	float far = texture(depth_map, SCREEN_UV).r;
	vec4 v = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, max(far, 1e-7), 1.0);
	float room = length(v.xyz / v.w) - length(off);
	a *= clamp(room / max(size * 0.5, 0.5) + 0.5, 0.0, 1.0);
	a *= past_cloud(SCREEN_UV, length(off));
	float haze = haze_amount(off, CAMERA_POSITION_WORLD.y + origin.y);
	colour = mix(colour, haze_colour(normalize(off)), haze);
	ALBEDO = colour * a;
	ALPHA = a * (1.0 - 0.3 * more.x * ember * (1.0 - haze));
}
