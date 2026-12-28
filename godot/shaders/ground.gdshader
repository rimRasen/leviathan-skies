shader_type spatial;
render_mode cull_disabled;
// The ground. Its colours are worked out per pixel from height, slope, gullies and what grows there. Brought over from the browser version's terrain.ts.
#include "air.gdshaderinc"
#include "land_light.gdshaderinc"
uniform sampler2D noise : filter_linear_mipmap_anisotropic, repeat_enable; // red: value
uniform sampler2D region_map : filter_linear, repeat_disable; // autumn, snow, desert, ash
// Close-up pictures made from photographs by art/photos.py, and the canopy by art/ground.py. Red and green: lean. Blue: brightness.
uniform sampler2D meadow : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D meadow_hue : filter_linear_mipmap_anisotropic, repeat_enable; // how each spot differs from the average; half is no difference
uniform sampler2D sand_map : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_map : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D scree_map : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D canopy : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D lean_map : filter_linear, repeat_disable; // this tile's own
uniform float tile_size;
uniform float road_end;
// The land's own colours. Their values are in game/LandColours.cs.
uniform vec3 grass_lush;
uniform vec3 grass_dry;
uniform vec3 grass_high;
uniform vec3 bare_earth;
uniform vec3 autumn_light;
uniform vec3 autumn_deep;
uniform vec3 gold_light;
uniform vec3 gold_deep;
uniform vec3 sand_light;
uniform vec3 sand_red;
uniform vec3 ash_grey;
uniform vec3 ash_black;
uniform vec3 lava_crust;
uniform vec3 lava_bank;
uniform vec3 field_wheat;
uniform vec3 field_green;
uniform vec3 field_olive;
uniform vec3 field_plough;
uniform vec3 field_straw;
uniform vec3 field_dark;
uniform vec3 hedge;
uniform vec3 farm_track;
uniform vec3 leaf_dark;
uniform vec3 leaf_light;
uniform vec3 fall_red;
uniform vec3 fall_orange;
uniform vec3 fall_gold;
uniform vec3 beach_sand;
uniform vec3 stones_low;
uniform vec3 stones_high;
uniform vec3 stones_red;
uniform vec3 stones_ash;
uniform vec3 cliff_dark;
uniform vec3 cliff_light;
uniform vec3 rock_dark;
uniform vec3 rock_light;
uniform vec3 red_rock_dark;
uniform vec3 red_rock_light;
uniform vec3 ash_rock;
uniform vec3 road_side;
uniform vec3 road_tar;
uniform vec3 road_line;
uniform vec3 snow_white;
const vec4 V1[7] = { vec4(9000.0, -16500.0, 5000.0, 2300.0), vec4(-27000.0, 22500.0, 3400.0, 1350.0), vec4(14300.0, -14600.0, 900.0, 270.0), vec4(13300.0, -20100.0, 1150.0, 360.0), vec4(4100.0, -19800.0, 800.0, 230.0), vec4(6300.0, -11700.0, 950.0, 300.0), vec4(15600.0, -17600.0, 650.0, 170.0) };
const float V2[7] = { 430.0, 300.0, 170.0, 210.0, 150.0, 180.0, 120.0 };
const mat2 TURN = mat2(vec2(0.8, 0.6), vec2(-0.6, 0.8));
varying vec2 cover;
varying vec2 tile;
varying vec2 road; // metres from its middle, and along it
varying vec3 at; // in the world
varying float sunny;

vec4 region_of(vec2 p) { return texture(region_map, p / 82000.0 + 0.5); }

void vertex() {
	cover = UV;
	road = UV2;
	tile = VERTEX.xz / tile_size + 0.5;
	at = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz + origin;
	NORMAL = vec3(0.0, 1.0, 0.0);
}

void fragment() {
	vec3 eye = CAMERA_POSITION_WORLD + origin, emit = vec3(0.0);
	vec4 lean = texture(lean_map, tile);
	vec2 tip = lean.rg * 2.0 - 1.0;
	vec3 up = normalize(vec3(tip.x, sqrt(max(0.02, 1.0 - dot(tip, tip))), tip.y));
	float h = at.y, slope = length(up.xz) / up.y, ridge = lean.b * 2.0 - 1.0, away = length(at - eye);
	vec3 fine = texture(noise, TURN * at.xz / 290.0).rgb, mid = texture(noise, at.zx / 1130.0).rgb, wide = texture(noise, at.xz / 9700.0).rgb;
	vec2 side = pow(abs(up.xz) + 0.001, vec2(6.0)); side /= side.x + side.y;
	// On steep ground, seen from the side instead: from above it would be drawn out into long streaks.
	float steep = smoothstep(0.55, 1.0, slope);
	if (steep > 0.0) {
		fine = mix(fine, texture(noise, at.zy / 290.0).rgb * side.x + texture(noise, at.xy / 290.0).rgb * side.y, steep);
		mid = mix(mid, texture(noise, at.zy / 1130.0).rgb * side.x + texture(noise, at.xy / 1130.0).rgb * side.y, steep);
	}
	float rough = (fine.r - 0.5) * 0.6 + (mid.r - 0.5) * 0.4;
	vec4 land = region_of(at.xz + (vec2(mid.r, fine.r) - 0.5) * vec2(900.0, 260.0));
	float gold = smoothstep(0.08, 0.4, land.b), sand = smoothstep(0.42, 0.72, land.b + rough * 0.45), autumn = smoothstep(0.2, 0.7, land.r), burnt = smoothstep(0.25, 0.7, land.a + rough * 0.4);

	vec2 gx = dFdx(at.xz), gy = dFdy(at.xz), tx = TURN * gx, ty = TURN * gy; // lets each surface be skipped where it doesn't show

	// Grass, lush in the hollows, dry on the ridges and higher up. Two sizes of the same picture hide its repeat.
	vec3 g1 = texture(meadow, at.xz / 46.0).rgb, g2 = texture(meadow, TURN * at.xz / 310.0).rgb;
	float dry = clamp(0.38 + (wide.r - 0.5) * 1.5 + rough * 0.8 + ridge * 0.45 + h / 1900.0, 0.0, 1.0);
	vec3 c = mix(grass_lush, mix(grass_dry, grass_high, smoothstep(500.0, 1000.0, h)), dry);
	c = mix(c, bare_earth, smoothstep(0.62, 0.8, fine.r + dry * 0.18) * 0.5);
	c = mix(c, mix(autumn_light, autumn_deep, smoothstep(0.3, 0.8, mid.r + rough * 0.5)), autumn * 0.75);
	c = mix(c, mix(gold_light, gold_deep, fine.r), gold);
	// Its own mix of blades, moss and stones.
	c *= mix(vec3(1.0), texture(meadow_hue, at.xz / 46.0).rgb * 2.0, 0.55) * mix(vec3(1.0), texture(meadow_hue, TURN * at.xz / 310.0).rgb * 2.0, 0.45);
	c = mix(c, mix(sand_light, sand_red, smoothstep(0.25, 0.85, wide.r + rough * 0.45) * 0.7), sand);
	c = mix(c, mix(ash_grey, ash_black, smoothstep(0.35, 0.65, mid.r + rough * 0.6)), burnt);
	vec3 s1 = texture(sand_map, at.xz / 38.0).rgb, s2 = texture(sand_map, TURN * at.xz / 260.0).rgb;
	float grain = max(sand, burnt * 0.6);
	g1 = mix(g1, s1, grain); g2 = mix(g2, s2, grain);
	c *= 0.2 + 0.8 * (g1.b + g2.b);
	vec2 lean2 = (g1.rg - 0.5) * 0.7 + (g2.rg - 0.5) * 0.7;
	if (sand > 0.0) {
		// The dunes themselves are real ground (src/sim/terrain.ts). Here: wind ripples close up, and paler crests.
		float far1 = fwidth(at.x) + fwidth(at.z), loose = sand * (1.0 - smoothstep(0.7, 0.9, slope));
		lean2 = mix(lean2, vec2(0.93, 0.37) * sin(dot(at.xz, vec2(0.93, 0.37)) / 1.4 + fine.r * 60.0) * 0.2 * (1.0 - smoothstep(0.25, 0.8, far1)) + lean2 * 0.25, loose * 0.8);
		c *= 1.0 + loose * clamp(ridge * 0.2 + (0.5 - lean.a) * 1.2, -0.12, 0.25);
	}
	if (burnt > 0.0) {
		// Lava showing through cracks on flat ground.
		float crack = abs(texture(noise, TURN * at.xz / 2300.0).r + (fine.r - 0.5) * 0.10 - 0.5), wide2 = max(0.006, (fwidth(at.x) + fwidth(at.z)) * 0.0004);
		float lava = smoothstep(wide2, wide2 * 0.25, crack) * smoothstep(0.48, 0.62, mid.r) * burnt * (1.0 - smoothstep(0.12, 0.35, slope)) * min(1.0, 0.012 / wide2);
		c = mix(c, lava_crust, smoothstep(0.03, 0.008, crack) * burnt * 0.7);
		emit += vec3(1.0, 0.20, 0.025) * lava * (1.2 + g1.b * 2.4);
		// Volcanoes: a lake of lava in each crater, and streams running down the gullies of the two big ones.
		for (int i = 0; i < 7; i++) {
			float d = length(at.xz - V1[i].xy), rim = V2[i];
			if (d > V1[i].z) continue;
			float pool = smoothstep(rim * 0.5, rim * 0.36, d + rough * rim * 0.35), crust = smoothstep(0.35, 0.62, fine.r * 0.5 + mid.g * 0.2 + g1.b * 0.35);
			float side2 = atan(at.z - V1[i].y, at.x - V1[i].x), pick = smoothstep(0.1, 0.5, sin(side2 * 3.0 + float(i) * 2.0 + mid.r * 1.6));
			float stream = i > 1 ? 0.0 : pick * smoothstep(-0.12, -0.42, ridge) * smoothstep(rim * 0.95, rim * 1.15, d) * smoothstep(V1[i].z * 0.72, V1[i].z * 0.2, d);
			c = mix(c, lava_bank, max(pool, stream));
			emit += vec3(1.0, 0.17, 0.02) * (pool * (0.35 + 3.2 * (1.0 - crust)) + stream * (0.5 + 2.6 * (1.0 - crust)));
			break;
		}
	}

	// Farmland: a patchwork of fields with hedges between them and rows of crops.
	float farm = smoothstep(0.35, 0.6, cover.y + (mid.r - 0.5) * 0.4) * (1.0 - smoothstep(0.14, 0.3, slope)) * smoothstep(12.0, 25.0, h);
	if (farm > 0.0) {
		vec2 q = mat2(vec2(0.94, 0.34), vec2(-0.34, 0.94)) * at.xz / vec2(330.0, 210.0);
		q.x += floor(q.y) * 0.37;
		vec2 id = floor(q), e = min(fract(q), 1.0 - fract(q)) * vec2(330.0, 210.0);
		float pick = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5), pick2 = fract(pick * 57.31), width = fwidth(at.x) + fwidth(at.z);
		vec3 field = pick < 0.22 ? field_wheat : pick < 0.42 ? field_green : pick < 0.6 ? field_olive : pick < 0.74 ? field_plough : pick < 0.86 ? field_straw : field_dark;
		field *= 0.86 + 0.28 * pick2;
		// Rows: fine crop lines close up, tractor lanes from higher.
		float along = pick2 < 0.5 ? q.x * 330.0 : q.y * 210.0;
		field *= 1.0 + 0.16 * sin(along * 2.1) * (1.0 - smoothstep(0.5, 1.6, width)) - 0.16 * smoothstep(0.86, 0.94, abs(sin(along * 0.13))) * (1.0 - smoothstep(4.0, 14.0, width));
		field *= 0.5 + g1.b * 0.4 + g2.b * 0.6;
		field *= 1.0 + (fine.r - 0.5) * 0.35;
		float edge = min(e.x, e.y);
		vec3 lane = pick2 > 0.55 ? hedge * (0.6 + g1.b) : farm_track;
		field = mix(lane, field, smoothstep(2.0, 4.5 + width * 2.0, edge));
		c = mix(c, field, farm * 0.92);
		lean2 *= 1.0 - farm * 0.6;
	}

	// Forest: a real wood photographed from above (art/ground.py), thinning out into single trees at its edge.
	float off_road = abs(road.x), wooded = cover.x + rough * 0.45 - (1.0 - smoothstep(9.0, 16.0, off_road)), wood = 0.0;
	if (wooded > 0.3 && h < 1250.0) {
	vec3 trees = textureGrad(canopy, at.xz / 130.0, gx / 130.0, gy / 130.0).rgb, trees2 = textureGrad(canopy, TURN * at.xz / 470.0, tx / 470.0, ty / 470.0).rgb;
	wood = (1.0 - burnt) * smoothstep(0.42, 0.52, wooded + (trees.b - 0.5) * 0.22) * (1.0 - smoothstep(820.0, 1080.0, h + rough * 300.0)) * smoothstep(8.0, 16.0, h) * (1.0 - smoothstep(0.75, 1.0, slope));
	vec3 leaf = mix(leaf_dark, leaf_light, clamp(trees.b * 0.9 + (mid.r - 0.5) * 0.9 - h / 2600.0, 0.0, 1.0));
	// Every crown its own autumn colour.
	vec3 fall = mix(mix(fall_red, fall_orange, smoothstep(0.3, 0.55, trees2.b + rough * 0.5)), fall_gold, smoothstep(0.5, 0.72, fine.r + (trees.r - 0.5) * 0.8));
	leaf = mix(leaf, fall * 0.72, autumn * (0.85 - smoothstep(500.0, 800.0, h) * 0.7));
	c = mix(c, leaf * (0.35 + trees.b * 0.95 + (trees2.b - 0.47) * 0.8), wood);
	lean2 = mix(lean2, (trees.rg - 0.5) * 1.5 + (trees2.rg - 0.5) * 0.5, wood);
	}

	// Beach.
	float beach = 1.0 - smoothstep(5.0, 13.0, h + rough * 10.0);
	c = mix(c, beach_sand * (0.45 + s1.b * 0.7 + s2.b * 0.4) * mix(0.55, 1.0, smoothstep(0.5, 3.0, h)), beach);

	// Loose stones below the cliffs and in the gullies.
	float high = smoothstep(450.0, 950.0, h);
	vec3 grey = mix(stones_low, stones_high, high);
	grey = mix(mix(grey, stones_red, land.b), stones_ash, land.a);
	float scree = smoothstep(0.42, 0.62, slope + rough * 0.4 - ridge * 0.12 + high * 0.12 - sand * 0.36);
	if (scree > 0.0) {
		vec3 stones = textureGrad(scree_map, at.xz / 24.0, gx / 24.0, gy / 24.0).rgb, stones2 = textureGrad(scree_map, TURN * at.xz / 150.0, tx / 150.0, ty / 150.0).rgb;
		c = mix(c, grey * (0.32 + stones.b * 0.75 + stones2.b * 0.62), scree);
		lean2 = mix(lean2, (stones.rg - 0.5) * 0.9 + (stones2.rg - 0.5) * 0.7, scree);
	}

	// Cliffs: the rock picture is projected from the side, at two sizes, over broad layers of colour.
	float bare = smoothstep(0.66, 0.92, slope + rough * 0.45 + ridge * 0.1 - sand * 0.2);
	vec3 push = vec3(lean2.x, 0.0, lean2.y);
	if (bare > 0.0) {
		vec2 a = vec2(at.z, -at.y), b = vec2(at.x, -at.y);
		float w1 = max(fwidth(at.x), max(fwidth(at.y), fwidth(at.z))), l1 = log2(max(1.0, w1 * 1024.0 / 85.0)), l2 = log2(max(1.0, w1 * 1024.0 / 560.0));
		vec3 ra = textureLod(rock_map, a / 85.0, l1).rgb, rb = textureLod(rock_map, b / 85.0, l1).rgb, ra2 = textureLod(rock_map, a / 560.0, l2).rgb, rb2 = textureLod(rock_map, b / 560.0, l2).rgb;
		float light = 0.73 + (dot(side, vec2(ra.b, rb.b)) - 0.49) * 1.5 + (dot(side, vec2(ra2.b, rb2.b)) - 0.49) * 1.3;
		float layer = h + (mid.r - 0.5) * 90.0 + (fine.r - 0.5) * 34.0;
		float band = clamp(0.5 + 0.2 * sin(layer * 0.043) + 0.16 * sin(layer * 0.119 + 1.0) + 0.12 * sin(layer * 0.31) + (light - 0.75) * 0.5, 0.0, 1.0);
		vec3 cliff = mix(cliff_dark, cliff_light, band), rock = mix(rock_dark, rock_light, band * 0.5 + wide.r * 0.5);
		// Red rock in the desert, black in the ash.
		cliff = mix(cliff, mix(red_rock_dark, red_rock_light, band), land.b); rock = mix(rock, cliff, land.b);
		cliff = mix(cliff, ash_rock * (0.6 + band * 0.8), land.a); rock = mix(rock, cliff, land.a);
		c = mix(c, mix(cliff, rock, high) * (0.1 + light * 1.2), bare);
		vec2 na = (ra.rg - 0.5) * 1.5 + (ra2.rg - 0.5) * 1.3, nb = (rb.rg - 0.5) * 1.5 + (rb2.rg - 0.5) * 1.3;
		push = mix(push, side.x * vec3(0.0, -na.y, na.x) + side.y * vec3(nb.x, -nb.y, 0.0), bare);
	}

	// Snow lies in hollows and on gentle ground, and slides off steep rock.
	float snow = smoothstep(1000.0, 1330.0, h + smoothstep(0.1, 0.9, land.g) * 1500.0 - land.b * 700.0 - land.a * 2500.0 - ridge * 170.0 + rough * 330.0) * (1.0 - smoothstep(0.85, 1.35, slope + rough * 0.3 - smoothstep(1500.0, 2300.0, h) * 0.35));
	snow *= 1.0 - wood * 0.55; // trees shake most of it off
	c = mix(c, snow_white * (0.42 + 0.44 * s2.b + 0.36 * s1.b) * (0.86 + 0.28 * wide.r), snow);
	push = mix(push, push * 0.12 + vec3(s1.r + s2.r - 1.0, 0.0, s1.g + s2.g - 1.0) * 0.42, snow); // wind-packed
	// Hollows are darker, edges lighter.
	c *= clamp(1.0 - (lean.a - 0.5) * 1.9, 0.45, 1.3);
	// The road: tarmac with worn wheel tracks and lines, gravel beside it. Its edge is at least a pixel wide, so it stays a clean line from high up.
	if (off_road < 60.0 && road.y > 1.0 && road.y < road_end - 1.0) {
		float px = fwidth(road.x), tar = 1.0 - smoothstep(5.0 - px * 0.5, 5.0 + px * 0.5 + 0.1, off_road), grit = 1.0 - smoothstep(6.0, 9.0 + px, off_road + rough * 3.0);
		c = mix(c, road_side * (0.6 + g1.b * 0.7), grit * 0.85);
		vec3 top = road_tar * (0.85 + 0.3 * g1.b) * (1.0 - 0.18 * smoothstep(0.7, 0.2, abs(abs(off_road - 2.5) - 0.9)));
		float line = max(smoothstep(0.16 + px, 0.1, abs(off_road - 4.5)), smoothstep(0.18 + px, 0.1, off_road) * step(0.5, fract(road.y / 9.0))) * (1.0 - smoothstep(0.4, 1.5, px));
		c = mix(c, mix(top, road_line, line * 0.8), tar);
		push *= 1.0 - max(tar, grit * 0.7);
	}
	vec2 land_sky = land_light(at);
	sunny = land_sky.x;
	ALBEDO = c;
	EMISSION = emit;
	NORMAL = normalize((VIEW_MATRIX * vec4(normalize(up + push), 0.0)).xyz);
	// Rain makes bare ground dark and shiny, the road most of all.
	float soaked = weather.y * (1.0 - snow);
	ALBEDO = c * (1.0 - 0.32 * soaked);
	ROUGHNESS = mix(0.95, 0.62, soaked);
	SPECULAR = 0.15 + 0.35 * snow + 0.2 * soaked;
	AO = mix(0.35, 1.0, land_sky.y);
	AO_LIGHT_AFFECT = 0.0;
}

void light() {
	float facing = max(dot(NORMAL, LIGHT), 0.0);
	DIFFUSE_LIGHT += facing * ATTENUATION * LIGHT_COLOR / PI * (LIGHT_IS_DIRECTIONAL ? sunny : 1.0);
}
