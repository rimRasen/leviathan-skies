shader_type spatial;
render_mode cull_disabled;
// The ground. Its colours are worked out per pixel from height, slope, gullies and what grows there. Brought over from the browser version's terrain.ts.
#include "air.gdshaderinc"
#include "land_light.gdshaderinc"
uniform sampler2D noise : filter_linear_mipmap_anisotropic, repeat_enable; // red: value
uniform sampler2D region_map : filter_linear, repeat_disable; // autumn, snow, desert, ash
// Close-up pictures made by art/ground.py. Red and green: lean. Blue: brightness.
uniform sampler2D meadow : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rock_map : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D scree_map : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D canopy : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D lean_map : filter_linear, repeat_disable; // this tile's own
uniform float tile_size;
uniform float road_end;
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
	vec3 c = mix(rgb(82.0, 108.0, 50.0), mix(rgb(152.0, 140.0, 84.0), rgb(96.0, 98.0, 66.0), smoothstep(500.0, 1000.0, h)), dry);
	c = mix(c, rgb(116.0, 96.0, 66.0), smoothstep(0.62, 0.8, fine.r + dry * 0.18) * 0.5);
	c = mix(c, mix(rgb(158.0, 122.0, 52.0), rgb(150.0, 84.0, 42.0), smoothstep(0.35, 0.7, mid.r + rough * 0.5)), autumn * 0.8);
	c = mix(c, mix(rgb(196.0, 168.0, 92.0), rgb(158.0, 132.0, 72.0), fine.r), gold);
	c = mix(c, mix(rgb(214.0, 164.0, 108.0), rgb(182.0, 104.0, 62.0), smoothstep(0.25, 0.85, wide.r + rough * 0.45) * 0.7), sand);
	c = mix(c, mix(rgb(62.0, 56.0, 54.0), rgb(34.0, 32.0, 34.0), smoothstep(0.35, 0.65, mid.r + rough * 0.6)), burnt);
	c *= 0.35 + 0.65 * (g1.b + g2.b);
	vec2 lean2 = (g1.rg - 0.5) * 0.55 + (g2.rg - 0.5) * 0.7;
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
		c = mix(c, rgb(24.0, 20.0, 20.0), smoothstep(0.03, 0.008, crack) * burnt * 0.7);
		emit += vec3(1.0, 0.20, 0.025) * lava * (1.2 + g1.b * 2.4);
		// Volcanoes: a lake of lava in each crater, and streams running down the gullies of the two big ones.
		for (int i = 0; i < 7; i++) {
			float d = length(at.xz - V1[i].xy), rim = V2[i];
			if (d > V1[i].z) continue;
			float pool = smoothstep(rim * 0.5, rim * 0.36, d + rough * rim * 0.35), crust = smoothstep(0.35, 0.62, fine.r * 0.5 + mid.g * 0.2 + g1.b * 0.35);
			float side2 = atan(at.z - V1[i].y, at.x - V1[i].x), pick = smoothstep(0.1, 0.5, sin(side2 * 3.0 + float(i) * 2.0 + mid.r * 1.6));
			float stream = i > 1 ? 0.0 : pick * smoothstep(-0.12, -0.42, ridge) * smoothstep(rim * 0.95, rim * 1.15, d) * smoothstep(V1[i].z * 0.72, V1[i].z * 0.2, d);
			c = mix(c, rgb(20.0, 17.0, 17.0), max(pool, stream));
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
		vec3 field = pick < 0.22 ? rgb(188.0, 164.0, 88.0) : pick < 0.42 ? rgb(92.0, 122.0, 48.0) : pick < 0.6 ? rgb(134.0, 146.0, 66.0) : pick < 0.74 ? rgb(116.0, 88.0, 60.0) : pick < 0.86 ? rgb(164.0, 150.0, 98.0) : rgb(70.0, 98.0, 44.0);
		field *= 0.86 + 0.28 * pick2;
		// Rows: fine crop lines close up, tractor lanes from higher.
		float along = pick2 < 0.5 ? q.x * 330.0 : q.y * 210.0;
		field *= 1.0 + 0.16 * sin(along * 2.1) * (1.0 - smoothstep(0.5, 1.6, width)) - 0.16 * smoothstep(0.86, 0.94, abs(sin(along * 0.13))) * (1.0 - smoothstep(4.0, 14.0, width));
		field *= 0.5 + g1.b * 0.4 + g2.b * 0.6;
		field *= 1.0 + (fine.r - 0.5) * 0.35;
		float edge = min(e.x, e.y);
		vec3 lane = pick2 > 0.55 ? rgb(52.0, 72.0, 34.0) * (0.6 + g1.b) : rgb(150.0, 134.0, 104.0);
		field = mix(lane, field, smoothstep(2.0, 4.5 + width * 2.0, edge));
		c = mix(c, field, farm * 0.92);
		lean2 *= 1.0 - farm * 0.6;
	}

	// Forest: a real wood photographed from above (art/ground.py), thinning out into single trees at its edge.
	float off_road = abs(road.x), wooded = cover.x + rough * 0.45 - (1.0 - smoothstep(9.0, 16.0, off_road)), wood = 0.0;
	if (wooded > 0.3 && h < 1250.0) {
	vec3 trees = textureGrad(canopy, at.xz / 130.0, gx / 130.0, gy / 130.0).rgb, trees2 = textureGrad(canopy, TURN * at.xz / 470.0, tx / 470.0, ty / 470.0).rgb;
	wood = (1.0 - burnt) * smoothstep(0.42, 0.52, wooded + (trees.b - 0.5) * 0.22) * (1.0 - smoothstep(820.0, 1080.0, h + rough * 300.0)) * smoothstep(8.0, 16.0, h) * (1.0 - smoothstep(0.75, 1.0, slope));
	vec3 leaf = mix(rgb(38.0, 58.0, 30.0), rgb(92.0, 112.0, 50.0), clamp(trees.b * 0.9 + (mid.r - 0.5) * 0.9 - h / 2600.0, 0.0, 1.0));
	// Every crown its own autumn colour.
	vec3 fall = mix(mix(rgb(150.0, 52.0, 28.0), rgb(196.0, 104.0, 34.0), smoothstep(0.3, 0.55, trees2.b + rough * 0.5)), rgb(204.0, 156.0, 54.0), smoothstep(0.5, 0.72, fine.r + (trees.r - 0.5) * 0.8));
	leaf = mix(leaf, fall * 0.72, autumn * (0.85 - smoothstep(500.0, 800.0, h) * 0.7));
	c = mix(c, leaf * (0.35 + trees.b * 0.95 + (trees2.b - 0.47) * 0.8), wood);
	lean2 = mix(lean2, (trees.rg - 0.5) * 1.5 + (trees2.rg - 0.5) * 0.5, wood);
	}

	// Beach.
	float beach = 1.0 - smoothstep(5.0, 13.0, h + rough * 10.0);
	c = mix(c, rgb(198.0, 180.0, 138.0) * (0.75 + g1.b * 0.5) * mix(0.55, 1.0, smoothstep(0.5, 3.0, h)), beach);

	// Loose stones below the cliffs and in the gullies.
	float high = smoothstep(450.0, 950.0, h);
	vec3 grey = mix(rgb(142.0, 112.0, 84.0), rgb(106.0, 102.0, 98.0), high);
	grey = mix(mix(grey, rgb(178.0, 104.0, 68.0), land.b), rgb(50.0, 46.0, 46.0), land.a);
	float scree = smoothstep(0.42, 0.62, slope + rough * 0.4 - ridge * 0.12 + high * 0.12 - sand * 0.36);
	if (scree > 0.0) {
		vec3 stones = textureGrad(scree_map, at.xz / 24.0, gx / 24.0, gy / 24.0).rgb, stones2 = textureGrad(scree_map, TURN * at.xz / 150.0, tx / 150.0, ty / 150.0).rgb;
		c = mix(c, grey * (0.25 + stones.b * 0.7 + stones2.b * 0.5), scree);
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
		vec3 cliff = mix(rgb(120.0, 80.0, 56.0), rgb(172.0, 134.0, 100.0), band), rock = mix(rgb(66.0, 64.0, 66.0), rgb(118.0, 111.0, 104.0), band * 0.5 + wide.r * 0.5);
		// Red rock in the desert, black in the ash.
		cliff = mix(cliff, mix(rgb(142.0, 66.0, 38.0), rgb(206.0, 128.0, 80.0), band), land.b); rock = mix(rock, cliff, land.b);
		cliff = mix(cliff, rgb(52.0, 47.0, 46.0) * (0.6 + band * 0.8), land.a); rock = mix(rock, cliff, land.a);
		c = mix(c, mix(cliff, rock, high) * (0.1 + light * 1.2), bare);
		vec2 na = (ra.rg - 0.5) * 1.5 + (ra2.rg - 0.5) * 1.3, nb = (rb.rg - 0.5) * 1.5 + (rb2.rg - 0.5) * 1.3;
		push = mix(push, side.x * vec3(0.0, -na.y, na.x) + side.y * vec3(nb.x, -nb.y, 0.0), bare);
	}

	// Snow lies in hollows and on gentle ground, and slides off steep rock.
	float snow = smoothstep(1000.0, 1330.0, h + smoothstep(0.1, 0.9, land.g) * 1500.0 - land.b * 700.0 - land.a * 2500.0 - ridge * 170.0 + rough * 330.0) * (1.0 - smoothstep(0.85, 1.35, slope + rough * 0.3 - smoothstep(1500.0, 2300.0, h) * 0.35));
	snow *= 1.0 - wood * 0.55; // trees shake most of it off
	c = mix(c, vec3(0.80, 0.85, 0.92) * (0.92 + 0.16 * g2.b), snow);
	push *= 1.0 - snow * 0.82;
	// Hollows are darker, edges lighter.
	c *= clamp(1.0 - (lean.a - 0.5) * 1.9, 0.45, 1.3);
	// The road: tarmac with worn wheel tracks and lines, gravel beside it. Its edge is at least a pixel wide, so it stays a clean line from high up.
	if (off_road < 60.0 && road.y > 1.0 && road.y < road_end - 1.0) {
		float px = fwidth(road.x), tar = 1.0 - smoothstep(5.0 - px * 0.5, 5.0 + px * 0.5 + 0.1, off_road), grit = 1.0 - smoothstep(6.0, 9.0 + px, off_road + rough * 3.0);
		c = mix(c, rgb(150.0, 138.0, 116.0) * (0.6 + g1.b * 0.7), grit * 0.85);
		vec3 top = rgb(72.0, 72.0, 74.0) * (0.85 + 0.3 * g1.b) * (1.0 - 0.18 * smoothstep(0.7, 0.2, abs(abs(off_road - 2.5) - 0.9)));
		float line = max(smoothstep(0.16 + px, 0.1, abs(off_road - 4.5)), smoothstep(0.18 + px, 0.1, off_road) * step(0.5, fract(road.y / 9.0))) * (1.0 - smoothstep(0.4, 1.5, px));
		c = mix(c, mix(top, rgb(214.0, 208.0, 190.0), line * 0.8), tar);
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
