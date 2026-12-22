"""Small Blender mesh workshop. Dimensions are metres in game space (+Y up, +Z nose).
Parts keep articulated origins. Geometry batches by surface inside each movable part.
"""
from collections import defaultdict
from math import cos, sin, tau, sqrt, pi
from pathlib import Path
import bpy
from mathutils import Vector as V, Matrix, Quaternion
from mathutils.bvhtree import BVHTree

X, Y, Z = V((1,0,0)), V((0,1,0)), V((0,0,1))
ORIGIN = V((0,0,0))
OUT = Path('output/playwright/kart-dev')
OUT.mkdir(parents=True, exist_ok=True)


def linear(c):
    return tuple((v/255/12.92 if v <= 10 else ((v/255+.055)/1.055)**2.4)
                 for v in bytes.fromhex(c.lstrip('#'))) if isinstance(c, str) else c


def blender(v):
    return (v[0], -v[2], v[1])


def frame(axis):
    w = V(axis).normalized()
    u = (Y if abs(w.y) < .91 else Z).cross(w).normalized()
    return u, w.cross(u), w


def spow(x, power):
    return (1 if x >= 0 else -1) * abs(x)**power


def mat(name, metal=0., rough=.5, color='ffffff', texture=None, emission=0.):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    shader = nt.nodes.get('Principled BSDF')
    for k, v in [('Metallic',metal),('Roughness',rough),('Base Color',(*linear(color),1.))]:
        shader.inputs[k].default_value = v
    if emission:
        shader.inputs['Emission Color'].default_value = (*linear(color),1.)
        shader.inputs['Emission Strength'].default_value = emission
    if texture:
        image = nt.nodes.new('ShaderNodeTexImage')
        image.image = bpy.data.images.load(str(Path(texture).resolve()), check_existing=True)
        nt.links.new(image.outputs['Color'], shader.inputs['Base Color'])
    return m


class Batch:
    def __init__(self):
        self.v, self.f, self.c, self.uv, self.smooth = [], [], [], [], []

    def add(self, pts, faces, color, uv=None, smooth=True):
        base = len(self.v)
        self.v.extend(blender(p) for p in pts)
        self.c.extend([linear(color)]*len(pts) if not callable(color)
                      else [linear(color(i,p)) for i,p in enumerate(pts)])
        if uv is not None:
            self.uv.extend([(base+i, coord) for i,coord in enumerate(uv)])
        for f in faces:
            self.f.append(tuple(base+i for i in f))
            self.smooth.append(smooth)


class Part:
    def __init__(self, name, pivot=(0,0,0), parent=None):
        self.name = name
        self.parts = defaultdict(Batch)
        self.pivot = V(pivot)
        self.parent = parent
        self.obj = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(self.obj)
        if parent:
            self.obj.parent = parent.obj
        self.obj.location = blender(self.pivot - (parent.pivot if parent else ORIGIN))
        all_parts.append(self)

    def add(self, m, *args, **kwargs):
        self.parts[m].add(*args, **kwargs)

    def grid(self, m, col, rows, cols, point, *, flip=False, loop=False, uv=None, smooth=True):
        vs, fs, tex = [], [], []
        n = cols if loop else cols+1
        for r in range(rows+1):
            for j in range(n):
                vs.append(point(r/rows,j/cols))
                if uv:
                    tex.append(uv(r/rows,j/cols))
                if r < rows and (j < cols):
                    a = r*n+j
                    b = r*n+(j+1)%n
                    ids = (a,a+n,b+n,b)
                    fs.append(ids[::-1] if flip else ids)
        self.add(m,vs,fs,col,tex if uv else None,smooth)

    def box(self,m,col,pos,size,b=0,rot=None):
        """Rounded castings, using inset grids to keep broad faces flat."""
        c = V(pos)
        h = [s*.5 for s in size]
        b = min(b,min(h)*.96)
        q = Matrix.Identity(3) if rot is None else rot
        for k in range(3):
            i,j=(k+1)%3,(k+2)%3
            n=3 if b else 1
            for side in (-1,1):
                def point(r,t):
                    a=[0,0,0]
                    a[k]=side*h[k]
                    for v,f in ((i,r),(j,t)):
                        a[v]=(-h[v],-h[v]+b,h[v]-b,h[v])[round(f*3)]
                    if b:
                        inner=V([max(b-h[z],min(h[z]-b,x)) for z,x in enumerate(a)])
                        p=inner+(V(a)-inner).normalized()*b
                    else:
                        p=V(a)
                    return c+q@p
                self.grid(m,col,n,n,point,flip=side<0,smooth=bool(b))

    def ell(self,m,col,pos,size,seg=16,rings=10,rot=None):
        c=V(pos)
        q = Matrix.Identity(3) if rot is None else rot
        def point(r,t):
            a=(r-.5)*(pi-.001)
            return c+q@V((size[0]*cos(a)*cos(t*tau),size[1]*sin(a),size[2]*cos(a)*sin(t*tau)))
        self.grid(m,col,rings,seg,point,loop=True)

    def lathe(self,m,col,center,axis,profile,n=20,uv=None,smooth=True):
        """Surface of revolution. Profile is a list of (axial offset, radius)."""
        u,v,w=frame(axis)
        c=V(center)
        def point(r,t):
            z,rad=profile[round(r*(len(profile)-1))]
            return c+w*z+(u*cos(t*tau)+v*sin(t*tau))*rad
        self.grid(m,col,len(profile)-1,n,point,flip=True,loop=not uv,uv=uv,smooth=smooth)

    def rod(self,m,col,a,b,r,n=10,r2=None,cap=True,smooth=True):
        a,b=V(a),V(b)
        u,v,w=frame(b-a)
        ring=[u*cos(i*tau/n)+v*sin(i*tau/n) for i in range(n)]
        pts=[a+x*r for x in ring]+[b+x*(r2 if r2 is not None else r) for x in ring]
        faces=[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
        self.add(m,pts,faces,col,smooth=smooth)
        if cap:
            self.add(m,pts,[range(n-1,-1,-1),range(n,2*n)],col,smooth=False)

    def tube(self,m,col,points,r,n=8,close=False):
        pts=list(map(V,points))
        verts,faces=[],[]
        ref=None
        for i,p in enumerate(pts):
            a=pts[i-1] if i or close else p
            b=pts[(i+1)%len(pts)] if i<len(pts)-1 or close else p
            w=(b-a).normalized()
            if ref is None:
                u,v,_=frame(w)
            else:
                u=(ref-w*ref.dot(w)).normalized()
                v=w.cross(u)
            ref=u
            radius=r[i] if isinstance(r,(tuple,list)) else r
            verts.extend(p+(u*cos(tau*j/n)+v*sin(tau*j/n))*radius for j in range(n))
            if i!=len(pts)-1 or close:
                for j in range(n):
                    s=i*n
                    t=(i+1)%len(pts)*n
                    faces.append((s+j,s+(j+1)%n,t+(j+1)%n,t+j))
        self.add(m,verts,faces,col)

    def ring(self,m,col,c,axis,r,tube,n=24,sides=6):
        profile=[(tube*sin(tau*i/sides),r+tube*cos(tau*i/sides)) for i in range(sides+1)]
        self.lathe(m,col,c,axis,profile,n)

    def panel(self,m,col,center,right,up,uv=(0,0,1,1)):
        """Decal / sign, with atlas rectangle specified top down."""
        c,u,v=V(center),V(right)*.5,V(up)*.5
        x,y,x2,y2=uv
        self.add(m,[c-u-v,c+u-v,c+u+v,c-u+v],[(0,1,2,3)],col,
                 [(x,1-y2),(x2,1-y2),(x2,1-y),(x,1-y)])


all_parts=[]


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    all_parts.clear()


def build_meshes(ao_rays=0, reach=.48, floor=True):
    """Bake short-range occlusion into vertex colours before splitting animated nodes."""
    if ao_rays:
        points,faces=[],[]
        for part in all_parts:
            for batch in part.parts.values():
                offset=len(points)
                points.extend(batch.v)
                faces.extend(tuple(offset+i for i in f) for f in batch.f)
        tree=BVHTree.FromPolygons(points,faces)
        rays=[V((cos(i*2.39996)*sqrt((i+.5)/ao_rays),sin(i*2.39996)*sqrt((i+.5)/ao_rays),
                 sqrt(1-(i+.5)/ao_rays))) for i in range(ao_rays)]
        def visibility(pos,normal):
            if normal.length_squared < .01:
                return .85
            basis=Z.rotation_difference(normal)
            origin=pos+normal*.002
            cover=0.
            for ray in rays:
                d=basis@ray
                hit=tree.ray_cast(origin,d,reach)[3]
                if floor and d.z<-.001:
                    hit=min(hit or reach, max(0.,-origin.z/d.z))
                if hit is not None:
                    cover+=(1-hit/reach)**1.6
            return max(.16,1.-.94*cover/ao_rays)**1.22

    for part in all_parts:
        for surface,b in part.parts.items():
            mesh=bpy.data.meshes.new(part.name+' '+surface.name)
            mesh.from_pydata(b.v,[],b.f)
            mesh.polygons.foreach_set('use_smooth',b.smooth)
            mesh.update()
            if b.uv:
                coords=dict(b.uv)
                layer=mesh.uv_layers.new(name='Atlas')
                layer.data.foreach_set('uv',[v for loop in mesh.loops for v in coords.get(loop.vertex_index,(0,0))])
            colors=mesh.color_attributes.new(name='Finish',type='FLOAT_COLOR',domain='POINT')
            values=[]
            for i,vertex in enumerate(mesh.vertices):
                shade=visibility(vertex.co,vertex.normal) if ao_rays else 1.
                values.extend(x*shade for x in b.c[i])
                values.append(1.)
            colors.data.foreach_set('color',values)
            mesh.color_attributes.active_color=colors
            mesh.materials.append(surface)
            obj=bpy.data.objects.new(mesh.name,mesh)
            bpy.context.collection.objects.link(obj)
            obj.parent=part.obj
            obj.location=tuple(-x for x in blender(part.pivot))
    bpy.context.view_layer.update()


def save(name, **kwargs):
    build_meshes(**kwargs)
    path=OUT/(name+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(path.resolve()), export_format='GLB', export_yup=True,
        export_extras=True, export_texcoords=True, export_normals=True, export_animations=False,
        export_cameras=False, export_lights=False, export_vertex_color='ACTIVE',
        export_all_vertex_colors=True, export_active_vertex_color_when_no_material=True)
    print(name,path.stat().st_size,'bytes',sum(len(m.polygons) for m in bpy.data.meshes),'polygons')
