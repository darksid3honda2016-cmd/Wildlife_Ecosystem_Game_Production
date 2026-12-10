// Cartoon flame: teardrop shape wobbled by scrolling noise, hard toon colour bands (red rim, orange, yellow core),
// little flicking tongues and rising sparks. Billboard quad; procedural (no textures).
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_opaque;
uniform float speed = 1.0;
uniform vec4 rim : source_color = vec4(0.86, 0.16, 0.05, 1.0);
uniform vec4 mid : source_color = vec4(1.0, 0.48, 0.05, 1.0);
uniform vec4 core : source_color = vec4(1.0, 0.88, 0.32, 1.0);

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }

void vertex() {
	// Billboard (face camera, keep upright).
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(INV_VIEW_MATRIX[0], vec4(0, 1, 0, 0), INV_VIEW_MATRIX[2], MODEL_MATRIX[3]);
	MODELVIEW_MATRIX[0] = vec4(normalize(MODELVIEW_MATRIX[0].xyz) * length(MODEL_MATRIX[0].xyz), 0.0);
}

void fragment() {
	vec2 uv = vec2(UV.x * 2.0 - 1.0, 1.0 - UV.y);           // x -1..1, y 0 bottom .. 1 top
	float t = TIME * speed;
	float n = noise(vec2(uv.x * 3.0, uv.y * 4.0 - t * 3.0)) * 2.0 - 1.0;
	float n2 = noise(vec2(uv.x * 7.0 + 3.0, uv.y * 6.0 - t * 5.0)) * 2.0 - 1.0;
	float x = uv.x + n * 0.18 * uv.y + n2 * 0.06 * uv.y;    // wobble grows toward the tip
	// Teardrop: wide round base, pointed flickering tip.
	float width = mix(0.62, 0.0, pow(clamp(uv.y, 0.0, 1.0), 0.75)) * (0.9 + 0.1 * sin(t * 9.0));
	float body = width - abs(x) - max(0.0, 0.12 - uv.y) * 2.5;
	// Inner bands shrink toward the core.
	float a = step(0.0, body);
	float b2 = step(0.0, body - 0.12 - n2 * 0.03);
	float b3 = step(0.0, body - 0.26 - n * 0.03) * step(uv.y, 0.7);
	// Sparks rising above the flame.
	vec2 sp = vec2(uv.x * 5.0, uv.y * 5.0 - t * 2.5);
	float spark = step(0.94, hash(floor(sp))) * step(length(fract(sp) - 0.5), 0.12) * step(0.55, uv.y);
	float alpha = max(a, spark);
	if (alpha < 0.5) discard;
	vec3 col = mix(rim.rgb, mid.rgb, b2);
	col = mix(col, core.rgb, b3);
	col = mix(col, core.rgb, spark * (1.0 - a));
	ALBEDO = col;
}
