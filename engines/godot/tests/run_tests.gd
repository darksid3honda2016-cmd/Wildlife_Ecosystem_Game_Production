## Headless test runner:  godot --headless --path engines/godot -s res://tests/run_tests.gd
## Runs engine-agnostic scenario fixtures (tests/scenarios) plus Godot-port parity checks. Exit code 1 on failure.
extends SceneTree

const Data = preload("res://sim/data.gd")
const Rng = preload("res://sim/rng.gd")
const Env = preload("res://sim/env.gd")
const Creature = preload("res://sim/creature.gd")
const World = preload("res://sim/world.gd")
const DT := 1.0 / 30.0

var passed := 0
var failed := 0
var species: Array
var meadow: Dictionary

func _initialize() -> void:
	species = Data.species()
	meadow = Data.world("meadow_01")
	_test("rng matches Three.js reference (mulberry32)", _t_rng)
	_test("data loads: 4 species, meadow world", func(): return _check(species.size() == 4 and meadow.id == "meadow_01", "species=%d" % species.size()))
	for sc in Data.scenarios():
		match sc.get("kind", ""):
			"creature_vs_player": _test("fixture " + sc.id, func(): return _fixture_vs_player(sc))
			"predator_prey": _test("fixture " + sc.id, func(): return _fixture_predator_prey(sc))
			_: _test("fixture " + sc.id, func(): return _check(false, "unknown fixture kind"))
	_test("spawns are in free space", _t_spawns)
	_test("player cannot enter the pond", _t_pond)
	_test("ground creatures never inside blockers (120 s)", _t_blockers)
	_test("no state oscillation, everyone eats (5 seeds x 300 s)", _t_stability)
	_test("gathering only within range", _t_gather)
	print("\n%d passed, %d failed" % [passed, failed])
	quit(1 if failed > 0 else 0)

func _test(name: String, fn: Callable) -> void:
	var err = fn.call()
	if err == "":
		passed += 1
		print("  PASS  ", name)
	else:
		failed += 1
		print("  FAIL  ", name, " — ", err)

func _check(ok: bool, msg: String = "") -> String:
	return "" if ok else (msg if msg != "" else "check failed")

func _sp(id: String) -> Dictionary:
	for s in species:
		if s.id == id:
			return s
	return {}

func _ordered(visited: Array, expected: Array) -> bool:
	var i := 0
	for s in visited:
		if i < expected.size() and s == expected[i]:
			i += 1
	return i == expected.size()

func _t_rng() -> String:
	var r = Rng.new(1)
	var got := ["%.12f" % r.next(), "%.12f" % r.next(), "%.12f" % r.next()]
	var want := ["0.627073940588", "0.002735721180", "0.527447039960"]
	return _check(got == want, "got %s" % [got])

func _fixture_vs_player(sc: Dictionary) -> String:
	var sp := _sp(sc.species)
	var env = Env.open(-50, -50, 50, 50)
	var c = Creature.new("c", sp, Vector2(sc.creatureStart.x, sc.creatureStart.y))
	var rng = Rng.new(int(sc.seed))
	var player := Vector2(sc.playerStart.x, sc.playerStart.y)
	var vel := Vector2(sc.playerVelocity.x, sc.playerVelocity.y) * 4.0
	var visited := []
	var flee_end := -1.0
	var prev: String = c.state
	var t := 0.0
	while t < float(sc.simulateSeconds):
		if t < float(sc.playerMoveSeconds):
			player += vel * DT
		c.update(DT, [{"kind": "player", "pos": player}], env, rng)
		if visited.is_empty() or visited[-1] != c.state:
			visited.append(c.state)
		if prev == "flee" and c.state == "return" and flee_end < 0.0:
			flee_end = c.pos.distance_to(player)
		prev = c.state
		t += DT
	if not _ordered(visited, sc.expect.statesVisited):
		return "visited %s" % [visited]
	if flee_end < float(sp.senses.fleeDistance):
		return "flee ended at %.2f m" % flee_end
	return _check(sc.expect.finalState.has(c.state), "final %s" % c.state)

func _fixture_predator_prey(sc: Dictionary) -> String:
	var w = World.new(species, Data.world(sc.world), int(sc.seed))
	w.creatures.clear()
	for id in sc.only:
		w.creatures.append(Creature.new(id, _sp(id), Vector2(sc.place[id].x, sc.place[id].y), sc.needs[id]))
	w.player = Vector2(sc.playerAt.x, sc.playerAt.y)
	var fox = w.creatures[0]
	var rabbit = w.creatures[1]
	var fv := []
	var rv := []
	var t := 0.0
	while t < float(sc.simulateSeconds):
		w.step(DT, Vector2.ZERO)
		if fv.is_empty() or fv[-1] != fox.state: fv.append(fox.state)
		if rv.is_empty() or rv[-1] != rabbit.state: rv.append(rabbit.state)
		t += DT
	if not _ordered(fv, sc.expect.foxStatesVisited): return "fox %s" % [fv]
	if not _ordered(rv, sc.expect.rabbitStatesVisited): return "rabbit %s" % [rv]
	if w.creatures.size() != 2: return "creature removed"
	if fox.hunts < int(sc.expect.foxHuntsCompletedAtLeast): return "hunts %d" % fox.hunts
	if sc.expect.finalStatesNotIn.has(fox.state) or sc.expect.finalStatesNotIn.has(rabbit.state):
		return "final fox=%s rabbit=%s" % [fox.state, rabbit.state]
	return ""

func _t_spawns() -> String:
	var w = World.new(species, meadow, 1)
	if w.env.blocked(w.player, World.PLAYER_RADIUS): return "player blocked"
	for c in w.creatures:
		if not c.flies() and w.env.blocked(c.pos, Creature.RADIUS): return "%s blocked" % c.id
	return ""

func _t_pond() -> String:
	var w = World.new(species, meadow, 1)
	var pond: Dictionary
	for z in meadow.zones:
		if z.type == "water": pond = z.shape
	var c := Vector2(pond.x, pond.y)
	w.player = c - Vector2(float(pond.r) + 3.0, 0)
	for _i in int(6.0 / DT):
		w.step(DT, Vector2.RIGHT)
	return _check(w.player.distance_to(c) >= float(pond.r) + World.PLAYER_RADIUS - 1e-3, "dist %.3f" % w.player.distance_to(c))

func _t_blockers() -> String:
	var w = World.new(species, meadow, 3)
	for i in int(120.0 / DT):
		w.step(DT, Vector2(sin(i * 0.01), cos(i * 0.013)))
		for c in w.creatures:
			if not c.flies() and w.env.blocked(c.pos, Creature.RADIUS - 0.01):
				return "%s inside blocker at %s (t=%.1f)" % [c.id, c.pos, i * DT]
	return ""

func _t_stability() -> String:
	for seed in [11, 5, 23, 42, 77]:
		var w = World.new(species, meadow, seed)
		var fed := {}
		var hist := {}
		var osc := {}
		for i in int(300.0 / DT):
			var t := i * DT
			w.step(DT, Vector2(cos(t * 0.15), sin(t * 0.11)))
			for c in w.creatures:
				if c.state == "feed": fed[c.id] = true
				var h: Array = hist.get(c.id, [])
				if h.is_empty() or h[-1][0] != c.state:
					for e in h.slice(-3):
						if e[0] == c.state and t - e[1] < 1.0:
							osc[c.id] = osc.get(c.id, 0) + 1
							break
					h.append([c.state, t])
					hist[c.id] = h.slice(-4)
		for c in w.creatures:
			if c.transitions / 300.0 >= 0.5: return "seed %d %s transitions/s %.2f" % [seed, c.id, c.transitions / 300.0]
			if osc.get(c.id, 0) > 0: return "seed %d %s oscillated %d" % [seed, c.id, osc[c.id]]
			if not fed.has(c.id): return "seed %d %s never fed" % [seed, c.id]
	return ""

func _t_gather() -> String:
	var w = World.new(species, meadow, 1)
	if w.interact() != null: return "gathered from afar"
	w.player = w.resources[0].pos
	var r = w.interact()
	return _check(r != null and w.inventory.get(r.kind, 0) == 1, "no gather")
