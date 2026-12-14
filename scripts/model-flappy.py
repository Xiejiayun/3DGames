"""Sky Post — original lakeside diorama and flight set, authored in Blender 5.3.
Run from the repo root: blender -b -t 6 --factory-startup --python-exit-code 1 -P scripts/model-flappy.py
Metres. Blender +X travels right, +Y recedes into the lake, +Z points up.
"""
from math import cos, sin, pi, tau, sqrt
from pathlib import Path
from random import Random

import bpy
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'games/assets/flappy/sky-post.glb'
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rng = Random(1428)
rand = rng.uniform


def material(name, roughness=.77, metalness=0, glow=0):
    m = bpy.data.materials.new(name)
    if not m.node_tree:
        m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Metallic'].default_value = metalness
    bsdf.inputs['Roughness'].default_value = roughness
    paint = m.node_tree.nodes.new('ShaderNodeVertexColor')
    paint.layer_name = 'Paint'
    m.node_tree.links.new(paint.outputs['Color'], bsdf.inputs['Base Color'])
    if glow:
        bsdf.inputs['Emission Color'].default_value = (1, .62, .17, 1)
        bsdf.inputs['Emission Strength'].default_value = glow
    return m


matte = material('Gouache')
enamel = material('Enamel', .33, .08)
brass = material('Brass', .31, .47)
lens = material('Lens', .15, .18)
light = material('Lamplight', .4, 0, 1.55)
down = material('Plumage', .54)
primaries = material('Primaries', .62)
ivory, linen, gold, amber, oak, umber = 'fff7da', 'ffe3a4', 'ffbe38', 'e58026', 'a25735', '5d2e30'
ink, navy, sea, sky, aqua = '172745', '174869', '008192', '71cef2', '2fd6cc'
cherry, vermilion, wine, pink = 'ed3034', 'ff6236', '992133', 'ff9492'
greens = ['377759', '47935c', '68ab44', '8ec03f', 'b4d948']
rock = ['976d6c', 'c48d74', 'dda879', 'f2ce94']


def place(x=0, y=0, z=0, turn=0, tilt=0, bank=0, scale=1):
    return (Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, 'Z') @
            Matrix.Rotation(tilt, 4, 'X') @ Matrix.Rotation(bank, 4, 'Y') @
            Matrix.Scale(scale, 4))


def link(name, data=None, pos=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.parent, obj.location = parent, pos
    return obj


class Batch:
    """Combine static detail by pivot. Colour per point keeps the material count small."""
    def __init__(self, name):
        self.name = name
        self.points, self.faces, self.slots, self.colors = [], [], [], []
        self.indices, self.smooth = [], []
        self.basis = Matrix.Identity(4)

    def shape(self, points, faces, color, mat=matte, smooth=False):
        if mat not in self.slots:
            self.slots.append(mat)
        n = len(self.points)
        self.points.extend(self.basis @ Vector(v) for v in points)
        self.faces.extend(tuple(k+n for k in face) for face in faces)
        self.indices.extend([self.slots.index(mat)] * len(faces))
        self.colors.extend([color]*len(points) if isinstance(color, str) else color)
        self.smooth.extend([smooth]*len(faces))

    def loft(self, rings, color, mat=matte, smooth=False, loop=False):
        m, n = len(rings), len(rings[0])
        faces = [] if loop else [tuple(reversed(range(n))), tuple(range((m-1)*n, m*n))]
        for r in range(m if loop else m-1):
            a, b = r*n, ((r+1) % m)*n
            for j in range(n):
                k = (j+1) % n
                faces.append((a+j, a+k, b+k, b+j))
        self.shape([v for ring in rings for v in ring], faces, color, mat, smooth)

    def lathe(self, point, profile, color, mat=matte, n=16, axis='z', smooth=False, loop=False):
        x, y, z = point

        def vertex(h, r, theta):
            dx, dy = r*cos(theta), r*sin(theta)
            if axis == 'x':
                return x+h, y+dx, z+dy
            if axis == 'y':
                return x+dx, y+h, z+dy
            return x+dx, y+dy, z+h
        self.loft([[vertex(h, r, tau*i/n) for i in range(n)] for h, r in profile],
                  color, mat, smooth, loop)

    def disk(self, point, r, length, color, mat=matte, n=16, axis='z'):
        self.lathe(point, [(-length/2, r), (length/2, r)], color, mat, n, axis)

    def ball(self, point, radii, color, mat=matte, n=12, rows=7, smooth=True, warp=None):
        x, y, z = point
        a, b, c = radii
        rings = []
        for i in range(rows+1):
            angle = (i/rows-.5)*(pi-.06)
            ring = []
            for j in range(n):
                u, v, w = cos(tau*j/n)*cos(angle), sin(tau*j/n)*cos(angle), sin(angle)
                if warp:
                    u, v, w = warp(u, v, w)
                ring.append((x+a*u, y+b*v, z+c*w))
            rings.append(ring)
        self.loft(rings, color, mat, smooth)

    def box(self, point, size, color, mat=matte, bevel=0):
        x, y, z = point
        a, b, h = (v/2 for v in size)
        ring = [(-a, -b), (a, -b), (a, b), (-a, b)]
        if bevel:
            c = min(a*.8, b*.8, bevel)
            ring = [(-a+c, -b), (a-c, -b), (a, -b+c), (a, b-c),
                    (a-c, b), (-a+c, b), (-a, b-c), (-a, -b+c)]
        levels = [(-h, 1), (h, 1)]
        if bevel:
            c = min(h*.66, bevel)
            levels = [(-h, .95), (-h+c, 1), (h-c, 1), (h, .95)]
        self.loft([[(x+u*k, y+v*k, z+w) for u, v in ring] for w, k in levels], color, mat)

    def rod(self, a, b, r, color, mat=matte, n=6):
        direction = Vector(b)-Vector(a)
        prev = self.basis
        self.basis = prev @ Matrix.Translation(a) @ direction.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        self.lathe((0, 0, 0), [(0, r), (direction.length, r)], color, mat, n)
        self.basis = prev

    def cutout(self, xy, depth, thick, color, mat=matte):
        self.loft([[(x, y, z) for x, z in xy] for y in (depth-thick/2, depth+thick/2)], color, mat)

    def finish(self, pos=(0, 0, 0), parent=None, ao=0):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.points, [], self.faces)
        for mat in self.slots:
            mesh.materials.append(mat)
        mesh.polygons.foreach_set('material_index', self.indices)
        mesh.polygons.foreach_set('use_smooth', self.smooth)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        # Short range occlusion is baked into vertex colours. No external maps.
        rgba = mesh.color_attributes.new(name='Paint', type='BYTE_COLOR', domain='POINT')
        cache = {s: tuple(v/255 for v in bytes.fromhex(s)) for s in set(self.colors)}
        if ao:
            tree = BVHTree.FromPolygons(self.points, [p.vertices[:] for p in mesh.polygons])
            rays = [Vector((cos(i*2.4), sin(i*2.4), .42+i%3*.33)).normalized() for i in range(9)]
        for i, c in enumerate(self.colors):
            rgb = cache[c]
            if ao:
                v = mesh.vertices[i]
                start = v.co + v.normal*ao*.012
                turn = v.normal.to_track_quat('Z', 'Y')
                shade = 1.
                for ray in rays:
                    dist = tree.ray_cast(start, turn @ ray, ao)[3]
                    if dist is not None:
                        shade -= .041*(1-dist/ao)
                rgb = tuple(k*shade for k in rgb)
            rgba.data[i].color_srgb = (*rgb, 1.)
        return link(self.name, mesh, pos, parent)


def envelope(m, scale, frame=cherry, mat=enamel):
    base = m.basis
    m.basis = base @ Matrix.Scale(scale, 4)
    m.box((0, 0, 0), (1.1, .15, .73), frame, mat, .045)
    m.box((0, -.075, 0), (1., .045, .61), ivory, mat, .018)
    for sign in (-1, 1):
        m.rod((0, -.101, .055), (.47*sign, -.101, -.28), .016, amber, mat)
    m.cutout([(-.5, .3), (.5, .3), (0, -.075)], -.113, .026, linen, mat)
    for sign in (-1, 1):
        m.rod((0, -.14, -.075), (.49*sign, -.14, .302), .021, umber, mat)
    m.disk((0, -.156, -.075), .111, .054, cherry, mat, axis='y')
    m.disk((0, -.187, -.075), .057, .02, gold, mat, 5, 'y')
    m.basis = base


def plumage(body):
    """A continuous breast/forehead surface, sharing normals across the two colour fields."""
    rings, colors = [], []
    segments = 64
    # Follow a scalloped boundary around both cheeks, tapering below the goggles.
    angles = [i*tau/segments for i in range(segments)]
    for i in range(39):
        ring = []
        for a in angles:
            edge = .323 + .711*(1-max(cos(a), 0)**3) + .562*max(-cos(a), 0)
            theta = .016 + (edge-.016)*i/15 if i <= 15 else edge+.013+(pi-.027-edge)*(i-16)/22
            x, y, z = cos(theta), sin(theta)*sin(a), sin(theta)*cos(a)
            ring.append((x*(.61+.029*max(x, 0))*(1-.091*z), .57*y*(1-.087*z), .594*z))
            colors.append('fff5de' if i <= 15 else '25a7f2')
        rings.append(ring)
    body.loft(rings, colors, down, True)
    body.slots.append(matte)
    body.indices[0] = body.slots.index(matte)
    body.indices[2:2+15*segments] = [body.slots.index(matte)] * (15*segments)


def courier():
    root = link('Courier', pos=(0, 0, 6.2))
    body = Batch('Finch')
    plumage(body)
    for s in (-1, 1):
        body.basis = place(.361, s*.455, -.112, turn=-s*.618, tilt=-.176*s)
        body.ball((0, 0, 0), (.094, .034, .056), 'ff7a66', matte, 20, 10)
        for x in [-.022, .008]:
            body.ball((x, .033*s, .007), (.009, .006, .017), 'ffcdab', matte, 8, 5)
        body.basis = place()
        body.ball((-.01, s*.168, -.567), (.147, .102, .065), amber, enamel, 14)
        for i in (0, 1):
            body.ball((.09, s*(.12+i*.088), -.564), (.092, .047, .045), 'ffaa28', enamel)
    # Rounded, curved upper and lower mandibles.
    for low in [False, True]:
        body.ball((.676, 0, -.071 if low else -.049),
                  (.105, .117, .058) if low else (.165, .148, .083),
                  'f1701f' if low else 'ffb328', enamel, 22, 12,
                  warp=lambda x, y, z: (x, y*(1-.35*x), (z if (z < 0) == low else z*.19)-.21*x))
    for s in (-1, 1):
        body.ball((.695, .075*s, .021), (.018, .011, .008), oak)
    # Leather band, ear defenders, rimmed goggles and a swept crest.
    body.basis = place(0, 0, .292, bank=-.17)
    body.lathe((0, 0, 0), [(-.061, .551), (-.052, .566), (.046, .511), (.061, .483)],
               '73373a', matte, 40, smooth=True)
    for h, r in [(-.043, .565), (.033, .523)]:
        body.lathe((0, 0, 0), [(h-.006, r), (h+.006, r-.005)], 'e8ac69', matte, 40)
    for s in (-1, 1):
        body.basis = place(.01, .515*s, .255, tilt=-s*1.13)
        for h, radius, depth, c, mat in [
            (.00, .109, .055, umber, matte), (.034, .089, .024, gold, brass),
            (.051, .066, .017, navy, enamel), (.062, .03, .01, linen, brass)
        ]:
            body.disk((0, 0, h), radius, depth, c, mat, 20)
        normal = Vector((.59, s*.42, .75)).normalized()
        body.basis = Matrix.Translation((.319, s*.228, .43)) @ normal.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        body.lathe((0, 0, 0), [(-.074, .173), (-.028, .202), (.024, .196), (.046, .177)],
                   '5b2f37', matte, 32, smooth=True)
        body.lathe((0, 0, 0), [(.016, .18), (.023, .191), (.059, .186), (.073, .173),
                               (.071, .15), (.054, .143), (.023, .148)], gold, brass, 32, smooth=True, loop=True)
        body.ball((0, 0, .055), (.156, .156, .059), '12688b', lens, 28, 12)
        for x, y, r in [(-.07, .059, .033), (-.018, .1, .014)]:
            body.ball((x, y, .056+.059*sqrt(1-(x*x+y*y)/.156**2)), (r, r*.93, .005), 'ccfffd', enamel)
    body.basis = Matrix.Identity(4)
    body.rod((.388, -.104, .455), (.388, .104, .455), .047, oak, matte, 12)
    for p, r, a in [((-.129, 0, .595), .207, -.95), ((-.09, -.081, .579), .15, -.49),
                    ((-.1, .084, .581), .161, -.62)]:
        body.basis = place(*p, bank=a)
        body.ball((0, 0, 0), (.068, .057, r), '1490ec', down, 16, 10)
    body.basis = place(0, 0, -.315, bank=.082)
    body.lathe((0, 0, 0), [(-.102, .402), (-.086, .49), (-.033, .551), (.036, .596), (.065, .574)],
               cherry, matte, 40, smooth=True)
    body.lathe((0, 0, 0), [(-.068, .516), (-.054, .537)], 'ff8a42', matte, 40)
    body.ball((-.5, 0, .04), (.124, .124, .102), vermilion)
    body.basis = place(.514, -.265, -.333, turn=1.087, tilt=.391)
    envelope(body, .202, gold)
    body.finish(parent=root, ao=.112)

    for s, side in [(-1, 'Near'), (1, 'Far')]:
        # Highlights are part of the eye mesh so that blinks compress both.
        eye = Batch('Eye'+side)
        eye.ball((0, 0, 0), (.119, .126, .068), '15142a', lens, 28, 16)
        for x, y, r in [(-.031, .039, .031), (.047, -.028, .014)]:
            eye.ball((x, y, .068*sqrt(1-(x/.119)**2-(y/.126)**2)), (r, r, r*.46), 'fffefa', matte)
        node = eye.finish((.517, s*.307, .071), root)
        node.rotation_euler = Vector((.82, s*.586, .15)).to_track_quat('Z', 'Y').to_euler()
        wing = Batch('Wing'+side)
        wing.basis = place(-.115, .201*s, 0, turn=s*.47)
        wing.ball((0, 0, 0), (.26, .349, .104), '1270cb', primaries, 18, 10)
        for i in range(4):
            wing.basis = place(-.132-i*.114, (.48-i*.065)*s, .043-i*.018, turn=s*(.43+i*.147))
            wing.ball((0, 0, 0), (.099, .316-i*.032, .055),
                      ['238ce0', '1478d7', '155ec0', '124ba0'][i], primaries, 14, 8)
            wing.ball((0, .137*s, .002), (.085, .106, .058), 'ffefd1', matte, 12, 7)
        wing.finish((-.095, .477*s, .051), root, ao=.106)
    tail = Batch('Tail')
    for i in range(-1, 2):
        tail.basis = place(-.209, .108*i, 0, turn=-i*.465, bank=.37)
        tail.ball((0, 0, 0), (.31-.04*abs(i), .084, .048), '1369b1', primaries)
    tail.finish((-.431, 0, -.036), root)
    ribbon = Batch('Scarf')
    for index in (0, 1):
        rings = []
        for i in range(24):
            t = i/23
            x = -t*(1.208-.32*index)
            y = t*(index-.12)*.26
            z = sin(t*6)*.057-t*(.05+.26*index)
            w = .098-.038*index
            rings.append([(x, y+u, z+v) for u, v in [(-.02, -w), (.02, -w), (.02, w), (-.02, w)]])
        colors = [linen if j in [17, 18, 20, 21] else (cherry if not index else wine)
                  for j in range(24) for _ in range(4)]
        ribbon.loft(rings, colors)
    ribbon.finish((-.516, 0, -.236), root)
    root.rotation_euler.z = -.83


def signal_station():
    """The lip of each lantern is y=0 in game space. Only the mast stretches."""
    for upper in [False, True]:
        m = Batch('HangingLight' if upper else 'QuayLight')
        accent = cherry if upper else sea
        m.lathe((0, 0, 0), [(-.59, .74), (-.525, .931), (-.394, .945),
                             (-.263, .895), (-.096, .94), (-.041, .91), (0, .86)], navy, enamel, 12)
        for h in [-.526, -.146, -.043]:
            m.lathe((0, 0, h), [(-.05, .953), (-.036, .983), (.023, .983), (.041, .948)],
                    gold, brass, 12)
        m.disk((0, 0, -.31), .91, .239, linen, light, 12)
        m.disk((0, 0, .002), .672, .014, aqua, enamel, 24)
        for i in range(12):
            m.basis = place(turn=tau*i/12)
            m.box((0, -.902, -.308), (.078, .055, .289), 'a95f29', brass)
        m.basis = place()
        m.lathe((0, 0, 0), [(-1.64, .667), (-1.53, .742), (-.571, .742)], accent, enamel, 12)
        for z, c in [(-1.61, gold), (-1.47, ivory), (-.667, gold)]:
            m.disk((0, 0, z), .748, .073, c, enamel, 12)
        # Enamel wing badge points at the mail lane.
        for i in (0, 1, 2):
            m.basis = place(0, -.737, -1.254+i*.145)
            for s in [-1, 1]:
                m.rod((0, 0, .141), (s*(.244+i*.079), .083, -.017), .047,
                      ivory if i < 2 else gold, enamel, 8)
        root = m.finish((3.674, 0, 8.85 if upper else 4.15), ao=.195)
        if upper:
            root.rotation_euler.x = pi
        shaft = Batch('Pennant' if upper else 'Tower')
        if upper:
            shaft.box((0, 0, -2), (1.28, .23, 4), wine)
            shaft.box((0, -.12, -2), (1.03, .055, 4), cherry)
            # Both sides are visible in the exported scene. The hanging banner turns over about X.
            shaft.box((0, .12, -2), (1.03, .055, 4), cherry)
            for s in (-1, 1):
                shaft.disk((s*.657, 0, -2), .077, 4, gold, matte, 8)
                shaft.box((s*.467, 0, -2), (.052, .32, 4), linen)
                shaft.box((0, 0, -2+s*.89), (.158, .341, 1.38), 'ff7851')
            shaft.basis = place(0, .177, -2, turn=pi, bank=pi)
            envelope(shaft, .658, gold, matte)
        else:
            shaft.lathe((0, 0, 0), [(-4, .729), (-3.72, .697), (-.16, .622), (0, .677)],
                        '118996', enamel, 12)
            for h in [-3.66, -3.02, -.52]:
                shaft.disk((0, 0, h), .721 if h < -2 else .673, .285, ivory, enamel, 12)
            for i in range(6):
                shaft.basis = place(turn=tau*i/6)
                shaft.rod((0, -.626, 0), (0, -.714, -4), .039, '105372', enamel)
            # Separate lenses stay round while the shaft telescopes below moving lights.
            window = Batch('Porthole')
            for y, r, col in [(-.661, .26, gold), (-.711, .201, navy), (-.753, .154, '86f6ec')]:
                window.disk((0, y, 0), r, .076, col, enamel, 16, 'y')
            window.finish((0, 0, -2.74), root)
            foot = Batch('Foot')
            foot.lathe((0, 0, 0), [(.001, .766), (.16, .766), (.28, .681)], navy, enamel, 12)
            foot.disk((0, 0, .153), .777, .057, gold, enamel, 12)
            foot.finish((0, 0, -4.15), root)
        post = shaft.finish((0, 0, -1.616), root)
        post.scale.z = 1.18 if upper else .637
    letter = Batch('Letter')
    letter.basis = place(bank=-.12)
    envelope(letter, .98, 'ff8c1b')
    for s in (-1, 1):
        for i in range(3):
            letter.basis = place(s*(.587+.053*i), 0, -.094+.138*i, bank=(-.23-i*.052)*s)
            letter.ball((0, 0, 0), (.121+.042*i, .042, .071), ivory, enamel, 10, 5)
    letter.finish((3.674, 0, 6.49))


def foliage(m, x, y, z, r, color=None, tall=False):
    base = m.basis
    m.basis = base @ place(x, y, z, turn=rand(-pi, pi), scale=r)
    m.disk((0, 0, .5), .093, 1.3, oak, n=6)
    if tall:
        m.lathe((0, 0, 0), [(.41, .19), (.95, .46), (1.91, .367), (3.38, .03)],
                color or rng.choice(greens[:2]), n=8)
    else:
        for a, b, h, s, i in [(.33, -.08, 1.26, .546, 0), (-.33, -.09, 1.38, .53, 1), (0, .12, 1.75, .73, 2)]:
            m.ball((a, b, h), (s, s, s*1.08), color or rng.choice(greens[i:i+3]),
                   n=7, rows=4, smooth=False)
    m.basis = base


def isle(m, x, y, w, d, h):
    base = m.basis
    m.basis = base @ place(x, y)
    angles = [(cos(i*tau/22), sin(i*tau/22), rand(.9, 1.1)) for i in range(22)]
    for loft, tint in [
        ([(-1, 1.19), (.28, 1.16), (.8*h, 1.045), (h-.18, 1)], 'dc9e74'),
        ([(h-.36, 1.027), (h-.19, 1.052), (h, .962)], '91bd41'),
    ]:
        m.loft([[(a*w*j*k, b*d*j*k, z) for a, b, j in angles] for z, k in loft], tint)
    for a, b, j in angles:
        size = rand(.43, 1.04)
        m.ball((a*w*j*1.08, b*d*j*1.08, .126), (size*1.27, size*.97, size*.83), rng.choice(rock),
               n=6, rows=3, smooth=False)
        if rng.random() < .53:
            m.ball((a*w*j, b*d*j, h-.134), (.83, .75, rand(.42, .83)), rng.choice(greens[1:]), n=7, rows=4, smooth=False)
    m.basis = base


def cottage(m, x, y, z, w=2.5, d=2.3, h=2.25, color=linen, roof=vermilion, turn=0):
    base = m.basis
    m.basis = base @ place(x, y, z, turn)
    m.box((0, 0, h/2), (w, d, h), color)
    m.box((0, 0, .157), (w+.12, d+.1, .319), rock[1])
    m.cutout([(-w/2, h), (0, h+w*.31), (w/2, h)], 0, d, color)
    m.box((.3*w, 0, h+w*.195), (.36, .36, 1.17), ivory)
    m.box((.3*w, 0, h+w*.195+.536), (.46, .46, .19), wine)
    m.box((0, 0, h+w*.328), (.204, d+.54, .166), roof)
    for s in (-1, 1):
        ridge = m.basis
        m.basis = ridge @ place(w*.267*s, 0, h+w*.16, bank=.556*s)
        m.box((0, 0, -.096), (w*.656, d+.435, .163), umber)
        m.box((0, 0, 0), (w*.666, d+.5, .154), roof)
        for j in range(6):
            m.box((0, (d+.398)*(j/5-.5), .082), (w*.666, .074, .048), 'ff9060')
        m.basis = ridge
    m.box((0, -d*.5, .702), (.556, .107, 1.454), oak)
    m.box((0, -d*.5-.192, 1.512), (.877, .54, .136), roof)
    for k in range(2 if h >= 3.25 else 1):
        for s in (-1, 1):
            for u in (-1, 1):
                m.box((s*.294*w+u*.283, -d/2-.053, 1.07+1.58*k), (.135, .07, .753), sea)
            m.box((s*.294*w, -d/2-.018, 1.07+1.58*k), (.376, .073, .694), navy)
            m.box((s*.294*w, -d/2-.093, .638+1.58*k), (.674, .269, .137), ivory)
            m.box((s*.294*w, -d/2-.105, .756+1.58*k), (.552, .216, .154), cherry)
            m.box((s*w/2, -.44, 1.07+1.58*k), (.062, .628, .76), navy)
    m.disk((0, -d/2, h+.182), .199, .159, sea, n=10, axis='y')
    m.basis = base


def pier(m, x, y, z):
    for j in range(14):
        m.box((x, y-.295*j, z), (2.07, .283, .184), 'ce7c43' if j % 2 else 'df9b59')
    for sign in [-1, 1]:
        for j in range(3):
            m.disk((x+sign*.887, y-.296*(j*6+.49), z*.5), .135, z+1, umber, n=8)
            m.disk((x+sign*.887, y-.296*(j*6+.49), z+.48), .141, .164, linen, n=8)


def bunting(m, a, b, drop, n):
    start, end = Vector(a), Vector(b)

    def pt(t):
        return start.lerp(end, t)-Vector((0, 0, 4*drop*t*(1-t)))

    for i in range(n):
        p, q = pt(i/n), pt((i+1)/n)
        m.rod(p, q, .025, oak, n=4)
        u, v = p.lerp(q, .14), p.lerp(q, .86)
        m.cutout([(u.x, u.z), (v.x, v.z), ((u.x+v.x)*.5, (u.z+v.z)*.5-.509)],
                 (u.y+v.y)*.5, .038, [cherry, gold, aqua, ivory][i % 4])


def lighthouse():
    m = Batch('BeaconBay')
    isle(m, 0, 0, 6.87, 4.737, 1.684)
    cottage(m, 2.45, .32, 1.65, 2.75, 2.86, 3.42, ivory, cherry, -.225)
    cottage(m, -3.958, -.346, 1.65, 2.572, 2.38, 2.666, 'ffd165', vermilion, .338)
    for x, y in [(-5.3, .97), (-3, 1.56), (4.4, .81), (4.9, -1.1), (5.65, .428), (1.9, 2.55)]:
        foliage(m, x, y, 1.5, rand(.856, 1.37), tall=x < 0 or x > 5.2)
    pier(m, 2, -4.1, 1.1)
    for j in range(7):
        m.box((2, -2-j*.4, 1.64-j*.103), (1.817, .464, .236), rock[3])
    # Alternating painted bands on a continuous taper, with a wraparound balcony.
    m.basis = place(-.82, -.317, 1.66)
    m.disk((0, 0, .162), 1.75, .358, rock[2])
    for i in range(5):
        m.lathe((0, 0, 0), [(.273+i*1.375, 1.488-i*.098), (.273+(i+1)*1.375, 1.488-(i+1)*.098)],
                cherry if i % 2 else ivory, n=24)
    m.box((0, -1.406, 1.13), (.75, .18, 1.579), navy)
    m.box((0, -1.596, 2.082), (.99, .56, .217), sea)
    for i in range(3):
        h, d = 3.18+i*1.477, -1.294+i*.107
        m.disk((0, d, h), .33, .126, amber, axis='y')
        m.disk((0, d-.081, h), .252, .086, navy, axis='y')
    m.lathe((0, 0, 0), [(7.07, 1.03), (7.33, 1.415), (7.53, 1.415)], navy, n=24)
    for i in range(16):
        m.basis = place(-.82, -.317, 1.66, turn=i*tau/16)
        m.disk((1.325, 0, 7.867), .035, .68, navy, n=5)
        m.rod((1.325, 0, 8.18), (1.325*cos(pi/8), 1.325*sin(pi/8), 8.18), .043, navy)
        if i % 2 == 0:
            m.disk((.778, 0, 8.292), .074, 1.67, navy, n=6)
    m.basis = place(-.82, -.317, 1.66)
    m.disk((0, 0, 8.29), .721, 1.579, 'ffcc5c', light)
    m.lathe((0, 0, 0), [(9., 1.102), (9.177, 1.131), (9.882, .141)], cherry, n=20)
    m.disk((0, 0, 10.41), .045, 1.867, navy, n=7)
    m.ball((0, 0, 9.98), (.183, .183, .23), gold)
    m.cutout([(0, 11.284), (1.96, 10.934), (0, 10.61)], 0, .086, cherry)
    m.basis = place()
    bunting(m, (-5.447, -1.806, 4.461), (.9, -1.806, 3.704), 1, 9)
    m.finish((-13.425, 24, -.55), ao=.81)


def windmill():
    m = Batch('Orchard')
    isle(m, 0, 0, 8.484, 5.003, 1.959)
    isle(m, 1.534, 1, 4.335, 3.489, 3.93)
    cottage(m, -4.18, -.79, 1.89, 3.169, 2.618, 2.468, 'ffe29e', 'e54c2b', .327)
    cottage(m, 5.6, -.388, 1.887, 2.81, 2.2, 3.801, 'ffb47a', sea, -.416)
    foliage(m, -6.13, .65, 1.86, 1.41, pink)
    foliage(m, 2.95, -2.869, 1.86, .947, pink)
    for x, y in [(-3, 1.5), (3.53, 1), (6.516, 1.668), (-6.846, -.65), (4.672, -2.34)]:
        foliage(m, x, y, 1.89, rand(.968, 1.398), tall=True)
    for i in range(14):
        m.box((-1.97+i*.16, -1.64-.221*i, 3.82-.155*i), (1.1, .437, .351), rock[3])
    m.basis = place(1., 0, 3.888)
    m.lathe((0, 0, 0), [(0, 1.947), (.57, 1.903), (4.912, 1.327)], ivory)
    m.lathe((0, 0, 0), [(4.774, 1.585), (5.034, 1.509), (6.678, .12)], 'd73e2b')
    m.ball((0, 0, 6.697), (.203, .203, .297), gold)
    m.disk((0, 0, 1.85), 2.024, .198, oak)
    m.box((0, -1.879, .807), (.794, .228, 1.534), sea)
    for s in [-1, 1]:
        m.box((s*1.07, -1.211, 2.579), (.509, .311, .936), navy)
    m.disk((0, -1.677, 4.156), .22, 1.566, oak, axis='y')
    m.basis = place()
    pier(m, -3.44, -4.1, .853)
    root = m.finish((15.36, 29.5, -.55), ao=.926)

    sails = Batch('Sails')
    for i in range(4):
        sails.basis = place(bank=i*pi/2)
        sails.box((0, 0, 2.134), (.148, .193, 4.319), oak)
        sails.cutout([(0, .935), (.775, .935), (1.173, 4.234), (0, 4.234)], .05, .091, 'fff7c2')
        for z in [1, 1.616, 2.236, 2.856, 3.476, 4.168]:
            w = .668+z*.12
            sails.box((w*.5, -.046, z), (w, .077, .103), amber)
        sails.rod((.775, -.069, .935), (1.173, -.069, 4.28), .057, oak)
        sails.box((.55, -.062, 3.825), (1.077, .054, .467), cherry)
    sails.basis = place()
    sails.disk((0, -.149, 0), .446, .219, wine, axis='y')
    sails.disk((0, -.276, 0), .29, .192, gold, axis='y')
    sails.finish((1, -2.363, 8.044), root).rotation_euler.y = .48


def township():
    m = Batch('Bellhaven')
    isle(m, .637, .65, 14.21, 6.852, 1.927)
    isle(m, 2, 2.41, 9.528, 4.541, 5.699)
    facades = ['ffad67', 'ffd96b', 'ff8d65', ivory, 'fcc4a0']
    for index, (x, y, z) in enumerate([
        (-10, -.8, 1.89), (-6.5, -2.48, 1.89), (-3.11, -3.625, 1.89),
        (.566, -3.754, 1.89), (4.68, -3.72, 1.89), (8.075, -2.756, 1.89),
        (11.26, -1.99, 1.89), (-4.975, 1.412, 5.63), (-1.52, .615, 5.63),
        (5.542, .787, 5.63), (8.88, 1.425, 5.63)
    ]):
        cottage(m, x, y, z, 3.12, 2.632, rand(3.3, 5.3), rng.choice(facades),
                [vermilion, cherry, 'e46038', '137791'][index % 4], rand(-.29, .29))
    m.basis = place(2.09, .63, 5.636)
    m.box((0, 0, 3.37), (3.19, 2.924, 6.83), ivory)
    m.box((0, 0, 4.51), (3.442, 3.19, .212), vermilion)
    for j in range(4):
        m.basis = place(2.09, .63, 5.636, turn=pi/2*j)
        for s in [-1, 1]:
            m.box((.586*s, -1.56, 3.22), (.494, .188, 1.64), navy)
        m.disk((0, -1.589, 5.552), .876, .188, gold, axis='y')
        m.disk((0, -1.7, 5.552), .743, .144, navy, axis='y')
        m.rod((0, -1.808, 5.544), (.4, -1.808, 5.79), .077, ivory)
        m.rod((0, -1.808, 5.544), (-.28, -1.808, 6.121), .069, ivory)
    m.box((0, 0, 6.828), (3.539, 3.566, .412), 'bf573a')
    m.lathe((0, 0, 0), [(7., 2.343), (7.962, 1.12), (9.858, .12)], sea, n=8)
    m.ball((0, 0, 9.856), (.311, .311, .311), gold)
    m.basis = place()
    for i in range(12):
        x = rand(-10.77, 9.58)
        foliage(m, x, 3.379, 5.481 if x > -6.1 else 1.9, rand(1.13, 2), tall=True)
    pier(m, -2.715, -5.729, 1.488)
    pier(m, 5.155, -5.201, 1.488)
    bunting(m, (-8.1, -5, 4.594), (4, -5, 5.039), 1.938, 15)
    # Arched stone viaduct with a raised keystone on each span.
    for i in range(4):
        m.basis = place(-12.974-6*i, .074, 0)
        m.box((0, 0, .707), (1.263, 1.885, 3.25), rock[1])
        m.box((0, 0, 2.35), (1.655, 2.223, .318), linen)
        arch = [(-3+2.414*cos(pi*j/14), 2.312+2.584*sin(pi*j/14)) for j in range(15)]
        m.cutout([*arch, (-6, 2.312), (-6, 5.61), (0, 5.61), (0, 2.312)], 0, 1.785, rock[2])
        for j, (a, b) in enumerate(zip(arch, arch[1:])):
            m.rod((a[0], -.88, a[1]), (b[0], -.88, b[1]), .167, ivory if j % 2 else linen)
        m.box((-3, 0, 5.592), (6, 2.054, .316), ivory)
        m.box((-3, -.944, 5.898), (6, .208, .48), wine)
    m.box((-6, 0, .707), (1.347, 1.885, 3.25), rock[1])
    m.basis = place()
    isle(m, -37, 1, 7.736, 5.227, 5.827)
    for i in range(7):
        foliage(m, rand(-42, -34), rand(-1, 2), 5.61, rand(.96, 2.24), tall=True)
    m.finish((16.5, 61, -.55), ao=.969)


def balloon(name, position, tint, trim):
    m = Batch(name)
    # Curved fabric gores. Their shared boundaries indent the envelope.
    profile = [(1.48, .45), (2.02, .74), (3.078, 1.543), (3.889, 1.948),
               (4.681, 2.061), (5.425, 1.922), (6.087, 1.45), (6.56, .796), (6.709, .12)]
    for i in range(14):
        arc = [(tau*(i+j/4)/14, 1-.036*abs(j/2-1)**2) for j in range(5)]
        rings = [[(k*r*cos(t), k*r*sin(t), h) for t, k in arc] for h, r in profile]
        faces = [(j, j+1, j+6, j+5) for j in range(len(rings)*5-5) if j % 5 != 4]
        m.shape([v for ring in rings for v in ring], faces, tint if i % 2 else ivory, matte, True)
    m.disk((0, 0, 6.702), .249, .093, trim)
    m.disk((0, 0, 1.49), .497, .177, trim)
    m.disk((0, 0, 1.41), .448, .119, gold)
    for i in (-1, 1):
        for j in (-1, 1):
            m.rod((.379*i, .379*j, .326), (.279*i, .279*j, 1.466), .026, umber)
    m.box((0, 0, .224), (.731, .731, .502), oak)
    m.box((0, 0, .451), (.867, .867, .147), gold)
    m.finish(position, ao=.288)


def sailboat():
    m = Batch('Sloop')
    m.loft([[(-1.72, -.483, 0), (.975, -.361, 0), (1.755, 0, 0), (.975, .361, 0), (-1.72, .483, 0)],
            [(-1.92, -.696, .644), (.884, -.704, .644), (2.628, 0, .882), (.884, .704, .644), (-1.92, .696, .644)]], cherry)
    m.box((-.465, 0, .672), (3.058, 1.468, .157), ivory)
    m.disk((0, 0, 2.762), .048, 4.075, oak, n=8)
    m.cutout([(-.072, 4.546), (-1.772, 1.113), (-.084, 1.062)], 0, .073, ivory)
    m.cutout([(.14, 4.152), (.193, 1.167), (2.113, 1.16)], 0, .077, gold)
    m.cutout([(-.071, 4.761), (-1.063, 4.613), (-.071, 4.421)], 0, .082, cherry)
    m.finish((-5.681, 24, -.677), ao=.357)


def verge():
    """Repeatable six metre bank with low shrubs and flowers facing the flight path."""
    m = Batch('Verge')
    for j in range(14):
        x = -3 + 6*j/14
        r = rand(.32, .67)
        m.ball((x, rand(-.12, .53), r*.23), (r*1.14, r, r*.66), rng.choice(greens[1:]),
               n=7, rows=4, smooth=False)
    for j in range(37):
        m.basis = place(rand(-3, 3), rand(-.8, -.1), .021, turn=rand(-.64, .64))
        for side in [-1, 1]:
            m.cutout([(0, 0), (side*.21, .113), (side*rand(.214, .392), rand(.26, .58)),
                      (side*.091, .251)], 0, .041, rng.choice(greens[2:]))
    for j in range(16):
        x, y, h = rand(-2.99, 2.99), rand(-.63, -.31), rand(.36, .917)
        m.basis = place(x, y, 0)
        m.rod((0, 0, 0), (0, 0, h), .015, greens[0], n=4)
        center = place(x, y, h, turn=rand(-.47, .47), tilt=rand(-.983, -.17), scale=rand(.79, 1.22))
        color = rng.choice([ivory, 'fffdf2', 'fffdf2', 'ff6b79', 'ffb70c'])
        for k in range(6):
            m.basis = center @ place(bank=k*pi/3)
            m.cutout([(-.013, .022), (-.057, .11), (-.028, .148), (.028, .148),
                      (.057, .11), (.014, .022)], 0, .014, color)
        m.basis = center
        m.disk((0, -.018, 0), .052, .058, amber if color == 'ffb70c' else gold, n=7, axis='y')
    tile = m.finish((-4.186, 3.8, 0), ao=.46)
    for i, x in enumerate([-22, -16, -10, 2, 8, 14, 20]):
        link('Border' + str(i), tile.data, (x, 3.85, 0))


def display_base():
    # Standalone tabletop composition. The browser extends this with its own moving water/terrain.
    m = Batch('Diorama')
    m.box((0, 37, -1.236), (96, 84, 1.368), '2bbabb', enamel, 1.36)
    m.box((0, 37, -2.367), (96, 84, 1.302), navy, matte, 1.28)
    m.box((0, 37, -1.946), (96.204, 84.12, .22), gold, brass, 1.28)
    m.box((0, .2, -.403), (95.96, 10.386, .807), '8bbf47', matte, .355)
    for i in range(43):
        x = -46+2.15*i
        foliage(m, x, rand(69, 75), -.683, rand(2.568, 5.086), tall=i % 2 == 0)
    for i in range(120):
        m.box((rand(-44, 44), rand(9, 65), -.546), (rand(.44, 2), .12, .02), '8be6d8')
    m.finish()
    cam = link('Postcard', bpy.data.cameras.new('Postcard'), (0, -36.44, 11.5))
    cam.rotation_euler = (Vector((0, 15, 7.56))-cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = 33
    scene.camera = cam


courier()
signal_station()
lighthouse()
windmill()
township()
balloon('Sunrise', (-25, 56, 14.567), cherry, wine)
balloon('Marigold', (32.5, 48, 17.5), gold, amber)
sailboat()
verge()
display_base()
bpy.ops.export_scene.gltf(
    filepath=str(OUTPUT), export_format='GLB', export_yup=True, export_vertex_color='ACTIVE',
    export_animations=False, export_cameras=True, export_lights=False, export_texcoords=False,
)
print('Sky Post:', OUTPUT.stat().st_size, 'bytes')
