// Where the sun and the open sky reach: mountains and clouds stand in the way. Needs air.gdshaderinc.
uniform sampler2D land_light_map : filter_linear, repeat_disable; // whole map: sun, open sky
uniform sampler2D cloud_shadow_map : filter_linear, repeat_disable;
const float LAND_SPAN = 82000.0, SHADOW_SPAN = 76000.0;

// x: sun 0..1, y: open sky 0..1
vec2 land_light(vec3 w) {
	vec2 at = w.xz / LAND_SPAN, edge = smoothstep(vec2(0.5), vec2(0.485), abs(at));
	vec2 l = mix(vec2(1.0), texture(land_light_map, at + 0.5).rg, edge.x * edge.y);
	vec2 up = w.xz + sun_dir.xz / max(sun_dir.y, 0.3) * max(0.0, 2000.0 - w.y); // up the sunbeam to the clouds
	return vec2(l.x * (1.0 - 0.72 * texture(cloud_shadow_map, up / SHADOW_SPAN + 0.5).r), l.y);
}
