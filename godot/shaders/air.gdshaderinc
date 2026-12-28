// The air between you and things: shared by everything that is drawn, so all of it sits in the same haze. The same is in air.glslinc for steps that run on their own.
// `origin` is where the scene's zero lies in the world: the scene moves with you, so numbers stay small and exact.
global uniform vec3 origin;
global uniform vec3 sun_dir;
global uniform vec3 haze_horizon;
global uniform vec3 haze_glow;
global uniform vec3 haze_how; // thickness, how narrow the glow round the sun is, its strength
global uniform vec4 weather; // lamps (0 day, 1 night), rain
global uniform vec4 flash; // lightning: where it comes from, how bright now
// Clouds, worked out before anything see-through is drawn (game/CloudPass.cs).
global uniform sampler2D cloud_front : filter_linear, repeat_disable; // alpha: what shows through
global uniform sampler2D cloud_where : filter_linear, repeat_disable; // green: metres to the cloud
// How much of something see-through is left behind the clouds.
float past_cloud(vec2 screen, float away) { return mix(1.0, texture(cloud_front, screen).a, smoothstep(0.85, 1.15, away / max(texture(cloud_where, screen).g, 1.0))); }

vec3 haze_colour(vec3 dir) {
	float s = max(dot(dir, sun_dir), 0.0);
	return mix(haze_horizon, haze_glow, pow(s, haze_how.y) * haze_how.z) + haze_glow * pow(s, 40.0) * 0.35 + vec3(0.62, 0.70, 0.95) * flash.w * 0.16;
}
// Thick near sea level, thin up high.
float haze_amount(vec3 off, float eye_height) {
	float len = length(off), k = off.y / 1700.0;
	float slope = abs(k) < 0.001 ? 1.0 : (1.0 - exp(-k)) / k;
	float depth = len * haze_how.x * (exp(-max(eye_height, 0.0) / 1700.0) * clamp(slope, 0.0, 60.0) / 17000.0 + 1.0 / 60000.0);
	return max(1.0 - exp(-depth), smoothstep(27000.0, 38000.0, len));
}
vec3 rgb(float r, float g, float b) { return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }
