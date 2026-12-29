"""Hard-surface kit for Pocket Putt. Run: python3 models/build.py   (needs `pip install bpy`)
Every piece is blocked out from primitives, cut with booleans, then chamfered with hardened, weighted normals.
Ambient occlusion is baked to vertex colours, so the kit needs no textures. Units match the game; Z is up here, Y in the game."""
import bpy, bmesh, math, os, re, sys
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__)); TAU = math.tau
bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene; COL = SC.collection
MATS = {}
for n, c, m, r in [('Paint', (.8, .1, .1), .0, .38), ('Steel', (.62, .65, .7), 1, .32), ('Dark', (.05, .06, .09), .6, .5), ('Gold', (1, .55, .05), .9, .3), ('White', (.92, .92, .95), .0, .35), ('Navy', (.02, .05, .16), .3, .4), ('Glow', (1, 1, 1), 0, .5)]:
    M = bpy.data.materials.new(n); M.use_nodes = True; b = next(x for x in M.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Metallic'].default_value = m; b.inputs['Roughness'].default_value = r; MATS[n] = M

def obj(bm, mat, name='part'):
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); COL.objects.link(o); me.materials.append(MATS[mat]); return o
def box(sx, sy, sz, at=(0, 0, 0), mat='Paint', rot=0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, verts=bm.verts, vec=(sx, sy, sz)); o = obj(bm, mat); return put(o, at, (0, 0, rot))
def cyl(r, h, at=(0, 0, 0), mat='Paint', n=32, r2=None, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=h); return put(obj(bm, mat), at, rot)
def poly(pts, h, at=(0, 0, 0), mat='Paint', rot=(0, 0, 0)):
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new((x, y, -h / 2)) for x, y in pts]); g = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, vec=(0, 0, h), verts=[v for v in g['geom'] if isinstance(v, bmesh.types.BMVert)]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return put(obj(bm, mat), at, rot)
def lathe(prof, mat='Paint', n=48, at=(0, 0, 0)):  # closed (r, z) profile
    bm = bmesh.new(); rings = [[bm.verts.new((r * math.cos(TAU * i / n), r * math.sin(TAU * i / n), z)) for r, z in prof] for i in range(n)]
    for i in range(n):
        a, b = rings[i], rings[(i + 1) % n]
        for j in range(len(prof)): k = (j + 1) % len(prof); bm.faces.new((a[j], b[j], b[k], a[k]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return put(obj(bm, mat), at)
def put(o, at, rot=(0, 0, 0)):
    from mathutils import Euler, Matrix
    o.data.transform(Matrix.Translation(at) @ Euler(rot).to_matrix().to_4x4()); return o
def apply(o):
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me; return o
def cut(o, *cs, mat=None):  # the cut faces take the body's material unless told otherwise
    for c in cs:
        c.data.materials[0] = MATS[mat] if mat else o.data.materials[0]
        m = o.modifiers.new('b', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.solver = 'EXACT'; m.object = c; bpy.context.view_layer.update(); apply(o); bpy.data.objects.remove(c)
    return o
def bev(o, w=.03, seg=2, ang=32):
    m = o.modifiers.new('v', 'BEVEL'); m.width = w; m.segments = seg; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(ang); m.harden_normals = True; m.use_clamp_overlap = True; m.miter_outer = 'MITER_ARC'
    for p in o.data.polygons: p.use_smooth = True
    w2 = o.modifiers.new('w', 'WEIGHTED_NORMAL'); w2.keep_sharp = True; w2.weight = 60; return apply(o)
def bolt(at, r=.045, rot=(0, 0, 0), mat='Steel'): return bev(cyl(r, .035, at, mat, 6, rot=rot), .008, 1)
def ring(n, r, f, a0=0): return [f((r * math.cos(a0 + TAU * i / n), r * math.sin(a0 + TAU * i / n)), a0 + TAU * i / n) for i in range(n)]
KIT = []
def done(name, parts):
    parts = [p for q in parts for p in (q if isinstance(q, list) else [q])]
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = o.data.name = name
    bm = bmesh.new(); bm.from_mesh(o.data); nt = sum(len(f.verts) - 2 for f in bm.faces); bm.free(); print(f'{name:22s}{nt:6d} tris'); KIT.append(o)
side = lambda a: (math.pi / 2, 0, a + math.pi / 2)  # lay a Z-axis part on a wall facing angle a

# ---- ball: two shells, a recessed equator channel and countersunk pole caps (radius 1)
prof = lambda a0, a1, r=1, n=16: [(r * math.cos(a0 + (a1 - a0) * i / n), r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]
def shell(s):
    p = prof(.115 * s, 1.27 * s); return bev(lathe([(.86, math.sin(.115) * s)] + p + [(p[-1][0], .88 * s), (0, .88 * s), (0, .1 * s)], 'Paint', 48), .018, 2, 40)
caps = [bev(lathe([(0, .86 * s), (.225, .86 * s), (.225, .955 * s), (.1, .985 * s), (0, .985 * s)], 'White', 24), .015) for s in (1, -1)]
done('ball', [shell(1), shell(-1), lathe([(.8, -.13), (.93, -.13), (.93, .13), (.8, .13)], 'White', 48), caps])

# ---- power-up crate, 0.76 cube
c = .76; h = c / 2; core = box(c - .1, c - .1, c - .1, mat='Paint'); parts = []
for ax in range(3):
    for s in (1, -1): d = [0, 0, 0]; d[ax] = s * (h - .05); z = [c * .56] * 3; z[ax] = .07; cut(core, box(*z, at=d), mat='Navy')
parts.append(bev(core, .02))
for x in (1, -1):
    for y in (1, -1):
        for z in (1, -1):
            k = box(.21, .21, .21, (x * (h - .105), y * (h - .105), z * (h - .105)), 'Paint'); cut(k, box(.21, .21, .21, (x * (h - .21), y * (h - .21), z * (h - .21)))); parts.append(bev(k, .022)); parts.append(bolt((x * (h - .1), y * (h - .1), z * h), .035, mat='Navy'))
def question():
    cu = bpy.data.curves.new('q', 'FONT'); cu.body = '?'; cu.size = .52; cu.extrude = .022; cu.bevel_depth = .006; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.offset = .012; cu.resolution_u = 3; o = bpy.data.objects.new('q', cu); COL.objects.link(o); bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); q = bpy.data.objects.new('q', me); COL.objects.link(q); me.materials.clear(); me.materials.append(MATS['Glow']); return q
for i in range(4): a = i * TAU / 4; parts.append(put(question(), (math.cos(a) * (h - .075), math.sin(a) * (h - .075), 0), side(a)))
done('crate', parts)

# ---- bumper: stepped, turned body with a lit groove
parts = [bev(lathe([(0, 0), (.55, 0), (.55, .12), (.47, .17), (.47, .27), (.55, .33), (.55, .52), (.46, .62), (.3, .62), (.3, .58), (0, .58)], 'Paint', 40), .022),
         lathe([(.4, .165), (.5, .165), (.5, .275), (.4, .275)], 'Glow', 40), bev(lathe([(0, .56), (.27, .56), (.27, .68), (.2, .76), (0, .76)], 'Gold', 32), .02)]
parts += ring(8, .38, lambda p, a: bolt((*p, .625), .035)); done('bumper', parts)

# ---- crushers and arms come in the exact sizes that the levels use
src = open(os.path.join(HERE, '../js/levels.js')).read()
for w, d in sorted({(float(a), float(b)) for a, b in re.findall(r"t: 'slide'[^}]*?w: ([\d.]+), d: ([\d.]+)", src)}):
    H = .97; body = box(w, d, H, (0, 0, H / 2 + .02)); parts = []
    for s in (1, -1):
        cut(body, box(max(.2, w - .5), .1, .44, (0, s * d / 2, .5)), box(.1, max(.2, d - .36), .44, (s * w / 2, 0, .5)))
        n = max(1, round((w - .5) / .42)); L = w - .5
        for i in range(n): parts.append(bev(poly([(-.13, -.17), (.02, -.17), (.13, .17), (-.02, .17)], .03, (-L / 2 + L * (i + .5) / n, s * (d / 2 - .045), .5), 'Dark', (math.pi / 2, 0, 0)), .006, 1))
    cut(body, box(w - .34, d - .34, .06, (0, 0, H + .02))); parts.append(bev(body, .035))
    parts.append(bev(box(w - .42, .07, .05, (0, 0, H), 'Steel'), .012)); parts += [bolt((x * (w / 2 - .085), y * (d / 2 - .085), H + .025), .042) for x in (1, -1) for y in (1, -1)]
    parts.append(bev(box(w - .12, d - .12, .05, (0, 0, .025), 'Dark'), .012)); done(f'crusher_{w:g}_{d:g}', parts)
for L in sorted({float(a) for a in re.findall(r"t: 'spin'[^}]*?len: ([\d.]+)", src)}):
    arm = box(L - .2, .34, .5, (L / 2 + .1, 0, .3)); n = max(2, round((L - .6) / .42)); parts = []
    for i in range(n):
        x = .55 + (L - .85) * (i + .5) / n; cut(arm, *[box((L - .85) / n - .12, .08, .26, (x, s * .17, .31)) for s in (1, -1)])
    parts.append(bev(arm, .035)); parts.append(bev(box(.16, .345, .52, (L - .08, 0, .3), 'Steel'), .03)); parts.append(bev(box(L - .7, .12, .05, (L / 2 + .1, 0, .56), 'Dark'), .012)); parts.append(cyl(.05, .02, (L - .08, 0, .567), 'Glow', 16)); done(f'arm_{L:g}', parts)
parts = [bev(lathe([(0, 0), (.44, 0), (.44, .1), (.36, .16), (.36, .62), (.4, .67), (.4, .78), (.3, .86), (0, .86)], 'Steel', 36), .02), bev(cyl(.17, .1, (0, 0, .88), 'Gold', 6), .02)] + ring(6, .29, lambda p, a: bolt((*p, .87), .035)); done('hub', parts)

# ---- windmill: gate tower, and a sail with a lattice of pockets
W = 1.5; legs = []
for s in (1, -1):
    leg = box(.52, 1.1, 2.35, (s * W, .75, 1.175)); cut(leg, box(.3, .1, 1.25, (s * W, .2, 1.15)), box(.1, .7, 1.25, (s * (W + .26), .75, 1.15))); legs += [bev(leg, .035), bev(box(.66, 1.24, .2, (s * W, .75, .1), 'Steel'), .03), bev(box(.2, .05, 1.1, (s * W, .245, 1.15), 'Dark'), .012)] + [bolt((s * W + x * .25, .1, .1), .04, (math.pi / 2, 0, 0)) for x in (1, -1)]
top = box(3.56, 1.12, 1.15, (0, .75, 2.5)); cut(top, box(.9, .12, .56, (-1.05, .19, 2.5)), box(.9, .12, .56, (1.05, .19, 2.5)), cyl(.44, .16, (0, .19, 2.32), n=32, rot=(math.pi / 2, 0, 0)))
win = [bev(box(.8, .04, .46, (s * 1.05, .245, 2.5), 'Glow'), .01) for s in (1, -1)] + [bev(box(.05, .07, .5, (s * 1.05, .22, 2.5), 'Steel'), .01) for s in (1, -1)]
roof = [bev(poly([(-2.02, 0), (2.02, 0), (.55, 1.05), (-.55, 1.05)], 1.42, (0, .75, 3.08), 'Navy', (math.pi / 2, 0, 0)), .05), bev(box(1.0, 1.52, .1, (0, .75, 4.15), 'Gold'), .025), bev(box(3.8, 1.3, .1, (0, .75, 3.08), 'Steel'), .025)]
roof += [bev(poly([(-1.99 + .001, .06), (-.53, 1.1), (-.61, 1.1), (-2.07, .06)], .07, (0, y, 3.08), 'Gold', (math.pi / 2, 0, 0)), .012) for y in (.05, 1.45)] + [bev(poly([(1.99, .06), (.53, 1.1), (.61, 1.1), (2.07, .06)], .07, (0, y, 3.08), 'Gold', (math.pi / 2, 0, 0)), .012) for y in (.05, 1.45)]
done('mill', [legs, bev(top, .04), win, roof, bev(cyl(.4, .1, (0, .2, 2.3), 'Steel', 32, rot=(math.pi / 2, 0, 0)), .02)])
sail = box(2.1, .28, .64, (1.15, 0, 0), 'White')
for i in range(4):
    for s in (1, -1): cut(sail, box(.36, .4, .21, (.62 + i * .43, 0, s * .16)))
done('sail', [bev(sail, .022), bev(box(2.05, .3, .09, (1.13, 0, 0), 'Gold'), .015), bev(box(.12, .31, .66, (2.14, 0, 0), 'Paint'), .02)])
done('millhub', [bev(lathe([(0, 0), (.33, 0), (.33, .16), (.2, .3), (0, .3)], 'Gold', 32), .025)] + ring(6, .25, lambda p, a: bolt((*p, .235), .03)))

# ---- portal gate: a standing ring in an armoured frame with a solid back. +Y is the front, z = 0 is the floor
ZC = .72; flat = lambda y: (math.pi / 2, 0, 0)
frame = box(1.98, .15, 1.5, (0, -.075, .75)); cut(frame, *[poly([(s * 1.0, .1), (s * .62, .1), (s * 1.0, -.3)], .4, (0, -.075, 1.45), rot=(math.pi / 2, 0, 0)) for s in (1, -1)], cyl(.8, .1, (0, 0, ZC), n=64, rot=(math.pi / 2, 0, 0)), *[box(.3, .06, .34, (s * .8, -.15, .3)) for s in (1, -1)])
rim = lathe([(.765, 0), (.93, 0), (.93, .05), (.885, .1), (.8, .1), (.765, .06)], 'Steel', 72); cut(rim, *ring(12, .85, lambda p, a: box(.09, .05, .08, (*p, .1), rot=a), TAU / 24)); rim = bev(rim, .012)
tube = lathe([(.715, .01), (.775, .01), (.775, .07), (.715, .07)], 'Glow', 72); clamps = ring(6, .86, lambda p, a: bev(box(.24, .16, .13, (*p, .07), 'Dark', rot=a), .02), TAU / 12) + ring(6, .9, lambda p, a: bolt((*p, .14), .032), TAU / 12)
for o in [rim, tube, *clamps]: put(o, (0, 0, ZC), (-math.pi / 2, 0, 0))
def clip(o):  # nothing may poke through the floor
    c = box(3, 3, 1, (0, 0, -.5)); return cut(o, c)
feet = [bev(box(.34, .3, .12, (s * .83, .0, .06), 'Dark'), .025) for s in (1, -1)]
done('gate', [bev(frame, .03), clip(rim), clip(tube), [clip(c) for c in clamps], feet])

# ---- cup sleeve and flagstick
done('cup', [bev(lathe([(.45, -.02), (.6, -.02), (.6, .012), (.57, .03), (.47, .03), (.45, .01)], 'White', 56), .008), ring(8, .53, lambda p, a: cyl(.018, .02, (*p, .026), 'Dark', 12))])
done('pole', [bev(cyl(.036, 2.9, (0, 0, 1.45), 'White', 16), .01), bev(lathe([(0, 0), (.1, 0), (.1, .05), (.06, .13), (0, .13)], 'Gold', 24), .012), bev(lathe([(0, 2.88), (.06, 2.88), (.075, 2.95), (.04, 3.03), (0, 3.03)], 'Gold', 24), .01), [bev(cyl(.05, .06, (0, 0, z), 'Gold', 20), .012) for z in (2.27, 2.83)]])

# ---- bomb: banded sphere, armoured ports, fuse valve (sits on the ground, radius .34)
R = .34; sph = lathe([(0, -R)] + [(R * math.cos(-math.pi / 2 + math.pi * i / 24), R * math.sin(-math.pi / 2 + math.pi * i / 24)) for i in range(1, 24)] + [(0, R)], 'Dark', 40); cut(sph, lathe([(.31, -.05), (.4, -.05), (.4, .05), (.31, .05)], n=40)); parts = [bev(sph, .01, 2, 40), lathe([(.28, -.045), (.322, -.045), (.322, .045), (.28, .045)], 'Glow', 40)]
parts += [bev(cyl(.1, .05, (math.cos(a) * .27, math.sin(a) * .27, .2), 'Steel', 6, rot=(0, .93, a)), .012) for a in (0, TAU / 3, TAU * 2 / 3)] + [bev(lathe([(0, .3), (.13, .3), (.13, .37), (.09, .4), (.09, .46), (0, .46)], 'Steel', 24), .012), cyl(.025, .16, (.03, 0, .52), 'Gold', 10, rot=(0, .4, 0))]
for p in parts: put(p, (0, 0, R))
done('bomb', parts)

# ---- obstacle block, one per tile: armoured frame with a sunk hatch
b = box(1.985, 1.985, 1.0, (0, 0, .5)); cut(b, box(1.4, 1.4, .1, (0, 0, 1.0)), *[box(1.35 if s[1] else .1, 1.35 if s[0] else .1, .46, (s[0] * .99, s[1] * .99, .5)) for s in ((1, 0), (-1, 0), (0, 1), (0, -1))])
hatch = box(1.24, 1.24, .1, (0, 0, .96)); cut(hatch, *[box(.9, .06, .06, (0, y, 1.0)) for y in (-.3, -.1, .1, .3)])
ps = [bev(b, .04), bev(hatch, .025)] + [bev(box(1.2 if s[1] else .05, 1.2 if s[0] else .05, .1, (s[0] * .95, s[1] * .95, .5), 'Dark'), .012) for s in ((1, 0), (-1, 0), (0, 1), (0, -1))] + [bolt((x * .85, y * .85, 1.005), .055) for x in (1, -1) for y in (1, -1)]
done('block', ps)

# ---- jump lip: goes under the top edge of a ramp that ends in mid-air; +Y is the way the ball flies
lip = box(1.96, .16, .3, (0, .08, -.17)); cut(lip, box(1.6, .08, .14, (0, .17, -.17))); ps = [bev(lip, .025)] + [bev(poly([(-.09, -.055), (.03, -.055), (.09, .055), (-.03, .055)], .03, (-.64 + i * .32, .14, -.17), 'Glow', (math.pi / 2, 0, 0)), .005, 1) for i in range(5)] + [bolt((x * .89, .165, -.17), .04, (-math.pi / 2, 0, 0)) for x in (1, -1)]
done('lip', ps)
# ---- tee plate
plate = box(1.1, .8, .03, (0, 0, .0), 'Navy'); done('tee', [bev(plate, .01), [bev(box(.09, .09, .1, (x * .48, y * .33, .03), 'Gold'), .018) for x in (1, -1) for y in (1, -1)]])

# ambient occlusion to vertex colours, one piece at a time
SC.render.engine = 'CYCLES'; SC.cycles.samples = 48; SC.cycles.device = 'CPU'
w = bpy.data.worlds.new('w'); SC.world = w; w.light_settings.distance = .5
for o in KIT: o.hide_render = True
for o in KIT:
    at = o.data.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER'); o.data.color_attributes.active_color = at; o.hide_render = False
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    if o.name != 'ball': bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    else:
        for d in at.data: d.color = (1, 1, 1, 1)
    for d in at.data: v = .35 + .65 * d.color[0]; d.color = (v, v, v, 1)
    o.hide_render = True
bpy.ops.object.select_all(action='SELECT')
out = os.path.join(HERE, 'kit.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=False, export_yup=True, export_texcoords=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False)
print('kit', os.path.getsize(out) // 1024, 'KB')
if '--preview' in sys.argv:  # contact sheet for checking the models
    for o in KIT: o.hide_render = False
    for i, o in enumerate(KIT): s = 1.7 / max(o.dimensions); o.scale = (s,) * 3; o.location = ((i % 6) * 2.4, -(i // 6) * 2.6, 0)
    b = MATS['Paint'].node_tree.nodes; g = MATS['Glow'].node_tree.nodes; e = next(x for x in g if x.type == 'BSDF_PRINCIPLED'); e.inputs['Emission Color'].default_value = (.2, .8, 1, 1); e.inputs['Emission Strength'].default_value = 2
    w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .6, .75, 1)
    L = bpy.data.lights.new('s', 'SUN'); L.energy = 3.5; L.angle = .1; l = bpy.data.objects.new('s', L); l.rotation_euler = (.7, .3, .4); COL.objects.link(l)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); COL.objects.link(cam); cam.data.type = 'ORTHO'; cam.data.ortho_scale = 15; rows = (len(KIT) - 1) // 6; cam.location = (6, -rows * 1.3 - 14, 14.6); cam.rotation_euler = (.785, 0, 0); SC.camera = cam
    SC.render.resolution_x = 1600; SC.render.resolution_y = 1500; SC.cycles.samples = 24; SC.view_settings.view_transform = 'AgX'; SC.render.filepath = '/tmp/kit.png'; bpy.ops.render.render(write_still=True)
