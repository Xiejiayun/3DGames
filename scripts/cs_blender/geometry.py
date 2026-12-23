"""Small geometry workshop. Lengths are metres, authored in the game's X/Y-up/Z frame."""
import json
import math
import random
from math import cos, sin, pi, tau
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "games/assets/cs"
ART = ROOT / "art/cs"
for folder in (OUT, ART):
    folder.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
random.seed(272)
rng = random.uniform


def material(name, metal, rough):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    surface = tree.nodes.get("Principled BSDF")
    surface.inputs['Metallic'].default_value = metal
    surface.inputs['Roughness'].default_value = rough
    node = tree.nodes.new("ShaderNodeVertexColor")
    node.layer_name = "Pigment"
    node.location = (-480, 120)
    tree.links.new(node.outputs['Color'], surface.inputs['Base Color'])
    return mat


stone = material("Mineral", .035, .83)
metal = material("Anodized", .45, .39)
glass = material("Glazing", .34, .15)
light = material("Lantern", .04, .35)
cloth = material("Tailoring", .025, .8)
complexion = material("Complexion", 0, .54)
optics = material("Visor", .43, .17)


def blender(xyz):
    x, y, z = xyz
    return x, -z, y


def tint(value, factor):
    return ''.join(f'{min(255,round(c*factor)):02x}' for c in bytes.fromhex(value))


class Mesh:
    def __init__(self, name, default=stone):
        self.name, self.default = name, default
        self.smooth = default in (cloth, complexion, optics)
        self.v, self.f, self.colors, self.indices, self.slots = [], [], [], [], []
        self.frame = (0, 0, 0, 0)

    def local(self, x=0, y=0, z=0, yaw=0):
        self.frame = (x, y, z, yaw)

    def point(self, x, y, z):
        u, v, w, a = self.frame
        return blender((u + x*cos(a) + z*sin(a), v+y, w + z*cos(a) - x*sin(a)))

    def part(self, verts, faces, color, mat=None):
        mat = mat or self.default
        if mat not in self.slots:
            self.slots.append(mat)
        base = len(self.v)
        self.v.extend(self.point(*v) for v in verts)
        self.colors.extend([color]*len(verts))
        self.f.extend([tuple(base+i for i in f) for f in faces])
        self.indices.extend([self.slots.index(mat)]*len(faces))

    def rings(self, rows, color, mat=None, caps=True):
        n = len(rows[0])
        verts = [v for row in rows for v in row]
        faces = []
        for j in range(0, len(verts)-n, n):
            for i in range(n):
                a, b = i+j, (i+1) % n+j
                faces.append((a, a+n, b+n, b))
        if caps:
            faces.extend([tuple(range(n)), tuple(reversed(range(len(verts)-n, len(verts))))])
        self.part(verts, faces, color, mat)

    def box(self, x, y, z, w, h, d, color, mat=None, yaw=0, bevel=0):
        a, b, c = w/2, h/2, d/2
        e = min(bevel, a*.8, b*.8, c*.8)
        def row(v, inset):
            r, s, k = a-inset, c-inset, max(.0002, e-inset)
            pts = [(-r,-s), (r,-s), (r,s), (-r,s)]
            if e:
                pts = [(-r+k,-s), (r-k,-s), (r,-s+k), (r,s-k), (r-k,s), (-r+k,s), (-r,s-k), (-r,-s+k)]
            return [(x+u*cos(yaw)+t*sin(yaw), y+v, z+t*cos(yaw)-u*sin(yaw)) for u,t in pts]
        rows = [row(-b,0), row(b,0)] if not e else [row(-b,e*.8), row(-b+e,0), row(b-e,0), row(b,e*.8)]
        self.rings(rows, color, mat)

    def loft(self, x, y, z, profile, color, mat=None, n=12, phase=0, caps=True):
        rows = []
        for v, r, *rest in profile:
            s, u, t = (rest + [0,0,0])[:3]
            rows.append([(x+u+r*cos(i*tau/n+phase), y+v, z+t+(s or r)*sin(i*tau/n+phase)) for i in range(n)])
        self.rings(rows, color, mat, caps)

    def cyl(self, x, y, z, r, h, color, mat=None, n=12):
        self.loft(x,y,z,[(-h/2,r),(h/2,r)],color,mat,n)

    def oval(self, x, y, z, a, b, c, color, mat=None, n=10, rows=7):
        profile = []
        for i in range(rows+1):
            k = (i/rows-.5)*(pi-.08)
            profile.append((b*sin(k),a*cos(k),c*cos(k)))
        self.loft(x,y,z,profile,color,mat,n)

    def beam(self, p, q, r, color, mat=None, n=6, end=None):
        p, q = Vector(p), Vector(q)
        axis = (q-p).normalized()
        cross = Vector((1,0,0)) if abs(axis.x) < .85 else Vector((0,1,0))
        u = axis.cross(cross).normalized()
        v = u.cross(axis)
        rows = [[at + (u*cos(tau*(i+.5)/n)+v*sin(tau*(i+.5)/n))*radius
                 for i in range(n)] for at,radius in ((p,r),(q,end or r))]
        self.rings(rows, color, mat)

    def path(self, points, radius, color, mat=None, n=6):
        for p,q in zip(points,points[1:]):
            self.beam(p,q,radius,color,mat,n)

    def text(self, text, x, y, z, size, color, mat=None, front=1):
        # Blender outlines become mesh lettering so no font is needed at runtime.
        data = bpy.data.curves.new("Type", 'FONT')
        data.body = text
        data.align_x = 'CENTER'
        data.align_y = 'CENTER'
        data.size = size
        data.resolution_u = 2
        data.extrude = .003
        obj = bpy.data.objects.new("Type", data)
        scene.collection.objects.link(obj)
        mesh = obj.to_mesh()
        self.part([(x + front*p.co.x, y + p.co.y, z + front*p.co.z) for p in mesh.vertices],
                  [tuple(p.vertices) for p in mesh.polygons], color, mat)
        obj.to_mesh_clear()
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.curves.remove(data)

    def build(self, collection, at=(0,0,0), radius=0, parent=None):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.v, [], self.f)
        for m in self.slots:
            me.materials.append(m)
        me.polygons.foreach_set('material_index', self.indices)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(me)
        bm.free()
        if self.smooth:
            # Blend curved surfaces but preserve any sharp steps and seams.
            for face in me.polygons:
                face.use_smooth = True
            me.set_sharp_from_angle(angle=math.radians(49))
        me.update()
        attr = me.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain='POINT')
        palette = {c:tuple(k/255 for k in bytes.fromhex(c)) for c in set(self.colors)}
        if radius:
            bvh = BVHTree.FromPolygons(self.v, [tuple(p.vertices) for p in me.polygons])
            samples = [Vector((cos(i*2.4),sin(i*2.4),.55+i%3*.54)).normalized() for i in range(7)]
            skip = {i for p in me.polygons if self.slots[p.material_index] == light for i in p.vertices}
        for i,c in enumerate(self.colors):
            gain = 1
            if radius and i not in skip:
                v = me.vertices[i]
                origin = v.co+v.normal*(radius*.003)
                rot = v.normal.to_track_quat('Z','Y')
                for d in samples:
                    hit = bvh.ray_cast(origin, rot @ d, radius)[3]
                    if hit is not None:
                        gain -= (1-hit/radius)*.048
            attr.data[i].color_srgb = tuple(ch*gain for ch in palette[c])+(1,)
        obj = bpy.data.objects.new(self.name, me)
        collection.objects.link(obj)
        obj.parent = parent
        obj.location = blender(at)
        return obj


def empty(group, name, at=(0,0,0), parent=None):
    root = bpy.data.objects.new(name, None)
    group.objects.link(root)
    root.empty_display_size = .15
    root.parent = parent
    root.location = blender(at)
    return root


class Pack:
    def __init__(self, name, plan=None):
        self.name = name
        self.collection = bpy.data.collections.new(name)
        scene.collection.children.link(self.collection)
        self.root = empty(self.collection, name+"Root")
        self.plan = plan
        self.parts = {}

    def mesh(self, name, default=stone):
        if name not in self.parts:
            self.parts[name] = Mesh(self.name+"_"+name, default)
        return self.parts[name]

    def export(self, at):
        if self.plan:
            self.root['layout'] = json.dumps(self.plan,separators=(',',':'))
        for part in self.parts.values():
            part.build(self.collection, radius=1.65, parent=self.root)
        bpy.ops.object.select_all(action='DESELECT')
        for obj in self.collection.all_objects:
            obj.select_set(True)
        bpy.ops.export_scene.gltf(filepath=str(OUT/(self.name+'.glb')), export_format='GLB',
            use_selection=True, export_yup=True, export_vertex_color='ACTIVE', export_extras=True,
            export_meshopt_compression_enable=True, export_meshopt_extension='EXT_meshopt_compression',
            export_animations=False, export_cameras=False, export_lights=False, export_texcoords=False)
        # The editable .blend spreads the three sites across the design table.
        self.root.location = blender(at)


class Site(Pack):
    def __init__(self, name, width, depth, spawn, camera, people, exit_point, caches, relay=None):
        super().__init__(name,dict(bounds=[width,depth],spawn=spawn, camera=camera,people=people,
                                  exit=exit_point, caches=caches, relay=relay, boxes=[],ramps=[]))
        self.w = width/2
        self.d = depth/2
        self.landings = []

    def routes(self, cache, seconds, start, cargo, finish, alternate_cache, alternate_seconds, second_exit=None):
        """Both stories share the scenery, but enter, visit and leave different places."""
        self.plan.update(cache=cache, seconds=seconds, secondExit=second_exit,
                         delivery=dict(spawn=start, cargo=cargo, exit=finish,
                                       cache=alternate_cache, seconds=alternate_seconds))
        self.landings.extend([cache, start[:2], *cargo, finish, alternate_cache])
        if second_exit:
            self.landings.append(second_exit)

    def block(self,x,z,w,d,h,color="b88551",base=0):
        # Shared dimensions for authored geometry, minimap and collision volume.
        self.plan["boxes"].append([x,z,w,d,h,base,color])

    def wall(self):
        for s in [-1,1]:
            self.block((self.w+.5)*s,0,1,2*self.d,18,"637c8c")
            self.block(0,(self.d+.5)*s,2*self.w+2,1,18,"637c8c")

    def ramp(self, m, x0, x1, z, w, h, col, trim):
        length = x1 - x0
        self.plan["ramps"].append([x0,x1,z,w,h])
        if h > 2.4:
            self.landings.extend([[x0-math.copysign(1,length),z],
                                  [x0+length/3,z,h/3], [x0+length*2/3,z,h*2/3],
                                  [x1+math.copysign(1,length),z,h]])
        m.part([(x0,0,z-w/2),(x0,0,z+w/2),(x1,0,z+w/2),(x1,0,z-w/2),
                (x1,h,z+w/2),(x1,h,z-w/2)], [(0,1,2,3),(0,5,4,1),(0,3,5),(1,4,2),(2,4,5,3)], col)
        for side in [-1,1]:
            m.beam((x0,.045,z+side*(w/2-.08)),(x1,h+.045,z+side*(w/2-.08)),.065,trim,n=4)
        for i in range(1, int(abs(length))):
            x, y = x0+i*length/int(abs(length)), h*i/int(abs(length))
            m.box(x,y+.015,z,.095,.04,w-.12,trim)

    def pins(self, xs, zs, extra, posts):
        # The first pins are gameplay landmarks. Fill in the surrounding streets,
        # deliberately omitting any point embedded in the scenery.
        pins = []
        for p in [self.plan["spawn"][:2], self.plan["classicSpawn"][:2], *self.plan["people"],
                  self.plan["exit"], *self.plan["caches"],
                  *([self.plan["relay"]] if self.plan["relay"] else []), *self.landings, *extra, *posts]:
            if not any(math.dist((p+[0])[:3], (q+[0])[:3])<.2 for q in pins):
                pins.append(p)
        for z in zs:
            for x in xs:
                if any(base < 1.85 and abs(x-a)<w/2+.6 and abs(z-b)<d/2+.6
                       for a,b,w,d,h,base,col in self.plan["boxes"]):
                    continue
                if any(min(a,b)-.6<x<max(a,b)+.6 and abs(z-c)<w/2+.6 for a,b,c,w,h in self.plan["ramps"]):
                    continue
                if not any(math.hypot(x-p[0],z-p[1])<2 for p in pins):
                    pins.append([x,z])
        self.plan['pins'] = pins
        self.plan['posts'] = posts
