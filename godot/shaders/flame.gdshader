shader_type spatial;
render_mode unshaded, depth_draw_never, blend_add, cull_disabled, shadows_disabled, fog_disabled;
#include "air.gdshaderinc"
// Afterburner: hot and pale at the nozzle, fading out, with the bright knots real ones show. The shape points along +z, 1 long.
uniform float power = 1.0;
uniform vec3 hot : source_color = vec3(1.0, 0.80, 0.62);
uniform vec3 cool : source_color = vec3(1.0, 0.34, 0.08);
uniform float knots = 1.0;
varying float along;
void vertex() { along = VERTEX.z; }
void fragment() {
	float facing = abs(dot(normalize(NORMAL), VIEW)), k = pow(0.5 + 0.5 * cos(along * 34.0 - 0.6), 4.0) * smoothstep(0.75, 0.1, along) * knots;
	float a = pow(1.0 - along, 1.5) * (0.25 + 0.75 * facing * facing) + k * 0.55 * facing;
	vec3 c = mix(hot, cool, smoothstep(0.0, 0.55, along)) + vec3(0.25, 0.3, 0.6) * k;
	ALBEDO = c * a * power * (0.92 + 0.08 * sin(TIME * 70.0 + along * 20.0)) * past_cloud(SCREEN_UV, length(VERTEX));
}
