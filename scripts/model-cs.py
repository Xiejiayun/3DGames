"""Blender 5.3. Run from a clean checkout, see README for the build command."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent / 'cs_blender'))
import bpy
from geometry import ART
from harbour import port
from saffron import saffron_arcade
from terminus import terminus
from wardrobe import cast

for build, location in [(cast,(0,0,0)), (port,(-270,0,0)), (saffron_arcade,(0,0,-100)), (terminus,(265,0,0))]:
    pack = build()
    pack.export(location)
    print("Exported", pack.name, len(pack.collection.objects))

bpy.ops.object.select_all(action='DESELECT')
bpy.ops.wm.save_as_mainfile(filepath=str(ART/'MidnightPort.blend'), compress=True)
