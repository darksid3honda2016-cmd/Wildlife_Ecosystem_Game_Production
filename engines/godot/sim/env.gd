## Static world queries shared by player and creatures (collision, zones, habitat, food/water/shelter).
## Port of engines/threejs/src/sim/env.ts — same rules, same data.
extends RefCounted

const Geo = preload("res://sim/geometry.gd")

const DIET_OBJECTS := {"flowers": ["flowers"], "browse": ["bush"], "nectar": ["flowers"], "fruit": ["bush"]}
const GRASS_FREE := ["water", "path", "degraded", "forest"]
const NEUTRAL := {"food": 0.5, "water": 0.5, "shelter": 0.5, "vegetation": 0.5, "safety": 0.5}
const HABITAT_KEYS := ["food", "water", "shelter", "vegetation", "safety"]
const WATER_REACH := 25.0

var bounds: Rect2
var def: Dictionary = {}
var is_open := false
## Callable(zone_id: String) -> float, restoration progress 0..1.
var progress_of: Callable = func(_id): return 0.0

var _blockers: Array = []
var _block_zones: Array = []
var _zones_top_first: Array = []
var _waters: Array = []

static func open(min_x: float, min_y: float, max_x: float, max_y: float):
	var e = new()
	e.is_open = true
	e.bounds = Rect2(min_x, min_y, max_x - min_x, max_y - min_y)
	return e

static func from_world(world_def: Dictionary):
	var e = new()
	e.def = world_def
	var b: Dictionary = world_def.bounds
	e.bounds = Rect2(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY)
	for o in world_def.objects:
		if o.get("blocks", false):
			e._blockers.append(o)
	for z in world_def.zones:
		if z.get("blocksPlayer", false) and z.shape.kind == "circle":
			e._block_zones.append(z)
		if z.type == "water" and z.shape.kind == "circle":
			e._waters.append(z)
	e._zones_top_first = world_def.zones.duplicate()
	e._zones_top_first.reverse()
	return e

static func suitability_of(pref: Dictionary, h: Dictionary) -> float:
	var num := 0.0
	var den := 0.0
	for k in HABITAT_KEYS:
		var w := float(pref.get(k, 0.0))
		num += w * float(h[k])
		den += w
	return num / den if den > 0.0 else 0.0

func clamp_pos(p: Vector2, r: float) -> Vector2:
	return Vector2(clampf(p.x, bounds.position.x + r, bounds.end.x - r), clampf(p.y, bounds.position.y + r, bounds.end.y - r))

## Resolve a circle out of blockers and into bounds; if still pinched and prev given, return prev.
func resolve(p: Vector2, r: float, prev = null) -> Vector2:
	if is_open:
		return clamp_pos(p, r)
	for _i in 4:
		var before := p
		for o in _blockers:
			p = Geo.push_out(p, r, Vector2(o.x, o.y), o.r)
		for z in _block_zones:
			p = Geo.push_out(p, r, Geo.center(z.shape), z.shape.r)
		p = clamp_pos(p, r)
		if p == before:
			break
	if prev != null and blocked(p, r - 0.01):
		return prev
	return p

func blocked(p: Vector2, r: float) -> bool:
	if is_open:
		return false
	for o in _blockers:
		if p.distance_to(Vector2(o.x, o.y)) < r + float(o.r):
			return true
	for z in _block_zones:
		if Geo.in_shape(p, z.shape, r):
			return true
	return false

func zone_at(p: Vector2):
	for z in _zones_top_first:
		if Geo.in_shape(p, z.shape):
			return z
	return null

func habitat_at(p: Vector2) -> Dictionary:
	if is_open:
		return NEUTRAL.duplicate()
	var z = zone_at(p)
	var type: String = z.type if z != null else def.baseZone
	var h := NEUTRAL.duplicate()
	h.merge(def.zoneDefaults.get(type, {}), true)
	if z != null:
		h.merge(z.get("habitat", {}), true)
		if z.has("restoration"):
			var t: float = progress_of.call(z.id)
			var to: Dictionary = def.zoneDefaults.get("meadow", {}).duplicate()
			to.merge(z.restoration.restoredHabitat, true)
			for k in HABITAT_KEYS:
				h[k] = lerpf(h[k], float(to.get(k, h[k])), t)
	for w in _waters:
		var d := maxf(0.0, p.distance_to(Geo.center(w.shape)) - float(w.shape.r))
		h.water = maxf(h.water, 1.0 - d / WATER_REACH)
	return h

func suitability(pref: Dictionary, p: Vector2) -> float:
	return suitability_of(pref, habitat_at(p))

static func _beside(o: Vector2, from: Vector2, offset: float) -> Vector2:
	var d := from - o
	var l := d.length()
	return o + (d / l if l > 0.0 else Vector2.RIGHT) * offset

func food_near(diet: Array, from: Vector2, range: float, rng):
	if is_open:
		return null
	var types := []
	for d in diet:
		types.append_array(DIET_OBJECTS.get(d, []))
	var best = null
	var bd := range
	for o in def.objects:
		if not types.has(o.type):
			continue
		var op := Vector2(o.x, o.y)
		var d := op.distance_to(from)
		if d < bd:
			var spot := _beside(op, from, float(o.r) + 0.4 if o.get("blocks", false) else 0.0)
			if not blocked(spot, 0.3):
				best = spot
				bd = d
	if best != null:
		return best
	if diet.has("grass"):
		for _i in 12:
			var a: float = rng.next() * TAU
			var r: float = 2.0 + rng.next() * (range - 2.0)
			var p := from + Vector2(cos(a), sin(a)) * r
			if p.x < bounds.position.x + 1 or p.x > bounds.end.x - 1 or p.y < bounds.position.y + 1 or p.y > bounds.end.y - 1:
				continue
			var z = zone_at(p)
			var grassy: bool = z == null or not GRASS_FREE.has(z.type) or (z.has("restoration") and progress_of.call(z.id) >= 1.0)
			if grassy and not blocked(p, 0.4):
				return p
	return null

func water_near(from: Vector2, range: float):
	var best = null
	var bd := range
	for z in _waters:
		var c := Geo.center(z.shape)
		var d := from.distance_to(c) - float(z.shape.r)
		if d < bd:
			best = _beside(c, from, float(z.shape.r) + 0.45)
			bd = d
	return best

func shelter_near(types: Array, from: Vector2, range: float):
	if is_open:
		return null
	var best = null
	var bd := range
	for o in def.objects:
		if not types.has(o.type):
			continue
		var op := Vector2(o.x, o.y)
		var d := op.distance_to(from)
		if d < bd:
			var spot := _beside(op, from, float(o.r) + 0.45)
			if not blocked(spot, 0.3):
				best = spot
				bd = d
	return best
