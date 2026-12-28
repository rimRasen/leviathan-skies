shader_type spatial;
render_mode cull_disabled, depth_prepass_alpha;
// Leaves cut out of a picture. Crowns are lit as if round.
#include "air.gdshaderinc"
#include "land_light.gdshaderinc"
uniform sampler2D picture : source_color, filter_linear_mipmap, repeat_disable;
varying float sunny;
varying vec3 tint;
void vertex() {
	vec3 at = MODEL_MATRIX[3].xyz + origin;
	tint = COLOR.rgb;
	sunny = land_light(at).x;
	// Swaying a little, more at the top.
	VERTEX.xz += sin(TIME * vec2(1.7, 1.3) + at.xz * 0.13) * VERTEX.y * VERTEX.y * 0.0008;
}
void fragment() {
	vec4 c = texture(picture, UV);
	vec2 texels = fwidth(UV) * vec2(textureSize(picture, 0));
	c.a *= 1.0 + 0.28 * log2(max(1.0, max(texels.x, texels.y))); // small versions lose their thin parts
	if (c.a < 0.5) discard;
	ALBEDO = c.rgb * tint;
	if (!FRONT_FACING) NORMAL = -NORMAL;
	ROUGHNESS = 0.9; SPECULAR = 0.1;
	BACKLIGHT = c.rgb * tint * 0.25;
}
void light() {
	float facing = clamp(dot(NORMAL, LIGHT) * 0.8 + 0.2, 0.0, 1.0);
	DIFFUSE_LIGHT += (vec3(facing) + BACKLIGHT * max(0.0, dot(-VIEW, LIGHT))) * ATTENUATION * LIGHT_COLOR / PI * sunny;
}
