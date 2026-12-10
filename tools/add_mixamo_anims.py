"""Blender: add Mixamo FBX animations (Without Skin) to a Rodin human rig (same bone names, minus 'mixamorig:').
Rotations copied per bone, corrected for rest-pose differences; hips translation dropped (stays in place).
Usage: blender -b -P tools/add_mixamo_anims.py -- <rig.glb> <out.glb> name=file.fbx [name=file.fbx ...]"""
import sys, bpy
from mathutils import Quaternion, Matrix
a = sys.argv[sys.argv.index("--") + 1:]
src, out, pairs = a[0], a[1], [p.split("=", 1) for p in a[2:]]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
for name, fbx in pairs:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=fbx, automatic_bone_orientation=False)
    new = [o for o in bpy.data.objects if o not in before]
    mx = next(o for o in new if o.type == "ARMATURE")
    act = mx.animation_data.action
    # Bake: for each frame, give each rig bone the same world-space rotation delta from rest as the Mixamo bone.
    rig.animation_data_create()
    newact = bpy.data.actions.new(name)
    rig.animation_data.action = newact
    f0, f1 = map(int, act.frame_range)
    bpy.context.view_layer.objects.active = rig
    pairs_b = []
    for pb in rig.pose.bones:
        m = mx.pose.bones.get("mixamorig:" + pb.name) or mx.pose.bones.get(pb.name)
        if m: pairs_b.append((pb, m))
    for f in range(f0, f1 + 1):
        bpy.context.scene.frame_set(f)
        for pb, m in pairs_b:
            # world-space rotation of mixamo bone relative to its rest, applied on rig bone rest
            m_rest = (mx.matrix_world @ m.bone.matrix_local).to_quaternion()
            m_cur = (mx.matrix_world @ m.matrix).to_quaternion()
            delta = m_cur @ m_rest.inverted()
            r_rest = (rig.matrix_world @ pb.bone.matrix_local).to_quaternion()
            target_world = delta @ r_rest
            parent_world = (rig.matrix_world @ pb.parent.matrix).to_quaternion() if pb.parent else rig.matrix_world.to_quaternion()
            parent_rest = (rig.matrix_world @ pb.parent.bone.matrix_local).to_quaternion() if pb.parent else rig.matrix_world.to_quaternion()
            local_rest = (rig.matrix_world @ pb.bone.matrix_local).to_quaternion()
            # pose rotation = (parent_world * parent_rest^-1 * local_rest)^-1 * target_world  expressed in bone rest frame
            basis_world = parent_world @ parent_rest.inverted() @ local_rest
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = basis_world.inverted() @ target_world
            pb.keyframe_insert("rotation_quaternion", frame=f - f0)
        bpy.context.view_layer.update()
    rig.animation_data.action = None
    track = rig.animation_data.nla_tracks.new(); track.name = name; track.strips.new(name, 0, newact)
    for o in new: bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.actions.remove(act)
    print("ADDED", name, f1 - f0 + 1, "frames")
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_animations=True, export_animation_mode="ACTIONS", export_image_format="JPEG")
print("EXPORTED")
