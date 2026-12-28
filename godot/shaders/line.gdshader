shader_type spatial;
render_mode unshaded, depth_draw_never, blend_mix, cull_disabled, shadows_disabled, fog_disabled;
#include "air.gdshaderinc"
// Wingtip vapour, tracers and streaks of air: a ribbon in its own colour. CUSTOM0 isn't needed: the points are already in place.
uniform float bright = 1.0;
void fragment() {
	float edge = 1.0 - abs(UV.x * 2.0 - 1.0);
	ALBEDO = COLOR.rgb * bright;
	ALPHA = COLOR.a * smoothstep(0.0, 0.7, edge) * past_cloud(SCREEN_UV, length(VERTEX));
}
