"""Blender 5.3. Run from a clean checkout, see README for the build command."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent / 'cs_blender'))
import bpy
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
for name,at in {
    "cast_Archive": (0,0,-1.1),
    "pier_Launch": (13,-2.82,91),
    "souk_Aerostat": (36,26,-31),
    "summit_CableCar-1": (-39,22.47,17.22),
    "summit_CableCar1": (39,22.47,32.78),
    "summit_SkylineExpress": (-10,22.54,-73),
}.items():
    obj = bpy.data.objects[name]
    obj.location = blender(at)
    if "CableCar" in name:
        obj.rotation_euler.z = -.139
for part in bpy.data.collections["cast"].objects:
    if part.name.endswith(('_Ready','_SupportArm','_SupportHand','_Lids')):
        part.hide_set(True)
        part.hide_render = True
bpy.ops.wm.save_as_mainfile(filepath=str(ART/'MidnightPort.blend'), compress=True)
