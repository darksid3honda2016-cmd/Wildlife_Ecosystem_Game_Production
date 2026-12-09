## Stage 2 smoke-test scene: top-down 2D view of the shared sim. Placeholder vector art via _draw.
## Sim coordinates are meters, +y north; screen = (x, -y) * PPM.
extends Node2D

const Data = preload("res://sim/data.gd")
const World = preload("res://sim/world.gd")

const PPM := 32.0            # pixels per meter
const VIEW_SHORT := 16.0     # meters visible along the shorter screen side
const FIXED := 1.0 / 30.0
const STICK_R := 60.0

const COL := {
	"meadow": Color("6aa84f"), "forest": Color("3d6e35"), "path": Color("c2a878"), "degraded": Color("8a7350"),
	"water": Color("3f86c6"), "tree": Color("24502a"), "bush": Color("2f6a2c"), "rock": Color("8a8a84"),
	"log": Color("6b4a2b"), "oak": Color("1f5e3a"), "oak_ring": Color("e8d27a"), "player": Color("2b6cd6"),
}
const SPECIES_LOOK := {"rabbit": [0.3, Color("d8c8a8")], "deer": [0.55, Color("9a6a3c")], "fox": [0.4, Color("d8641e")], "butterfly": [0.18, Color("e87de8")]}
const STATE_COL := {"alert": Color("ffdd33"), "flee": Color("ff3333"), "stalk": Color("ff7a00"), "hunt_attempt": Color("ff0055")}
const FLOWER_COLS := [Color("f2e15b"), Color("e86fb0"), Color("ffffff"), Color("a87be0")]

var world
var cam: Camera2D
var acc := 0.0
var stick_id := -1
var stick_origin := Vector2.ZERO
var stick_vec := Vector2.ZERO
var hud: Label
var dbg: Label
var toast: Label
var toast_t := 0.0
var act_btn: Button
var debug_on := false

func _ready() -> void:
	world = World.new(Data.species(), Data.world("meadow_01"), 42)
	cam = Camera2D.new()
	cam.position_smoothing_enabled = true
	cam.position_smoothing_speed = 6.0
	add_child(cam)
	cam.make_current()
	_build_ui()
	cam.position = _px(world.player)
	_dev_screenshot_mode()

## Dev verification: `-- --screenshot=out.png [--at=x,y] [--debug] [--sim=seconds]` simulates, captures one frame, quits.
func _dev_screenshot_mode() -> void:
	var args := {}
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else "1"
	if not args.has("screenshot"):
		return
	if args.has("at"):
		var xy: PackedStringArray = args.at.split(",")
		world.player = Vector2(float(xy[0]), float(xy[1]))
	debug_on = args.has("debug")
	for _i in int(float(args.get("sim", "2")) / FIXED):
		world.step(FIXED, Vector2.ZERO)
	cam.position_smoothing_enabled = false
	for _f in 5:
		await get_tree().process_frame
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(args.screenshot)
	print("screenshot saved: ", args.screenshot)
	get_tree().quit()

func _px(p: Vector2) -> Vector2:
	return Vector2(p.x, -p.y) * PPM

func _build_ui() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	hud = Label.new()
	hud.position = Vector2(12, 8)
	hud.add_theme_font_size_override("font_size", 18)
	hud.add_theme_constant_override("outline_size", 6)
	hud.add_theme_color_override("font_outline_color", Color.BLACK)
	layer.add_child(hud)
	dbg = Label.new()
	dbg.add_theme_font_size_override("font_size", 13)
	dbg.add_theme_color_override("font_color", Color.YELLOW)
	dbg.add_theme_constant_override("outline_size", 4)
	dbg.add_theme_color_override("font_outline_color", Color.BLACK)
	dbg.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	dbg.position = Vector2(10, -10)
	dbg.grow_vertical = Control.GROW_DIRECTION_BEGIN
	layer.add_child(dbg)
	toast = Label.new()
	toast.set_anchors_preset(Control.PRESET_CENTER_TOP)
	toast.position.y = 120
	toast.grow_horizontal = Control.GROW_DIRECTION_BOTH
	toast.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	toast.add_theme_font_size_override("font_size", 26)
	toast.add_theme_constant_override("outline_size", 8)
	toast.add_theme_color_override("font_outline_color", Color.BLACK)
	layer.add_child(toast)
	act_btn = Button.new()
	act_btn.text = ""
	act_btn.custom_minimum_size = Vector2(110, 110)
	act_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	act_btn.position = Vector2(-140, -140)
	act_btn.pressed.connect(_on_act)
	layer.add_child(act_btn)
	var dbg_btn := Button.new()
	dbg_btn.text = "DBG"
	dbg_btn.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	dbg_btn.position = Vector2(-70, 10)
	dbg_btn.pressed.connect(func(): debug_on = not debug_on)
	layer.add_child(dbg_btn)

func _on_act() -> void:
	world.interact()

func _keyboard_move() -> Vector2:
	var k := func(a: Key, b: Key) -> float: return 1.0 if (Input.is_physical_key_pressed(a) or Input.is_physical_key_pressed(b)) else 0.0
	return Vector2(k.call(KEY_D, KEY_RIGHT) - k.call(KEY_A, KEY_LEFT), k.call(KEY_W, KEY_UP) - k.call(KEY_S, KEY_DOWN))

## Floating virtual joystick: any touch not consumed by UI.
func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventScreenTouch:
		if e.pressed and stick_id == -1:
			stick_id = e.index
			stick_origin = e.position
			stick_vec = Vector2.ZERO
		elif not e.pressed and e.index == stick_id:
			stick_id = -1
			stick_vec = Vector2.ZERO
	elif e is InputEventScreenDrag and e.index == stick_id:
		var d: Vector2 = e.position - stick_origin
		d = d.limit_length(STICK_R)
		stick_vec = Vector2(d.x, -d.y) / STICK_R
	elif e is InputEventKey and e.pressed and not e.echo:
		if e.physical_keycode in [KEY_E, KEY_SPACE]:
			_on_act()
		elif e.physical_keycode in [KEY_QUOTELEFT, KEY_F3]:
			debug_on = not debug_on

func _process(delta: float) -> void:
	var dt := minf(delta, 0.1)
	acc += dt
	var kb := _keyboard_move()
	var move := kb if kb != Vector2.ZERO else stick_vec
	while acc >= FIXED:
		world.step(FIXED, move)
		acc -= FIXED
	var vs := get_viewport_rect().size
	var z := minf(vs.x, vs.y) / (VIEW_SHORT * PPM)
	cam.zoom = Vector2(z, z)
	cam.position = _px(world.player)
	_update_ui(dt)
	queue_redraw()

func _update_ui(dt: float) -> void:
	if toast_t > 0.0:
		toast_t -= dt
		if toast_t <= 0.0:
			toast.text = ""
	if toast_t <= 0.0 and not world.events.is_empty():
		toast.text = world.events.pop_front()
		toast_t = 1.5
	var near = world.nearby_resource()
	act_btn.text = "Gather\n%s" % near.kind if near != null else ""
	act_btn.disabled = near == null
	var bag := []
	for k in world.inventory:
		if world.inventory[k] > 0:
			bag.append("%s: %d" % [k, world.inventory[k]])
	var z = world.env.zone_at(world.player)
	hud.text = "Stage 2 smoke test · Godot\n%s · Species %d/4 · %s" % [z.type.capitalize() if z != null else "Meadow", world.seen_species.size(), ", ".join(bag) if bag else "Bag empty"]
	if debug_on:
		var lines := ["%d fps" % Engine.get_frames_per_second()]
		for c in world.creatures:
			lines.append("%-12s %-12s H%3d T%3d F%3d %s" % [c.id, c.state, c.needs.hunger * 100, c.needs.thirst * 100, c.needs.fatigue * 100, c.tier])
		dbg.text = "\n".join(lines)
	else:
		dbg.text = "%d fps" % Engine.get_frames_per_second()

func _shape(s: Dictionary, col: Color) -> void:
	if s.kind == "circle":
		draw_circle(_px(Vector2(s.x, s.y)), float(s.r) * PPM, col)
	else:
		var hw := float(s.w) / 2.0
		var hh := float(s.h) / 2.0
		var rot := float(s.get("rot", 0.0))
		var pts := PackedVector2Array()
		for c in [Vector2(-hw, -hh), Vector2(hw, -hh), Vector2(hw, hh), Vector2(-hw, hh)]:
			pts.append(_px(Vector2(s.x, s.y) + c.rotated(rot)))
		draw_colored_polygon(pts, col)

func _draw() -> void:
	var d: Dictionary = world.def
	var b: Dictionary = d.bounds
	draw_rect(Rect2(_px(Vector2(b.minX, b.maxY)), Vector2(b.maxX - b.minX, b.maxY - b.minY) * PPM), COL[d.baseZone])
	for zn in d.zones:
		if zn.type == "water":
			_shape({"kind": "circle", "x": zn.shape.x, "y": zn.shape.y, "r": float(zn.shape.r) + 0.4}, Color("8cc4e8"))
		_shape(zn.shape, COL[zn.type])
	var i := 0
	for o in d.objects:
		var p := _px(Vector2(o.x, o.y))
		var r := float(o.r) * PPM
		match o.type:
			"tree": draw_circle(p, r, COL.tree)
			"landmark_oak":
				draw_circle(p, r + 0.25 * PPM, COL.oak_ring)
				draw_circle(p, r, COL.oak)
			"rock": draw_circle(p, r, COL.rock)
			"bush": draw_circle(p, r, COL.bush)
			"log": draw_line(p - Vector2(r, -r * 0.5), p + Vector2(r, -r * 0.5), COL.log, r * 0.6)
			"flowers":
				for k in 6:
					var a := k * 1.05 + i
					draw_circle(p + Vector2(cos(a), sin(a)) * r * 0.6, 0.12 * PPM, FLOWER_COLS[k % 4])
		i += 1
	for res in world.resources:
		var p := _px(res.pos)
		draw_circle(p, 0.65 * PPM, Color("2f6a2c") if res.amount > 0 else Color("6b5a2a"))
		for k in res.amount:
			draw_circle(p + Vector2(cos(k * 1.3), sin(k * 1.3)) * 0.35 * PPM, 0.13 * PPM, {"berries": Color("c22b4a"), "seeds": Color("d9b440"), "sticks": Color("a0784a")}.get(res.kind, Color.WHITE))
		if res == world.nearby_resource():
			draw_arc(p, 0.9 * PPM, 0, TAU, 32, Color.WHITE, 3.0)
	for c in world.creatures:
		var look: Array = SPECIES_LOOK.get(c.species.id, [0.35, Color.MAGENTA])
		var p := _px(c.pos)
		if debug_on or STATE_COL.has(c.state):
			draw_arc(p, (look[0] + 0.12) * PPM, 0, TAU, 24, STATE_COL.get(c.state, Color.WHITE), 3.0)
		draw_circle(p, look[0] * PPM, look[1])
	draw_circle(_px(world.player), 0.45 * PPM, COL.player)
	if stick_id != -1:
		var inv := get_canvas_transform().affine_inverse()
		draw_arc(inv * stick_origin, STICK_R / cam.zoom.x, 0, TAU, 32, Color(1, 1, 1, 0.5), 2.0 / cam.zoom.x)
