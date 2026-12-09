"""Render a top-down game sprite (transparent PNG) from a GLB with Blender.
Usage: blender --background --python tools/render_sprite.py -- <in.glb> <out_dir> <name> [size_px=256] [yaw_deg=0] [side_ortho=1.08]
Outputs <name>_top.png (looking straight down, model nose toward image top = +Y) and <name>_side.png (orientation check).
yaw_deg rotates the model so its nose points to +Y."""
import bpy, sys, math, os
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
src, out_dir, name = argv[0], argv[1], argv[2]
size = int(argv[3]) if len(argv) > 3 else 256
yaw = math.radians(float(argv[4])) if len(argv) > 4 else 0.0
side_ortho = float(argv[5]) if len(argv) > 5 else 1.08  # widen for tall subjects (ears/antlers)
os.makedirs(out_dir, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
root = bpy.data.objects.new("root", None); bpy.context.scene.collection.objects.link(root)
for o in bpy.context.scene.objects:
    if o.parent is None and o is not root: o.parent = root
root.rotation_euler = (0, 0, yaw)
bpy.context.view_layer.update()

pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
ext = max(mx.x - mn.x, mx.y - mn.y)
root.scale = (1 / ext,) * 3                       # longest horizontal extent = 1 unit
bpy.context.view_layer.update()
c = (mn + mx) / 2 / ext
root.location = (-c.x, -c.y, -mn.z / ext)        # centered, feet on z=0

scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items.keys() else "BLENDER_EEVEE"
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = size
scene.render.image_settings.file_format = "PNG"; scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
world = bpy.data.worlds.new("w"); scene.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[1].default_value = 0.6

sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); scene.collection.objects.link(sun)
sun.data.energy = 4.5; sun.rotation_euler = (math.radians(25), math.radians(-15), 0)

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); scene.collection.objects.link(cam)
cam.data.type = "ORTHO"; cam.data.ortho_scale = 1.08; scene.camera = cam

def shot(path, loc, rot):
    cam.location = loc; cam.rotation_euler = rot
    scene.render.filepath = path; bpy.ops.render.render(write_still=True)

shot(os.path.join(out_dir, f"{name}_top.png"), (0, 0, 5), (0, 0, 0))
cam.data.ortho_scale = side_ortho
shot(os.path.join(out_dir, f"{name}_side.png"), (5, 0, side_ortho / 2 - 0.05), (math.radians(90), 0, math.radians(90)))
print("RENDERED", name)
