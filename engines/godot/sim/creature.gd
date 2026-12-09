## Needs-driven creature state machine. Port of engines/threejs/src/sim/creature.ts (same rules, same data).
## Priority: threat (alert/flee) > most urgent need (water/food/rest) > idle<->roam. Predators stalk/hunt; hunts always end safely.
extends RefCounted

const HOME_RADIUS := 6.0
const RADIUS := 0.3
const ARRIVE := 0.4
const SATISFIED := 0.1
const REST_SENSE := 0.6
const SEARCH_RANGE := 18.0
const INVESTIGATE_SECONDS := 3.0
const DODGE_DISTANCE := 0.8
const CALM := ["idle", "roam", "seek_food", "feed", "seek_water", "drink", "seek_rest", "rest", "return", "investigate", "stalk", "hunt_attempt"]

var id: String
var species: Dictionary
var pos: Vector2
var home: Vector2
var state := "idle"
var state_time := 0.0
var target = null      # Vector2 or null
var timer := 2.0
var needs := {"hunger": 0.2, "thirst": 0.2, "fatigue": 0.2}
var threat_pos = null  # Vector2 or null
var started_fleeing := false
var stuck := 0.0
var transitions := 0
var quarry = null      # creature or null
var hunt_cooldown := 0.0
var hunts := 0
var tier := "full"
var lod_acc := 0.0

func _init(p_id: String, p_species: Dictionary, p_pos: Vector2, p_needs: Dictionary = {}) -> void:
	id = p_id
	species = p_species
	pos = p_pos
	home = p_pos
	needs.merge(p_needs, true)

func flies() -> bool:
	return species.movement.get("flies", false)

func can(s: String) -> bool:
	return species.behaviors.has(s)

func set_state(s: String, t: float = 0.0) -> void:
	if state == s:
		return
	state = s
	state_time = 0.0
	timer = t
	stuck = 0.0
	transitions += 1
	if s == "flee":
		started_fleeing = true

func _settle(env, prev: Vector2) -> void:
	pos = env.clamp_pos(pos, RADIUS) if flies() else env.resolve(pos, RADIUS, prev)

func _travel(to: Vector2, speed: float, dt: float, env) -> bool:
	var before := pos
	var d := pos.distance_to(to)
	if d <= ARRIVE:
		return true
	var step := minf(d, speed * dt)
	pos += (to - pos) / d * step
	_settle(env, before)
	stuck = stuck + dt if before.distance_to(pos) < step * 0.25 else 0.0
	return pos.distance_to(to) <= ARRIVE

## Returns {pos: Vector2, d: float} or {}.
func _nearest_threat(threats: Array) -> Dictionary:
	var kinds: Array = species.get("threats", [])
	var sn: Dictionary = species.senses
	var range: float
	if state == "flee":
		range = maxf(sn.detectRange, sn.fleeDistance)
	else:
		range = float(sn.detectRange) * (REST_SENSE if state == "rest" else 1.0)
	var best := {}
	for t in threats:
		if not kinds.has(t.kind):
			continue
		var d := pos.distance_to(t.pos)
		if d <= range * (1.0 - float(t.get("stealth", 0.0))) and (best.is_empty() or d < best.d):
			best = {"pos": t.pos, "d": d}
	return best

## Alarm from a fleeing conspecific.
func alarm(p_threat_pos: Vector2) -> void:
	if not CALM.has(state) or state == "return":
		return
	if pos.distance_to(p_threat_pos) >= float(species.senses.fleeDistance):
		return
	threat_pos = p_threat_pos
	set_state("alert", 0.3)

func _choose_need(env, rng) -> bool:
	var n: Dictionary = species.needs
	var options := []
	if can("seek_water") and needs.thirst >= n.thirstThreshold:
		options.append([needs.thirst - n.thirstThreshold, "seek_water"])
	if can("seek_food") and needs.hunger >= n.hungerThreshold:
		options.append([needs.hunger - n.hungerThreshold, "seek_food"])
	if can("seek_rest") and needs.fatigue >= n.fatigueThreshold:
		options.append([needs.fatigue - n.fatigueThreshold, "seek_rest"])
	options.sort_custom(func(a, b): return a[0] > b[0])
	for o in options:
		var t = null
		match o[1]:
			"seek_water": t = env.water_near(pos, SEARCH_RANGE * 2.0)
			"seek_food": t = env.food_near(species.diet, pos, SEARCH_RANGE, rng)
			"seek_rest":
				t = env.shelter_near(species.get("shelter", []), pos, SEARCH_RANGE)
				if t == null: t = pos
		if t != null:
			target = t
			set_state(o[1])
			return true
	return false

func _pick_roam(env, rng) -> bool:
	var best = null
	var best_score := -INF
	for _i in 6:
		var a: float = rng.next() * TAU
		var r: float = 1.5 + rng.next() * (HOME_RADIUS - 1.5)
		var t := home + Vector2(cos(a), sin(a)) * r
		if not flies() and env.blocked(t, RADIUS + 0.2):
			continue
		var score: float = env.suitability(species.habitatPreference, t) + rng.next() * 0.1
		if score > best_score:
			best = t
			best_score = score
	if best == null:
		return false
	target = best
	set_state("roam")
	return true

func _find_prey(creatures: Array):
	var prey: Array = species.get("prey", [])
	if prey.is_empty():
		return null
	var best = null
	var bd: float = species.senses.detectRange
	for o in creatures:
		if o != self and prey.has(o.species.id):
			var d := pos.distance_to(o.pos)
			if d < bd:
				best = o
				bd = d
	return best

func _end_hunt(cooldown: float) -> void:
	quarry = null
	hunts += 1
	hunt_cooldown = float(species.get("hunting", {}).get("cooldownSeconds", 20.0))
	set_state("return", cooldown)

func _choose_predation(creatures: Array, rng) -> bool:
	if not species.has("hunting") or hunt_cooldown > 0.0:
		return false
	var q = _find_prey(creatures)
	if q == null:
		return false
	if can("stalk") and needs.hunger >= species.needs.hungerThreshold:
		quarry = q
		set_state("stalk")
		return true
	if can("investigate") and rng.next() < 0.25:
		quarry = q
		target = q.pos
		set_state("investigate", INVESTIGATE_SECONDS)
		return true
	return false

func update(dt: float, threats: Array, env, rng, creatures: Array = []) -> void:
	var n: Dictionary = species.needs
	var rec: Dictionary = species.recovery
	var cooldown := float(species.get("stateCooldownSeconds", 1.0))
	state_time += dt
	started_fleeing = false
	hunt_cooldown = maxf(0.0, hunt_cooldown - dt)

	if state != "feed": needs.hunger = minf(1.0, needs.hunger + n.hungerRate * dt)
	if state != "drink": needs.thirst = minf(1.0, needs.thirst + n.thirstRate * dt)
	if state != "rest": needs.fatigue = minf(1.0, needs.fatigue + n.fatigueRate * dt * (3.0 if state == "flee" else 1.0))

	var threat := _nearest_threat(threats)
	if not threat.is_empty():
		threat_pos = threat.pos
	if not threat.is_empty() and CALM.has(state):
		quarry = null
		if threat.d < float(species.senses.detectRange) * 0.5:
			set_state("flee")
		else:
			set_state("alert", 0.2 + (1.0 - float(species.senses.alertness)) * 0.6)

	var walk: float = species.movement.walkSpeed
	var run: float = species.movement.runSpeed
	match state:
		"idle":
			timer -= dt
			if state_time >= cooldown and (_choose_predation(creatures, rng) or _choose_need(env, rng) or (timer <= 0.0 and _pick_roam(env, rng))):
				pass
			elif timer <= 0.0:
				timer = 1.0
		"roam":
			if target == null or _travel(target, walk, dt, env) or stuck > 0.5:
				set_state("idle", 1.5 + rng.next() * 2.5)
		"seek_food", "seek_water", "seek_rest":
			var next := {"seek_food": "feed", "seek_water": "drink", "seek_rest": "rest"}[state] as String
			if target != null and _travel(target, walk, dt, env):
				set_state(next)
			elif target == null or stuck > 1.5:
				set_state("idle", 1.0)
		"feed", "drink", "rest":
			var key := {"feed": "hunger", "drink": "thirst", "rest": "fatigue"}[state] as String
			needs[key] = maxf(0.0, needs[key] - float(rec[state]) * dt)
			if needs[key] <= SATISFIED:
				home = pos
				set_state("idle", 1.0 + rng.next() * 2.0)
		"investigate":
			timer -= dt
			if target == null or _travel(target, walk, dt, env) or timer <= 0.0 or stuck > 1.0:
				quarry = null
				hunt_cooldown = 8.0
				set_state("idle", 2.0)
		"stalk":
			var h: Dictionary = species.hunting
			if quarry == null or pos.distance_to(quarry.pos) > float(h.giveUpDistance):
				_end_hunt(cooldown)
			elif pos.distance_to(quarry.pos) <= float(h.pounceRange) or quarry.state == "flee":
				set_state("hunt_attempt", h.chaseSeconds)
			else:
				_travel(quarry.pos, walk * float(h.stalkSpeedFactor), dt, env)
				if stuck > 2.0:
					_end_hunt(cooldown)
		"hunt_attempt":
			var h: Dictionary = species.hunting
			timer -= dt
			if quarry == null or timer <= 0.0 or pos.distance_to(quarry.pos) > float(h.giveUpDistance):
				_end_hunt(cooldown)
			else:
				_travel(quarry.pos, run, dt, env)
				if pos.distance_to(quarry.pos) <= DODGE_DISTANCE:
					_end_hunt(cooldown)
		"alert":
			timer -= dt
			if timer <= 0.0:
				set_state("flee" if (not threat.is_empty() or threat_pos != null) else "return", cooldown)
		"flee":
			var src = threat.pos if not threat.is_empty() else threat_pos
			if src == null or (threat.is_empty() and pos.distance_to(src) >= float(species.senses.fleeDistance)) or (not threat.is_empty() and threat.d >= float(species.senses.fleeDistance)):
				threat_pos = null
				set_state("return", cooldown)
			else:
				var away: Vector2 = pos - src
				var dir := away.normalized() if away.length() > 0.0 else Vector2.RIGHT
				var before := pos
				var step := run * dt
				pos += dir * step
				_settle(env, before)
				if before.distance_to(pos) < step * 0.3:
					var side := 1.0 if (id.unicode_at(id.length() - 1) & 1) else -1.0
					var mid := pos
					pos += Vector2(-dir.y, dir.x) * step * side
					_settle(env, mid)
		"return":
			timer -= dt
			if timer <= 0.0:
				home = pos
				set_state("idle", 1.0 + rng.next() * 2.0)
