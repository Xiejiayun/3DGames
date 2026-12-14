"""Build the original Ringbreak flight pack in Blender 5.3 (metres, local +Y flies forward)."""
import math
from math import sin, cos, pi
from pathlib import Path
import random
import sys
from types import SimpleNamespace

import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.dont_write_bytecode = True
from ringbreak_blender import crew, airframes, scenery
SOURCE = ROOT / 'art/ringbreak'
OUTPUT = ROOT / 'games/assets/ringbreak'
for p in SOURCE, OUTPUT:
    p.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
random.seed(905)
rng = random.uniform
tau = math.tau


def material(label, metal, rough, emission=False):
    mat = bpy.data.materials.new(label)
    if not mat.use_nodes:
        mat.use_nodes = True
    tree = mat.node_tree
    surface = tree.nodes.get('Principled BSDF')
    surface.inputs['Metallic'].default_value = metal
    surface.inputs['Roughness'].default_value = rough
    vertex = tree.nodes.new('ShaderNodeVertexColor')
    vertex.layer_name = "Livery"
    vertex.location = (-510, 80)
    tree.links.new(vertex.outputs['Color'], surface.inputs['Base Color'])
    if emission:
        surface.inputs['Emission Color'].default_value = (1, 1, 1, 1)
        surface.inputs['Emission Strength'].default_value = .15
    return mat


paint = material('Enamel', .13, .48)
alloy = material('Titanium', .81, .37)
glass = material('Canopy', .45, .13)
windshield = material('Quartz', .12, .11)
visor = material('Visor', .9, .13)
fabric = material('Fabric', .01, .86)
rubber = material('Rubber', .02, .72)
lamp = material('Luminous', .05, .3, True)
stone = material('Strata', .04, .83)
surfaces = SimpleNamespace(paint=paint, metal=alloy, glass=glass, visor=visor, light=lamp,
                           fabric=fabric, rubber=rubber, windshield=windshield, rock=stone)
# sRGB paint chips
ivory, white, cool, steel, edge = 'bcbeb7', 'e8e7de', '999fa4', '77808c', '3a414c'
coal, black, engine, accent, yellow = '2e343b', '14171c', '4d535e', 'c65025', 'd99b39'
rust, aqua, ice, signal, jet = 'b53919', '15dcff', '9dffff', 'ff273f', '1384ff'
blue, red, hot, cherry, copper = '196aba', 'c82840', 'ffedd6', '69182b', 'ba7145'


class Mesh:
    """Batch individual panels into one mesh per pivot, with a small shared palette."""
    def __init__(self, name):
        self.name = name
        self.points, self.faces, self.mats, self.colors = [], [], [], []
        self.slots, self.smooth = [], []
        self.transform = Matrix.Identity(4)

    def part(self, verts, faces, color, mat=paint, smooth=False):
        if mat not in self.slots:
            self.slots.append(mat)
        k = len(self.points)
        self.points.extend(self.transform @ Vector(p) for p in verts)
        self.faces.extend(tuple(k+i for i in f) for f in faces)
        self.mats.extend([self.slots.index(mat)]*len(faces))
        self.smooth.extend([smooth]*len(faces))
        self.colors.extend([color]*len(verts))

    def rings(self, rings, color, mat=paint, closed=False, smooth=False):
        n, l = len(rings[0]), len(rings)
        faces = []
        if not closed:
            faces.extend([list(reversed(range(n))), list(range(n*(l-1), n*l))])
        for j in range(l if closed else l-1):
            a, b = n*j, n*((j+1) % l)
            for i in range(n):
                k = (i+1) % n
                faces.append((a+i, a+k, b+k, b+i))
        self.part([v for ring in rings for v in ring], faces, color, mat, smooth)

    def loft(self, sections, color, mat=paint, n=18):
        """Sections are (cx, cy, height, x radius, y radius), ordered vertically."""
        rings = [[(x+a*cos(i*tau/n), y+b*sin(i*tau/n), z) for i in range(n)]
                 for x, y, z, a, b in sections]
        self.rings(rings, color, mat, smooth=True)

    def oval(self, origin, radii, color, mat=paint, n=16, bands=9):
        x, y, z = origin
        a, b, h = radii
        angles = [-pi*.497 + pi*.994*i/bands for i in range(bands+1)]
        self.loft([(x, y, z+h*sin(t), a*cos(t), b*cos(t)) for t in angles], color, mat, n)

    def panel(self, verts, z, thick, color, mat=paint, bevel=0):
        x = sum(p[0] for p in verts)/len(verts)
        y = sum(p[1] for p in verts)/len(verts)
        def ring(h, k=1):
            return [(x+(a-x)*k, y+(b-y)*k, h) for a, b in verts]
        layers = [ring(z-thick*.5), ring(z+thick*.5)]
        if bevel:
            layers = [ring(z-thick*.5, 1-bevel), ring(z-thick*.28),
                      ring(z+thick*.28), ring(z+thick*.5, 1-bevel)]
        self.rings(layers, color, mat)

    def box(self, xyz, whd, color, mat=paint, chamfer=0):
        x, y, z = xyz
        a, b, h = whd[0]*.5, whd[1]*.5, whd[2]
        verts = [(-a, -b), (a, -b), (a, b), (-a, b)]
        if chamfer:
            p = min(a*.94, b*.94, chamfer)
            verts = [(-a+p, -b), (a-p, -b), (a, -b+p), (a, b-p), (a-p, b), (-a+p, b), (-a, b-p), (-a, -b+p)]
        self.panel([(x+u, y+v) for u, v in verts], z, h, color, mat, .05 if chamfer else 0)

    def hull(self, profiles, color, mat=paint, cx=0, inset=.57):
        # stations are y, half-beam, keel and roof elevations
        rings = []
        for y, a, low, high in profiles:
            b, h = a*inset, (high-low)*.28
            rings.append([(cx+x, y, z) for x, z in [(-b, low), (b, low), (a, low+h),
                (a, high-h), (b, high), (-b, high), (-a, high-h), (-a, low+h)]])
        self.rings(rings, color, mat)

    def lathe(self, xyz, profile, color, mat=alloy, n=18, axis='y', loop=False, offset=0, smooth=False):
        x, y, z = xyz
        def point(a, r, t):
            b, d = r*cos(t), r*sin(t)
            if axis == 'y':
                return x+b, y+a, z+d
            if axis == 'x':
                return x+a, y+b, z+d
            return x+b, y+d, z+a
        self.rings([[point(a, r, tau*i/n+offset) for i in range(n)] for a, r in profile], color, mat, loop, smooth)

    def disc(self, xyz, r, length, color, mat=alloy, n=16, axis='y'):
        self.lathe(xyz, [(-length*.5, r), (length*.5, r)], color, mat, n, axis)

    def tube(self, a, b, r, color, mat=alloy, n=7):
        gap = Vector(b) - Vector(a)
        base = self.transform
        self.transform = base @ Matrix.Translation(a) @ gap.to_track_quat('Y', 'Z').to_matrix().to_4x4()
        self.lathe((0, 0, 0), [(0, r), (gap.length, r)], color, mat, n)
        self.transform = base

    def build(self, where=(0, 0, 0), parent=None):
        obj_mesh = bpy.data.meshes.new(self.name)
        obj_mesh.from_pydata(self.points, [], self.faces)
        for s in self.slots:
            obj_mesh.materials.append(s)
        obj_mesh.polygons.foreach_set('material_index', self.mats)
        obj_mesh.polygons.foreach_set('use_smooth', self.smooth)
        bm = bmesh.new()
        bm.from_mesh(obj_mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(obj_mesh)
        bm.free()
        obj_mesh.update()
        rgba = obj_mesh.color_attributes.new(name="Livery", type='BYTE_COLOR', domain='POINT')
        lut = {v: tuple(i/255 for i in bytes.fromhex(v))+(1.,) for v in set(self.colors)}
        # Bake a short-range ambient shadow into the vertex colours. The same
        # shading survives instancing, even without browser shadow maps.
        radius = {'Kestrel': .84, 'Amber': .27, 'Deck': 4.7, 'Spire': 2.9,
                  'Pilot': .14, 'FlightHelmet': .055, 'FlightBoots': .11, 'ServiceRig': .26,
                  'Ark': .58, 'Fang': .42, 'Anvil': .54, 'Survey': .43, 'Haven': 3.6,
                  'Skygate': .75, 'Beacon': 2.6, 'Relay': 2.2, 'Plinth': 2.8, 'Resonator': .37,
                  'Undertow': 4.9, 'Mesa': 5, 'Islet': 3.2}.get(self.name, 0)
        if radius:
            tree = BVHTree.FromPolygons(self.points, [p.vertices[:] for p in obj_mesh.polygons
                                                      if self.slots[p.material_index] != windshield])
            directions = [Vector((cos(i*2.4), sin(i*2.4), .61+i%3*.45)).normalized() for i in range(11)]
            omit = {v for f in obj_mesh.polygons if self.slots[f.material_index] in (lamp, glass, windshield, visor)
                    for v in f.vertices}
        for i, col in enumerate(self.colors):
            shade = lut[col]
            if radius and i not in omit:
                v = obj_mesh.vertices[i]
                origin = v.co + .006*radius*v.normal
                facing = v.normal.to_track_quat('Z', 'Y')
                cover = 0
                for d in directions:
                    length = tree.ray_cast(origin, facing @ d, radius)[3]
                    if length is not None:
                        cover += 1-length/radius
                shade = tuple(channel*(1-cover*.043) for channel in shade[:3])+(1.,)
            rgba.data[i].color_srgb = shade
        obj = bpy.data.objects.new(self.name, obj_mesh)
        current.objects.link(obj)
        obj.parent = parent
        obj.location = where
        return obj


def batch(name):
    global current
    current = bpy.data.collections.new(name)
    scene.collection.children.link(current)


def export(filename, spot):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in current.all_objects:
        ob.select_set(True)
    # The design table in the .blend is spread out after export. Each GLB part has a clean origin.
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / f'{filename}.glb'), export_format='GLB',
        use_selection=True, export_yup=True, export_vertex_color='ACTIVE',
        export_meshopt_compression_enable=True, export_meshopt_extension='EXT_meshopt_compression',
        export_animations=False, export_cameras=False, export_lights=False, export_texcoords=False)
    for obj in current.objects:
        if not obj.parent:
            obj.location += Vector(spot)


def place(x=0, y=0, z=0, turn=0, tilt=0, bank=0):
    return (Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, 'Z')
            @ Matrix.Rotation(tilt, 4, 'X') @ Matrix.Rotation(bank, 4, 'Y'))


def stencil(m, cx, cy, z, scale, col):
    """A custom slotted 07 marking."""
    for x, y, w, h in [(-.39, 0, .105, .61), (-.079, 0, .105, .61),
                       (-.235, .31, .34, .105), (-.235, -.31, .34, .105),
                       (.239, .31, .395, .105), (.071, .208, .098, .107)]:
        skew = lambda b: b*.14
        m.panel([(cx+scale*(a+skew(b)), cy+scale*b) for a, b in
                [(x-w/2, y-h/2), (x+w/2, y-h/2), (x+w/2, y+h/2), (x-w/2, y+h/2)]],
                z, .007, col)
    m.panel([(cx+a*scale, cy+b*scale) for a, b in
             [(.037, -.365), (.171, -.365), (.48, .32), (.366, .32)]], z, .008, col)



batch('01  |  Kestrel · 07')

def kestrel_wing(m, sign):
    s = sign
    def p(coords, z, h, shade, mat=paint, bevel=0):
        m.panel([(s*x, y) for x, y in coords], z, h, shade, mat, bevel)
    # Laminated, swept cranked wings. Laminar slot behind each leading edge.
    outline = [(.66, 2.38), (1.24, 2.08), (5.85, -1.02), (6.72, -1.42),
               (6.72, -2.57), (4.02, -2.34), (3.74, -2.11), (2.20, -2.21), (.84, -1.36)]
    p(outline, -.007, .31, edge, alloy, .045)
    p([(1.65, 1.74), (5.78, -1.04), (6.67, -1.45), (6.64, -2.36),
       (4.02, -2.14), (3.85, -1.95), (1.92, -1.91)], .144, .095, cool, paint, .023)
    p([(1.85, 1.53), (5.79, -1.08), (6.53, -1.44), (6.54, -2.32),
       (4.09, -2.12), (3.87, -1.91), (1.94, -1.88)], .199, .042, ivory)
    p([(1.78, 1.65), (6.05, -1.16), (5.68, -1.39), (1.78, 1.23)], .224, .02, engine)
    p([(1.89, 1.56), (5.96, -1.14), (5.77, -1.31), (1.78, 1.31)], .235, .014, white)
    p([(2.05, .91), (2.53, .59), (2.98, -.64), (2.65, -1.7), (1.94, -1.76)], .235, .05, engine)
    p([(2.07, .8), (2.48, .49), (2.9, -.63), (2.59, -1.61), (2.09, -1.57)], .268, .05, ivory)
    p([(2.11, .83), (2.44, .55), (2.57, .12), (2.11, -.48)], .299, .02, accent)
    # Asymmetric stripe breaks and sunburst wing identifiers
    p([(3.95, -.135), (4.72, -.65), (5.22, -2.205), (4.26, -2.126)], .23, .023, accent)
    p([(3.72, .003), (3.84, -.076), (4.17, -2.113), (4.05, -2.102)], .23, .023, coal)
    p([(4.02, -.46), (4.59, -.82), (4.76, -1.28), (4.04, -.74)], .246, .014, white)
    p([(4.06, -.91), (4.84, -1.52), (4.93, -1.79), (4.1, -1.146)], .246, .014, white)
    p([(5.63, -1.25), (6.55, -1.48), (6.55, -2.319), (5.94, -2.279)], .231, .022, coal)
    p([(5.92, -1.28), (6.5, -1.49), (6.5, -2.309), (6.18, -2.29)], .25, .022, accent)
    p([(2.23, -1.83), (3.7, -1.9), (3.99, -2.31), (2.39, -2.55)], .052, .29, black, alloy, .084)
    for j in range(5):
        u = 2.45+j*.27
        p([(u, -1.94), (u+.23, -1.96), (u+.3, -2.27), (u+.053, -2.33)],
          .2, .076, [engine, cool, ivory, steel, engine][j], alloy)
    p([(4.28, -2.17), (6.32, -2.34), (6.26, -2.73), (4.46, -2.49)], .045, .169, steel, alloy)
    for u in [5.15, 5.89]:
        p([(u, -2.21), (u+.065, -2.214), (u+.135, -2.618), (u+.064, -2.61)], .135, .02, coal)
    # Tip sensor with a tiny running light
    m.hull([(-2.92, .1, -.11, .24), (-2.33, .17, -.2, .37),
            (-1.64, .15, -.12, .29), (-.51, .055, .04, .12)], accent, cx=s*6.598)
    m.disc((s*6.589, -2.921, .066), .083, .04, aqua if s == 1 else signal, lamp, 9)
    m.hull([(-1.85, .12, .18, .28), (-.46, .185, .12, .45),
            (.01, .155, .109, .393), (.53, .054, .227, .32)], edge, alloy, s*3.16)
    m.hull([(-1.93, .14, .18, .25), (-.64, .167, .24, .473),
            (-.08, .097, .28, .414)], cool, cx=s*3.16)
    m.disc((s*3.16, .555, .28), .049, .058, aqua, lamp)
    for j in range(6):
        m.box((s*3.568, -.51-j*.102, .235), (.32-j*.02, .052, .042), coal)
    # Outward-canted rudder blades, hardpoints and stencil
    m.transform = place(1.95*s, -1.53, .32, bank=s*.47)
    m.transform @= Matrix.Rotation(-pi/2, 4, 'Y')
    fin = [(0, -1.35), (1.54, -2.12), (1.875, -2.06), (1.9, -1.52), (1.48, -.92), (.26, 1.12), (0, 1.15)]
    m.panel(fin, 0, .174, ivory, paint, .085)
    for l in [-1, 1]:
        m.panel([(1.48, -2.075), (1.84, -2.012), (1.84, -1.51), (1.48, -.953)], l*.09, .019, accent)
        m.panel([(.41, -1.50), (1.43, -2.018), (1.39, -1.659), (.41, -.92)], l*.096, .02, engine)
        m.panel([(.427, .57), (1.33, -.84), (1.33, -1.04), (.427, .205)], l*.094, .018, accent)
        m.disc((1.29, -1.448, l*.11), .078, .04, yellow, lamp, 8, 'z')
    m.transform = Matrix.Identity(4)
    if s > 0:
        stencil(m, 5.408, -1.7, .235, .69, coal)
    for j in range(8):
        m.box((s*(3.78+j*.29), -.15-.194*j, .255), (.036, .037, .022), edge)
    m.box((s*3.96, -1.88, .26), (.16, .172, .014), yellow)


def turbine(m, x):
    # Deep, open nozzle; eighteen independently modelled petal vanes.
    pivot = (x, 0, .035)
    m.lathe(pivot, [(-3.52, .66), (-3.2, .76), (-2.73, .69), (-2.6, .79),
                    (-1.25, .795), (.33, .687), (1.26, .567), (1.59, .417)], engine, n=24)
    m.lathe(pivot, [(-2.48, .83), (-2.16, .877), (-1.34, .884), (-.97, .859)],
            ivory, paint, 20)
    m.lathe(pivot, [(-.94, .86), (-.71, .83), (-.24, .812), (.48, .79), (1.23, .65), (1.54, .5)],
            ivory, paint, 20)
    for a, b, r, color, mat in [(-2.83, -2.55, .804, coal, alloy), (-2.54, -2.475, .858, steel, alloy),
                               (-2.2, -1.99, .89, accent, paint), (-1.919, -1.86, .896, coal, alloy),
                               (-1.51, -1.48, .893, steel, alloy), (-1.015, -.924, .88, black, alloy),
                               (-.9, -.76, .883, accent, paint), (1.12, 1.23, .694, edge, alloy),
                               (1.42, 1.61, .535, black, alloy)]:
        m.lathe(pivot, [(a, r*.964), (a+.012, r), (b-.009, r), (b, r*.97)], color, mat, 20)
    m.lathe(pivot, [(-3.53, .71), (-3.47, .717), (-3.465, .55), (-3.53, .574)],
            steel, alloy, 24, loop=True)
    for j in range(18):
        angle = (j+.5)*tau/18
        m.transform = place(x, 0, .035, bank=angle)
        m.box((0, -3.17, .714), (.213, .612, .109), edge if j % 3 else steel, alloy, .034)
        m.box((0, -2.785, .814), (.153, .41, .094), engine, alloy, .031)
        m.box((0, -3.255, .777), (.075, .29, .018), black, alloy)
        if j % 2 == 0:
            m.box((0, -2.63, .873), (.078, .156, .022), yellow if j % 4 else ice, lamp)
    m.transform = Matrix.Identity(4)
    for yy, r, color, mat in [(-3.532, .605, black, alloy), (-3.543, .563, jet, lamp),
                              (-3.553, .522, ice, lamp), (-3.564, .458, jet, lamp),
                              (-3.574, .371, aqua, lamp), (-3.585, .29, ice, lamp),
                              (-3.59, .208, white, lamp)]:
        m.disc((x, yy, .035), r, .016, color, mat, 24)
    for sign in [-1, 1]:
        m.tube((x+.46*sign, .58, .604), (x+.51*sign, -2.36, .69), .052, steel)
        m.tube((x+.632*sign, .1, .46), (x+.687*sign, -2.36, .49), .045, copper)
    m.hull([(-1.8, .31, .756, .92), (-1.3, .33, .769, .99),
            (.05, .315, .66, .92), (.87, .192, .56, .76), (1.61, .14, .36, .51)], coal, alloy, x)
    m.hull([(-.99, .246, .823, .996), (.11, .24, .711, .95),
            (.85, .162, .621, .819), (1.4, .111, .492, .618)], accent, paint, x)
    for j in range(6):
        m.box((x, -1.707+.118*j, .951+.013*j), (.46, .061, .09), engine, alloy)
    m.box((x, -2.25, .889), (.38, .15, .052), black, alloy)
    for q in [-1, 0, 1]:
        m.box((x+q*.097, -2.25, .921), (.045, .11, .019), ice, lamp)


def kestrel():
    m = Mesh('Kestrel')
    m.hull([(-3.08, .48, -.32, .323), (-2.74, .96, -.42, .555), (-1.5, 1.128, -.581, .679),
            (.98, 1.118, -.673, .665), (2.31, 1.002, -.486, .561), (5.68, .292, -.27, .245),
            (6.794, .069, -.168, .079)], coal, alloy)
    m.hull([(-2.875, .609, -.027, .409), (-1.94, .95, -.065, .708),
            (-.66, 1.033, -.1, .849), (1.44, 1.009, -.12, .761), (2.796, .76, -.14, .552),
            (5.776, .26, -.141, .289), (6.571, .103, -.086, .117)], ivory)
    for s in [-1, 1]:
        kestrel_wing(m, s)
        turbine(m, 1.538*s)
        m.hull([(.465, .39, -.29, .56), (1.305, .456, -.294, .621), (2.18, .307, -.193, .528),
                (3.561, .117, -.105, .294)], cool, cx=s*.953)
        m.hull([(1.373, .317, .354, .641), (2.142, .308, .334, .579),
                (2.937, .191, .21, .459)], accent, cx=s*.946)
        m.tube((s*1.273, 1.344, .356), (s*1.043, 3.76, .106), .047, steel)
        for j in range(3):
            m.box((s*.989, 1.552+j*.175, .643-.018*j), (.358, .083, .042), edge)
        # Spine struts and heat rejection tiles
        m.tube((s*.588, -2.977, .295), (s*.629, -.659, .723), .1, edge)
        m.tube((s*.451, -2.79, .377), (s*.523, -1.451, .675), .047, copper)
        m.disc((s*.358, -3.021, -.025), .166, .25, black)
        m.disc((s*.358, -3.16, -.025), .127, .031, aqua, lamp)
    for row in [2.8, 3.316, 4.46, 5.17]:
        w = .77-(row-2.8)*.166
        z = .582-(row-2.8)*.091
        m.hull([(row, w, -.011, z), (row+.059, w-.024, -.019, z-.009)], edge, alloy)
    m.hull([(2.404, .404, .465, .646), (2.99, .333, .429, .593),
            (4.633, .229, .321, .427), (5.821, .108, .149, .318), (6.64, .064, -.001, .145)], accent)
    m.hull([(4.816, .441, -.21, .391), (5.021, .397, -.216, .376)], accent)
    m.hull([(5.688, .311, -.301, .328), (6.09, .21, -.252, .266),
            (6.805, .081, -.18, .096)], engine, alloy)
    airframes.cabin(m, surfaces)
    airframes.detail(m, place, surfaces)
    m.box((0, -2.571, .548), (.825, .731, .117), coal, alloy, .112)
    for i in range(5):
        m.box((0, -2.847+i*.13, .618), (.61, .064, .046), steel, alloy)
    for r, h, shade in [(.673, .764, engine), (.568, .85, black), (.492, .951, yellow), (.48, 1.017, coal)]:
        m.disc((0, -1.647, h), r, .139, shade, alloy, 16, 'z')
    body = m.build()
    airframes.elevons(Mesh, body, surfaces)


kestrel()
export('kestrel', (0, 0, 0))


batch('02  |  Squadron')

def squadron():
    # Wingmen share the silhouette and blue drives, at a fraction of the geometry.
    m = Mesh('Wing')
    m.hull([(-2.81, .73, -.38, .49), (-.74, 1.31, -.54, .855),
            (1.23, 1.26, -.51, .696), (5.821, .115, -.249, .132)], ivory)
    m.hull([(-.96, .647, .61, 1.07), (.21, .823, .52, 1.389), (2.55, .5, .386, .71)], coal)
    m.hull([(2.19, .43, .419, .681), (5.47, .138, .028, .3)], accent)
    for s in [-1, 1]:
        m.panel([(x*s, y) for x, y in [(1, 2), (6.6, -1.06), (6.6, -2.51), (1.6, -2.11)]],
                0, .349, ivory, bevel=.08)
        m.panel([(x*s, y) for x, y in [(4, .33), (5.05, -.26), (5.86, -2.41), (4.76, -2.325)]], 0, .37, accent)
        m.panel([(x*s, y) for x, y in [(2.16, .904), (3.26, .302), (3.481, -2.37), (2.16, -2.41)]],
                0, .485, steel)
        m.lathe((s*1.524, 0, .036), [(-3.58, .655), (-2.23, .823), (1.47, .521)], edge, paint, 8)
        m.lathe((s*1.524, 0, .036), [(-2.21, .893), (.84, .642)], cool, paint, 8)
        m.disc((s*1.524, -3.595, .036), .531, .076, aqua, lamp, 8)
        m.transform = place(1.95*s, -1.44, .32, bank=s*.47) @ Matrix.Rotation(-pi/2, 4, 'Y')
        m.panel([(0, -1.49), (1.91, -2.06), (1.85, -1.295), (0, 1.23)], 0, .18, accent)
        m.transform = Matrix.Identity(4)
    m.build()
    # Compact, hooked crimson raiders. Nose and visible engines are colour-coded on both sides.
    m = Mesh('Fang')
    m.hull([(-2.1, .66, -.43, .26), (-.21, 1.45, -.73, .66),
            (1.76, .756, -.47, .216), (2.911, .149, -.51, -.284)], edge)
    m.hull([(-.563, .736, .363, .819), (.346, .681, .154, 1.082),
            (1.884, .266, -.08, .255)], cherry)
    m.hull([(.409, .618, .332, 1.121), (1.694, .325, .1, .473)], signal, lamp)
    m.box((0, 2.584, -.328), (.317, .595, .302), red)
    for s in [-1, 1]:
        m.transform = place(.878*s, -.08, .057, bank=-.259*s)
        m.panel([(s*x, y) for x, y in [(0, .597), (1.36, .99), (3.44, 2.86), (3.21, .641),
                (2.07, -1.033), (.751, -2.23), (.162, -1.788)]], 0, .61, edge, bevel=.17)
        m.panel([(s*x, y) for x, y in [(.147, .664), (1.17, 1.08), (3.44, 2.86), (2.78, 1.194),
                 (.599, -.461)]], 0, .637, red)
        m.panel([(s*x, y) for x, y in [(.708, -.651), (2.67, 1.031), (2.12, -.628), (1.699, -1.064)]],
                .307, .032, steel)
        m.tube((s*.165, .713, .073), (s*1.355, 1.113, .13), .1, signal, lamp, 5)
        m.hull([(-2.666, .227, -.668, -.209), (-.251, .354, -.608, .569),
                (.719, .159, .086, .851)], coal, cx=s*.626)
        m.disc((s*.626, -2.664, -.436), .194, .184, signal, lamp, 8)
        m.transform = Matrix.Identity(4)
    m.disc((0, -2.124, -.064), .419, .26, signal, lamp, 10)
    airframes.scout(m, place, surfaces, False)
    m.build()
    # Armored escort, differentiated from the scouts by the wide, flat carrier pods.
    m = Mesh('Anvil')
    m.hull([(-3, 1.573, -.6, .56), (-.47, 2.256, -1.331, 1.087),
            (2.314, 1.857, -.926, .86), (3.98, .918, -.351, .392)], edge)
    m.hull([(-1.938, 1.167, .795, 1.637), (1.531, 1.216, .617, 1.491),
            (2.79, .914, .173, .716)], cherry)
    m.hull([(1.698, .94, .612, 1.421), (2.98, .774, .266, .683)], signal, lamp)
    for s in [-1, 1]:
        m.transform = place(0, 0, 0, bank=.196*s)
        m.panel([(x*s, y) for x, y in [(1, 2.362), (4.489, .76), (5.92, -3.82), (1.27, -2.09)]],
                0, .939, steel, bevel=.093)
        m.hull([(-3.59, .516, -.511, .711), (-2.051, 1.12, -1.16, 1.114),
                (2.061, 1.063, -.751, .972), (3.43, .829, -.631, .851)], coal, cx=3.225*s)
        m.hull([(-2.749, .81, .33, .998), (1.71, 1.065, .435, 1.144),
                (3.58, .851, .268, 1.059)], red, cx=3.225*s)
        for j in range(3):
            m.box((3.226*s, 3.451, .344-.334*j), (1.24, .209, .119), signal, lamp)
        m.disc((3.228*s, -3.627, .118), .47, .24, signal, lamp, 8)
        m.transform = Matrix.Identity(4)
    airframes.scout(m, place, surfaces, True)
    m.build()
    # Civilian evacuation barge with turquoise medical crosses
    m = Mesh('Ark')
    m.hull([(-6.83, 1.528, -.766, .431), (-5.424, 2.023, -1.338, 1.243),
            (4.8, 2.177, -1.164, 1.776), (7.42, 1.261, -.404, .836)], cool)
    m.hull([(2.096, 1.129, .385, 2.27), (4.073, 1.4, .475, 2.137),
            (6.121, 1.15, .441, 1.43)], white)
    m.panel([(-5.704, -4.215), (-4.269, 1.226), (0, 4.239), (4.269, 1.226), (5.704, -4.215)],
            -.07, .932, steel, bevel=.049)
    for s in [-1, 1]:
        for n in range(4):
            col = ivory if n % 3 else '0ea6ae'
            m.box((s*2.093, -4.353+2.063*n, .269), (1.711, 1.978, 2.39), col, paint, .218)
            for i in range(4):
                m.box((s*2.007, -4.883+2.063*n+.266*i, 1.489), (.884, .105, .059), aqua, lamp)
        m.lathe((s*4.043, 0, .064), [(-5.852, .632), (-3.609, .911), (1.013, .782),
                  (2.312, .432)], coal, paint, 9)
        m.disc((s*4.043, -5.932, .067), .593, .378, aqua, lamp, 9)
        m.disc((s*.811, -6.827, -.078), .611, .383, engine, paint, 11)
        m.disc((s*.811, -7.028, -.078), .482, .201, ice, lamp, 11)
    m.box((0, -.754, 1.501), (2.096, 4.263, .583), ivory, paint, .451)
    for a, b in [(1.71, .611), (.62, 1.718)]:
        m.box((0, -.754, 1.813), (a, b, .069), '07afa6')
    airframes.transport(m, surfaces)
    m.build()


squadron()
export('squadron', (0, 20, 0))
for i, ob in enumerate(current.objects):
    ob.location.x = -25+16*i


batch('03  |  The Undertow')

def flagship():
    m = Mesh('Undertow')
    panels = ['414961', '272f48', '555b6b', '3a4154', '212a43', '515365']
    m.hull([(-45, 12, -5.8, 4.7), (-28, 16, -6.4, 10.5), (-8, 15, -8.8, 10.1),
            (8, 11, -7.6, 8.8), (16, 8.8, -7.2, 7.6)], edge)
    # Spinal hangar with longitudinal armoured ribs and inset city blocks
    m.hull([(-41, 6.4, 3, 12), (-31, 7.4, 3, 14), (-9, 6, 6, 11.7), (7, 4, 6, 9.3)], coal)
    for j in range(6):
        m.hull([(-27+j*4.71, 14.95-j*.26, 4, 12.63-j*.61),
                (-24.76+j*4.71, 15.21-j*.28, 4, 12.09-j*.61)], panels[j], inset=.65)
    for _ in range(85):
        x, y = rng(-10, 10), rng(-39, -4)
        h = rng(1.2, 6.5)*(1-abs(x)/19)
        m.box((x, y, 9.11+h*.51), (rng(.62, 2.8), rng(1.3, 6.4), h), random.choice(panels))
    m.hull([(-35, 5, 10.5, 25.7), (-28, 4.6, 11, 22.1), (-14, 3, 7.5, 13)], edge)
    m.hull([(-37, 4.12, 18, 24.6), (-29, 3.1, 20, 23.1), (-22, 1.6, 15.4, 18.1)], red)
    m.box((0, -31, 21.9), (14.6, 9.1, 3.7), engine, paint, 2.7)
    m.box((0, -26.33, 21.96), (11.27, .225, .625), signal, lamp)
    for j in range(12):
        x, y, h = rng(-4, 4), rng(-35, -29), rng(1, 7)
        m.box((x, y, 23+h/2), (.21, .21, h), steel)
        m.box((x, y, 23.021+h), (.19, .201, .242), signal, lamp)
    for s in [-1, 1]:
        m.hull([(-34, 10, -4, 1.6), (-25, 14, -5.4, 4.3), (-12, 16.9, -4.4, 3.7),
                (3, 13, -3.5, 3.2), (10, 2.9, -3, 2.5)], black, cx=17*s)
        m.hull([(-42, 7.6, -5, 5), (-18, 9.1, -6.2, 6.7), (13.2, 7.2, -6.3, 5.4),
                (18.8, 5.9, -5.7, 4.9)], coal, cx=17*s)
        # Side deflectors with a crimson service trench
        for i in range(2):
            m.hull([(-36, 2.8, -3.1+i*3.9, -.4+i*3.9), (-18, 5, -4+i*4.5, -.6+i*4.5),
                    (1, 4.6, -4+i*4.5, -.63+i*4.5), (9, 2.1, -3.4+i*4.2, -.5+i*4.2)],
                   panels[2+i], cx=30*s)
        m.hull([(-32, 2.86, -.49, .381), (-17, 4.73, -.41, .53),
                (8.91, 1.84, -.45, .466)], red, cx=30*s)
        m.box((s*30, 9, .021), (2.78, .39, .19), signal, lamp)
        for j in range(9):
            x, y = 17*s, -38+j*6.24
            w = 9.3-abs(3-j)*.31
            h = 7.61-abs(3-j)*.22
            m.hull([(y, w, -h, h), (y+4.76, w-.253, -h+.12, h-.14)],
                   random.choice(panels), cx=x)
            m.box((x, y, h+.21), (7.91, 3.78, 1.52), random.choice(panels), paint, .42)
            m.box((s*(17+w), y+1.92, .038), (.44, 5.4, .66), signal if j % 3 == 1 else black,
                  lamp if j % 3 == 1 else paint)
            m.box((s*22.73, y+1.91, h-.91), (.85, 4.7, .71), red)
            m.box((s*26.34, y-2.13, -4.9), (1.3, 3.1, 4.9), engine)
            for k in range(4):
                m.box((s*(15+k), y+1.8, h+1.058), (.46, 2.4, .225), black)
        m.box((s*11.42, -6.2, 7.362), (1.15, 43, 1.3), black)
        # Front relay sockets (the active capacitors are separate runtime actors)
        for y, radius, shade in [(18.6, 5.39, edge), (19.25, 4.721, steel), (19.91, 4.171, coal),
                                 (20.17, 3.125, red), (20.42, 2.91, black)]:
            m.disc((s*17, y, 0), radius, .671, shade, paint, 12)
        for j in range(10):
            m.box((s*rng(14, 20), rng(11.3, 14.41), -rng(5, 7)), (.27, rng(1.22, 6), .52), steel)
        for i in range(14):
            m.box((s*(8.35+1.48*i), 8.36-i*.69, 2.77), (.21, 1.14, 1.722), hot, lamp)
        m.disc((s*17, -42.7, .01), 4.513, 2.68, steel, paint, 12)
        m.disc((s*17, -44.1, .01), 3.797, 1.4, signal, lamp, 12)
    for rad, length, shade, off in [(7.792, 2, engine, 15.8), (7.235, 2.2, coal, 16.91),
                                    (6.773, 1.6, red, 18.36), (6.397, 1.85, black, 19.13)]:
        m.disc((0, off, 0), rad, length, shade, paint, 24)
    for i in range(20):
        m.transform = place(0, 0, 0, bank=i*tau/20)
        m.box((0, 18.5, 6.976), (1.715, 3.29, 1.556), edge if i % 2 else steel, paint, .371)
        m.box((0, 20.231, 6.934), (.91, .15, .155), signal if i % 2 else hot, lamp)
        m.box((0, 20.21, 5.261), (1.33, .57, 1.571), cherry)
        m.box((0, 20.55, 5.399), (.158, .164, 1.093), signal, lamp)
    m.transform = Matrix.Identity(4)
    m.disc((0, 20.16, 0), 4.436, .22, cherry, paint, 24)
    # Armoured shutters and staggered windows around the three frontal apertures.
    for r, y, col in [(4.26, 20.42, edge), (3.89, 20.49, black), (3.04, 20.55, cherry),
                      (2.73, 20.62, black), (1.62, 20.69, coal), (.97, 20.76, red)]:
        m.disc((0, y, 0), r, .124, col, paint, 16)
    for j in range(12):
        m.transform = place(0, 0, 0, bank=j*tau/12)
        m.box((0, 20.59, 3.46), (.137, .139, .734), signal, lamp)
        m.box((0, 20.76, 2.04), (.52, .137, .819), engine)
    m.transform = Matrix.Identity(4)
    for s in [-1, 1]:
        for j in range(10):
            m.box((s*(12.4+j), 18.96, 3.34), (.57, .41, .111), hot, lamp)
            m.box((s*(9.66+j*.326), 18.69, -2.98), (.161, .49, .156), aqua, lamp)
        for j in range(13):
            m.box((s*(2.89+j*.66), -14.79, 12.51), (.369, .461, .149), hot, lamp)
            m.box((s*(1.3+j*.61), 10.9, 6.98), (.18, .69, .151), hot, lamp)
        for j in range(10):
            m.box((s*24.19, -24.11+j*4.09, 5.19), (1.3, 3.1, 1.43), panels[j%6], paint, .39)
            m.box((s*24.19, -24.11+j*4.09, 5.938), (.128, 2.418, .102), hot, lamp)
        for j in range(8):
            for k in [0, 1]:
                m.box((s*(27.34+k*2.7), 7.25-j*.578, 3.2), (.776, .27, .34), signal if k else ice, lamp)
                m.box((s*(6.41+j*.382), 15.87, 3.04+.461*k), (.241, .751, .143), hot, lamp)
        for z in [-1, 1]:
            for j in range(8):
                m.transform = place(17*s, 20.512, 0, bank=tau*j/8)
                m.box((z*.491, .05, 4.817), (.61, .423, .23), coal)
                m.box((z*.491, .271, 4.817), (.451, .094, .107), ice if j%3 else signal, lamp)
    m.transform = Matrix.Identity(4)
    for i in range(6):
        m.disc((-10.45+i*4.172, -45, .917), 1.751, 2.52, signal, lamp, 10)
    airframes.flagship(m, surfaces)
    m.build()


def deck():
    p = Mesh('Conduit')
    p.disc((0, 0, -4.513), 1.42, 8.519, edge, paint, 8, 'z')
    for r, z, height, shade in [(2.87, -8.69, 2.2, engine), (1.935, -4.15, .61, steel),
                                 (2.55, -1.93, 1.357, engine), (2.96, -1.28, .23, red)]:
        p.disc((0, 0, z), r, height, shade, paint, 10, 'z')
    for i in range(6):
        p.transform = place(turn=i*pi/3)
        p.box((0, -2.518, .15), (.831, .698, 3.256), edge, paint, .176)
        p.box((0, -2.906, .371), (.321, .11, 1.384), signal, lamp)
    p.build()
    m = Mesh('Deck')
    m.box((0, 0, -2.001), (99, 44, 4), edge)
    for s in [-1, 1]:
        m.box((s*38, 0, 4), (23, 44, 8), coal)
        m.box((s*26.3, 0, 3), (.397, 44, .237), signal, lamp)
        m.box((s*7, 0, .04), (1.03, 44, .51), black)
        m.box((s*6.99, 0, .241), (.117, 39.53, .188), signal, lamp)
        for z in [1.21, 4.71, 7.5]:
            m.box((s*26.19, 0, z), (.35, 44, .4), black)
        for j in range(4):
            y = -16.5+j*11
            m.box((s*25.824, y, 4.07), (.761, .742, 8.676), engine)
            m.box((s*25.375, y, 6.29), (.27, .322, 3.5), signal, lamp)
            m.box((s*25.998, y+5.41, 7.433), (.24, 5.77, .214), ice, lamp)
            m.box((s*27.652, y, 9.731), (2.5, 4.13, 5.583), edge, paint, .552)
            m.box((s*27.652, y, 11.9), (2.59, 4.24, .774), black)
            m.box((s*27.652, y+2.141, 11.9), (1.551, .103, .245), hot, lamp)
            m.box((s*27.621, y, 14.637), (.251, .235, 4.35), steel)
            m.box((s*27.621, y, 16.83), (.273, .267, .361), signal, lamp)
            for k in range(5):
                m.box((s*25.979, y+3+k, 6.632), (.461, .376, .249), hot, lamp)
                m.box((s*10.519, y+k*.775, 1.097), (2.46, .45, .128), yellow if k%2 else black)
        m.box((s*23, .1, 1.21), (1.23, 43.8, .612), edge)
        m.box((s*23, .1, 1.53), (.27, 42, .046), ice, lamp)
        for j in range(6):
            m.box((s*4.893, -18.24+j*7.237, .28), (.145, 5.54, .12), white)
        for i in range(5):
            m.box((s*17.26, -17.6+i*8.8, .52), (16.613, 8.12, 1.07), engine if i % 2 else coal)
            m.box((s*34.1, -17.6+i*8.8, 8.2), (11, 8.37, 1.31), engine)
            for x in [15, 16, 17]:
                m.box((s*x, -17.6+i*8.8, 1.079), (.485, 5, .08), black)
        for i in range(22):
            size = rng(.5, 5.67)
            m.box((s*rng(34, 44), rng(-18, 18), 7+size), (rng(1, 8), rng(1, 8), size*2.49),
                  random.choice([edge, cool, steel, coal, engine]))
    for j in range(8):
        m.box((0, -19.25+j*5.5, .015), (11.3, 5.324, .38), engine if j % 2 else edge)
    m.build()


flagship()
deck()
export('undertow', (0, 109, 6))
bpy.data.objects['Conduit'].location += Vector((55, 0, 2))
bpy.data.objects['Deck'].location += Vector((0, 66, 0))


batch('04  |  The shallows of Laan')

def ridge(name, spires, tall):
    m = Mesh(name)
    n = 17
    for k in range(spires):
        x, y = (rng(-11, 11), rng(-10, 10)) if k else (0, 0)
        scale = 1 if k == 0 else rng(.19, .74)
        angle = rng(0, tau)
        height = tall * (1 if k == 0 else rng(.21, .74))
        layers = [(-.25, 1.45), (.06, 1.29), (.26, 1.08), (.39, .91), (.416, .97),
                  (.44, .914), (.457, .807), (.64, .674), (.73, .732), (.75, .69),
                  (.93, .576), (.974, .627), (1, .59)]
        shape = [rng(.77, 1.27) for _ in range(n)]
        strata = []
        for j, (z, radius) in enumerate(layers):
            ring = []
            for i in range(n):
                a = angle+tau*i/n
                r = scale*radius*shape[i]*rng(.94, 1.06)
                h = height*(z+.039*sin(3*a+angle)+.023*sin(a*7+z)) + (rng(-.87, .62) if j < 11 else rng(-.28, .1))
                ring.append((x+13.7*r*cos(a)+min(1, z)*1.4, y+10*r*sin(a), h))
            strata.append(ring)
        m.rings(strata, 'a96048', stone)
        tints = ['343b49', '625453', '936651', 'b58061', 'ae805f', '986848', '795041',
                 'ab7556', 'c39269', '98735b', 'ac7959', 'bd9670', '939061']
        for j, col in enumerate(tints):
            for point in range(n):
                off = rng(.78, 1.1)*min(1.13, shape[point])
                m.colors[-n*(len(tints)-j)+point] = ''.join('%02x' % min(255, int(t*off)) for t in bytes.fromhex(col))
        if height < 15:
            m.rings([strata[-1], [(u*.92+x*.08, v*.92+y*.08, h+.38) for u, v, h in strata[-1]]],
                    '637448', stone)
    m.build()


def city():
    m = Mesh('Spire')
    for i in range(9):
        if not i:
            x, y, w, h = 0, 0, 2.75, 23.1
        else:
            x, y = cos(i*tau/8)*6, sin(i*tau/8)*6
            w, h = rng(.9, 2.264), rng(4.068, 15)
        m.lathe((x, y, 0), [(-3, w*1.55), (h*.179, w*1.4), (h*.416, w),
                (h*.903, w*.85), (h, w*.762)], ivory, paint, 9, 'z')
        m.lathe((x, y, 0), [(h*.519, w*.998), (h*.91, w*.947)], '22435c', paint, 9, 'z')
        m.lathe((x, y, 0), [(h*.891, w*1.03), (h*.96, w*1.16), (h*1.03, w*.827)], accent, paint, 9, 'z')
        for k in range(3):
            m.disc((x, y, h*(.58+k*.103)), w*1.034, .116, 'b2d5d7' if not k else cool,
                   lamp if not k else paint, 9, 'z')
        for k in range(3):
            m.box((x,y-.907*w,h*(.599+k*.108)),(.61*w,.117,.213), hot, lamp)
        if i%2:
            m.tube((0,0,9),(x,y,h*.68),.231,steel,alloy,6)
        m.disc((x, y, h*1.096), .135, h*.263, steel, paint, 6, 'z')
        m.disc((x, y, h*1.236), .141, .27, ice, lamp, 6, 'z')
    m.lathe((0, 0, 14), [(-.37, 8), (.37, 8), (.31, 7.37), (-.31, 7.37)],
            ivory, paint, 24, 'z', True)
    m.build()


def lunar_rock():
    m = Mesh('Basalt')
    bands = []
    for z, r in [(-.93, .34), (-.568, .847), (.01, 1), (.59, .782), (.91, .366)]:
        bands.append([(cos(tau*i/9+z*.44)*rng(.75, 1.316)*r, sin(tau*i/9+z*.381)*rng(.819, 1.357)*r,
                       z*rng(.76, 1.21)) for i in range(9)])
    m.rings(bands, engine, stone)
    m.colors = [random.choice(['766e73', '6c6263', '484658', '434659', '93807c']) for _ in m.colors]
    m.build()


ridge('Mesa', 5, 26)
ridge('Islet', 4, 10)
city()
lunar_rock()
export('laan', (-80, 20, 0))
bpy.data.objects['Islet'].location.y += 57
bpy.data.objects['Spire'].location += Vector((2, 0, 25.9))
bpy.data.objects['Basalt'].location.x += 27


batch('05  |  Dawn corridor')


def skygate():
    """Clear bore of 12 m. The hinge line, lights and armour rotate around local Y."""
    m = Mesh('Skygate')
    m.lathe((0, 0, 0), [(-.48, 6.18), (-.32, 6.48), (.36, 6.42), (.49, 6.08),
                        (-.36, 6.08)], engine, n=72, loop=True)
    for y, r, col in [(-.46, 6.04, ice), (.36, 6.02, aqua), (.16, 6.62, '039df5')]:
        m.lathe((0, 0, 0), [(y-.057, r), (y+.041, r), (y+.031, r-.076),
                            (y-.067, r-.076)], col, lamp, n=72, loop=True)
    # Each segment is a curved extrusion with a bevelled leading edge and a recessed seam.
    def arc(a, b, radius, thick, y, depth, col, mat=paint):
        layers = []
        for j in range(6):
            t = a + (b-a)*j/5
            cross = [(0, 0), (0, depth), (thick, depth), (thick, .12), (thick-.075, 0)]
            layers.append([((radius+r)*sin(t), y+w, (radius+r)*cos(t)) for r, w in cross])
        m.rings(layers, col, mat)

    for j in range(12):
        m.transform = place(bank=tau*j/12)
        rim = ivory if j % 3 else yellow
        arc(.043, .481, 6.23, .48, -.57, 1.07, rim)
        arc(.073, .418, 6.38, .21, -.595, .16, edge)
        arc(.08, .339, 6.42, .12, -.612, .13, aqua, lamp)
        m.box((0, -.09, 6.52), (.57, 1.47, .84), edge, alloy, .085)
        m.box((0, -.846, 6.54), (.27, .058, .58), ice, lamp)
        if j % 3:
            continue
        for sign in [-1, 1]:
            m.box((sign*.355, .05, 6.88), (.21, 1.54, 1.41), cool, paint, .083)
            m.box((sign*.357, -.745, 7.23), (.156, .075, .53), accent)
        m.box((0, 0, 7.38), (.55, 1.29, .78), engine, alloy)
        m.disc((0, -.687, 7.4), .22, .15, aqua, lamp, 10)
    m.build()


def beacon():
    """Waterline origin. A split ceramic sail above a floating, finned caisson."""
    m = Mesh('Beacon')
    m.lathe((0, 0, 0), [(-2, 4.1), (.42, 5.1), (1.63, 4.7), (2.6, 3.1),
                        (5.2, 2.54), (6, 1.7)], engine, n=10, axis='z')
    for z, r, h, col, mat in [(.57, 5.2, .24, aqua, lamp), (1.34, 5, .66, ivory, paint),
                               (3.62, 3.22, .5, accent, paint), (3.99, 3.1, .11, ice, lamp)]:
        m.disc((0, 0, z), r, h, col, mat, 10, 'z')
    for side in [-1, 1]:
        m.transform = place(turn=pi if side < 0 else 0)
        # Cutaway centre and angled tips make a readable silhouette against the sky.
        def section(heights, col, mat=paint):
            m.rings([[(x-w, -d, z), (x+w, -d*.5, z), (x+w, d, z), (x-w, d*.5, z)]
                     for z, x, w, d in heights], col, mat)
        section([(4.6, .89, .81, 1.59), (18, 2.71, 1.03, 1.73), (27, 2.3, .85, 1.22),
                 (35.6, 1.21, .225, .38)], ivory)
        section([(19, 2.68, 1.05, 1.76), (21.2, 2.58, 1.06, 1.64)], accent)
        section([(8, .96, .25, 1.33), (17.8, 1.64, .24, 1.57), (28, 1.44, .24, 1),
                 (33.6, .99, .18, .49)], '186186')
        m.tube((.74, -1.25, 8), (1.52, -1.51, 17.94), .136, ice, lamp)
        m.tube((1.46, -1.58, 18.02), (.96, -.57, 33.45), .122, aqua, lamp)
        m.box((1.21, .01, 35.6), (.39, .57, .53), yellow, lamp)
    m.transform = place()
    m.disc((0, 0, 24), .16, 7, steel, alloy, 8, 'z')
    m.lathe((0, 0, 24), [(-2, .16), (0, 1.05), (2, .16)], aqua, lamp, 8, 'z')
    for z, r in [(13, 3.68), (14.2, 3.87), (26, 3.62)]:
        m.lathe((0, 0, z), [(-.18, r), (.18, r), (.18, r-.35), (-.18, r-.35)],
                cool if z == 13 else yellow, paint if z == 13 else lamp, 16, 'z', True)
    m.build()


def relay():
    """Spoked orbital relay with radial berths, a recessed hub and paired solar wings."""
    m = Mesh('Relay')
    for y in [-1.73, 1.73]:
        m.lathe((0, y, 0), [(-.61, 19), (-.21, 20.7), (.55, 20.7), (.54, 19)],
                cool, paint, 48, loop=True)
    m.lathe((0, 0, 0), [(-1.88, 19.36), (1.87, 19.36), (1.95, 18.39), (-1.95, 18.39)],
            edge, alloy, 48, loop=True)
    m.lathe((0, 0, 0), [(-2.03, 18.63), (-1.79, 18.63), (-1.67, 18.25), (-2.03, 18.25)],
            '50bacc', lamp, 48, loop=True)
    m.lathe((0, 0, 0), [(-10, 1.3), (-7, 2), (-5, 4), (0, 5.3), (8, 3), (13, 1.7)],
            steel, paint, 12)
    for y, r, col in [(-9, 1.81, accent), (-6, 4.17, ivory), (-1, 5.68, accent),
                      (4, 5.16, cool), (9, 3.11, ivory)]:
        m.disc((0, y, 0), r, 1.36, col, paint, 12)
        m.disc((0, y-.76, 0), r*.96, .18, ice, lamp, 12)
    for i in range(12):
        m.transform = place(bank=i*tau/12)
        m.box((0, 0, 19.73), (3.4, 5.37, 3.23), ivory if i%3 else accent, paint, .37)
        m.box((0, -2.72, 19.72), (2.49, .22, 1.52), coal)
        m.box((0, -2.91, 19.42), (1.83, .18, .36), hot, lamp)
        if i%2:
            continue
        m.box((0, 0, 11.53), (1.13, 1.22, 15.1), steel, alloy)
        for side in [-1, 1]:
            m.tube((0, 0, 6), (side*4.25, 0, 18.22), .265, cool, paint, 5)
        m.box((0, 0, 22.81), (1.94, 3.47, 4.67), edge, alloy)
        m.disc((0, 0, 25.36), 1.07, 1.84, ivory, paint, 8, 'z')
        m.box((0, 0, 26.34), (.62, .78, .5), yellow, lamp)
        if i%4:
            continue
        m.box((0, 0, 24), (17.86, .84, .61), cool)
        for side in [-1, 1]:
            m.box((side*5.96, 0, 24), (6.46, .46, 6.38), copper)
            for j in range(3):
                m.box((side*(3.91+j*2.03), -.26, 24), (1.85, .22, 5.98),
                      '224e84' if j%2 else '18335a')
    m.build()


skygate()
beacon()
relay()
export('waystations', (78, 0, 0))
bpy.data.objects['Beacon'].location.x += 21
bpy.data.objects['Relay'].location += Vector((0, 57, 32))

batch('06  |  Crew')
crew.astronaut(Mesh, place, surfaces)
crew.navigator(Mesh, place, surfaces)
export('crew', (9, -3, 1))
bpy.data.objects['Pilot'].location.x += 2

batch('07  |  The outer harbour')
scenery.build(Mesh, place, surfaces)
export('horizon', (34, -72, 0))
bpy.data.objects['Survey'].location.x += 26
bpy.data.objects['Globe'].location.x -= 27
bpy.data.objects['Resonator'].location += Vector((26, -11, 2))
bpy.data.objects['Plinth'].location.x += 34

# Show the assembled flight pose in the editor too. Linked copies use the same
# data as the standing crew and are made only after all seven GLBs are written.
batch('08  |  Flight positions')


def flight_copy(name, parent, xyz):
    item = bpy.data.objects[name].copy()
    current.objects.link(item)
    item.parent = parent
    item.location = xyz
    return item


seated = flight_copy('Pilot', bpy.data.objects['Kestrel'], (0, .47, .86))
seated.scale = (.95, .95, .95)
flight_copy('FlightHelmet', seated, (0, 0, .568))
flight_copy('Amber', bpy.data.objects['Kestrel'], (0, -1.647, 1.391))
pane = windshield.node_tree.nodes.get('Principled BSDF')
pane.inputs['Alpha'].default_value = .27
windshield.diffuse_color = (.51, .72, .87, .27)

# Leave the editor in a useful presentation pose.
scene.world = bpy.data.worlds.new('Hangar')
scene.world.color = (.083, .119, .19)
for name, pos, power, size, color in [
        ('Port softbox', (-6, 4, 12), 3300, 7, (1, .83, .54)),
        ('Starboard fill', (7, -6, 5), 1400, 9, (.55, .74, 1))]:
    light = bpy.data.lights.new(name, 'AREA')
    light.energy, light.size, light.color = power, size, color
    box = bpy.data.objects.new(name, light)
    scene.collection.objects.link(box)
    box.location = pos
    box.rotation_euler = (-Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
cam = bpy.data.objects.new('Kestrel overview', bpy.data.cameras.new('Kestrel overview'))
scene.collection.objects.link(cam)
scene.camera = cam
cam.location = (10.4, -15.8, 10.6)
cam.rotation_euler = (Vector((0, .6, 0))-cam.location).to_track_quat('-Z', 'Y').to_euler()
scene.render.resolution_x, scene.render.resolution_y = 1600, 900
cam.data.lens = 43
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active = bpy.data.objects['Kestrel']
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            view = area.spaces.active
            view.shading.color_type = 'VERTEX'
            view.region_3d.view_distance = 18
            view.region_3d.view_rotation = cam.rotation_euler.to_quaternion()
            view.overlay.show_overlays = False
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / 'ringbreak.blend'), compress=True)
