"""Blender: reduce triangle count of a (rigged/animated) GLB, keeping skin weights and animations.
Usage: blender -b -P tools/decimate_glb.py -- <in.glb> <out.glb> [target_tris=40000]"""
import sys, bpy
a = sys.argv[sys.argv.index("--") + 1:]
src, dst = a[0], a[1]; target = int(a[2]) if len(a) > 2 else 40000
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
ratio = min(1.0, target / max(tris, 1))
for o in meshes:
    if ratio < 1:
        m = o.modifiers.new("dec", "DECIMATE"); m.ratio = ratio
        bpy.context.view_layer.objects.active = o
        # Decimate must be applied before the armature modifier in the stack.
        while o.modifiers.find("dec") > 0: bpy.ops.object.modifier_move_up(modifier="dec")
        bpy.ops.object.modifier_apply(modifier="dec")
print(f"DECIMATE {src}: {tris} -> ~{int(tris * ratio)} tris")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_animations=True, export_image_format="JPEG")
