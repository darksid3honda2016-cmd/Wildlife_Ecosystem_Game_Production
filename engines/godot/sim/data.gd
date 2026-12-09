## Loads engine-agnostic data synced into res://game_data by tools/sync-godot-data.mjs.
extends RefCounted

const ROOT := "res://game_data"

static func load_json(path: String):
	var f := FileAccess.open(path, FileAccess.READ)
	assert(f != null, "cannot open %s" % path)
	var data = JSON.parse_string(f.get_as_text())
	assert(data != null, "invalid JSON in %s" % path)
	return data

static func list_json(dir: String) -> Array:
	var out := []
	for f in DirAccess.get_files_at(dir):
		if f.ends_with(".json"):
			out.append(dir.path_join(f))
	out.sort()
	return out

static func species() -> Array:
	var out := []
	for p in list_json(ROOT + "/species"):
		out.append(load_json(p))
	return out

static func world(id: String) -> Dictionary:
	return load_json("%s/worlds/%s.json" % [ROOT, id])

static func scenarios() -> Array:
	var out := []
	for p in list_json(ROOT + "/scenarios"):
		out.append(load_json(p))
	return out
