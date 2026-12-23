"""Blender 5.3. Run from a clean checkout, see README for the build command."""
import sys
from math import atan, hypot
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent / 'cs_blender'))
import bpy
from mathutils import Vector
from geometry import ART, Mesh, blender
from harbour import port
from saffron import saffron_arcade
from terminus import terminus
from wardrobe import cast

for build, location in [(cast,(0,0,0)), (port,(-270,0,0)), (saffron_arcade,(0,0,-100)), (terminus,(265,0,0))]:
    pack = build()
    pack.export(location)
    if pack.plan:
        # The browser generates the lit paving at run time. Give each site a
        # matching foundation for material previews in the editing project.
        x,z = pack.plan.get("center", [0,0])
        w,d = pack.plan["bounds"]
        ground = Mesh(pack.name+"_Ground")
        ground.box(x,-.5,z,w,1,d,dict(pier="435666",souk="d6af84",summit="afc7d9")[pack.name])
        ground.build(pack.collection,parent=pack.root)
    print("Exported", pack.name, len(pack.collection.objects))

bpy.ops.object.select_all(action='DESELECT')
# The GLB carries one copy of each moving part. Give the editable
# project linked copies of the axle and wheel meshes on both lines.
for name,at in {
    "cast_Archive": (0,0,-1.1),
    "pier_Launch": (-94,-2.82,82),
    "pier_FuelDrum": (-6.3,0,-17.6),
    "pier_StoreDrum": (-6,0,-16.9),
    "pier_SpentDrum": (-5.6,0,-17.95),
    "souk_Aerostat": (36,26,-31),
    "summit_SkylineExpress": (-10,22.54,-73),
}.items():
    bpy.data.objects[name].location = blender(at)


def lift_instances(part,count):
    source = bpy.data.objects["summit_CableCar"+part]
    for i in range(count):
        obj = source if not i else source.copy()
        if i:
            bpy.data.collections["summit"].objects.link(obj)
        yield obj


trucks = lift_instances("Truck",2)
wheels = lift_instances("Wheel",4)
for side in (-1,1):
    x = side*39
    yaw = -atan(.14)
    grade = atan(.00188*side*37.5/hypot(1,.14))
    base = Vector(blender((x,24.6+.00094*(x*x+4),25+.14*x+side*2.32)))
    truck = next(trucks)
    truck.rotation_euler = (0,-grade,yaw)
    align = truck.rotation_euler.to_matrix()
    truck.location = base+align @ Vector((0,0,.27))
    for axle in (-.64,.64):
        wheel = next(wheels)
        wheel.location = truck.location+align @ Vector((axle,0,0))
        wheel.rotation_euler = truck.rotation_euler
    cab = bpy.data.objects["summit_CableCar"+str(side)]
    cab.location = truck.location-align @ Vector((0,0,.51))-Vector((0,0,3.32))
    cab.rotation_euler.z = yaw
for part in bpy.data.collections["cast"].objects:
    if part.name.endswith(('_Ready','_SupportArm','_SupportHand','_Lids')):
        part.hide_set(True)
        part.hide_render = True
bpy.ops.wm.save_as_mainfile(filepath=str(ART/'MidnightPort.blend'), compress=True)
