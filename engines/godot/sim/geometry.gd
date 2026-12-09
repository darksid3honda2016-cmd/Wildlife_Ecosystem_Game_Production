## Shape helpers. Shapes are world-data dictionaries: {kind: circle|rect, x, y, r?, w?, h?, rot?}.
extends RefCounted

static func center(s: Dictionary) -> Vector2:
	return Vector2(s.x, s.y)

static func in_shape(p: Vector2, s: Dictionary, inflate: float = 0.0) -> bool:
	var d := p - center(s)
	if s.kind == "circle":
		return d.length() < float(s.get("r", 0.0)) + inflate
	var rot := -float(s.get("rot", 0.0))
	var l := d.rotated(rot)
	return absf(l.x) < float(s.get("w", 0.0)) / 2.0 + inflate and absf(l.y) < float(s.get("h", 0.0)) / 2.0 + inflate

## Returns p pushed out of the circle (c, cr) for a mover of radius r (unchanged if not overlapping).
static func push_out(p: Vector2, r: float, c: Vector2, cr: float) -> Vector2:
	var d := p - c
	var dist := d.length()
	var min_d := r + cr
	if dist >= min_d:
		return p
	var n := d / dist if dist > 1e-6 else Vector2.RIGHT
	return c + n * min_d
