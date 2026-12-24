"""Build optimized GLBs for Babi Ngepet (characters, buildings, trees, props, foliage).

Outputs (committed, mobile friendly):
  assets/models/pig.glb           ~4.8k tris, 2 mats (BoarFur/BoarGear), boar tusks + mane + male bits, 512px WebP, 17 joints, clips: Idle / Walk / Run / Act
  assets/models/villager.glb      ~3.3k tris, 2 mats (Body/Shirt), 512px WebP, 23 joints, clips: Idle / Walk / Run
  assets/models/house.glb         ~3.5k tris, 512px WebP, static plaster village house
  assets/models/cabin.glb         ~4.2k tris, 7 materials, 256px WebP, wooden log cabin
  assets/models/shed.glb          ~2.1k tris, 6 materials, 256px WebP, blue worn shed
  assets/models/scooter.glb       ~3.7k tris, 512px WebP basecolor+normal, Suzuki PV 50 moped
  assets/models/clothesline.glb   ~2.8k tris, 512px WebP, old clothes line (normalized 1.9 m tall)
  assets/models/fence.glb         tall plank fence section (~2.30 x 1.62 m, 305 tris)
  assets/models/fence_long.glb    long wood fence section (~2.27 x 1.25 m, 694 tris)
  assets/models/wall.glb          concrete wall panel (~5.0 x 3.07 x 0.42 m, 20 tris)
  assets/models/wall_pillar.glb   concrete wall pillar (~0.75 x 3.06 x 0.81 m, 52 tris)
  assets/models/tree.glb          ~0.8k tris, 256px RGBA cutout, static tree (Tree 1)
  assets/models/tree2.glb         ~1.1k tris, bark + cutout leaf cards, tree variant B (height 1.0)
  assets/models/fern.glb          ~0.1k tris, cutout fern;  assets/models/fern2.glb small fern
  assets/models/mushroom.glb      4 tris, cutout mushroom cluster

  (The grass sprite at assets/textures/grass_tuft.webp is built separately by tools/build_grass.py.)

Sources (not committed; kept in assets/models/src/):
  babi_ngepet_pig_asset.glb / villager_character_asset.glb / village_house_asset.glb   (Meshy, project)
  tree_low_poly_lowpoly.glb        00amza, CC-BY-4.0, Sketchfab
  wooden_log_cabin.glb             donnichols, CC-BY-4.0, Sketchfab
  worn_shed_pbr_game-ready.glb     donnichols, CC-BY-4.0, Sketchfab
  low_poly_vegetation_for_games.glb  denoises, CC-BY-4.0, Sketchfab
  mobile_optimized_suzuki_pv_50.glb  Jorma Rysky, CC-BY-4.0, Sketchfab
  Old_cloth_Line_game_asset.glb / Modular_fence_sections_of_wooden_planks.glb (supplied, no metadata)
  wall_low_poly.glb                adventurer, CC-BY-4.0, Sketchfab (panel + pillars)
  Universal Animation Library (Quaternius, CC0) UAL1_Standard.glb (only needed for villager clips):
    https://github.com/NafisRayan/Animate-Rigged-Humanoid-No-Blender
    -> "Universal Animation Library[Standard]/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb"

Usage:
  blender -b --factory-startup --python tools/build_models.py -- [--ual /path/to/UAL1_Standard.glb]
    [--only all|both|props|villager|pig|house|tree|cabin|shed|scooter|clothesline|fence|wall|vegetation]
"""
import bpy
import bmesh
import sys
import os
import math
import argparse
import time
import numpy as np
from mathutils import Vector, Quaternion, Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(ROOT, 'assets', 'models')
SRC_DIR = os.path.join(MODELS, 'src')


def source_path(name):
    """Raw source GLBs live in assets/models/src/ (gitignored); fall back to assets/models/."""
    p = os.path.join(SRC_DIR, name)
    return p if os.path.exists(p) else os.path.join(MODELS, name)


TEX_SIZE = 512
FPS = 24


def log(*a):
    print('[build]', *a, flush=True)


def sstep(a, b, x):
    """Smoothstep from 0 at a to 1 at b (works for a > b too, via numpy)."""
    x = np.asarray(x, dtype=np.float64)
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    globals().get('_IMG_CACHE', {}).clear()
    sc = bpy.context.scene
    sc.render.fps = FPS
    sc.unit_settings.system = 'NONE'
    return sc


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def apply_transforms(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def prep_mesh(obj, merge_dist, ratio, target_verts=None):
    """Weld duplicated vertices, decimate (collapse) and smooth shade a raw Meshy mesh."""
    apply_transforms(obj)
    me = obj.data
    if obj.name not in bpy.context.view_layer.objects:
        pass
    # weld
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=merge_dist)
    bm.to_mesh(me)
    bm.free()
    me.update()
    log(f'{obj.name}: welded verts={len(me.vertices)} tris={len(me.polygons)}')
    # decimate
    mod = obj.modifiers.new('dec', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    # triangulate any leftover ngons (should not happen with collapse triangulate)
    me = obj.data
    for p in me.polygons:
        p.use_smooth = True
    log(f'{obj.name}: optimized verts={len(me.vertices)} tris={len(me.polygons)}')
    return me


def optimize_material(obj, base_name, normal_name, roughness=0.82):
    """Keep only basecolor + normal textures, resized for mobile, rebuild a clean Principled BSDF."""
    mat = obj.data.materials[0]
    base_img = normal_img = None
    for n in mat.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image:
            nm = n.image.name.lower()
            if 'normal' in nm:
                normal_img = n.image
            elif 'metal' not in nm and 'rough' not in nm:
                base_img = n.image
    if base_img is None:
        raise RuntimeError('basecolor texture not found on ' + obj.name)
    for img in (base_img, normal_img):
        if img is None:
            continue
        if img.size[0] != TEX_SIZE or img.size[1] != TEX_SIZE:
            img.scale(TEX_SIZE, TEX_SIZE)
        try:
            img.pack()
        except Exception as e:
            log('pack warn', e)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = base_img
    tex.image.colorspace_settings.name = 'sRGB'
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if normal_img is not None:
        ntex = nt.nodes.new('ShaderNodeTexImage')
        ntex.image = normal_img
        ntex.image.colorspace_settings.name = 'Non-Color'
        nmap = nt.nodes.new('ShaderNodeNormalMap')
        nmap.inputs['Strength'].default_value = 0.8
        nt.links.new(ntex.outputs['Color'], nmap.inputs['Color'])
        nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Roughness'].default_value = roughness
    # prune other images from this material's dependency tree
    for n in list(nt.nodes):
        if n.type == 'TEX_IMAGE' and n.image not in (base_img, normal_img):
            nt.nodes.remove(n)
    return mat


def make_armature(name, bones):
    """bones: ordered dict name -> (head, tail, parent, deform)"""
    data = bpy.data.armatures.new(name)
    arm = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for bname, (head, tail, parent, deform) in bones.items():
        b = data.edit_bones.new(bname)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.roll = 0.0
        b.use_deform = deform
        if parent:
            b.parent = eb[parent]
            b.use_connect = False
        eb[bname] = b
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    return arm


def bind_mesh(obj, arm, weights, bone_names):
    """weights: list of dict {bone_name: weight} per vertex."""
    for bn in bone_names:
        if bn not in obj.vertex_groups:
            obj.vertex_groups.new(name=bn)
    vgs = {bn: obj.vertex_groups[bn] for bn in bone_names}
    for vid, wd in enumerate(weights):
        for bn, w in wd.items():
            if w > 0.003 and bn in vgs:
                vgs[bn].add([vid], float(w), 'REPLACE')
    mod = obj.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm
    mod.use_vertex_groups = True
    obj.parent = arm
    obj.matrix_parent_inverse = Matrix.Identity(4)


# ----------------------------------------------------------------------------------------------
# VILLAGER
# ----------------------------------------------------------------------------------------------

VILLAGER_BONES = {
    # name: (head, tail, parent, deform)   coords: character faces -Y, Z up, height 1.0 (feet z=-0.5)
    'root':         ((0.0, 0.0, -0.5),      (0.0, 0.0, -0.4),       None,          False),
    'pelvis':       ((0.0, 0.005, -0.035),  (0.0, 0.008, 0.055),    'root',        True),
    'spine_01':     ((0.0, 0.008, 0.055),   (0.0, 0.012, 0.135),    'pelvis',      True),
    'spine_02':     ((0.0, 0.012, 0.135),   (0.0, 0.014, 0.215),    'spine_01',    True),
    'spine_03':     ((0.0, 0.014, 0.215),   (0.0, 0.012, 0.300),    'spine_02',    True),
    'neck_01':      ((0.0, 0.014, 0.300),   (0.0, 0.004, 0.355),    'spine_03',    True),
    'Head':         ((0.0, 0.004, 0.355),   (0.0, 0.004, 0.500),    'neck_01',     True),
    'clavicle_l':   ((0.020, 0.012, 0.288), (0.098, 0.008, 0.275),  'spine_03',    True),
    'upperarm_l':   ((0.105, 0.008, 0.268), (0.128, 0.002, 0.075),  'clavicle_l',  True),
    'lowerarm_l':   ((0.128, 0.002, 0.075), (0.146, -0.010, -0.030), 'upperarm_l', True),
    'hand_l':       ((0.146, -0.010, -0.030), (0.158, -0.020, -0.098), 'lowerarm_l', True),
    'clavicle_r':   ((-0.020, 0.012, 0.288), (-0.100, 0.008, 0.275), 'spine_03',   True),
    'upperarm_r':   ((-0.107, 0.008, 0.268), (-0.134, 0.002, 0.088), 'clavicle_r', True),
    'lowerarm_r':   ((-0.134, 0.002, 0.088), (-0.160, -0.020, -0.015), 'upperarm_r', True),
    'hand_r':       ((-0.160, -0.020, -0.015), (-0.178, -0.035, -0.085), 'lowerarm_r', True),
    'thigh_l':      ((0.062, 0.006, -0.030), (0.087, 0.004, -0.265), 'pelvis',     True),
    'calf_l':       ((0.087, 0.004, -0.265), (0.097, 0.025, -0.425), 'thigh_l',    True),
    'foot_l':       ((0.097, 0.025, -0.425), (0.103, -0.040, -0.478), 'calf_l',    True),
    'ball_l':       ((0.103, -0.040, -0.478), (0.106, -0.088, -0.488), 'foot_l',   True),
    'thigh_r':      ((-0.060, 0.006, -0.030), (-0.082, 0.008, -0.265), 'pelvis',   True),
    'calf_r':       ((-0.082, 0.008, -0.265), (-0.080, 0.045, -0.425), 'thigh_r',  True),
    'foot_r':       ((-0.080, 0.045, -0.425), (-0.087, -0.020, -0.478), 'calf_r',  True),
    'ball_r':       ((-0.087, -0.020, -0.478), (-0.092, -0.068, -0.488), 'foot_r', True),
}

# UAL (Quaternius CC0) -> our bone names. Torso bones use world-space rest-delta (keeps twist),
# limbs aim their bone axis along the source bone direction (rest poses differ: T-pose vs arms down).
UAL_MAP_TORSO = {
    'pelvis': 'pelvis', 'spine_01': 'spine_01', 'spine_02': 'spine_02', 'spine_03': 'spine_03',
    'neck_01': 'neck_01', 'Head': 'Head',
}
UAL_MAP_LIMBS = {
    'clavicle_l': 'clavicle_l', 'upperarm_l': 'upperarm_l', 'lowerarm_l': 'lowerarm_l', 'hand_l': 'hand_l',
    'clavicle_r': 'clavicle_r', 'upperarm_r': 'upperarm_r', 'lowerarm_r': 'lowerarm_r', 'hand_r': 'hand_r',
    'thigh_l': 'thigh_l', 'calf_l': 'calf_l', 'foot_l': 'foot_l', 'ball_l': 'ball_l',
    'thigh_r': 'thigh_r', 'calf_r': 'calf_r', 'foot_r': 'foot_r', 'ball_r': 'ball_r',
}
VILLAGER_UAL_CLIPS = [
    ('Idle_Loop', 'Idle'),
    ('Walk_Loop', 'Walk'),
    ('Jog_Fwd_Loop', 'Run'),
]
SRC_HEIGHT = 1.829


def thr_table(z, left_side):
    """Arm/torso split threshold |x| as a function of height z (villager).
    Values come from the front-view silhouette of the source mesh: the gap between torso/shorts
    and the hanging arms (measured at both sides, the stance is slightly asymmetric)."""
    zs_l = [-0.180, -0.140, -0.120, -0.100, -0.080, -0.060, -0.040, -0.020, 0.000, 0.020, 0.040, 0.060,
            0.080, 0.100, 0.120, 0.140, 0.160, 0.180, 0.200, 0.220, 0.240, 0.260, 0.280, 0.300, 0.320, 0.335]
    tl = [0.146, 0.146, 0.140, 0.140, 0.147, 0.135, 0.138, 0.140, 0.142, 0.140, 0.136, 0.130,
          0.125, 0.122, 0.120, 0.116, 0.113, 0.111, 0.111, 0.109, 0.105, 0.100, 0.102, 0.112,
          0.125, 0.135]
    zs_r = [-0.180, -0.140, -0.070, -0.050, -0.030, -0.010, 0.020, 0.040, 0.060, 0.080, 0.100, 0.120,
            0.140, 0.160, 0.180, 0.200, 0.220, 0.240, 0.260, 0.280, 0.300, 0.320, 0.335]
    tr = [0.150, 0.124, 0.122, 0.125, 0.128, 0.130, 0.125, 0.120, 0.115, 0.112, 0.108, 0.105,
          0.101, 0.099, 0.0985, 0.098, 0.096, 0.092, 0.090, 0.092, 0.102, 0.115, 0.125]
    return np.interp(z, zs_l, tl) if left_side else np.interp(z, zs_r, tr)


def villager_weights(P, force=None):
    n = len(P)
    x = P[:, 0]
    y = P[:, 1]
    z = P[:, 2]
    ax = np.abs(x)

    # --- arm mask: arms hang beside the torso; hands/flashlight sit outside the shorts silhouette ---
    thr = np.where(x > 0, thr_table(z, True), thr_table(z, False))
    armness = sstep(thr, thr + 0.009, ax)
    # Left hand (free hand) hangs ~4mm beside the shorts: mesh measurements show shorts end at x<=0.135
    # and hand vertices start at x>=0.138 in the hip zone, so use that tight gap there to keep the hand together.
    hip_zone = (x > 0) & (z > -0.145) & (z < -0.035)
    armness = np.where(hip_zone, sstep(0.1358, 0.1382, ax), armness)
    # Right hand holds the flashlight in front of the right hip (overlaps the shorts silhouette height
    # z=-0.14..-0.075); hand/flashlight vertices start at |x|>=0.115 there while the shorts end at 0.114.
    # The raw mesh is fused there: split_villager_contacts() later cuts the arm/body seam so the hand
    # and its flashlight can move freely.
    flash_zone = (x < 0) & (z > -0.140) & (z < -0.075)
    armness = np.where(flash_zone, sstep(0.1152, 0.1182, ax), armness)
    armness = np.where((z > 0.335) | (z < -0.18), 0.0, armness)

    # --- body chain (bottom to top) ---
    t0 = sstep(-0.045, 0.035, z)
    t1 = sstep(0.065, 0.130, z)
    t2 = sstep(0.170, 0.240, z)
    t3 = sstep(0.285, 0.330, z)
    t4 = sstep(0.335, 0.380, z)
    w = {}
    w['pelvis'] = 1 - t0
    w['spine_01'] = t0 * (1 - t1)
    w['spine_02'] = t0 * t1 * (1 - t2)
    w['spine_03'] = t0 * t1 * t2 * (1 - t3)
    w['neck_01'] = t0 * t1 * t2 * t3 * (1 - t4)
    w['Head'] = t0 * t1 * t2 * t3 * t4

    # --- arms: upper -> lower -> hand blends along z ---
    w_upper = sstep(0.045, 0.115, z)          # around elbow (~0.08)
    w_lower = (1 - w_upper) * sstep(-0.06, -0.005, z)   # around wrist (~-0.03)
    w_hand = (1 - w_upper) - w_lower
    w_clav_frac = 0.40 * sstep(0.185, 0.285, z)  # soften shoulder seam

    # --- legs ---
    tleg = 1 - sstep(-0.110, 0.0, z)          # 1 below -0.11, 0 above 0
    a1 = sstep(-0.310, -0.230, z)             # thigh above knee
    a2 = sstep(-0.450, -0.390, z)             # calf above ankle
    toe_t = 1 - sstep(-0.058, -0.022, y)      # toes at the front (-Y)
    side_l = sstep(-0.024, 0.024, x)

    out = []
    for i in range(n):
        a = float(armness[i])
        if force is not None and force[i] >= 0:
            a = 1.0 if force[i] == 1 else 0.0
        d = {}
        core = 1.0 - a
        # spine / head from body chain, with pelvis sharing its part with the legs
        for bn in ('spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'):
            val = core * float(w[bn][i])
            if val > 0.001:
                d[bn] = d.get(bn, 0.0) + val
        pv = core * float(w['pelvis'][i]) * (1.0 - float(tleg[i]))
        if pv > 0.001:
            d['pelvis'] = pv
        leg = float(tleg[i]) * core
        if leg > 0.001:
            for sfx, s_share in (('l', float(side_l[i])), ('r', 1.0 - float(side_l[i]))):
                mass = leg * s_share
                if mass <= 0.0005:
                    continue
                aa1 = float(a1[i])
                aa2 = float(a2[i])
                th = mass * aa1
                rest = mass * (1 - aa1)
                cf = rest * aa2
                f0 = rest * (1 - aa2)
                toe = f0 * float(toe_t[i])
                ft = f0 - toe
                for bn, val in (('thigh_' + sfx, th), ('calf_' + sfx, cf), ('foot_' + sfx, ft), ('ball_' + sfx, toe)):
                    if val > 0.001:
                        d[bn] = d.get(bn, 0.0) + val
        if a > 0.001:
            sfx = 'l' if x[i] > 0 else 'r'
            cl = a * float(w_clav_frac[i])
            up = a * float(w_upper[i]) * (1.0 - float(w_clav_frac[i]))
            for bn, val in (('clavicle_' + sfx, cl), ('upperarm_' + sfx, up),
                            ('lowerarm_' + sfx, a * float(w_lower[i])), ('hand_' + sfx, a * float(w_hand[i]))):
                if val > 0.001:
                    d[bn] = d.get(bn, 0.0) + val
        out.append(d)
    # normalize + prune
    for d in out:
        s = sum(d.values())
        for k in list(d.keys()):
            d[k] /= s
            if d[k] < 0.004:
                del d[k]
        s = sum(d.values())
        for k in d:
            d[k] /= s
    return out


def split_villager_contacts(me, weights):
    """The raw Meshy villager has the flashlight/hand fused to the right shorts leg by a few faces.
    Cut the mesh along the arm/body weight boundary in the hip zone so the hand (and its flashlight)
    can move freely without stretching the shorts. Returns per-vertex forced group (-1 keep, 0 body, 1 arm)."""
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    arm_bones = {'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l',
                 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r'}
    score = [sum(w.get(b, 0.0) for b in arm_bones) for w in weights]
    lay = bm.faces.layers.int.new('grp')
    for f in bm.faces:
        c = f.calc_center_median()
        if abs(c.x) > 0.085 and -0.16 < c.z < 0.0 and -0.115 < c.y < 0.04:
            s = sum(score[v.index] for v in f.verts) / len(f.verts)
            f[lay] = 1 if s > 0.5 else 0
        else:
            f[lay] = -1
    seam = [e for e in bm.edges
            if len(e.link_faces) == 2 and e.link_faces[0][lay] >= 0 and e.link_faces[1][lay] >= 0
            and e.link_faces[0][lay] != e.link_faces[1][lay]]
    log('villager arm/body contact seam edges:', len(seam))
    if seam:
        bmesh.ops.split_edges(bm, edges=seam)
    bm.verts.ensure_lookup_table()
    vgrp = []
    for v in bm.verts:
        gs = [f[lay] for f in v.link_faces if f[lay] >= 0]
        if gs and all(g == 1 for g in gs):
            vgrp.append(1)
        elif gs and all(g == 0 for g in gs):
            vgrp.append(0)
        else:
            vgrp.append(-1)
    bm.to_mesh(me)
    bm.free()
    me.update()
    return vgrp


def assign_action(arm, act):
    if arm.animation_data is None:
        arm.animation_data_create()
    arm.animation_data.action = act
    try:
        if act is not None and len(act.slots):
            arm.animation_data.action_slot = act.slots[0]
    except Exception:
        pass


def new_action(arm, name):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    assign_action(arm, act)
    return act


def keyframe_pose(arm, bones, frame, prev=None, key_loc=()):
    """Keyframe rotation_quaternion of bones (and location for key_loc bones), fixing quat continuity."""
    for bn in bones:
        pb = arm.pose.bones[bn]
        q = pb.rotation_quaternion.copy()
        if prev is not None and bn in prev and prev[bn].dot(q) < 0:
            q.negate()
            pb.rotation_quaternion = q
        if prev is not None:
            prev[bn] = q.copy()
        pb.keyframe_insert('rotation_quaternion', frame=frame)
        if bn in key_loc:
            pb.keyframe_insert('location', frame=frame)


def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (1, 1, 1)


def retarget_villager(arm, ual_path):
    """Import UAL1 (CC0 Quaternius), retarget selected loops onto our rig as baked actions."""
    log('importing UAL source:', ual_path)
    ual_objs = import_glb(ual_path)
    ual_arm = next(o for o in ual_objs if o.type == 'ARMATURE')
    ual_actions = {a.name: a for a in bpy.data.actions if a.name in [c[0] for c in VILLAGER_UAL_CLIPS]}
    log('UAL actions found:', sorted(ual_actions.keys()))
    scene = bpy.context.scene
    sc = 1.0 / SRC_HEIGHT

    tgt_bones = arm.data.bones
    T_rest_q = {b.name: b.matrix_local.to_quaternion() for b in tgt_bones}
    T_rest_head = {b.name: b.head_local.copy() for b in tgt_bones}
    S_rest_q = {b.name: b.matrix_local.to_quaternion() for b in ual_arm.data.bones}
    S_rest_head = {b.name: b.head_local.copy() for b in ual_arm.data.bones}

    # pose order: parents first
    order = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head',
             'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l',
             'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
             'thigh_l', 'calf_l', 'foot_l', 'ball_l',
             'thigh_r', 'calf_r', 'foot_r', 'ball_r']
    src_of = {}
    for k, v in UAL_MAP_TORSO.items():
        src_of[v] = k
    for k, v in UAL_MAP_LIMBS.items():
        src_of[v] = k

    for src_name, clip_name in VILLAGER_UAL_CLIPS:
        act_src = ual_actions.get(src_name)
        if act_src is None:
            log('WARN missing UAL action', src_name)
            continue
        assign_action(ual_arm, act_src)
        f0, f1 = act_src.frame_range
        f0 = int(round(f0))
        f1 = int(round(f1))
        nframes = f1 - f0
        log(f'retarget {src_name} -> {clip_name}: source frames {f0}..{f1}')
        act = new_action(arm, clip_name)
        reset_pose(arm)
        prev = {}
        for f in range(f0, f1 + 1):
            scene.frame_set(f)
            bpy.context.view_layer.update()
            # read source pose
            S = {}
            for bn in order:
                sbn = src_of[bn]
                spb = ual_arm.pose.bones.get(sbn)
                if spb is None:
                    S[bn] = None
                    continue
                m = spb.matrix.copy()
                S[bn] = (m.to_quaternion(), m.translation.copy(), m.col[1].to_3d().normalized())
            # reset target to rest and solve bone by bone (parents first)
            reset_pose(arm)
            bpy.context.view_layer.update()
            out_frame = f - f0
            for bn in order:
                tpb = arm.pose.bones[bn]
                info = S[bn]
                if info is None:
                    continue
                sq, spos, sy = info
                if bn in UAL_MAP_TORSO.values():
                    D = sq @ S_rest_q[src_of[bn]].inverted()
                    Rd = D @ T_rest_q[bn]
                    if bn == 'pelvis':
                        pos = (spos - S_rest_head[src_of[bn]]) * sc + T_rest_head[bn]
                        m = Rd.to_matrix().to_4x4()
                        m.translation = pos
                        tpb.matrix = m
                    else:
                        cur = tpb.matrix.copy()
                        pos = cur.translation.copy()
                        m = Rd.to_matrix().to_4x4()
                        m.translation = pos
                        tpb.matrix = m
                else:
                    cur = tpb.matrix.copy()
                    cur_dir = (cur.to_3x3() @ Vector((0, 1, 0))).normalized()
                    q = cur_dir.rotation_difference(sy)
                    rq = q @ cur.to_quaternion()
                    m = rq.to_matrix().to_4x4()
                    m.translation = cur.translation.copy()
                    tpb.matrix = m
                bpy.context.view_layer.update()
            keyframe_pose(arm, order, out_frame, prev, key_loc=('pelvis',))
        # set action frame range explicitly
        act.use_frame_range = True
        act.frame_start = 0
        act.frame_end = nframes
        log(f'  baked {clip_name}: {nframes + 1} frames, action={act.name}')
        assign_action(arm, None)

    # remove UAL objects and source actions so they never leak into the export
    for o in ual_objs:
        try:
            bpy.data.objects.remove(o, do_unlink=True)
        except Exception:
            pass
    # remove now-unused meshes/materials/armatures/images from UAL, and every action that is not ours
    keep_actions = {c[1] for c in VILLAGER_UAL_CLIPS}
    for a in list(bpy.data.actions):
        if a.name not in keep_actions:
            try:
                bpy.data.actions.remove(a)
            except Exception:
                pass
    for coll in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.images):
        for d in list(coll):
            if d.users == 0:
                try:
                    coll.remove(d)
                except Exception:
                    pass



def split_villager_shirt(obj):
    """Split the white tank top into its own tintable 'Shirt' material (same atlas textures,
    baseColorFactor white -> tinted in-engine per player in multiplayer)."""
    log('=== split villager shirt ===')
    me = obj.data
    mat = me.materials[0]
    mat.name = 'Body'
    shirt = mat.copy(); shirt.name = 'Shirt'
    me.materials.append(shirt)
    nt = mat.node_tree
    base_img = None
    for n in nt.nodes:
        if n.type == 'TEX_IMAGE' and n.image and any(l.to_socket.name == 'Base Color' for l in n.outputs['Color'].links):
            base_img = n.image; break
    if base_img is None:
        raise RuntimeError('villager basecolor texture node not found')
    W, H = base_img.size
    px = np.array(base_img.pixels[:], dtype=np.float32).reshape(H, W, 4)
    r, g, b = px[..., 0] * 255.0, px[..., 1] * 255.0, px[..., 2] * 255.0
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    white = (lum > 122.0) & (sat < 58.0)
    uvl = me.uv_layers.active.data
    n_shirt = 0; n_body = 0
    for poly in me.polygons:
        li = list(poly.loop_indices)
        uvs = np.array([[uvl[k].uv.x, uvl[k].uv.y] for k in li], dtype=np.float64)
        c = poly.center
        xlim = 0.15 if c.z < 0.05 else 0.17
        cand = (-0.135 <= c.z <= 0.365) and (abs(c.x) <= xlim)
        is_shirt = False
        if cand:
            samples = [uvs.mean(axis=0)]
            for a in range(len(uvs)):
                samples.append(uvs[a] * 0.6 + uvs[(a + 1) % len(uvs)] * 0.2 + uvs[(a + 2) % len(uvs)] * 0.2)
            wvotes = 0
            for (u, v) in samples:
                col = min(W - 1, max(0, int((u % 1.0) * W)))
                row = min(H - 1, max(0, int((v % 1.0) * H)))
                if white[row, col]:
                    wvotes += 1
            is_shirt = wvotes >= (len(samples) + 1) // 2
        poly.material_index = 1 if is_shirt else 0
        if is_shirt:
            n_shirt += 1
        else:
            n_body += 1
    log('villager materials: body faces', n_body, 'shirt faces', n_shirt)


def build_villager(ual_path):
    log('=== build villager ===')
    sc = reset_scene()
    src = source_path('villager_character_asset.glb')
    objs = import_glb(src)
    meshes = [o for o in objs if o.type == 'MESH']
    obj = max(meshes, key=lambda o: len(o.data.vertices))
    for o in objs:
        if o is not obj and o.type == 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    log('raw villager:', obj.name, 'verts', len(obj.data.vertices), 'polys', len(obj.data.polygons))
    # ~8.8k tris -> ~3.3k tris
    me = prep_mesh(obj, merge_dist=0.0006, ratio=0.38)
    optimize_material(obj, 'basecolor', 'normal')
    split_villager_shirt(obj)
    # UV sanity: decimation keeps UVs; print bbox
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    log('villager bbox', [round(min(xs), 3), round(max(xs), 3)], [round(min(ys), 3), round(max(ys), 3)], [round(min(zs), 3), round(max(zs), 3)])
    arm = make_armature('VillagerRig', VILLAGER_BONES)
    P = np.array([v.co[:] for v in me.vertices], dtype=np.float64)
    w0 = villager_weights(P)
    vgrp = split_villager_contacts(me, w0)
    P2 = np.array([v.co[:] for v in me.vertices], dtype=np.float64)
    weights = villager_weights(P2, force=np.array(vgrp))
    bind_mesh(obj, arm, weights, list(VILLAGER_BONES.keys()))
    retarget_villager(arm, ual_path)
    export_glb(arm, obj, os.path.join(MODELS, 'villager.glb'))
    return arm, obj


# ----------------------------------------------------------------------------------------------
# PIG
# ----------------------------------------------------------------------------------------------

PIG_BONES = {
    'root':        ((0.0, 0.0, -0.343),   (0.0, 0.0, -0.25),     None,       False),
    'hips':        ((0.0, 0.24, 0.05),    (0.0, 0.08, 0.075),    'root',     True),
    'spine':       ((0.0, 0.08, 0.075),   (0.0, -0.10, 0.085),   'hips',     True),
    'chest':       ((0.0, -0.10, 0.085),  (0.0, -0.27, 0.075),   'spine',    True),
    'neck':        ((0.0, -0.27, 0.075),  (0.0, -0.34, 0.055),   'chest',    True),
    'head':        ((0.0, -0.34, 0.055),  (0.0, -0.48, 0.035),   'neck',     True),
    'ear_L':       ((0.09, -0.285, 0.165), (0.15, -0.30, 0.235), 'head',     True),
    'ear_R':       ((-0.10, -0.285, 0.165), (-0.19, -0.295, 0.235), 'head',   True),
    'tail':        ((-0.075, 0.435, 0.085), (-0.105, 0.495, 0.07), 'hips',    True),
    # legs: upper -> lower (hoof is part of lower)
    'leg_FL_upper': ((0.150, -0.125, -0.050), (0.152, -0.123, -0.195), 'hips', True),
    'leg_FL_lower': ((0.152, -0.123, -0.195), (0.159, -0.135, -0.320), 'leg_FL_upper', True),
    'leg_FR_upper': ((-0.086, -0.168, -0.050), (-0.087, -0.169, -0.195), 'hips', True),
    'leg_FR_lower': ((-0.087, -0.169, -0.195), (-0.087, -0.173, -0.320), 'leg_FR_upper', True),
    'leg_HL_upper': ((0.080, 0.300, -0.020), (0.082, 0.310, -0.195), 'hips', True),
    'leg_HL_lower': ((0.082, 0.310, -0.195), (0.107, 0.310, -0.320), 'leg_HL_upper', True),
    'leg_HR_upper': ((-0.130, 0.292, -0.020), (-0.138, 0.300, -0.195), 'hips', True),
    'leg_HR_lower': ((-0.138, 0.300, -0.195), (-0.158, 0.300, -0.320), 'leg_HR_upper', True),
}

PIG_LEGS = {
    'FL': {'axis': [(0.150, -0.125, -0.050), (0.152, -0.123, -0.195), (0.159, -0.135, -0.320)],
           'gate': (-0.175, -0.045), 'radius': (0.074, 0.132), 'front': True},
    'FR': {'axis': [(-0.086, -0.168, -0.050), (-0.087, -0.169, -0.195), (-0.087, -0.173, -0.320)],
           'gate': (-0.175, -0.045), 'radius': (0.074, 0.132), 'front': True},
    'HL': {'axis': [(0.080, 0.300, -0.020), (0.082, 0.310, -0.195), (0.107, 0.310, -0.320)],
           'gate': (-0.115, 0.000), 'radius': (0.080, 0.142), 'front': False},
    'HR': {'axis': [(-0.130, 0.292, -0.020), (-0.138, 0.300, -0.195), (-0.158, 0.300, -0.320)],
           'gate': (-0.115, 0.000), 'radius': (0.080, 0.142), 'front': False},
}


def pig_weights(P):
    n = len(P)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    # body chain along +Y: head/neck/chest/spine/hips
    t0 = sstep(-0.335, -0.255, y)
    t1 = sstep(-0.250, -0.130, y)
    t2 = sstep(-0.120, 0.020, y)
    t3 = sstep(0.100, 0.250, y)
    w_head = 1 - t0
    w_neck = t0 * (1 - t1)
    w_chest = t0 * t1 * (1 - t2)
    w_spine = t0 * t1 * t2 * (1 - t3)
    w_hips = t0 * t1 * t2 * t3

    # ears
    ear_y = 1 - sstep(-0.25, -0.19, y)
    ear_z = sstep(0.16, 0.20, z)
    ear_l = sstep(0.05, 0.10, x) * ear_z * ear_y
    ear_r = sstep(0.065, 0.115, -x) * ear_z * ear_y
    # tail
    tail_w = sstep(0.435, 0.47, y) * (1 - sstep(-0.065, -0.005, x)) * sstep(0.0, 0.025, z)

    # legs: horizontal distance to leg axis (piecewise linear in z)
    leg_masks = {}
    for lname, lg in PIG_LEGS.items():
        pts = np.array(lg['axis'], dtype=np.float64)  # 3 points, z decreasing
        # piecewise interpolation for z between p0.z and p2.z
        z0, z1, z2 = pts[0, 2], pts[1, 2], pts[2, 2]
        zc = np.clip(z, z2, z0)
        # upper segment z in [z1, z0], lower in [z2, z1]
        u = np.clip((zc - z1) / (z0 - z1), 0.0, 1.0)
        cx_u = pts[1, 0] + (pts[0, 0] - pts[1, 0]) * u
        cy_u = pts[1, 1] + (pts[0, 1] - pts[1, 1]) * u
        l = np.clip((zc - z2) / (z1 - z2), 0.0, 1.0)
        cx_l = pts[2, 0] + (pts[1, 0] - pts[2, 0]) * l
        cy_l = pts[2, 1] + (pts[1, 1] - pts[2, 1]) * l
        upper = z >= z1
        cx = np.where(upper, cx_u, cx_l)
        cy = np.where(upper, cy_u, cy_l)
        d = np.hypot(x - cx, y - cy)
        ga, gb = lg['gate']
        gate = 1 - sstep(ga, gb, z)   # 1 below ga, 0 above gb
        radius = lg['radius']
        m = gate * (1 - sstep(radius[0], radius[1], d))
        leg_masks[lname] = m
    msum = sum(leg_masks.values())
    scale = np.where(msum > 1.0, 1.0 / np.maximum(msum, 1e-9), 1.0)
    for k in leg_masks:
        leg_masks[k] = leg_masks[k] * scale
    msum = np.minimum(msum, 1.0)
    tk = sstep(0.155, 0.235, -z)   # lower leg share around knee/elbow (~z=-0.195)

    out = []
    for i in range(n):
        el = float(ear_l[i])
        er = float(ear_r[i])
        tw = float(tail_w[i])
        rem_leg = float(msum[i])
        body = 1.0 - rem_leg
        d = {}
        ear_frac = min(1.0, el + er)
        ebody = body * (1.0 - ear_frac)
        head = float(w_head[i]) * ebody
        neck = float(w_neck[i]) * ebody
        chest = float(w_chest[i]) * ebody
        spine = float(w_spine[i]) * ebody
        hips_full = float(w_hips[i]) * ebody
        tail = tw * hips_full
        hips = hips_full * (1.0 - tw)
        for bn, val in (('head', head), ('neck', neck), ('chest', chest), ('spine', spine), ('hips', hips),
                        ('ear_L', el * body), ('ear_R', er * body), ('tail', tail)):
            if val > 0.0005:
                d[bn] = d.get(bn, 0.0) + val
        for lname in leg_masks:
            lm = float(leg_masks[lname][i])
            if lm <= 0.0005:
                continue
            lo = lm * float(tk[i])
            up = lm - lo
            if up > 0.0005:
                d['leg_%s_upper' % lname] = d.get('leg_%s_upper' % lname, 0.0) + up
            if lo > 0.0005:
                d['leg_%s_lower' % lname] = d.get('leg_%s_lower' % lname, 0.0) + lo
        out.append(d)
    for d in out:
        s = sum(d.values())
        for k in list(d.keys()):
            d[k] /= s
            if d[k] < 0.004:
                del d[k]
        s = sum(d.values())
        for k in d:
            d[k] /= s
    return out


def local_rot(pb, world_quat):
    """Convert an armature-space delta rotation into the pose bone local rotation."""
    rq = pb.bone.matrix_local.to_quaternion()
    return rq.inverted() @ world_quat @ rq


def axis_q(axis, deg):
    return Quaternion(Vector(axis), math.radians(deg))


def compose(*qs):
    q = Quaternion((1, 0, 0, 0))
    for x in qs:
        q = q @ x
    return q


def set_rot(arm, bone, q_world):
    pb = arm.pose.bones[bone]
    pb.rotation_quaternion = local_rot(pb, q_world)


def set_loc_world(arm, bone, offset):
    pb = arm.pose.bones[bone]
    rq = pb.bone.matrix_local.to_quaternion()
    pb.location = rq.inverted() @ Vector(offset)


def reset_all_pose(arm):
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)


def build_pig_actions(arm):
    scene = bpy.context.scene
    bones_anim = [b for b in PIG_BONES if b not in ('hips',)]
    # ---- Idle (48 frames = 2s) ----
    act = new_action(arm, 'Idle')
    N = 48
    prev = {}
    for f in range(N + 1):
        p = 2 * math.pi * f / N
        reset_all_pose(arm)
        set_loc_world(arm, 'root', (0.0, 0.0, 0.005 * math.sin(p)))
        set_rot(arm, 'hips', compose(axis_q((1, 0, 0), 1.2 * math.sin(p + 0.4)), axis_q((0, 1, 0), 1.4 * math.sin(p))))
        set_rot(arm, 'spine', axis_q((1, 0, 0), 1.8 * math.sin(p + 0.4)))
        set_rot(arm, 'chest', axis_q((1, 0, 0), -1.4 * math.sin(p + 0.2)))
        set_rot(arm, 'neck', compose(axis_q((0, 0, 1), 4.0 * math.sin(p * 0.5 + 0.5)), axis_q((1, 0, 0), 2.0 * math.sin(p + 1.0))))
        set_rot(arm, 'head', compose(axis_q((0, 0, 1), 7.0 * math.sin(p * 0.5 + 0.8)), axis_q((1, 0, 0), 3.0 * math.sin(2 * p + 0.3))))
        set_rot(arm, 'ear_L', compose(axis_q((1, 0, 0), 4.0 * math.sin(2 * p + 0.4)), axis_q((0, 1, 0), 7.0 * math.sin(p + 0.6))))
        set_rot(arm, 'ear_R', compose(axis_q((1, 0, 0), 4.0 * math.sin(2 * p + 1.2)), axis_q((0, 1, 0), -7.0 * math.sin(p + 0.6))))
        set_rot(arm, 'tail', compose(axis_q((0, 0, 1), 22.0 * math.sin(2 * p + 0.3)), axis_q((1, 0, 0), 6.0 * math.sin(3 * p))))
        for ln in ('FL', 'FR', 'HL', 'HR'):
            set_rot(arm, 'leg_%s_upper' % ln, axis_q((1, 0, 0), 1.5 * math.sin(p + (0 if ln[0] == 'F' else 1.5))))
            set_rot(arm, 'leg_%s_lower' % ln, axis_q((1, 0, 0), 1.5 * math.sin(p + 0.8)))
        keyframe_pose(arm, bones_anim, f, prev, key_loc=('root',))
    act.use_frame_range = True
    act.frame_start = 0
    act.frame_end = N
    assign_action(arm, None)

    # ---- Walk (20 frames = 0.833s), trot with diagonal pairs ----
    act = new_action(arm, 'Walk')
    N = 20
    prev = {}
    for f in range(N + 1):
        p = 2 * math.pi * f / N
        reset_all_pose(arm)
        set_loc_world(arm, 'root', (0.006 * math.sin(p), 0.0, 0.011 * math.cos(2 * p + 0.3)))
        set_rot(arm, 'hips', compose(axis_q((0, 1, 0), 4.5 * math.sin(p)), axis_q((0, 0, 1), 4.0 * math.sin(p + 0.4)), axis_q((1, 0, 0), 1.5 * math.sin(2 * p))))
        set_rot(arm, 'spine', compose(axis_q((1, 0, 0), 3.0 * math.sin(2 * p + 0.6)), axis_q((0, 0, 1), -2.5 * math.sin(p + 0.4))))
        set_rot(arm, 'chest', compose(axis_q((1, 0, 0), -2.5 * math.sin(2 * p + 0.2)), axis_q((0, 0, 1), -2.0 * math.sin(p + 0.4))))
        set_rot(arm, 'neck', axis_q((1, 0, 0), 4.0 * math.sin(2 * p + 0.1)))
        set_rot(arm, 'head', compose(axis_q((1, 0, 0), -5.0 * math.sin(2 * p + 0.5)), axis_q((0, 0, 1), 2.5 * math.sin(p))))
        set_rot(arm, 'ear_L', compose(axis_q((1, 0, 0), 10.0 * math.sin(2 * p + 0.8)), axis_q((0, 1, 0), 10.0 * math.sin(2 * p + 1.1))))
        set_rot(arm, 'ear_R', compose(axis_q((1, 0, 0), 10.0 * math.sin(2 * p + 0.8)), axis_q((0, 1, 0), -10.0 * math.sin(2 * p + 1.1))))
        set_rot(arm, 'tail', compose(axis_q((0, 0, 1), 28.0 * math.sin(2 * p + 0.5)), axis_q((1, 0, 0), 10.0 * math.sin(2 * p))))
        phases = {'FL': p, 'HR': p, 'FR': p + math.pi, 'HL': p + math.pi}
        for ln, ph in phases.items():
            swing = -0.44 * math.sin(ph)
            flex = 0.62 * max(0.0, math.cos(ph)) ** 1.4 + 0.05
            set_rot(arm, 'leg_%s_upper' % ln, axis_q((1, 0, 0), math.degrees(swing)))
            set_rot(arm, 'leg_%s_lower' % ln, axis_q((1, 0, 0), math.degrees(flex)))
        keyframe_pose(arm, bones_anim, f, prev, key_loc=('root',))
    act.use_frame_range = True
    act.frame_start = 0
    act.frame_end = N
    assign_action(arm, None)

    # ---- Run (12 frames = 0.5s), faster and bouncier for dash / frenzy ----
    act = new_action(arm, 'Run')
    N = 12
    prev = {}
    for f in range(N + 1):
        p = 2 * math.pi * f / N
        reset_all_pose(arm)
        set_loc_world(arm, 'root', (0.010 * math.sin(p), 0.0, 0.014 + 0.026 * (0.5 - 0.5 * math.cos(2 * p))))
        set_rot(arm, 'hips', compose(axis_q((0, 1, 0), 6.0 * math.sin(p)), axis_q((0, 0, 1), 5.5 * math.sin(p + 0.4)), axis_q((1, 0, 0), 4.0 * math.sin(2 * p + 0.2))))
        set_rot(arm, 'spine', compose(axis_q((1, 0, 0), 5.0 + 5.0 * math.sin(2 * p + 0.5)), axis_q((0, 0, 1), -3.5 * math.sin(p + 0.4))))
        set_rot(arm, 'chest', compose(axis_q((1, 0, 0), 3.0 - 4.0 * math.sin(2 * p + 0.2)), axis_q((0, 0, 1), -2.5 * math.sin(p + 0.4))))
        set_rot(arm, 'neck', axis_q((1, 0, 0), -5.0 + 4.0 * math.sin(2 * p + 0.1)))
        set_rot(arm, 'head', compose(axis_q((1, 0, 0), -7.0 - 5.0 * math.sin(2 * p + 0.4)), axis_q((0, 0, 1), 3.0 * math.sin(p))))
        set_rot(arm, 'ear_L', compose(axis_q((1, 0, 0), -22.0 + 12.0 * math.sin(2 * p + 0.8)), axis_q((0, 1, 0), 10.0 * math.sin(2 * p + 1.0))))
        set_rot(arm, 'ear_R', compose(axis_q((1, 0, 0), -22.0 + 12.0 * math.sin(2 * p + 0.8)), axis_q((0, 1, 0), -10.0 * math.sin(2 * p + 1.0))))
        set_rot(arm, 'tail', compose(axis_q((0, 0, 1), 32.0 * math.sin(2 * p + 0.5)), axis_q((1, 0, 0), 16.0 + 12.0 * math.sin(2 * p))))
        phases = {'FL': p, 'HR': p, 'FR': p + math.pi, 'HL': p + math.pi}
        for ln, ph in phases.items():
            swing = -0.72 * math.sin(ph) - 0.06
            flex = 0.95 * max(0.0, math.cos(ph)) ** 1.3 + 0.08
            set_rot(arm, 'leg_%s_upper' % ln, axis_q((1, 0, 0), math.degrees(swing)))
            set_rot(arm, 'leg_%s_lower' % ln, axis_q((1, 0, 0), math.degrees(flex)))
        keyframe_pose(arm, bones_anim, f, prev, key_loc=('root',))
    act.use_frame_range = True
    act.frame_start = 0
    act.frame_end = N
    assign_action(arm, None)

    # ---- Act (24 frames = 1s): Ngepet ritual - snout down, rooting and wiggling ----
    act = new_action(arm, 'Act')
    N = 24
    prev = {}
    for f in range(N + 1):
        p = 2 * math.pi * f / N
        reset_all_pose(arm)
        set_loc_world(arm, 'root', (0.014 * math.sin(p), 0.010 * math.sin(2 * p + 0.6), -0.030 + 0.010 * math.cos(2 * p)))
        set_rot(arm, 'hips', compose(axis_q((0, 0, 1), 13.0 * math.sin(p)), axis_q((0, 1, 0), 5.0 * math.sin(p + 0.8)), axis_q((1, 0, 0), 2.0 * math.sin(2 * p))))
        set_rot(arm, 'spine', compose(axis_q((1, 0, 0), 12.0 + 4.0 * math.sin(2 * p)), axis_q((0, 0, 1), -6.0 * math.sin(p))))
        set_rot(arm, 'chest', compose(axis_q((1, 0, 0), 10.0 + 4.0 * math.sin(2 * p + 0.5)), axis_q((0, 0, 1), -5.0 * math.sin(p))))
        set_rot(arm, 'neck', compose(axis_q((1, 0, 0), 16.0 + 6.0 * math.sin(2 * p + 0.8)), axis_q((0, 0, 1), 5.0 * math.sin(p + 0.3))))
        set_rot(arm, 'head', compose(axis_q((1, 0, 0), 20.0 + 10.0 * math.sin(2 * p + 0.2)), axis_q((0, 0, 1), 8.0 * math.sin(p + 0.3)), axis_q((0, 1, 0), 5.0 * math.sin(2 * p))))
        set_rot(arm, 'ear_L', compose(axis_q((1, 0, 0), 8.0 * math.sin(2 * p + 0.9)), axis_q((0, 1, 0), 16.0 * math.sin(2 * p + 0.6))))
        set_rot(arm, 'ear_R', compose(axis_q((1, 0, 0), 8.0 * math.sin(2 * p + 0.9)), axis_q((0, 1, 0), -16.0 * math.sin(2 * p + 0.6))))
        set_rot(arm, 'tail', compose(axis_q((0, 0, 1), 38.0 * math.sin(2 * p)), axis_q((1, 0, 0), 12.0 * math.sin(p))))
        # front legs paddle alternately, hind legs crouch and push
        for ln, off in (('FL', 0.0), ('FR', math.pi)):
            ph = p + off
            swing = -0.26 * math.sin(ph) + 0.10
            flex = 0.32 * max(0.0, math.cos(ph)) ** 1.3 + 0.12
            set_rot(arm, 'leg_%s_upper' % ln, axis_q((1, 0, 0), math.degrees(swing)))
            set_rot(arm, 'leg_%s_lower' % ln, axis_q((1, 0, 0), math.degrees(flex)))
        for ln, off in (('HL', math.pi), ('HR', 0.0)):
            ph = p + off
            set_rot(arm, 'leg_%s_upper' % ln, axis_q((1, 0, 0), math.degrees(0.10 * math.sin(ph) - 0.05)))
            set_rot(arm, 'leg_%s_lower' % ln, axis_q((1, 0, 0), math.degrees(0.18 + 0.08 * math.sin(ph))))
        keyframe_pose(arm, bones_anim, f, prev, key_loc=('root',))
    act.use_frame_range = True
    act.frame_start = 0
    act.frame_end = N
    assign_action(arm, None)
    reset_all_pose(arm)



# ----------------------------------------------------------------------------------------------
# BOAR FEATURES (dark wild-boar coat -> tintable fur material, tusks, dorsal mane, male bits)
# ----------------------------------------------------------------------------------------------

# Free atlas rectangles (Blender UV space: origin bottom-left) reserved for the new boar parts.
BOAR_SWATCHES = {
    # name: (u0, u1, v0, v1)  - usable UV rects inside the painted pixel rects below
    'tusk': (0.973, 0.992, 0.616, 0.699),
    'mane': (0.967, 0.990, 0.816, 0.885),
    'hide': (0.161, 0.345, 0.982, 0.992),
}
# Painted pixel rects (x0, x1 inclusive, row0, row1 inclusive bottom-up) for the swatches.
BOAR_SWATCH_RECTS = {
    'tusk': (497, 509, 314, 359),
    'mane': (494, 508, 417, 454),
    'hide': (81, 178, 502, 509),
}
# Linear albedo factor of the pale fur detail texture (computed from the painted atlas) used
# to calibrate the default BoarFur material tint and the in-game colour palette.
BOAR_FUR_REF = (0.4465, 0.3930, 0.3251)
BOAR_DEFAULT_TINT = (0.116, 0.084, 0.068)  # linear baseColorFactor -> dark charcoal-brown boar (~#60534b sRGB tint)


def _boar_smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _boar_blur(a, k):
    out = a.astype(np.float32).copy()
    for _ in range(k):
        out = (out + np.roll(out, 1, 0) + np.roll(out, -1, 0) + np.roll(out, 1, 1) + np.roll(out, -1, 1)) / 5.0
    return out


def _boar_raster_pos(me, W, H):
    """Rasterise the mesh into UV space -> per-texel 3D position (H rows bottom-up, W cols)."""
    uvl = me.uv_layers.active.data
    posbuf = np.zeros((H, W, 3), dtype=np.float32)
    hit = np.zeros((H, W), dtype=bool)
    for poly in me.polygons:
        li = list(poly.loop_indices)
        uvs = np.array([[uvl[k].uv.x, uvl[k].uv.y] for k in li], dtype=np.float64)
        pts = np.array([me.vertices[me.loops[k].vertex_index].co[:] for k in li], dtype=np.float32)
        for t in range(1, len(li) - 1):
            tri = [0, t, t + 1]
            u = uvs[tri, 0] * W; v = uvs[tri, 1] * H; p = pts[tri]
            x0 = max(0, int(np.floor(u.min() - 0.5))); x1 = min(W - 1, int(np.ceil(u.max() + 0.5)))
            y0 = max(0, int(np.floor(v.min() - 0.5))); y1 = min(H - 1, int(np.ceil(v.max() + 0.5)))
            if x1 < x0 or y1 < y0:
                continue
            xs = (np.arange(x0, x1 + 1) + 0.5)[None, :]; ys = (np.arange(y0, y1 + 1) + 0.5)[:, None]
            den = (v[1] - v[2]) * (u[0] - u[2]) + (u[2] - u[1]) * (v[0] - v[2])
            if abs(den) < 1e-9:
                continue
            a = ((v[1] - v[2]) * (xs - u[2]) + (u[2] - u[1]) * (ys - v[2])) / den
            b = ((v[2] - v[0]) * (xs - u[2]) + (u[0] - u[2]) * (ys - v[2])) / den
            c = 1.0 - a - b
            ins = (a >= -0.02) & (b >= -0.02) & (c >= -0.02)
            if not ins.any():
                continue
            val = a[..., None] * p[0] + b[..., None] * p[1] + c[..., None] * p[2]
            sub = posbuf[y0:y1 + 1, x0:x1 + 1]; subh = hit[y0:y1 + 1, x0:x1 + 1]
            sub[ins] = val[ins]; subh[ins] = True
    return posbuf, hit


def _boar_skin_mask(px):
    """Pink pig-skin texels (sRGB float 0..1 array HxWx4). Khaki sack/rope/hooves are excluded."""
    r = px[..., 0] * 255.0; g = px[..., 1] * 255.0; b = px[..., 2] * 255.0
    return (r - g > 15) & (r - b > 12) & (r > 88) & ((g - b) < 15)


def boar_recolor_texture(obj):
    """Repaint the pig atlas: pink skin -> pale neutral fur detail (tinted in-engine), keep sack/rope,
    and paint new swatches for tusks / mane / scrotum. Returns (material, skin_mask)."""
    mat = obj.data.materials[0]
    nt = mat.node_tree
    base_node = None
    for n in nt.nodes:
        if n.type == 'TEX_IMAGE' and n.image and any(l.to_socket.name == 'Base Color' for l in n.outputs['Color'].links):
            base_node = n; break
    if base_node is None:
        raise RuntimeError('pig basecolor texture node not found')
    img = base_node.image
    W, H = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
    me = obj.data
    skin = _boar_skin_mask(px)
    posbuf, hit = _boar_raster_pos(me, W, H)
    r, g, b = px[..., 0] * 255.0, px[..., 1] * 255.0, px[..., 2] * 255.0
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    t = np.clip((lum - 82.0) / (176.0 - 82.0), 0.0, 1.0)
    v = 0.60 + 0.40 * t
    x, y, z = posbuf[..., 0], posbuf[..., 1], posbuf[..., 2]
    v *= 1.0 - 0.18 * _boar_smooth(-0.02, 0.18, z)        # darker dorsal coat
    v *= 1.0 + 0.06 * _boar_smooth(0.0, -0.16, z)          # lighter belly
    v *= 1.0 - 0.30 * _boar_smooth(-0.06, -0.28, z)        # darker lower legs
    sn = np.array([-0.090, -0.489, 0.040], dtype=np.float32)
    dist = np.sqrt((x - sn[0]) ** 2 + (y - sn[1]) ** 2 + (z - sn[2]) ** 2)
    v *= 1.0 - 0.42 * _boar_smooth(0.085, 0.030, dist)     # dark snout
    v *= 1.0 + 0.05 * _boar_smooth(-0.30, -0.42, y) * _boar_smooth(-0.02, 0.08, z)
    rng = np.random.default_rng(20261225)
    n1 = _boar_blur(rng.normal(0, 1, (H, W)), 2); n1 /= (n1.std() + 1e-6)
    n2 = _boar_blur(rng.normal(0, 1, (H, W)), 7); n2 /= (n2.std() + 1e-6)
    n3 = _boar_blur(rng.normal(0, 1, (H, W)), 4)
    n3 = (n3 + np.roll(n3, 1, 0) + np.roll(n3, 2, 0) + np.roll(n3, 3, 0)) / 4.0; n3 /= (n3.std() + 1e-6)
    ns = _boar_blur(rng.normal(0, 1, (H, W)), 2); ns /= (ns.std() + 1e-6)
    v *= 1.0 + 0.045 * n1 + 0.050 * n2 + 0.048 * ns + 0.022 * n3
    v = np.clip(v, 0.18, 1.12)
    base_pale = np.array([218.0, 206.0, 189.0], dtype=np.float32)
    fur = base_pale[None, None, :] * v[..., None]
    warm = _boar_blur(rng.normal(0, 1, (H, W)), 3); warm /= (warm.std() + 1e-6)
    fur[..., 0] *= 1.0 + 0.025 * warm
    fur[..., 2] *= 1.0 - 0.035 * warm
    out = px[..., :3] * 255.0
    out[skin & ~hit] = base_pale * 0.8
    m = skin & hit
    out[m] = fur[m]
    noise = rng.normal(0, 1, (H, W))
    # tusk swatch: yellowed ivory at the root -> bright ivory tip, subtle growth rings
    tx0, tx1, ty0, ty1 = BOAR_SWATCH_RECTS['tusk']
    for col in range(tx0, tx1 + 1):
        for row in range(ty0, ty1 + 1):
            gg = (row - ty0) / float(ty1 - ty0); uc = (col - tx0) / float(tx1 - tx0)
            c0 = np.array([176.0, 152.0, 104.0]); c1 = np.array([224.0, 208.0, 168.0]); c2 = np.array([248.0, 242.0, 224.0])
            c = c0 + (c1 - c0) * (gg / 0.5) if gg < 0.5 else c1 + (c2 - c1) * ((gg - 0.5) / 0.5)
            band = 1.0 - 0.045 * (0.5 + 0.5 * np.sin(gg * 22.0 + 0.6))
            shade = 0.94 + 0.08 * np.cos((uc - 0.5) * math.pi)
            out[row, col] = np.clip(c * band * shade, 0, 255)
    # mane swatch: near-black roots -> pale grizzled bristle tips
    mx0, mx1, my0, my1 = BOAR_SWATCH_RECTS['mane']
    for col in range(mx0, mx1 + 1):
        for row in range(my0, my1 + 1):
            gg = (row - my0) / float(my1 - my0)
            c0 = np.array([22.0, 17.0, 14.0]); c1 = np.array([50.0, 39.0, 29.0]); c2 = np.array([112.0, 90.0, 62.0])
            c = c0 + (c1 - c0) * (gg / 0.55) if gg < 0.55 else c1 + (c2 - c1) * ((gg - 0.55) / 0.45)
            n = noise[row, col] * 0.12 + noise[row // 3, (col * 3) % W] * 0.10
            out[row, col] = np.clip(c * (1.0 + n), 0, 255)
    # scrotum / dark hide swatch
    hx0, hx1, hy0, hy1 = BOAR_SWATCH_RECTS['hide']
    for col in range(hx0, hx1 + 1):
        for row in range(hy0, hy1 + 1):
            n = noise[row, col] * 0.07
            c = np.array([74.0, 57.0, 48.0]) * (1.0 + n) * (1.04 - 0.08 * ((row - hy0) / float(hy1 - hy0)))
            out[row, col] = np.clip(c, 0, 255)
    px[..., :3] = np.clip(out, 0, 255) / 255.0
    px[..., 3] = 1.0
    # write out as PNG, reload + pack so the exporter embeds the repainted atlas
    import tempfile
    tmp = os.path.join(tempfile.gettempdir(), 'babi_boar_basecolor.png')
    tmp_img = bpy.data.images.new('boar_tmp', width=W, height=H, alpha=False)
    tmp_img.colorspace_settings.name = 'sRGB'
    tmp_img.pixels = px.reshape(-1).astype(np.float32)
    tmp_img.filepath_raw = tmp; tmp_img.file_format = 'PNG'; tmp_img.save()
    new_img = bpy.data.images.load(tmp, check_existing=False)
    new_img.name = 'boar_basecolor'
    new_img.colorspace_settings.name = 'sRGB'
    try:
        new_img.pack()
    except Exception as e:
        log('boar pack warn', e)
    base_node.image = new_img
    try:
        bpy.data.images.remove(tmp_img)
    except Exception:
        pass
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is not None:
        bsdf.inputs['Roughness'].default_value = 0.90
    mat.name = 'BoarFur'
    return mat, skin


def _boar_tube_faces(rings, root_center, tip, n_sides):
    """Closed tube: rings (list of ring vertex index lists) + root centre + tip vertex."""
    faces = []
    for r in range(len(rings) - 1):
        ra = rings[r]; rb = rings[r + 1]
        for j in range(n_sides):
            j2 = (j + 1) % n_sides
            faces.append((ra[j], ra[j2], rb[j2]))
            faces.append((ra[j], rb[j2], rb[j]))
    for j in range(n_sides):
        j2 = (j + 1) % n_sides
        faces.append((root_center, rings[0][j2], rings[0][j]))
        faces.append((tip, rings[-1][j], rings[-1][j2]))
    return faces


def build_boar_parts(P):
    """Generate vertices/faces/UVs for tusks + mane tufts + scrotum in the pig mesh coordinate space.
    Returns list of (verts[list of xyz], faces[list of tri], uvs[list per face of 3 uv], tag)."""
    parts = []
    ymin = P[:, 1].min()
    T = P[P[:, 1] < ymin + 0.025].mean(axis=0)
    hb = P[(P[:, 1] > -0.35) & (P[:, 1] < -0.28) & (np.abs(P[:, 0]) < 0.12) & (P[:, 2] > -0.06) & (P[:, 2] < 0.15)]
    Hc = hb.mean(axis=0) if len(hb) else np.array([-0.045, -0.33, 0.075])
    u = T - Hc; u = u / np.linalg.norm(u)
    side = np.cross(np.array([0.0, 0.0, 1.0]), u); side = side / np.linalg.norm(side)
    up = np.cross(u, side); up = up / np.linalg.norm(up)
    if up[2] < 0:
        up = -up
    log('boar frame T', np.round(T, 3).tolist(), 'u', np.round(u, 3).tolist())

    def frame_pt(t, h, back):
        return T + (-u) * back + side * t + up * h

    # ---------------- tusks (taring) ----------------
    # control points: (lateral t, vertical h, back from snout tip, radius)
    tusk_ctrl = [
        (0.028, -0.048, 0.088, 0.0055),
        (0.036, -0.054, 0.080, 0.0120),
        (0.049, -0.056, 0.068, 0.0160),
        (0.062, -0.046, 0.056, 0.0155),
        (0.078, -0.027, 0.045, 0.0140),
        (0.092, -0.004, 0.036, 0.0118),
        (0.101, 0.020, 0.030, 0.0090),
        (0.103, 0.042, 0.026, 0.0056),
        (0.097, 0.059, 0.023, 0.0018),
    ]
    su0, su1, sv0, sv1 = BOAR_SWATCHES['tusk']
    for sgn in (1.0, -1.0):
        ctrls = np.array([frame_pt(sgn * t, h, bk) for (t, h, bk, r) in tusk_ctrl])
        radii = np.array([r for (_, _, _, r) in tusk_ctrl])
        # arc-length fractions for UV v
        seg = np.linalg.norm(np.diff(ctrls, axis=0), axis=1)
        cum = np.concatenate([[0.0], np.cumsum(seg)]); arc = cum / cum[-1]
        n_sides = 6
        verts = []; rings = []
        for i, c in enumerate(ctrls):
            tan = ctrls[min(i + 1, len(ctrls) - 1)] - ctrls[max(i - 1, 0)]
            tan = tan / (np.linalg.norm(tan) + 1e-9)
            e1 = np.cross(tan, side)
            if np.linalg.norm(e1) < 1e-4:
                e1 = np.cross(tan, up)
            e1 = e1 / np.linalg.norm(e1)
            e2 = np.cross(tan, e1); e2 = e2 / np.linalg.norm(e2)
            ring = []
            for j in range(n_sides):
                ang = 2.0 * math.pi * j / n_sides
                pos = c + e1 * (math.cos(ang) * radii[i]) + e2 * (math.sin(ang) * radii[i])
                ring.append(len(verts)); verts.append(pos)
            rings.append(ring)
        root_c = len(verts); verts.append(ctrls[0] - (ctrls[1] - ctrls[0]) / (np.linalg.norm(ctrls[1] - ctrls[0]) + 1e-9) * radii[0] * 0.6)
        tip_dir = ctrls[-1] - ctrls[-2]; tip_dir = tip_dir / (np.linalg.norm(tip_dir) + 1e-9)
        tip = len(verts); verts.append(ctrls[-1] + tip_dir * radii[-1] * 1.4)
        faces = _boar_tube_faces(rings, root_c, tip, n_sides)
        faces = list(faces)
        # UVs per face vertex
        def uv_of(vi):
            if vi == root_c or vi == tip:
                return (su0 + (su1 - su0) * 0.5, sv0 if vi == root_c else sv1)
            for ri, ring in enumerate(rings):
                if vi in ring:
                    j = ring.index(vi)
                    return (su0 + (su1 - su0) * (j / float(n_sides)), sv0 + (sv1 - sv0) * float(arc[ri]))
            return (su0, sv0)
        uvs = [tuple(uv_of(vi) for vi in f) for f in faces]
        parts.append((verts, faces, uvs, 'tusk'))

    # ---------------- dorsal mane (jengger) ----------------
    mu0, mu1, mv0, mv1 = BOAR_SWATCHES['mane']
    tuft_ys = [-0.427, -0.407, -0.387, -0.367, -0.347, -0.327, -0.307, -0.287, -0.267, -0.247]
    tuft_h = [0.030, 0.044, 0.057, 0.070, 0.080, 0.088, 0.092, 0.084, 0.072, 0.054]
    tuft_sway = [0.06, -0.05, 0.05, -0.04, 0.05, -0.045, 0.04, -0.035, 0.03, -0.02]
    n_sides = 5
    for i, y0 in enumerate(tuft_ys):
        sel = P[(np.abs(P[:, 1] - y0) < 0.02) & (np.abs(P[:, 0]) < 0.048) & (P[:, 2] > 0.05)]
        if not len(sel):
            sel = P[(np.abs(P[:, 1] - y0) < 0.03) & (np.abs(P[:, 0]) < 0.075) & (P[:, 2] > 0.05)]
        if not len(sel):
            continue
        top = sel[np.argsort(sel[:, 2])[-4:]]
        z_top = float(top[:, 2].max()); xc = float(top[:, 0].mean())
        base = np.array([xc, y0, z_top - 0.016])
        h = tuft_h[i]
        dirv = np.array([tuft_sway[i], 0.82, 1.0]); dirv = dirv / np.linalg.norm(dirv)
        e1 = np.cross(np.array([0.0, 1.0, 0.0]), dirv); e1 = e1 / (np.linalg.norm(e1) + 1e-9)
        e2 = np.cross(dirv, e1); e2 = e2 / (np.linalg.norm(e2) + 1e-9)
        a0 = 0.017; b0 = 0.015
        ring_specs = [(0.0, 1.0, 1.0, 0.0), (0.42, 0.72, 0.68, 0.10), (0.78, 0.36, 0.34, 0.30)]
        verts = []; rings = []
        for (sf, ar, br, backoff) in ring_specs:
            c = base + dirv * (h * sf) + np.array([0.0, backoff * h, 0.0])
            ring = []
            for j in range(n_sides):
                ang = 2.0 * math.pi * j / n_sides
                pos = c + e1 * (math.cos(ang) * a0 * ar) + e2 * (math.sin(ang) * b0 * br)
                ring.append(len(verts)); verts.append(pos)
            rings.append(ring)
        root_c = len(verts); verts.append(base + np.array([0.0, 0.0, -0.004]))
        tip = len(verts); verts.append(base + dirv * h + np.array([0.0, 0.52 * h, 0.0]))
        faces = _boar_tube_faces(rings, root_c, tip, n_sides)
        ring_v = {vi: (ri, ri_) for ri, ring in enumerate(rings) for ri_, vi in enumerate(ring)}
        vfrac = {0: 0.0, 1: 0.45, 2: 0.80}
        def uv_mane(vi):
            if vi == root_c: return (mu0 + (mu1 - mu0) * 0.5, mv0)
            if vi == tip: return (mu0 + (mu1 - mu0) * 0.5, mv1)
            ri, j = ring_v[vi]
            return (mu0 + (mu1 - mu0) * (j / float(n_sides)), mv0 + (mv1 - mv0) * vfrac[ri])
        uvs = [tuple(uv_mane(vi) for vi in f) for f in faces]
        parts.append((verts, faces, uvs, 'mane'))

    # ---------------- male scrotum ----------------
    hu0, hu1, hv0, hv1 = BOAR_SWATCHES['hide']
    lobes = [((-0.060, 0.334, -0.232), (0.036, 0.046, 0.054)), ((0.008, 0.339, -0.230), (0.036, 0.046, 0.054))]
    n_lon = 6; n_lat = 4
    for (center, radii) in lobes:
        cx, cy, cz = center; rx, ry, rz = radii
        verts = []; faces = []; uvs = []
        grid = []
        for ilat in range(n_lat):
            th = math.pi * (ilat + 1) / (n_lat + 1)   # 0 top .. pi bottom
            row = []
            for ilon in range(n_lon):
                ph = 2.0 * math.pi * ilon / n_lon
                pos = (cx + rx * math.sin(th) * math.cos(ph), cy + ry * math.sin(th) * math.sin(ph), cz + rz * math.cos(th))
                row.append(len(verts)); verts.append(np.array(pos))
            grid.append(row)
        top_i = len(verts); verts.append(np.array([cx, cy, cz + rz]))
        bot_i = len(verts); verts.append(np.array([cx, cy, cz - rz]))
        def hide_uv(vi, ilon=None, ilat=None):
            if ilon is None:
                return (hu0 + (hu1 - hu0) * 0.5, hv0 + (hv1 - hv0) * (0.92 if vi == top_i else 0.08))
            return (hu0 + (hu1 - hu0) * ((ilon + 0.5) / n_lon), hv0 + (hv1 - hv0) * (1.0 - (ilat + 1) / (n_lat + 1)))
        for ilon in range(n_lon):
            il2 = (ilon + 1) % n_lon
            # top fan
            f = (top_i, grid[0][ilon], grid[0][il2]); faces.append(f); uvs.append((hide_uv(top_i), hide_uv(grid[0][ilon], ilon, 0), hide_uv(grid[0][il2], il2, 0)))
            # bands
            for ilat in range(n_lat - 1):
                a = grid[ilat][ilon]; b = grid[ilat][il2]; c = grid[ilat + 1][il2]; d = grid[ilat + 1][ilon]
                faces.append((a, d, c)); uvs.append((hide_uv(a, ilon, ilat), hide_uv(d, ilon, ilat + 1), hide_uv(c, il2, ilat + 1)))
                faces.append((a, c, b)); uvs.append((hide_uv(a, ilon, ilat), hide_uv(c, il2, ilat + 1), hide_uv(b, il2, ilat)))
            # bottom fan
            f = (bot_i, grid[n_lat - 1][il2], grid[n_lat - 1][ilon]); faces.append(f)
            uvs.append((hide_uv(bot_i), hide_uv(grid[n_lat - 1][il2], il2, n_lat - 1), hide_uv(grid[n_lat - 1][ilon], ilon, n_lat - 1)))
        parts.append((verts, faces, uvs, 'hide'))
    return parts


def add_boar_geometry(me):
    """Append tusks, mane tufts and scrotum geometry into the pig mesh (bmesh)."""
    P = np.array([v.co[:] for v in me.vertices], dtype=np.float64)
    parts = build_boar_parts(P)
    bm = bmesh.new()
    bm.from_mesh(me)
    uv_layer = bm.loops.layers.uv.verify()
    new_faces = []
    total_v = 0; total_t = 0
    for (verts, faces, uvs, tag) in parts:
        bvs = [bm.verts.new(tuple(float(c) for c in v)) for v in verts]
        for f, fuv in zip(faces, uvs):
            try:
                face = bm.faces.new([bvs[i] for i in f])
            except ValueError:
                continue
            face.smooth = True
            for loop, uv in zip(face.loops, fuv):
                loop[uv_layer].uv = (float(uv[0]), float(uv[1]))
            new_faces.append(face)
        total_v += len(verts); total_t += len(faces)
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=new_faces)
    bm.to_mesh(me)
    bm.free()
    me.update()
    log('boar features added:', total_v, 'verts,', total_t, 'tris')


def _uv_in_swatch(u, v, key, pad=0.0):
    u0, u1, v0, v1 = BOAR_SWATCHES[key]
    return (u0 - pad) <= u <= (u1 + pad) and (v0 - pad) <= v <= (v1 + pad)


def boar_split_materials(obj, skin_mask):
    """Assign faces to BoarFur (tintable fur, material 0) vs BoarGear (sack/rope/tusks/mane/scrotum)."""
    me = obj.data
    mat = me.materials[0]
    mat.name = 'BoarFur'
    gear = mat.copy(); gear.name = 'BoarGear'
    me.materials.append(gear)
    H, W = skin_mask.shape
    uvl = me.uv_layers.active.data
    counts = [0, 0]
    for poly in me.polygons:
        li = list(poly.loop_indices)
        uvs = np.array([[uvl[k].uv.x, uvl[k].uv.y] for k in li], dtype=np.float64)
        # new geometry? all corner UVs in a swatch
        tag = None
        for key in BOAR_SWATCHES:
            if all(_uv_in_swatch(u, v, key, pad=0.004) for u, v in uvs):
                tag = key; break
        if tag is not None:
            poly.material_index = 1; counts[1] += 1
            continue
        # sample texture at centroid + 3 interior points
        samples = [uvs.mean(axis=0)]
        for a in range(len(uvs)):
            samples.append(uvs[a] * 0.6 + uvs[(a + 1) % len(uvs)] * 0.2 + uvs[(a + 2) % len(uvs)] * 0.2)
        votes = 0
        for (u, v) in samples:
            col = min(W - 1, max(0, int((u % 1.0) * W))); row = min(H - 1, max(0, int((v % 1.0) * H)))
            if skin_mask[row, col]: votes += 1
        skin = votes >= (len(samples) + 1) // 2
        poly.material_index = 0 if skin else 1
        counts[0 if skin else 1] += 1
    log('boar materials: fur faces', counts[0], 'gear faces', counts[1])


def patch_glb_base_colors(path, overrides):
    """Patch material baseColorFactor values directly in the exported GLB JSON."""
    import struct as _struct
    import json as _json
    b = open(path, 'rb').read()
    jl = _struct.unpack_from('<I', b, 12)[0]
    j = _json.loads(b[20:20 + jl].decode('utf-8'))
    bin_chunk = b[20 + jl + 8:]
    for m in j.get('materials', []):
        ov = overrides.get(m.get('name'))
        if ov:
            pbr = m.setdefault('pbrMetallicRoughness', {})
            if 'baseColorFactor' in ov:
                pbr['baseColorFactor'] = [float(x) for x in ov['baseColorFactor']]
            if 'roughnessFactor' in ov:
                pbr['roughnessFactor'] = float(ov['roughnessFactor'])
    js = _json.dumps(j, separators=(',', ':')).encode('utf-8')
    js += b' ' * ((4 - len(js) % 4) % 4)
    bin_pad = b'\x00' * ((4 - len(bin_chunk) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_chunk) + len(bin_pad)
    out = bytearray()
    out += _struct.pack('<III', 0x46546C67, 2, total)
    out += _struct.pack('<II', len(js), 0x4E4F534A) + js
    out += _struct.pack('<II', len(bin_chunk) + len(bin_pad), 0x004E4942) + bin_chunk + bin_pad
    open(path, 'wb').write(bytes(out))


def build_pig():
    log('=== build pig ===')
    sc = reset_scene()
    src = source_path('babi_ngepet_pig_asset.glb')
    objs = import_glb(src)
    meshes = [o for o in objs if o.type == 'MESH']
    obj = max(meshes, key=lambda o: len(o.data.vertices))
    for o in objs:
        if o is not obj and o.type == 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    log('raw pig:', obj.name, 'verts', len(obj.data.vertices), 'polys', len(obj.data.polygons))
    # ~20k tris -> ~4.2k tris
    me = prep_mesh(obj, merge_dist=0.0008, ratio=0.21)
    optimize_material(obj, 'basecolor', 'normal', roughness=0.90)
    # wild boar (babi hutan) look: dark coat, tusks, dorsal mane, male scrotum.
    mat, skin_mask = boar_recolor_texture(obj)
    add_boar_geometry(me)
    boar_split_materials(obj, skin_mask)
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    log('pig bbox', [round(min(xs), 3), round(max(xs), 3)], [round(min(ys), 3), round(max(ys), 3)], [round(min(zs), 3), round(max(zs), 3)])
    arm = make_armature('PigRig', PIG_BONES)
    P = np.array([v.co[:] for v in me.vertices], dtype=np.float64)
    weights = pig_weights(P)
    # deterministic overrides for the added parts (classified by their swatch UVs)
    uvl = me.uv_layers.active.data
    vtag = {}
    for poly in me.polygons:
        if poly.material_index != 1:
            continue
        uvs = [(uvl[k].uv.x, uvl[k].uv.y) for k in poly.loop_indices]
        if not all(_uv_in_swatch(u, v, 'tusk', 0.004) for u, v in uvs) and not all(_uv_in_swatch(u, v, 'hide', 0.004) for u, v in uvs):
            continue
        tag = 'tusk' if all(_uv_in_swatch(u, v, 'tusk', 0.004) for u, v in uvs) else 'hide'
        for li in poly.loop_indices:
            vtag[me.loops[li].vertex_index] = tag
    for vi, tag in vtag.items():
        if vi < len(weights):
            weights[vi] = {'head': 1.0} if tag == 'tusk' else {'hips': 1.0}
    log('boar weight overrides:', len(vtag), 'verts')
    bind_mesh(obj, arm, weights, list(PIG_BONES.keys()))
    build_pig_actions(arm)
    out_path = os.path.join(MODELS, 'pig.glb')
    export_glb(arm, obj, out_path)
    patch_glb_base_colors(out_path, {
        'BoarFur': {'baseColorFactor': BOAR_DEFAULT_TINT + (1.0,), 'roughnessFactor': 0.90},
        'BoarGear': {'baseColorFactor': (1.0, 1.0, 1.0, 1.0), 'roughnessFactor': 0.85},
    })
    return arm, obj


def export_glb(arm, obj, out_path):
    reset_pose(arm)
    assign_action(arm, None)
    bpy.context.scene.frame_set(0)
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = arm
    t0 = time.time()
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=78,
        export_jpeg_quality=78,
        export_skins=True,
        export_morph=False,
        export_animations=True,
        export_animation_mode='ACTIONS',
        export_frame_range=False,
        export_force_sampling=True,
        export_optimize_animation_size=True,
        export_optimize_animation_keep_anim_armature=True,
        export_anim_single_armature=True,
        export_bake_animation=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_def_bones=False,
    )
    log(f'exported {out_path} ({os.path.getsize(out_path) / 1024:.1f} KB) in {time.time() - t0:.1f}s')


def export_static_glb(obj, out_path, quality=78, alpha=False):
    """Export a single static mesh (house / tree) as a compact GLB with 512px (or source-size) WebP basecolor."""
    bpy.context.scene.frame_set(0)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=quality,
        export_jpeg_quality=quality,
        export_skins=False,
        export_morph=False,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
    )
    log(f'exported {out_path} ({os.path.getsize(out_path) / 1024:.1f} KB)')


def patch_glb_alpha_mask(path, cutoff=0.4):
    """Ensure the (single-material) static GLB uses alphaTest cutout (MASK) for tree leaves."""
    import struct as _struct
    import json as _json
    b = open(path, 'rb').read()
    jl = _struct.unpack_from('<I', b, 12)[0]
    j = _json.loads(b[20:20 + jl].decode('utf-8'))
    bin_chunk = b[20 + jl + 8:]
    for m in j.get('materials', []):
        m['alphaMode'] = 'MASK'
        m['alphaCutoff'] = cutoff
        m['doubleSided'] = True
        pbr = m.setdefault('pbrMetallicRoughness', {})
        pbr['baseColorFactor'] = [1.0, 1.0, 1.0, 1.0]
        pbr['metallicFactor'] = 0.0
        pbr['roughnessFactor'] = 0.85
        m.pop('extensions', None)
    js = _json.dumps(j, separators=(',', ':')).encode('utf-8')
    js += b' ' * ((4 - len(js) % 4) % 4)
    bin_pad = b'\x00' * ((4 - len(bin_chunk) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_chunk) + len(bin_pad)
    out = bytearray()
    out += _struct.pack('<III', 0x46546C67, 2, total)
    out += _struct.pack('<II', len(js), 0x4E4F534A) + js
    out += _struct.pack('<II', len(bin_chunk) + len(bin_pad), 0x004E4942) + bin_chunk + bin_pad
    open(path, 'wb').write(bytes(out))


def build_house():
    """Static village house mesh: weld, decimate ~13k -> ~3.5k tris, 512px WebP basecolor + normal."""
    log('=== build house ===')
    sc = reset_scene()
    src = source_path('village_house_asset.glb')
    objs = import_glb(src)
    meshes = [o for o in objs if o.type == 'MESH']
    obj = max(meshes, key=lambda o: len(o.data.vertices))
    for o in objs:
        if o is not obj and o.type == 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    log('raw house:', obj.name, 'verts', len(obj.data.vertices), 'polys', len(obj.data.polygons))
    me = prep_mesh(obj, merge_dist=0.0008, ratio=0.27)
    optimize_material(obj, 'basecolor', 'normal', roughness=0.85)
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    log('house bbox', [round(min(xs), 3), round(max(xs), 3)], [round(min(ys), 3), round(max(ys), 3)], [round(min(zs), 3), round(max(zs), 3)])
    export_static_glb(obj, os.path.join(MODELS, 'house.glb'))
    return obj


def build_tree():
    """Tree low poly (Sketchfab 'Tree low poly lowpoly' by 00amza, CC-BY-4.0): keep Tree 1 only, normalize to
    height 1.0 with trunk base at the origin (scale in game), alpha-cutout WebP leaves texture."""
    log('=== build tree ===')
    sc = reset_scene()
    src = source_path('tree_low_poly_lowpoly.glb')
    objs = import_glb(src)
    meshes = [o for o in objs if o.type == 'MESH']
    obj = next((o for o in meshes if 'Tree 1' in o.name), min(meshes, key=lambda o: o.name))
    for o in list(bpy.context.scene.objects):
        if o is not obj:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    apply_transforms(obj)
    me = obj.data
    for p in me.polygons:
        p.use_smooth = True
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    minz, maxz = min(zs), max(zs)
    h = maxz - minz
    cut = minz + h * 0.04
    base = [v.co for v in me.vertices if v.co.z <= cut]
    cx = sum(v.x for v in base) / len(base)
    cy = sum(v.y for v in base) / len(base)
    log('raw tree:', obj.name, 'verts', len(me.vertices), 'tris', len(me.polygons), 'height', round(h, 2))
    # normalize: trunk base center -> origin, height -> 1.0 (Blender Z-up -> glTF Y-up on export)
    me.transform(Matrix.Translation(Vector((-cx, -cy, -minz))))
    me.transform(Matrix.Scale(1.0 / h, 4))
    me.update()
    # cutout foliage material: base color texture + alpha -> Principled, dithered
    mat = me.materials[0]
    img = None
    for n in mat.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image:
            img = n.image
            break
    if img is None:
        raise RuntimeError('tree texture not found')
    if img.size[0] != 256 or img.size[1] != 256:
        img.scale(256, 256)
    try:
        img.pack()
    except Exception:
        pass
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    tex.image.colorspace_settings.name = 'sRGB'
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Roughness'].default_value = 0.85
    for attr, val in (('surface_render_method', 'DITHERED'), ('blend_method', 'CLIP')):
        try:
            setattr(mat, attr, val)
        except Exception:
            pass
    mat.use_backface_culling = False
    out_path = os.path.join(MODELS, 'tree.glb')
    export_static_glb(obj, out_path, quality=85, alpha=True)
    patch_glb_alpha_mask(out_path, cutoff=0.4)
    log(f'patched alpha MASK on {out_path} ({os.path.getsize(out_path) / 1024:.1f} KB)')
    return obj


# ----------------------------------------------------------------------------------------------
# Additional static assets (cabin, shed, scooter, clothesline, fences, vegetation pack)
# ----------------------------------------------------------------------------------------------

def bake_world(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if obj.parent is not None:
        try:
            bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
        except Exception:
            pass
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def decimate_obj(obj, ratio):
    if ratio >= 0.999:
        return
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new('dec', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)


def join_objects(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name
    return obj


def center_and_ground(obj, height_norm=None, center_base=False, unit_scale=1.0):
    """Center on origin, put base at z=0 (Blender Z-up -> glTF Y-up); optionally normalize height."""
    me = obj.data
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    minx, maxx = min(xs), max(xs)
    miny, maxy = min(ys), max(ys)
    minz, maxz = min(zs), max(zs)
    s = unit_scale
    if height_norm is not None:
        s = unit_scale * height_norm / max(1e-6, (maxz - minz))
    if center_base:
        cut = minz + (maxz - minz) * 0.04
        base = [v.co for v in me.vertices if v.co.z <= cut]
        cx = sum(v.x for v in base) / len(base)
        cy = sum(v.y for v in base) / len(base)
    else:
        cx = (minx + maxx) / 2
        cy = (miny + maxy) / 2
    M = Matrix.Translation(Vector((-cx * s, -cy * s, -minz * s))) @ Matrix.Scale(s, 4)
    me.transform(M)
    me.update()


def _trace_image(bsdf, input_names, max_depth=5):
    def rec(sock, d):
        if d <= 0:
            return None
        for l in sock.links:
            n = l.from_node
            if n.type == 'TEX_IMAGE' and n.image:
                return n.image
            for inp in n.inputs:
                r = rec(inp, d - 1)
                if r is not None:
                    return r
        return None
    for nm in input_names:
        inp = bsdf.inputs.get(nm)
        if inp is not None:
            r = rec(inp, max_depth)
            if r is not None:
                return r
    return None


_IMG_CACHE = {}


def _resize_image(img, max_size):
    key = str(img.as_pointer()) + '|' + str(max_size)
    if key in _IMG_CACHE:
        return _IMG_CACHE[key]
    try:
        w, h = img.size
        if max(w, h) > max_size:
            f = max_size / max(w, h)
            img.scale(max(1, int(round(w * f))), max(1, int(round(h * f))))
        try:
            img.pack()
        except Exception:
            pass
    except Exception as e:
        log('resize warn', e)
    _IMG_CACHE[key] = img
    return img


def simplify_material(mat, tex_size=256, keep_normal=False, alpha='auto', roughness=0.85):
    """Rebuild an imported PBR material as a compact Principled setup: basecolor (+ optional normal), metallic 0.
    Returns True when the material is alpha-tested cutout (foliage etc.)."""
    if not mat.use_nodes:
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    base_img = normal_img = None
    if bsdf is not None:
        normal_img = _trace_image(bsdf, ['Normal'])
        base_img = _trace_image(bsdf, ['Base Color', 'Base color'])
        if base_img is normal_img:
            base_img = None
    if base_img is None:
        for n in nt.nodes:
            if n.type == 'TEX_IMAGE' and n.image and n.image is not normal_img:
                base_img = n.image
                break
    try:
        orig_alpha = getattr(mat, 'blend_method', 'OPAQUE') in ('CLIP', 'BLEND', 'HASHED') or getattr(mat, 'surface_render_method', 'OPAQUE') == 'BLENDED'
    except Exception:
        orig_alpha = False
    img_has_alpha = False
    if base_img is not None:
        try:
            img_has_alpha = int(getattr(base_img, 'channels', 4)) == 4
        except Exception:
            img_has_alpha = True
    if alpha == 'auto':
        alpha = bool(orig_alpha and img_has_alpha)
    ds = not mat.use_backface_culling
    if base_img is not None:
        _resize_image(base_img, tex_size)
    if keep_normal and normal_img is not None:
        _resize_image(normal_img, tex_size)
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(b.outputs['BSDF'], out.inputs['Surface'])
    if base_img is not None:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = base_img
        tex.image.colorspace_settings.name = 'sRGB'
        nt.links.new(tex.outputs['Color'], b.inputs['Base Color'])
        if alpha:
            nt.links.new(tex.outputs['Alpha'], b.inputs['Alpha'])
    if keep_normal and normal_img is not None:
        ntex = nt.nodes.new('ShaderNodeTexImage')
        ntex.image = normal_img
        ntex.image.colorspace_settings.name = 'Non-Color'
        nmap = nt.nodes.new('ShaderNodeNormalMap')
        nmap.inputs['Strength'].default_value = 0.8
        nt.links.new(ntex.outputs['Color'], nmap.inputs['Color'])
        nt.links.new(nmap.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Metallic'].default_value = 0.0
    b.inputs['Roughness'].default_value = roughness
    mat.use_backface_culling = not ds
    for attr, val in (('surface_render_method', 'DITHERED'), ('blend_method', 'CLIP' if alpha else 'OPAQUE')):
        try:
            setattr(mat, attr, val)
        except Exception:
            pass
    return bool(alpha)


def make_glass_material(mat, rgba=(0.42, 0.56, 0.66, 1.0), alpha=0.45, roughness=0.12):
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(b.outputs['BSDF'], out.inputs['Surface'])
    b.inputs['Base Color'].default_value = rgba
    b.inputs['Roughness'].default_value = roughness
    b.inputs['Metallic'].default_value = 0.0
    b.inputs['Alpha'].default_value = alpha
    for attr, val in (('surface_render_method', 'BLENDED'), ('blend_method', 'BLEND')):
        try:
            setattr(mat, attr, val)
        except Exception:
            pass
    mat.use_backface_culling = False


def patch_glb_materials(path, mask_names=None, blend_names=None, cutoff=0.4, force_mask=False, blend_alpha=0.45):
    """Post-process the exported GLB JSON: alphaMode MASK/BLEND for the requested material names; strip KHR extensions."""
    import struct as _struct
    import json as _json
    b = open(path, 'rb').read()
    jl = _struct.unpack_from('<I', b, 12)[0]
    j = _json.loads(b[20:20 + jl].decode('utf-8'))
    bin_chunk = b[20 + jl + 8:]
    masks = [s.lower() for s in (mask_names or [])]
    blends = [s.lower() for s in (blend_names or [])]
    for m in j.get('materials', []):
        nm = (m.get('name') or '').lower()
        pbr = m.setdefault('pbrMetallicRoughness', {})
        m.pop('extensions', None)
        if force_mask or any(s and s in nm for s in masks):
            m['alphaMode'] = 'MASK'
            m['alphaCutoff'] = cutoff
            m['doubleSided'] = True
            pbr['baseColorFactor'] = [1.0, 1.0, 1.0, 1.0]
            pbr['metallicFactor'] = 0.0
        elif any(s and s in nm for s in blends):
            m['alphaMode'] = 'BLEND'
            bcf = pbr.get('baseColorFactor') or [1.0, 1.0, 1.0, 1.0]
            if len(bcf) < 4:
                bcf = [bcf[0], bcf[1], bcf[2], 1.0]
            if bcf[3] >= 0.99:
                bcf[3] = blend_alpha
            pbr['baseColorFactor'] = bcf
            m['doubleSided'] = False
        else:
            m['alphaMode'] = 'OPAQUE'
    js = _json.dumps(j, separators=(',', ':')).encode('utf-8')
    js += b' ' * ((4 - len(js) % 4) % 4)
    bin_pad = b'\x00' * ((4 - len(bin_chunk) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_chunk) + len(bin_pad)
    out = bytearray()
    out += _struct.pack('<III', 0x46546C67, 2, total)
    out += _struct.pack('<II', len(js), 0x4E4F534A) + js
    out += _struct.pack('<II', len(bin_chunk) + len(bin_pad), 0x004E4942) + bin_chunk + bin_pad
    open(path, 'wb').write(bytes(out))


def load_baked_meshes(name):
    objs = import_glb(source_path(name))
    meshes = [o for o in objs if o.type == 'MESH']
    for o in meshes:
        bake_world(o)
    return meshes


def build_cabin():
    log('=== build cabin ===')
    reset_scene()
    meshes = load_baked_meshes('wooden_log_cabin.glb')
    mats = {}
    for o in meshes:
        for m in o.data.materials:
            if m and m.name not in mats:
                if 'glass' in m.name.lower():
                    make_glass_material(m, alpha=0.5)
                    mats[m.name] = 'blend'
                else:
                    has_a = simplify_material(m, tex_size=256, keep_normal=False, alpha=False, roughness=0.85)
                    mats[m.name] = 'mask' if has_a else 'opaque'
        decimate_obj(o, 0.32 if 'Elements' in o.name else 0.58)
    obj = join_objects(meshes, 'LogCabin')
    center_and_ground(obj, unit_scale=0.01)
    log('cabin verts', len(obj.data.vertices), 'tris', sum(len(p.vertices) - 2 for p in obj.data.polygons), 'mats', mats)
    out = os.path.join(MODELS, 'cabin.glb')
    export_static_glb(obj, out, quality=75)
    patch_glb_materials(out, mask_names=[k for k, v in mats.items() if v == 'mask'], blend_names=[k for k, v in mats.items() if v == 'blend'])


def build_shed():
    log('=== build shed ===')
    reset_scene()
    meshes = load_baked_meshes('worn_shed_pbr_game-ready.glb')
    mats = {}
    for o in meshes:
        for m in o.data.materials:
            if m and m.name not in mats:
                if 'glass' in m.name.lower():
                    make_glass_material(m, alpha=0.35)
                    mats[m.name] = 'blend'
                else:
                    has_a = simplify_material(m, tex_size=256, keep_normal=False, alpha=False, roughness=0.85)
                    mats[m.name] = 'mask' if has_a else 'opaque'
    obj = join_objects(meshes, 'WornShed')
    center_and_ground(obj, unit_scale=0.01)
    log('shed verts', len(obj.data.vertices), 'tris', sum(len(p.vertices) - 2 for p in obj.data.polygons), 'mats', mats)
    out = os.path.join(MODELS, 'shed.glb')
    export_static_glb(obj, out, quality=75)
    patch_glb_materials(out, mask_names=[k for k, v in mats.items() if v == 'mask'], blend_names=[k for k, v in mats.items() if v == 'blend'])


def build_scooter():
    log('=== build scooter ===')
    reset_scene()
    meshes = load_baked_meshes('mobile_optimized_suzuki_pv_50.glb')
    obj = max(meshes, key=lambda o: len(o.data.vertices))
    for m in obj.data.materials:
        simplify_material(m, tex_size=512, keep_normal=True, alpha=False, roughness=0.55)
    center_and_ground(obj)
    log('scooter verts', len(obj.data.vertices), 'tris', sum(len(p.vertices) - 2 for p in obj.data.polygons))
    out = os.path.join(MODELS, 'scooter.glb')
    export_static_glb(obj, out, quality=78)
    patch_glb_materials(out)


def build_clothesline():
    log('=== build clothesline ===')
    reset_scene()
    meshes = load_baked_meshes('Old_cloth_Line_game_asset.glb')
    obj = max(meshes, key=lambda o: len(o.data.vertices))
    for m in obj.data.materials:
        simplify_material(m, tex_size=512, keep_normal=False, alpha=False, roughness=0.75)
    decimate_obj(obj, 0.6)
    center_and_ground(obj, height_norm=1.9)
    log('clothesline verts', len(obj.data.vertices), 'tris', sum(len(p.vertices) - 2 for p in obj.data.polygons))
    out = os.path.join(MODELS, 'clothesline.glb')
    export_static_glb(obj, out, quality=75)
    patch_glb_materials(out)


def build_fence():
    log('=== build fence ===')
    # Raw sections are quite low (0.95 m and 0.58 m). Scale them up to proper village yard fences:
    # fence.glb -> ~2.28 m long x 1.62 m tall; fence_long.glb -> ~2.27 m long x 1.25 m tall.
    # (Blender axes: x thickness, y length, z height.)
    variants = [
        ('SM_Old_Wooden_Planks_4_LOD0', 'fence.glb', (1.5, 1.45, 1.65)),
        ('SM_Old_Wooden_Planks_2_LOD0', 'fence_long.glb', (1.5, 0.85, 2.15)),
    ]
    for key, out_name, sc in variants:
        reset_scene()
        meshes = load_baked_meshes('Modular_fence_sections_of_wooden_planks.glb')
        obj = next((o for o in meshes if key in o.name), None)
        if obj is None:
            log('WARN fence section not found:', key, [o.name for o in meshes])
            continue
        for m in obj.data.materials:
            simplify_material(m, tex_size=512, keep_normal=False, alpha=False, roughness=0.85)
        me = obj.data
        me.transform(Matrix(((sc[0], 0, 0, 0), (0, sc[1], 0, 0), (0, 0, sc[2], 0), (0, 0, 0, 1))))
        me.update()
        decimate_obj(obj, 0.8)
        center_and_ground(obj)
        xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]; zs = [v.co.z for v in me.vertices]
        log(out_name, 'verts', len(me.vertices), 'tris', sum(len(p.vertices) - 2 for p in me.polygons),
            'size', [round(max(ys) - min(ys), 2), round(max(zs) - min(zs), 2)],
            'thick', round(max(xs) - min(xs), 2))
        out = os.path.join(MODELS, out_name)
        export_static_glb(obj, out, quality=75)
        patch_glb_materials(out)


def build_wall():
    log('=== build wall ===')
    # wall_low_poly.glb has 3 loose pieces: concrete panel (x -250..250), pillar A (x 337..412), pillar B (x 506..562).
    # Export panel -> wall.glb (5.0 x 3.075 x 0.417 m) and pillar A -> wall_pillar.glb (0.75 x 3.065 x 0.81 m).
    variants = [('wall.glb', -300, 300), ('wall_pillar.glb', 300, 450)]
    for out_name, xlo, xhi in variants:
        reset_scene()
        objs = import_glb(source_path('wall_low_poly.glb'))
        meshes = [o for o in objs if o.type == 'MESH']
        obj = max(meshes, key=lambda o: len(o.data.vertices))
        bake_world(obj)
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.separate(type='LOOSE')
        bpy.ops.object.mode_set(mode='OBJECT')
        parts = [o for o in bpy.context.scene.objects if o.type == 'MESH']
        chosen = []
        for o in parts:
            xs = [v.co.x for v in o.data.vertices]
            cx = (min(xs) + max(xs)) / 2
            if xlo <= cx <= xhi:
                chosen.append(o)
        log(out_name, 'parts', len(chosen), [o.name for o in chosen])
        if not chosen:
            continue
        for m in chosen[0].data.materials:
            simplify_material(m, tex_size=512, keep_normal=True, alpha=False, roughness=0.9)
        obj = join_objects(chosen, out_name.replace('.glb', ''))
        center_and_ground(obj, unit_scale=0.01)
        me = obj.data
        xs = [v.co.x for v in me.vertices]
        ys = [v.co.y for v in me.vertices]
        zs = [v.co.z for v in me.vertices]
        log(out_name, 'verts', len(me.vertices), 'tris', sum(len(p.vertices) - 2 for p in me.polygons),
            'size', [round(max(xs) - min(xs), 2), round(max(ys) - min(ys), 2), round(max(zs) - min(zs), 2)])
        out = os.path.join(MODELS, out_name)
        export_static_glb(obj, out, quality=78)
        patch_glb_materials(out)


def build_vegetation():
    log('=== build vegetation ===')
    specs = [
        ('1', 'tree2.glb', dict(kind='tree', tex=512)),
        ('3', 'fern.glb', dict(kind='prop', tex=512)),
        ('4', 'fern2.glb', dict(kind='prop', tex=512)),
        ('13', 'mushroom.glb', dict(kind='prop', tex=256)),
    ]
    for prefix, out_name, opt in specs:
        reset_scene()
        meshes = load_baked_meshes('low_poly_vegetation_for_games.glb')
        parts = [o for o in meshes if o.name.split('_')[0] == prefix]
        log('veg', prefix, '->', out_name, 'parts', [o.name for o in parts])
        if not parts:
            continue
        mats = {}
        for o in parts:
            for m in o.data.materials:
                if m and m.name not in mats:
                    a_arg = False if (opt['kind'] == 'tree' and 'bark' in m.name.lower()) else 'auto'
                    has_a = simplify_material(m, tex_size=opt.get('tex', 256), keep_normal=False, alpha=a_arg, roughness=0.8)
                    mats[m.name] = 'mask' if has_a else 'opaque'
        obj = join_objects(parts, out_name.replace('.glb', ''))
        if opt['kind'] == 'tree':
            center_and_ground(obj, height_norm=1.0, center_base=True)
        else:
            center_and_ground(obj)
        log(out_name, 'verts', len(obj.data.vertices), 'tris', sum(len(p.vertices) - 2 for p in obj.data.polygons), 'mats', mats)
        out = os.path.join(MODELS, out_name)
        export_static_glb(obj, out, quality=80 if opt['kind'] != 'tree' else 78)
        patch_glb_materials(out, mask_names=[k for k, v in mats.items() if v == 'mask'])


def main():
    argv = sys.argv
    if '--' in argv:
        argv = argv[argv.index('--') + 1:]
    else:
        argv = []
    ap = argparse.ArgumentParser()
    ap.add_argument('--ual', default=os.path.join(os.environ.get('TEMP', ''), 'opencode', 'UAL1_Standard.glb'))
    ap.add_argument('--only', default='all', choices=['all', 'both', 'props', 'house', 'tree', 'cabin', 'shed', 'scooter', 'clothesline', 'fence', 'wall', 'vegetation', 'villager', 'pig'])
    args = ap.parse_args(argv)
    if args.only in ('all', 'both', 'villager'):
        build_villager(args.ual)
    if args.only in ('all', 'both', 'pig'):
        build_pig()
    if args.only in ('all', 'house'):
        build_house()
    if args.only in ('all', 'tree'):
        build_tree()
    if args.only in ('all', 'props', 'cabin'):
        build_cabin()
    if args.only in ('all', 'props', 'shed'):
        build_shed()
    if args.only in ('all', 'props', 'scooter'):
        build_scooter()
    if args.only in ('all', 'props', 'clothesline'):
        build_clothesline()
    if args.only in ('all', 'props', 'fence'):
        build_fence()
    if args.only in ('all', 'props', 'wall'):
        build_wall()
    if args.only in ('all', 'props', 'vegetation'):
        build_vegetation()
    log('DONE')


if __name__ == '__main__':
    main()
