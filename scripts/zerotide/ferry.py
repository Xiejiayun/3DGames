"""Blender 5.3.1. One local mesh, +X bow, Y-up in glTF, Z-up in the .blend.

Input is the lossless ferry extraction of 87dbbb4. Named vertex groups below are
contiguous parts in that exact build, not guesses based on another glTF export.
The game keeps separate LOD index streams inside its script. Write the evaluated
vertices into the original 32-byte records to retain index identity and _FINISH.
"""
import hashlib
import json
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2] / 'output' / 'playwright' / 'zerotide'
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SOURCE = Path(ARGS[0]).resolve() if ARGS else ROOT / 'ferry-source' / 'ferry.glb'
OUT = Path(ARGS[1]).resolve() if len(ARGS) > 1 else ROOT / 'model' / 'ferry'
ORIGINAL = '7aa2b1ad44646509e5308777c10c375848d2fd4901af6f023e8be85775a2015f'
HASH = lambda data: hashlib.sha256(data).hexdigest()
DATA = SOURCE.read_bytes()
if HASH(DATA) != ORIGINAL:
    raise ValueError('Expected the original single-node ferry.glb from 87dbbb4')
OUT.mkdir(parents=True, exist_ok=True)
MODEL, BLEND, DONE = [OUT / name for name in ('ferry.glb', 'ferry.blend', 'done.json')]
if any(p.exists() for p in [MODEL, BLEND, DONE]):
    raise FileExistsError('Choose a fresh output directory')
length = struct.unpack_from('<I', DATA, 12)[0]
gltf = json.loads(DATA[20:20+length])
meta = gltf['scenes'][0]['extras']
palette, roles = meta['pal'], meta['keys']
ibo = 28 + length
vbo = ibo + gltf['bufferViews'][1]['byteOffset']
index_count, vertex_count = [a['count'] for a in gltf['accessors'][:2]]
assert len(gltf['nodes']) == 1 and gltf['nodes'][0]['name'] == 'ferry'
assert vertex_count == 25326 and index_count == 63318
assert gltf['nodes'][0]['extras']['ranges'] == [43434, 35676]
triangles = list(struct.iter_unpack('<3H', DATA[ibo:ibo + index_count*2]))
basis = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
xyz, normals, finish = [], [], []
for i in range(vertex_count):
    x, y, z, nx, ny, nz, occ, rough, metal, role = struct.unpack_from('<6f4x4B', DATA, vbo + 32*i)
    xyz.append(basis @ Vector((x, y, z)))
    normals.append(basis @ Vector((nx, ny, nz)))
    finish.append((occ, rough, metal, role))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
mesh = bpy.data.meshes.new('ferry')
mesh.from_pydata(xyz, [], triangles)
mesh.update()
obj = bpy.data.objects.new('ferry', mesh)
scene.collection.objects.link(obj)
obj['ranges'] = gltf['nodes'][0]['extras']['ranges']
obj['source_sha256'] = ORIGINAL
obj['orientation'] = '+X bow, Z up, world origin at the original game anchor'
changed = set()


def part(name, start, count, expected, linear, translation, paint=None):
    """Affine local edit in the glTF basis. Normals transform by inverse transpose."""
    group = obj.vertex_groups.new(name=name)
    indices = list(range(start, start + count))
    group.add(indices, 1.0, 'REPLACE')
    transform = basis @ linear @ basis.transposed()
    normal_transform = transform.inverted().transposed()
    offset = basis @ Vector(translation)
    for idx in indices:
        assert idx not in changed and roles[finish[idx][3]] == expected, (name, idx)
        changed.add(idx)
        vert = mesh.vertices[idx]
        vert.co = transform @ vert.co + offset
        normals[idx] = (normal_transform @ normals[idx]).normalized()
        if paint:
            finish[idx] = (*paint[1:], roles.index(paint[0]))


def around(name, start, count, expected, scale, pivot, delta, paint=None):
    mat = Matrix.Diagonal(Vector(scale))
    off = Vector(pivot) - mat @ Vector(pivot) + Vector(delta)
    part(name, start, count, expected, mat, off, paint)


# Paired civil exhausts, swept slightly aft. The first is taller. Keep all
# five pieces of each stack together, including the white identification band.
for j, (height, shift) in enumerate([(1.65, -.18), (1.38, .04)]):
    mat = Matrix(((1, -.32, 0), (0, height, 0), (0, 0, 1.06)))
    off = (.32 * 2.442 + shift, 2.442 * (1 - height), 0)
    for start, count, role in [(1090, 48, 'orange'), (2496, 48, 'black'),
                               (11062, 64, 'white'), (21134, 64, 'tempered'), (24782, 64, 'tar')]:
        # Original trim is 0.005 wider than a coarser 12-sided wall and clips
        # through it. Recenter the collar and leave clearance at all angles.
        transform, shift_xyz = mat, off
        if role == 'white':
            center = Vector((-2.801 + .999*j, 3.167, 0))
            scale = Matrix.Diagonal(Vector((1.065, 1.08, 1.065)))
            transform = mat @ scale
            shift_xyz = Vector(off) + mat @ (center - scale @ center + Vector((.011, 0, 0)))
        part(f'Stack {j+1} / {role}', start+j*count, count, role, transform, shift_xyz)

# A dark backing keeps the warm transverse rescue light distinct from the roof.
# Reuse existing luminous material roles. No shader changes or new light draws.
around('Pilot house visor', 7322, 80, 'white', (1.04, 1.1, 1.08),
       (2.48, 3.52, 0), (0, 0, 0))
around('Signal housing', 1266, 80, 'orange', (3.15, .66, 1.33),
       (.264, 2.453, 0), (2.03, 1.062, 0), ('steelBlue', 250, 119, 80))
around('Mast foot', 13062, 64, 'steel', (1.45, 1, 1.45),
       (2.483, 3.5, 0), (0, 0, 0))
around('Rescue light bar', 7402, 48, 'white', (3.55, 1.75, 2.01),
       (2.483, 4.338, 0), (0, .02, 0), ('sodium', 255, 61, 0))
# +X bow cross +Y up points to starboard (+Z). Preserve mounting points and
# put the green lens to starboard, red to port.
for j, (side, original, role, at) in enumerate([(1, 'ruby', 'jadeLight', 20862),
                                                (-1, 'jadeLight', 'ruby', 24734)]):
    pivot = (3.36, 3.51, side * 1.308)
    around('Navigation housing ' + role, 20346 + 248*j, 48, 'iron',
           (1.3, 2.02, 2.05), pivot, (-.05, 0, 0))
    around('Navigation lens ' + role, at, 48, original, (3.18, 3.3, 2.69),
           (3.399, 3.589, side * 1.33), (-.07, .09, 0), (role, 255, 61, 0))

# The original boat already carries 317. Turn its tiny deck stencil to face
# the tactical camera and separate it from the orange deck with an ivory hatch.
around('Number board', 1186, 80, 'orange', (.87, 1, 2.85),
       (.26, 2.454, 0), (-.39, 0, 0), ('ivory', 255, 125, 36))
part('Original 317 stencil', 20802, 60, 'iron',
     Matrix(((0, 0, -2.45), (0, 1, 0), (3.57, 0, 0))),
     (-.13, .006, 1.307), ('black', 245, 164, 0))

mesh.update()
mesh.normals_split_custom_set_from_vertices(normals)
# Preserve all of the original packed finish values for subsequent Blender work.
coats = mesh.color_attributes.new(name='_FINISH', type='FLOAT_COLOR', domain='POINT')
for i, values in enumerate(finish):
    coats.data[i].color = tuple(v / 255.0 for v in values)
materials = {}
for face in mesh.polygons:
    occ, rough, metal, role = finish[face.vertices[0]]
    assert all(finish[v][3] == role for v in face.vertices)
    key = roles[role]
    if key not in materials:
        mat = bpy.data.materials.new(key)
        mat.use_nodes = True
        color = tuple(c / 255.0 for c in palette[key]) + (1,)
        mat.diffuse_color = color
        bsdf = mat.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Base Color'].default_value = color
        bsdf.inputs['Metallic'].default_value = metal / 255.0
        bsdf.inputs['Roughness'].default_value = rough / 255.0
        if key in ('ruby', 'jadeLight', 'sodium'):
            bsdf.inputs['Emission Color'].default_value = color
            bsdf.inputs['Emission Strength'].default_value = 1.445
        materials[key] = len(mesh.materials)
        mesh.materials.append(mat)
    face.material_index = materials[key]
    face.use_smooth = True
mesh.update()
# A separate studio collection is excluded from the local GLB.
studio = bpy.data.collections.new('Studio | preview only')
scene.collection.children.link(studio)
cam = bpy.data.objects.new('Tactical camera', bpy.data.cameras.new('Tactical camera'))
studio.objects.link(cam)
cam.data.type = 'ORTHO'
cam.data.ortho_scale = 15.8
cam.location = (6, -18, 18)
cam.rotation_euler = (Vector((0, 0, 1.3)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam
for name, loc, power, size in [('Key', (2, -5, 12), 1750, 8), ('Rim', (-6, 5, 8), 1100, 6)]:
    light = bpy.data.objects.new(name, bpy.data.lights.new(name, 'AREA'))
    studio.objects.link(light)
    light.location = loc
    light.rotation_euler = (-light.location).to_track_quat('-Z', 'Y').to_euler()
    light.data.energy, light.data.shape, light.data.size = power, 'DISK', size
scene.world = bpy.data.worlds.new('Harbour')
scene.world.color = (.047, .113, .155)
scene.render.resolution_x, scene.render.resolution_y = 1280, 720
scene.render.resolution_percentage = 100
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
scene.cycles.device = 'CPU'
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
bpy.context.view_layer.update()
result = bpy.ops.wm.save_as_mainfile(filepath=str(BLEND), compress=True)
assert result == {'FINISHED'} and BLEND.stat().st_size > 0

# The local GLB retains the custom fast-path layout, not Blender's export triangulation.
evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
out = bytearray(DATA)
assert len(evaluated.vertices) == vertex_count and len(evaluated.polygons) == len(triangles)
for idx in sorted(changed):
    xyz_out = basis.transposed() @ evaluated.vertices[idx].co
    normal_out = basis.transposed() @ normals[idx]
    coat = finish[idx]
    rgba = (*palette[roles[coat[3]]], 255)
    struct.pack_into('<6f8B', out, vbo + idx*32, *xyz_out, *normal_out, *rgba, *coat)
for axis in range(3):
    span = [struct.unpack_from('<f', out, vbo + i*32 + 4*axis)[0] for i in range(vertex_count)]
    assert min(span) == gltf['accessors'][1]['min'][axis] and max(span) == gltf['accessors'][1]['max'][axis]
assert out[:vbo] == DATA[:vbo] and len(out) == len(DATA)
MODEL.write_bytes(out)
# Reopen the saved file, so a marker never certifies only an in-memory scene.
bpy.ops.wm.open_mainfile(filepath=str(BLEND), load_ui=False, use_scripts=False)
restored = bpy.data.objects['ferry']
assert len(restored.data.vertices) == vertex_count and len(restored.data.polygons) == len(triangles)
assert restored.location.length == 0 and restored.data.color_attributes.get('_FINISH')
assert MODEL.read_bytes() == out
marker = dict(blender=bpy.app.version_string, source=ORIGINAL, node='ferry',
              vertices=vertex_count, indices=index_count, edited=len(changed),
              blend_sha256=HASH(BLEND.read_bytes()), glb_sha256=HASH(out),
              ranges=list(restored['ranges']), groups=[g.name for g in restored.vertex_groups])
DONE.write_text(json.dumps(marker, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('FERRY_COMPLETE', marker['glb_sha256'], flush=True)
