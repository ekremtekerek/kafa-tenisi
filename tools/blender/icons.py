"""Renders the UI icon set as toon-shaded, outlined, transparent PNGs.

    blender -b -P tools/blender/icons.py -- <out_dir> [size]

Style: 3-step cel shading (shadow / base / highlight) + inverted-hull black
outline, orthographic 3/4 camera, same light for every icon so the set reads
as one family. Everything is built procedurally: no external assets.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "icons_out")
SIZE = int(argv[1]) if len(argv) > 1 else 512
os.makedirs(OUT, exist_ok=True)


def hex_rgb(h, f=1.0):
    h = h.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    # sRGB -> linear for Blender colours
    lin = [((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c]
    return (min(1, lin[0] * f), min(1, lin[1] * f), min(1, lin[2] * f), 1)


# ------------------------------------------------------------------ scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
for engine in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
    try:
        scene.render.engine = engine
        break
    except TypeError:
        continue
scene.render.film_transparent = True
scene.render.resolution_x = SIZE
scene.render.resolution_y = SIZE
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
try:
    scene.eevee.taa_render_samples = 64
except AttributeError:
    pass

world = bpy.data.worlds.new("W")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.05, 0.08, 1)
scene.world = world

cam_data = bpy.data.cameras.new("Cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 2.9
cam = bpy.data.objects.new("Cam", cam_data)
scene.collection.objects.link(cam)
cam.location = (0, -10, 0)
cam.rotation_euler = (math.radians(90), 0, 0)
scene.camera = cam

sun_data = bpy.data.lights.new("Key", "SUN")
sun_data.energy = 4.0
sun_data.angle = 0.0
for attr in ("use_shadow_jitter", "use_soft_shadows"):
    if hasattr(sun_data, attr):
        setattr(sun_data, attr, False)
sun = bpy.data.objects.new("Key", sun_data)
sun.rotation_euler = (math.radians(50), math.radians(-35), math.radians(-30))
scene.collection.objects.link(sun)


# ------------------------------------------------------------------ materials
def toon(name, color_hex):
    """Diffuse -> ShaderToRGB -> constant ramp -> emission: flat cel bands."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    s2r = nt.nodes.new("ShaderNodeShaderToRGB")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    emit = nt.nodes.new("ShaderNodeEmission")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    ramp.color_ramp.interpolation = "CONSTANT"
    els = ramp.color_ramp.elements
    els[0].position = 0.0
    els[0].color = hex_rgb(color_hex, 0.55)
    els[1].position = 0.32
    els[1].color = hex_rgb(color_hex, 1.0)
    hi = els.new(0.78)
    hi.color = tuple(min(1, c * 1.0 + 0.35) for c in hex_rgb(color_hex)[:3]) + (1,)
    nt.links.new(diff.outputs[0], s2r.inputs[0])
    nt.links.new(s2r.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], emit.inputs[0])
    nt.links.new(emit.outputs[0], out.inputs[0])
    return m


def outline_mat():
    m = bpy.data.materials.new("Outline")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs[0].default_value = hex_rgb("#0B132B")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(emit.outputs[0], out.inputs[0])
    m.use_backface_culling = True
    return m


OUTLINE = outline_mat()


def finish(obj, mat, outline=0.045, bevel=0.0, smooth=True):
    if obj.type == "MESH":
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(obj.data)
        bm.free()
    obj.data.materials.append(mat)
    obj.data.materials.append(OUTLINE)
    if bevel > 0:
        b = obj.modifiers.new("Bevel", "BEVEL")
        b.width = bevel
        b.segments = 3
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    s = obj.modifiers.new("Outline", "SOLIDIFY")
    s.thickness = outline
    s.offset = 1.0
    s.use_flip_normals = True
    s.material_offset = 1
    return obj


def link(obj):
    scene.collection.objects.link(obj)
    return obj


def mesh_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(bpy.data.objects.new(name, me))


# ------------------------------------------------------------------ icons
def star_points(r_out, r_in, n=5):
    pts = []
    for i in range(n * 2):
        a = math.pi / 2 + i * math.pi / n
        r = r_out if i % 2 == 0 else r_in
        pts.append((math.cos(a) * r, math.sin(a) * r))
    return pts


def prism(name, pts2d, depth):
    bm = bmesh.new()
    bottom = [bm.verts.new((x, -depth / 2, y)) for x, y in pts2d]
    top = [bm.verts.new((x, depth / 2, y)) for x, y in pts2d]
    bm.faces.new(bottom[::-1])
    bm.faces.new(top)
    n = len(pts2d)
    for i in range(n):
        bm.faces.new((bottom[i], bottom[(i + 1) % n], top[(i + 1) % n], top[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(name, bm)


def make_coin():
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=1.0, depth=0.28, rotation=(math.radians(90), 0, 0))
    coin = bpy.context.active_object
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    finish(coin, toon("Gold", "#FFC93C"), bevel=0.06)
    st = prism("CoinStar", star_points(0.55, 0.24), 0.36)
    finish(st, toon("GoldDark", "#E0A21B"), outline=0.025, bevel=0.03, smooth=False)
    return [coin, st]


def make_gem():
    bm = bmesh.new()
    n = 8
    top = [bm.verts.new((math.cos(i * 2 * math.pi / n) * 0.55, math.sin(i * 2 * math.pi / n) * 0.55, 0.55)) for i in range(n)]
    gird = [bm.verts.new((math.cos(i * 2 * math.pi / n) * 1.0, math.sin(i * 2 * math.pi / n) * 1.0, 0.2)) for i in range(n)]
    tip = bm.verts.new((0, 0, -0.95))
    bm.faces.new(top)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((gird[i], gird[j], top[j], top[i]))
        bm.faces.new((gird[j], gird[i], tip))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    gem = mesh_obj("Gem", bm)
    gem.rotation_euler = (math.radians(-18), 0, math.radians(20))
    finish(gem, toon("Gem", "#4CC9F0"), smooth=False)
    return [gem]


def make_trophy():
    # Cup via a lathe (screw) of a profile.
    prof = [(0.0, -0.95), (0.55, -0.95), (0.55, -0.82), (0.18, -0.75), (0.14, -0.35), (0.3, -0.2), (0.7, 0.15), (0.82, 0.9), (0.0, 0.9)]
    bm = bmesh.new()
    vs = [bm.verts.new((x, 0, z)) for x, z in prof]
    for a, b in zip(vs, vs[1:]):
        bm.edges.new((a, b))
    me = bpy.data.meshes.new("Cup")
    bm.to_mesh(me)
    bm.free()
    cup = link(bpy.data.objects.new("Cup", me))
    sc = cup.modifiers.new("Lathe", "SCREW")
    sc.steps = 48
    sc.render_steps = 48
    sc.axis = "Z"
    bpy.context.view_layer.objects.active = cup
    sc.use_merge_vertices = True
    bpy.ops.object.modifier_apply(modifier="Lathe")
    gold = toon("Trophy", "#FFB703")
    finish(cup, gold)
    handles = []
    for sx in (-1, 1):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.32, minor_radius=0.08, location=(sx * 0.86, 0, 0.45), rotation=(math.radians(90), 0, 0))
        h = bpy.context.active_object
        finish(h, gold, outline=0.03)
        handles.append(h)
    return [cup] + handles


def make_star():
    st = prism("Star", star_points(1.05, 0.46), 0.42)
    st.rotation_euler = (0, 0, math.radians(0))
    finish(st, toon("Purple", "#8B3DFF"), bevel=0.09, smooth=False)
    return [st]


def make_ball():
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1.0)
    ball = bpy.context.active_object
    finish(ball, toon("Ball", "#D8F04A"))
    # Tennis seam: classic two-lobe curve projected onto the sphere.
    a, b = 0.75, 0.25
    c = 2 * math.sqrt(a * b)
    curve = bpy.data.curves.new("Seam", "CURVE")
    curve.dimensions = "3D"
    sp = curve.splines.new("POLY")
    pts = []
    for i in range(200):
        t = i / 200 * 2 * math.pi
        v = Vector((a * math.cos(t) + b * math.cos(3 * t), a * math.sin(t) - b * math.sin(3 * t), c * math.sin(2 * t)))
        v.normalize()
        pts.append(v * 1.005)
    sp.points.add(len(pts) - 1)
    for p, v in zip(sp.points, pts):
        p.co = (v.x, v.y, v.z, 1)
    sp.use_cyclic_u = True
    curve.bevel_depth = 0.07
    seam = link(bpy.data.objects.new("Seam", curve))
    seam.data.materials.append(toon("Seam", "#FFFFFF"))
    group = [ball, seam]
    for o in group:
        o.rotation_euler = (math.radians(70), math.radians(0), math.radians(25))
    return group


def box(name, size, loc, mat, bevel=0.06, outline=0.04):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    finish(o, mat, outline=outline, bevel=bevel, smooth=False)
    return o


def make_chest():
    wood = toon("Wood", "#B5562B")
    gold = toon("Band", "#FFC93C")
    parts = [
        box("Body", (1.7, 1.05, 0.85), (0, 0, -0.35), wood),
        box("Lid", (1.75, 1.1, 0.5), (0, 0, 0.35), toon("Lid", "#C8642F")),
    ]
    for x in (-0.55, 0.55):
        parts.append(box("BandV", (0.16, 1.14, 1.42), (x, 0, -0.05), gold, bevel=0.03, outline=0.025))
    parts.append(box("Lock", (0.34, 1.2, 0.36), (0, 0, 0.08), gold, bevel=0.04, outline=0.025))
    for o in parts:
        o.rotation_euler = (math.radians(14), 0, math.radians(-26))
    return parts


def make_lock():
    body = box("LockBody", (1.2, 0.6, 1.0), (0, 0, -0.35), toon("Steel", "#8D99AE"), bevel=0.12)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.4, minor_radius=0.13, location=(0, 0, 0.22), rotation=(math.radians(90), 0, 0))
    sh = bpy.context.active_object
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    finish(sh, toon("Shackle", "#C9D1F0"), outline=0.03)
    hole = box("Hole", (0.16, 0.66, 0.34), (0, 0, -0.38), toon("Hole", "#0B132B"), bevel=0.04, outline=0.0)
    parts = [body, sh, hole]
    for o in parts:
        o.rotation_euler = (0, 0, math.radians(-18))
    return parts


def make_shield():
    pts = [(-0.95, 0.95), (0.95, 0.95), (0.9, 0.05), (0.55, -0.6), (0.0, -1.05), (-0.55, -0.6), (-0.9, 0.05)]
    sh = prism("Shield", pts, 0.34)
    finish(sh, toon("ShieldBlue", "#3A86FF"), bevel=0.09, smooth=False)
    inner = prism("ShieldInner", [(x * 0.6, y * 0.6 + 0.04) for x, y in pts], 0.42)
    finish(inner, toon("ShieldGold", "#FFC93C"), outline=0.025, bevel=0.05, smooth=False)
    parts = [sh, inner]
    for o in parts:
        o.rotation_euler = (math.radians(8), 0, math.radians(-18))
    return parts


def make_cards():
    colors = ["#FF5A5F", "#8B3DFF", "#FFB703"]
    parts = []
    for i, c in enumerate(colors):
        card = box("Card%d" % i, (1.05, 0.08, 1.45), (0, -0.12 * i, 0), toon("Card%d" % i, c), bevel=0.08, outline=0.035)
        card.rotation_euler = (0, math.radians(-22 + 22 * i), 0)
        card.location = (-0.45 + 0.45 * i, -0.15 * i, -0.08 * abs(i - 1))
        face = box("Face%d" % i, (0.7, 0.1, 1.05), card.location, toon("Face%d" % i, "#FFFFFF"), bevel=0.05, outline=0.0)
        face.rotation_euler = card.rotation_euler
        face.location = (card.location[0], card.location[1] - 0.03, card.location[2])
        parts += [card, face]
    return parts


ICONS = {
    "chest": make_chest,
    "lock": make_lock,
    "shield": make_shield,
    "cards": make_cards,
    "coin": make_coin,
    "gem": make_gem,
    "trophy": make_trophy,
    "star": make_star,
    "ball": make_ball,
}

# 3/4 presentation angle for flat objects.
TILT = {"coin": (math.radians(10), 0, math.radians(-24)), "star": (math.radians(10), 0, math.radians(-20))}

for name, build in ICONS.items():
    objs = build()
    if name in TILT:
        for o in objs:
            o.rotation_euler = TILT[name]
    scene.render.filepath = os.path.join(OUT, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)
    print("rendered", name)
