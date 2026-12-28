shader_type spatial;
render_mode unshaded, depth_draw_never, blend_mix, cull_disabled, shadows_disabled, fog_disabled;
// Falling rain: a box of thin streaks that repeats round the camera, each drawn out along the way it seems to come at you.
#include "air.gdshaderinc"
uniform vec3 at; // the camera, less whole boxes
uniform vec3 tail; // how the drops move past it, in one blink
uniform float fade = 1.0;
const float BOX = 64.0;
varying float a;
void vertex() {
	vec3 p = mod(VERTEX * BOX - at, BOX) - BOX * 0.5, way = tail * (0.7 + 0.6 * fract(VERTEX.x * 91.7));
	vec3 side = normalize(cross(way, p - way * 0.5) + 1e-4) * (0.006 + length(p) * 0.00055);
	a = smoothstep(BOX * 0.5, BOX * 0.2, length(p)) * (1.0 - UV.y * 0.8) * smoothstep(0.5, 3.0, length(p));
	POSITION = PROJECTION_MATRIX * VIEW_MATRIX * vec4(CAMERA_POSITION_WORLD + p - way * UV.y + side * (UV.x * 2.0 - 1.0), 1.0);
}
void fragment() {
	ALBEDO = haze_horizon * 1.5 + vec3(0.62, 0.70, 0.95) * flash.w * 0.8;
	ALPHA = a * fade * (1.0 - abs(UV.x * 2.0 - 1.0));
}
