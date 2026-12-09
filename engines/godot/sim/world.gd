## World state + fixed-step simulation. Port of engines/threejs/src/sim/world.ts (S2-M0 subset:
## player movement/collision, creatures, threats incl. stealth, herd alarm, LOD tiers, NaN guard, discovery, gathering).
extends RefCounted

const Rng = preload("res://sim/rng.gd")
const Env = preload("res://sim/env.gd")
const Creature = preload("res://sim/creature.gd")

const INTERACT_RANGE := 1.6
const PLAYER_SPEED := 4.0
const PLAYER_RADIUS := 0.45
const PLAYER_ACCEL := 14.0
const SPECIES_SIGHT := 9.0
const LANDMARK_SIGHT := 4.0
const LOD_FULL_RANGE := 22.0
const LOD_REDUCED_EVERY := 3
const ACTIVE := ["alert", "flee", "stalk", "hunt_attempt", "investigate"]

var def: Dictionary
var env
var player: Vector2
var player_vel := Vector2.ZERO
var creatures: Array = []
var resources: Array = []   # [{id, kind, pos, amount, max}]
var inventory := {}
var gathered := {}
var rng
var time := 0.0
var tick := 0
var discovered: Array = []
var seen_species: Array = []
var events: Array = []
var recoveries := 0

func _init(species_list: Array, world_def: Dictionary, seed: int = 1) -> void:
	def = world_def.duplicate(true)
	env = Env.from_world(def)
	rng = Rng.new(seed)
	var by_id := {}
	for s in species_list:
		by_id[s.id] = s
	var spawn_rng = Rng.new((seed ^ 0x9E3779B9) & 0xFFFFFFFF)
	var counts := {}
	for s in def.spawns:
		if s.kind == "player":
			player = Vector2(s.x, s.y)
			continue
		assert(by_id.has(s.kind), "unknown species '%s'" % s.kind)
		counts[s.kind] = counts.get(s.kind, 0) + 1
		var n := {"hunger": 0.1 + spawn_rng.next() * 0.45, "thirst": 0.1 + spawn_rng.next() * 0.45, "fatigue": 0.1 + spawn_rng.next() * 0.45}
		creatures.append(Creature.new("%s_%d" % [s.kind, counts[s.kind]], by_id[s.kind], Vector2(s.x, s.y), n))
	for r in def.resources:
		resources.append({"id": r.id, "kind": r.kind, "pos": Vector2(r.x, r.y), "amount": int(r.amount), "max": int(r.amount)})

func step(dt: float, move: Vector2) -> void:
	time += dt
	tick += 1
	var len := move.length()
	var target_vel := (move / len if len > 1.0 else move) * PLAYER_SPEED
	player_vel += (target_vel - player_vel) * (1.0 - exp(-PLAYER_ACCEL * dt))
	var prev := player
	player = env.resolve(player + player_vel * dt, PLAYER_RADIUS, prev)
	_discover()

	var threats: Array = [{"kind": "player", "pos": player, "stealth": 0.0}]
	for c in creatures:
		if not c.species.get("prey", []).is_empty():
			threats.append({"kind": c.species.id, "pos": c.pos, "stealth": float(c.species.hunting.stalkStealth) if c.state == "stalk" else 0.0})
	for c in creatures:
		c.tier = "full" if (c.pos.distance_to(player) <= LOD_FULL_RANGE or ACTIVE.has(c.state)) else "reduced"
		c.lod_acc += dt
		if c.tier == "full" or tick % LOD_REDUCED_EVERY == 0:
			c.update(c.lod_acc, threats, env, rng, creatures)
			c.lod_acc = 0.0
		_guard(c)
	for c in creatures:
		if not c.started_fleeing or c.threat_pos == null or not c.species.has("social"):
			continue
		for o in creatures:
			if o != c and o.species.id == c.species.id and o.pos.distance_to(c.pos) <= float(c.species.social.alarmRange):
				o.alarm(c.threat_pos)

func _guard(c) -> void:
	var vals := [c.pos.x, c.pos.y, c.needs.hunger, c.needs.thirst, c.needs.fatigue]
	for v in vals:
		if is_nan(v) or is_inf(v):
			push_warning("[sim] recovered %s from invalid state" % c.id)
			c.pos = c.home
			c.needs = {"hunger": 0.3, "thirst": 0.3, "fatigue": 0.3}
			c.state = "idle"
			c.target = null
			c.quarry = null
			c.timer = 1.0
			recoveries += 1
			return

func _discover() -> void:
	var z = env.zone_at(player)
	if z != null and not discovered.has(z.id):
		discovered.append(z.id)
	for zone in def.zones:
		if zone.get("blocksPlayer", false) and player.distance_to(Vector2(zone.shape.x, zone.shape.y)) <= float(zone.shape.get("r", 0.0)) + 1.5 and not discovered.has(zone.id):
			discovered.append(zone.id)
	for o in def.objects:
		if o.type == "landmark_oak" and player.distance_to(Vector2(o.x, o.y)) <= float(o.r) + LANDMARK_SIGHT and not discovered.has("landmark_oak"):
			discovered.append("landmark_oak")
	for c in creatures:
		if not seen_species.has(c.species.id) and c.pos.distance_to(player) <= SPECIES_SIGHT:
			seen_species.append(c.species.id)
			events.append("Discovered: %s" % c.species.displayName)

func nearby_resource():
	var best = null
	var bd := INTERACT_RANGE
	for r in resources:
		var d: float = r.pos.distance_to(player)
		if r.amount > 0 and d <= bd:
			best = r
			bd = d
	return best

func interact():
	var r = nearby_resource()
	if r == null:
		return null
	r.amount -= 1
	inventory[r.kind] = inventory.get(r.kind, 0) + 1
	gathered[r.kind] = gathered.get(r.kind, 0) + 1
	events.append("+1 %s" % r.kind)
	return r
