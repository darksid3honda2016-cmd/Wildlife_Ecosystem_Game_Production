// Stylized toon pond water: banded colour, drifting ripple lines, sparkles, foam ring at the shore. Procedural (no textures).
shader_type spatial;
render_mode unshaded, cull_disabled;

uniform vec4 deep : source_color = vec4(0.02, 0.17, 0.42, 1.0);
uniform vec4 shallow : source_color = vec4(0.05, 0.33, 0.60, 1.0);
uniform vec4 foam : source_color = vec4(0.92, 0.98, 1.0, 1.0);
uniform float radius = 5.0;          // pond radius (m), for the shore foam
uniform float daylight = 1.0;        // 0.25 night .. 1 day (set from the sim)
uniform sampler2D water_tex : source_color, filter_linear_mipmap, repeat_enable; // CC0 'Y2K water texture' (OpenGameArt)

varying vec3 wpos;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void vertex() { wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }

void fragment() {
	vec2 local = (inverse(MODEL_MATRIX) * vec4(wpos, 1.0)).xz;
	float r = length(local) / max(radius, 0.01);      // 0 centre .. 1 shore
	float t = TIME * 0.25;
	vec2 p = wpos.xz * 0.6;
	float n = noise(p + vec2(t, t * 0.6)) * 0.6 + noise(p * 2.3 - vec2(t * 1.3, -t)) * 0.4;
	// Depth bands: deeper in the middle, stepped for the toon look.
	float depth = floor((1.0 - r) * 2.5 + n * 0.6 + 0.6) / 2.5;
	vec3 col = mix(shallow.rgb, deep.rgb, clamp(depth, 0.0, 1.0));
	// Texture detail: two scrolling samples, posterized to keep the toon look, tinted by depth.
	vec3 tx = (texture(water_tex, wpos.xz * 0.12 + vec2(t * 0.15, t * 0.08)).rgb + texture(water_tex, wpos.xz * 0.09 - vec2(t * 0.1, -t * 0.12)).rgb) * 0.5;
	float lum = floor(dot(tx, vec3(0.3, 0.5, 0.2)) * 4.0) / 4.0;
	col *= mix(0.75, 1.35, lum);
	// Ripple lines: thin bright contours of the moving noise.
	float d = 0.5 - abs(fract(n * 4.0) - 0.5);           // distance to nearest contour
	float rip = 1.0 - smoothstep(0.0, 0.035, d);
	col = mix(col, foam.rgb, rip * 0.35);
	// Sparkles that twinkle.
	float sp = step(0.985, noise(wpos.xz * 9.0 + vec2(t * 3.0, 0.0))) * (0.5 + 0.5 * sin(TIME * 6.0 + wpos.x * 3.0));
	col = mix(col, foam.rgb, sp * 0.8 * daylight);
	// Shore foam ring, wobbling.
	float edge = smoothstep(0.92 + n * 0.04, 0.985, r);
	col = mix(col, foam.rgb, edge * 0.85);
	ALBEDO = col * mix(0.45, 1.0, daylight);
}
