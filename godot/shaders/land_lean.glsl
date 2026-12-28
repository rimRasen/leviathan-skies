#[compute]
#version 450
// Which way the ground leans (red, green), valley to ridge (blue), bulge to hollow (alpha).
layout(local_size_x = 8, local_size_y = 8) in;
layout(set = 0, binding = 0, rgba8) uniform restrict writeonly image2D result;
layout(set = 0, binding = 1, rg32f) uniform restrict readonly image2D height;
layout(push_constant) uniform Ask { float step_size; int edge; float a, b; } ask;
float at(ivec2 p) { return imageLoad(height, p).r; }
void main() {
	ivec2 to = ivec2(gl_GlobalInvocationID.xy), n = imageSize(result);
	if (to.x >= n.x || to.y >= n.y) return;
	ivec2 p = to + ask.edge;
	vec3 up = normalize(vec3(at(p - ivec2(1, 0)) - at(p + ivec2(1, 0)), 2.0 * ask.step_size, at(p - ivec2(0, 1)) - at(p + ivec2(0, 1))));
	float hollow = (at(p + ivec2(4, 0)) + at(p - ivec2(4, 0)) + at(p + ivec2(0, 4)) + at(p - ivec2(0, 4)) - 4.0 * at(p)) / (16.0 * ask.step_size);
	imageStore(result, to, vec4(up.xz * 0.5 + 0.5, imageLoad(height, p).g * 0.5 + 0.5, 0.5 + hollow * 0.8));
}
