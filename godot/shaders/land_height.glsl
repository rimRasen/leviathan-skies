#[compute]
#version 450
// Height (red) and gullies (green, -1 valley to 1 ridge) of a square of land.
layout(local_size_x = 8, local_size_y = 8) in;
layout(set = 0, binding = 0, rg32f) uniform restrict writeonly image2D result;
layout(push_constant) uniform Ask { vec2 corner; float size; int fine; } ask; // corner in the world, metres across, layers of gullies
#include "land.glslinc"
void main() {
	ivec2 p = ivec2(gl_GlobalInvocationID.xy), n = imageSize(result);
	if (p.x >= n.x || p.y >= n.y) return;
	imageStore(result, p, vec4(land(ask.corner + (vec2(p) + 0.5) / vec2(n) * ask.size, ask.fine), 0.0, 1.0));
}
