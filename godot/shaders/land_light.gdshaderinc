// Where the sun and the open sky reach: mountains and clouds stand in the way. Needs air.gdshaderinc.
uniform sampler2D land_light_map : filter_linear, repeat_disable; // whole map: sun, open sky
uniform sampler2D cloud_shadow_map : filter_linear, repeat_disable;
// A leviathan's shadow on the land, at any distance: the shadow map only reaches a few kilometres.
global uniform vec4 hull_at; // its middle in the scene, and 1 while there is one
global uniform vec4 hull_turn; // from the scene into the hull's own space
const vec3 HULL_HALF = vec3(120.0, 75.0, 515.0);
vec3 turned(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
float hull_shade(vec3 w) {
	if (hull_at.w < 0.5) return 1.0;
	vec3 from = turned(hull_turn, w - origin - hull_at.xyz), way = turned(hull_turn, sun_dir);
	way = mix(way, vec3(1e-4), lessThan(abs(way), vec3(1e-4)));
	vec3 a = (-HULL_HALF - from) / way, b = (HULL_HALF - from) / way, lo = min(a, b), hi = max(a, b);
	float near = max(max(lo.x, lo.y), lo.z), far = min(min(hi.x, hi.y), hi.z), soft = 14.0 + max(near, 0.0) * 0.012; // the sun is not a point
	return near < 0.0 ? 1.0 : 1.0 - 0.92 * smoothstep(-soft, soft * 2.0, far - near);
}
const float LAND_SPAN = 82000.0, SHADOW_SPAN = 76000.0;

// x: sun 0..1, y: open sky 0..1
vec2 land_light(vec3 w) {
	vec2 at = w.xz / LAND_SPAN, edge = smoothstep(vec2(0.5), vec2(0.485), abs(at));
	vec2 l = mix(vec2(1.0), texture(land_light_map, at + 0.5).rg, edge.x * edge.y);
	vec2 up = w.xz + sun_dir.xz / max(sun_dir.y, 0.3) * max(0.0, 2000.0 - w.y); // up the sunbeam to the clouds
	return vec2(l.x * hull_shade(w) * (1.0 - 0.72 * texture(cloud_shadow_map, up / SHADOW_SPAN + 0.5).r), l.y);
}
