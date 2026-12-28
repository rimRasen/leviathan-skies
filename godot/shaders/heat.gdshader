shader_type spatial;
render_mode unshaded, depth_draw_never, blend_mix, cull_back, shadows_disabled, fog_disabled;
// Hot air behind an engine: it bends what lies behind it. The shape points along +z, 1 long.
uniform sampler2D screen : hint_screen_texture, filter_linear, repeat_disable;
uniform sampler2D depth_map : hint_depth_texture, filter_nearest, repeat_disable;
uniform sampler2D noise : filter_linear_mipmap, repeat_enable;
uniform float power = 1.0;
varying float along;
void vertex() { along = VERTEX.z; }
void fragment() {
	float facing = clamp(dot(normalize(NORMAL), VIEW), 0.0, 1.0), k = facing * facing * smoothstep(0.0, 0.08, along) * pow(1.0 - along, 1.2) * power;
	vec2 n = texture(noise, SCREEN_UV * 2.6 + vec2(TIME * 0.9, TIME * 1.7)).gb + texture(noise, SCREEN_UV * 6.1 - vec2(TIME * 2.1, TIME * 0.7)).gb - 1.0;
	vec2 to = SCREEN_UV + n * 0.011 * k * smoothstep(400.0, 20.0, length(VERTEX));
	if (texture(depth_map, to).r > FRAGCOORD.z) to = SCREEN_UV; // don't smear something that stands in front
	ALBEDO = texture(screen, to).rgb; ALPHA = clamp(k * 3.0, 0.0, 1.0);
}
