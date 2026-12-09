"""Render N evenly spaced frames of one animation from a rigged GLB (transparent PNGs).
Usage: blender --background --python tools/render_anim_frames.py -- <in.glb> <action> <out_dir> <prefix> <frames> <view top|side> [size=256] [yaw_deg=180] [ortho=1.08]
Output: <out_dir>/<prefix>_<i>.png (i = 0..frames-1). Model normalized like render_sprite.py (rest pose: longest horizontal extent = 1)."""
import bpy, sys, math, os
from mathutils import Vector
a = sys.argv[sys.argv.index("--") + 1:]
src, action, out_dir, prefix, nframes, view = a[0], a[1], a[2], a[3], int(a[4]), a[5]
size = int(a[6]) if len(a) > 6 else 256
yaw = math.radians(float(a[7])) if len(a) > 7 else math.pi
ortho = float(a[8]) if len(a) > 8 else 1.08
os.makedirs(out_dir, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
arm = next(o for o in scene.objects if o.type == "ARMATURE")
act = bpy.data.actions[action]
arm.animation_data_create(); arm.animation_data.action = act
f0, f1 = [int(x) for x in act.frame_range]
root = bpy.data.objects.new("root", None); scene.collection.objects.link(root)
for o in list(scene.objects):
    if o.parent is None and o is not root: o.parent = root
root.rotation_euler = (0, 0, yaw)
scene.frame_set(f0); bpy.context.view_layer.update()
meshes = [o for o in scene.objects if o.type == "MESH"]
dg = bpy.context.evaluated_depsgraph_get()
pts = []
for o in meshes:
    ev = o.evaluated_get(dg); me = ev.to_mesh()
    vs = list(me.vertices); pts += [ev.matrix_world @ v.co for v in vs[::20]]; ev.to_mesh_clear()
mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
ext = max(mx.x - mn.x, mx.y - mn.y) if view == "top" else max(mx.z - mn.z, mx.y - mn.y, mx.x - mn.x)
root.scale = (1 / ext,) * 3; bpy.context.view_layer.update()
c = (mn + mx) / 2 / ext
root.location = (-c.x, -c.y, -mn.z / ext)
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items.keys() else "BLENDER_EEVEE"
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = size
scene.render.image_settings.file_format = "PNG"; scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
w = bpy.data.worlds.new("w"); scene.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[1].default_value = 0.6
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); scene.collection.objects.link(sun)
sun.data.energy = 4.5; sun.rotation_euler = (math.radians(25), math.radians(-15), 0)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); scene.collection.objects.link(cam)
cam.data.type = "ORTHO"; cam.data.ortho_scale = ortho; scene.camera = cam
if view == "top": cam.location = (0, 0, 5); cam.rotation_euler = (0, 0, 0)
else: cam.location = (5, 0, ortho / 2 - 0.05); cam.rotation_euler = (math.radians(90), 0, math.radians(90))
for i in range(nframes):
    scene.frame_set(round(f0 + (f1 - f0) * i / nframes))
    scene.render.filepath = os.path.join(out_dir, f"{prefix}_{i}.png")
    bpy.ops.render.render(write_still=True)
print("FRAMES", prefix, nframes, f0, f1)
