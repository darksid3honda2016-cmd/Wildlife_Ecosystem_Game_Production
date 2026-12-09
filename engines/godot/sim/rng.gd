## Seeded PRNG (mulberry32), bit-identical to the Three.js reference implementation.
extends RefCounted

const MASK := 0xFFFFFFFF
var _a: int

func _init(seed: int) -> void:
	_a = seed & MASK

static func _imul(a: int, b: int) -> int:
	var ah := (a >> 16) & 0xFFFF
	var al := a & 0xFFFF
	var bh := (b >> 16) & 0xFFFF
	var bl := b & 0xFFFF
	return (al * bl + (((ah * bl + al * bh) << 16) & MASK)) & MASK

## Returns a float in [0, 1).
func next() -> float:
	_a = (_a + 0x6D2B79F5) & MASK
	var t := _a
	t = _imul(t ^ (t >> 15), t | 1)
	t = (t ^ ((t + _imul(t ^ (t >> 7), t | 61)) & MASK)) & MASK
	return float((t ^ (t >> 14)) & MASK) / 4294967296.0
