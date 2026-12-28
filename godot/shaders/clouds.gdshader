shader_type spatial;
render_mode unshaded, depth_test_disabled, depth_draw_never, blend_premul_alpha, cull_disabled, shadows_disabled, fog_disabled;
// Clouds you can fly through, and the haze over everything solid. One full-screen picture: for each pixel a ray is walked through the
// same balls of cloud that hide jets from missiles in the rules (sim/Clouds.cs).
#include "air.gdshaderinc"
uniform sampler2D depth_map : hint_depth_texture, filter_nearest, repeat_disable;
uniform sampler3D field : filter_linear, repeat_disable; // how deep inside a ball of cloud, 0..1
uniform sampler3D gap : filter_linear, repeat_disable;   // clear metres to the nearest cloud, 0..1
uniform sampler3D detail : filter_linear_mipmap, repeat_enable; // red: billows, green: wisps
uniform vec3 box_from;
uniform vec3 box_size;
uniform float gap_scale;
uniform vec3 sun_light;
uniform vec3 sky_light;
uniform vec3 ground_light;
uniform int steps = 72;
uniform float frame;

void vertex() { POSITION = vec4(VERTEX.xy, 1.0, 1.0); }

float shape(vec3 p) { return textureLod(field, (p - box_from) / box_size, 0.0).r; }
float density(vec3 p, float far) {
	float v = shape(p);
	if (v <= 0.002) return 0.0;
	float lod = clamp(far / 5000.0, 0.0, 3.0);
	vec2 n = textureLod(detail, p / 1150.0, lod).rg;
	float fine = textureLod(detail, p / 260.0, lod + 1.0).r;
	// The edges are eaten away in billows, the middle stays whole.
	float worn = v - (1.0 - n.r) * 0.30 - (1.0 - n.g) * 0.10 - (1.0 - fine) * 0.09 * (1.0 - smoothstep(2500.0, 9000.0, far));
	return clamp(worn * 5.0, 0.0, 1.0);
}
float phase(float c, float g) { float k = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (k * sqrt(k)); }
// Sunlight that gets here: light bounces about inside a cloud, so deep places are dim, not black.
vec3 lit(vec3 p, float towards) {
	float deep = 0.0, t = 0.0, stride = 34.0;
	for (int i = 0; i < 5; i++) { t += stride; deep += clamp((shape(p + sun_dir * t) - 0.16) * 4.0, 0.0, 1.0) * stride; stride *= 1.9; }
	deep *= 0.02;
	float sum = 0.0, a = 1.0, b = 1.0, g = 0.75;
	for (int i = 0; i < 4; i++) { sum += a * exp(-deep * b) * mix(phase(towards, g), phase(towards, -0.25 * g), 0.45); a *= 0.55; b *= 0.32; g *= 0.6; }
	return sun_light * sum * 0.42;
}

void fragment() {
	float d = texture(depth_map, SCREEN_UV).r;
	vec4 v = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, max(d, 1e-7), 1.0);
	v.xyz /= v.w;
	float reach = d <= 0.0 ? 1e6 : length(v.xyz);
	vec3 dir = normalize(mat3(INV_VIEW_MATRIX) * v.xyz), eye = CAMERA_POSITION_WORLD + origin;

	vec3 colour = vec3(0.0);
	float clear = 1.0, where = 0.0, weight = 0.0;
	// Between the floor and the roof of the cloud layer.
	float a = (box_from.y - eye.y) / dir.y, b = (box_from.y + box_size.y - eye.y) / dir.y;
	float t = max(min(a, b), 0.0), end = min(max(a, b), min(reach, 36000.0));
	if (t < end) {
		float jitter = fract(52.9829189 * fract(dot(FRAGCOORD.xy + 5.588238 * mod(frame, 64.0), vec2(0.06711056, 0.00583715))));
		float towards = dot(dir, sun_dir);
		t += jitter * (18.0 + t * 0.012);
		for (int i = 0; i < steps && t < end && clear > 0.015; i++) {
			vec3 p = eye + dir * t;
			float free = textureLod(gap, (p - box_from) / box_size, 0.0).r * gap_scale;
			float stride = 26.0 + t * 0.011;
			if (free > stride) { t += free; continue; }
			float thick = density(p, t);
			if (thick > 0.0) {
				float high = clamp((p.y - box_from.y) / box_size.y, 0.0, 1.0), through = exp(-thick * stride * 0.030);
				vec3 light = lit(p, towards) * (1.0 - 0.5 * exp(-thick * 4.0)) + mix(ground_light, sky_light, 0.35 + 0.65 * high) * (0.55 + 0.45 * (1.0 - thick));
				colour += light * clear * (1.0 - through);
				where += t * clear * (1.0 - through); weight += clear * (1.0 - through);
				clear *= through;
			}
			t += stride;
		}
	}
	// Haze in front of the cloud, then haze in front of whatever solid thing shows through it.
	if (weight > 0.0) { float h = haze_amount(dir * (where / weight), eye.y); colour = mix(colour, haze_colour(dir) * weight, h); }
	float h2 = d <= 0.0 ? 0.0 : haze_amount(dir * reach, eye.y);
	colour += clear * h2 * haze_colour(dir);
	ALBEDO = colour;
	ALPHA = 1.0 - clear * (1.0 - h2);
}
