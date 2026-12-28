shader_type spatial;
render_mode cull_disabled;
#include "air.gdshaderinc"
uniform sampler2D noise : filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec3 deep : source_color;
varying vec3 at;
void vertex() { at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz + origin; }
void fragment() {
	float far = length(at - CAMERA_POSITION_WORLD - origin), calm = 1.0 / (1.0 + far / 2500.0);
	vec2 a = texture(noise, at.xz / 61.0 + TIME * vec2(0.012, 0.006)).gb - 0.5, b = texture(noise, at.zx / 233.0 - TIME * vec2(0.004, 0.006)).gb - 0.5;
	vec3 up = normalize(vec3((a.x + b.x) * 0.34 * calm, 1.0, (a.y + b.y) * 0.34 * calm));
	NORMAL = normalize((VIEW_MATRIX * vec4(up, 0.0)).xyz);
	ALBEDO = deep; ROUGHNESS = mix(0.3, 0.08, calm); SPECULAR = 0.6; METALLIC = 0.0;
}
