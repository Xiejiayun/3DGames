"""Blender 5.3: add three vertex-painted corner cues to an extracted kart kit.

In a copy of the unmarked game (87dbbb4), use pack-kart-html.mjs --extract
to create <work>/original. Run this script in factory-startup Blender and
wait for markers.done.json before packing <work>/models in that copy.
KART_MARKERS_DIR can override the output/playwright/kart-round directory.
The original GLB is only read as data, never imported into Blender.
"""
import json
import math
import os
import shutil
import struct
from copy import deepcopy
from pathlib import Path

import bpy
from mathutils import Vector

WORK = Path(os.getenv("KART_MARKERS_DIR", Path(__file__).resolve().parents[1] / "output/playwright/kart-round"))
SOURCE = WORK / "original"
KIT = WORK / "models"
DONE = WORK / "markers.done.json"
DECOR = WORK / "markers.glb"
INK, STEEL, WHITE = "071939", "647C98", "F5FAFF"
GOLD, PINK, MINT = "FFCB13", "FF2688", "00FFC0"


def read_glb(path):
    data = path.read_bytes()
    magic, version, size, length, tag = struct.unpack_from("<4sIII4s", data)
    assert (magic, version, size, tag) == (b"glTF", 2, len(data), b"JSON")
    doc = json.loads(data[20:20 + length])
    raw = data[28 + length:]
    assert struct.unpack_from("<I4s", data, 20 + length) == (len(raw), b"BIN\0")
    assert len(doc["buffers"]) == 1 and len(raw) % 4 == 0
    return doc, raw


def write_glb(path, doc, raw):
    body = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()
    body += b" " * (-len(body) % 4)
    header = struct.pack("<4sIII4s", b"glTF", 2, 28 + len(body) + len(raw), len(body), b"JSON")
    path.write_bytes(header + body + struct.pack("<I4s", len(raw), b"BIN\0") + raw)


def positions(doc, raw, mesh):
    prim, = doc["meshes"][mesh]["primitives"]
    acc = doc["accessors"][prim["attributes"]["POSITION"]]
    assert acc["componentType"] == 5126 and acc["type"] == "VEC3"
    view = doc["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    for i in range(acc["count"]):
        yield Vector(struct.unpack_from("<3f", raw, start + i * view.get("byteStride", 12)))


def road_frames(doc, raw):
    road = next(n for n in doc["nodes"] if n.get("name") == "road-surface")
    edges = list(positions(doc, raw, road["mesh"]))
    assert len(edges) == 1202  # Left, right for every sample plus closing pair.
    return [((l + r) * .5, (r - l).normalized()) for l, r in zip(edges[::2], edges[1::2])]


class Paint:
    """One flat, texture-free draw per cue. Local XY is the sign face."""
    def __init__(self, name):
        self.name = "coast-turn1-" + name
        self.vertices, self.faces, self.colors = [], [], []

    def anchor(self, frames, station, lateral, height, tilt):
        center, right = frames[station]
        forward = Vector((right.z, 0, -right.x))
        angle = math.radians(tilt)
        self.origin = center + right * lateral + Vector((0, height, 0))
        self.across = right * math.cos(angle) + forward * math.sin(angle)
        self.front = right * math.sin(angle) - forward * math.cos(angle)

    def face(self, color, points, depth=0):
        start = len(self.vertices)
        for x, y in points:
            # Y-up game coordinates -> Z-up Blender. Export converts back.
            v = self.origin + self.across * x + Vector((0, y, 0)) + self.front * depth
            self.vertices.append((v.x, -v.z, v.y))
            self.colors.append(color)
        self.faces.append(list(range(start, len(self.vertices))))

    def panel(self, color, width, height, depth, bevel=.14):
        x, y, b = width / 2, height / 2, bevel
        border = [(-x+b,-y), (x-b,-y), (x,-y+b), (x,y-b),
                  (x-b,y), (-x+b,y), (-x,y-b), (-x,-y+b)]
        if depth == 0:
            start = len(self.vertices)
            self.face(INK, border, -.14)
            for i in range(8):
                a, b = start + i, start + (i + 1) % 8
                self.faces.append([a, b, b+8, a+8])
        self.face(color, border, depth)

    def board(self, width, height, rim, side=1):
        # Flat diagonal brace with a steel stem just beyond the existing rail.
        x = side * (width / 2 - .26)
        self.face(INK, [(x,-2.03), (x-side*1.65,-1.18), (x-side*1.24,-1.18), (x,-1.81)], -.10)
        self.face(STEEL, [(x-.1,-2.34), (x+.1,-2.34), (x+.1,0), (x-.1,0)], -.09)
        self.face(INK, [(x-.12,-2.36), (x+.12,-2.36), (x+.12,-1.9), (x-.12,-1.9)], -.08)
        self.panel(INK, width, height, 0)
        self.panel(rim, width-.20, height-.20, .025)

    def build(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.vertices, [], self.faces)
        attr = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
        for vertex, rgb in zip(attr.data, self.colors):
            vertex.color_srgb = [n / 255 for n in bytes.fromhex(rgb)] + [1]
        mesh.update()
        bpy.context.collection.objects.link(bpy.data.objects.new(self.name, mesh))


def draw_cues(frames):
    approach = Paint("approach")
    # Each sample spans 1.239 m. 24 and 12 samples to turn-in round to 30 / 15 m.
    for station, digits in [(52, "30"), (64, "15")]:
        approach.anchor(frames, station, -11.04, 2.77, 20)
        approach.board(3.42, 2.61, GOLD)
        # Heavy, squared trackside numerals, independent of installed fonts.
        for x, digit in zip((-.70, .70), digits):
            if digit == "1":
                approach.face(INK, [(-1.04,.53), (-.75,.94), (-.41,.94), (-.41,-.94),
                                    (-.79,-.94), (-.79,.48), (-1.04,.32)], .05)
                continue
            mask = {"0": "abcefg", "3": "acdfg", "5": "abdfg"}[digit]
            half_gap = 0 if digit == "0" else .16
            for segment, (x0,y0,x1,y1) in zip("abcdefg", [
                (-.57,.61,.57,.94), (-.57,half_gap,-.22,.61), (.22,half_gap,.57,.61),
                (-.57,-.16,.57,.16), (-.57,-.61,-.22,-half_gap), (.22,-.61,.57,-half_gap), (-.57,-.94,.57,-.61)
            ]):
                if segment in mask:
                    approach.face(INK, [(x+x0,y0), (x+x1,y0), (x+x1,y1), (x+x0,y1)], .05)
    approach.anchor(frames, 76, -11.04, 2.77, 20)
    approach.board(3.42, 2.61, GOLD)
    approach.panel(INK, 2.97, 2.15, .05)
    approach.face(GOLD, [(-1.15,.80), (1.15,.80), (0,-.91)], .075)
    approach.build()

    apex = Paint("apex")
    # Stay just ahead of the bridge tower at 102. Drivers see
    # the arrow beyond the pylon while the apex stripes are still in view.
    apex.anchor(frames, 97, 10.55, 2.77, -40)
    apex.board(2.96, 2.31, PINK, -1)
    for x in [-.79, 0, .79]:
        apex.face(WHITE, [(x-.50,-1.04), (x-.05,-1.04), (x+.5,1.04), (x+.05,1.04)], .05)
    apex.build()

    exit_sign = Paint("exit")
    exit_sign.anchor(frames, 109, -10.60, 2.77, 34)
    exit_sign.board(2.96, 2.61, MINT)
    exit_sign.panel(INK, 2.52, 2.15, .05)
    for x in [-.56, .42]:
        exit_sign.face(MINT, [(x-.55,-.84), (x+.05,-.84), (x+.68,0),
                              (x+.05,.84), (x-.55,.84), (x+.08,0)], .075)
    exit_sign.build()


def append_cues(original, raw, frames):
    doc = deepcopy(original)
    root, = doc["scenes"][doc["scene"]]["nodes"]
    parent = doc["nodes"][root]
    assert parent["extras"]["assetId"] == "coast" and "gameRig" in parent["extras"]
    assert not any("coast-turn1-" in n.get("name", "") for n in doc["nodes"])
    cues, payload = read_glb(DECOR)
    assert len(cues["nodes"]) == len(cues["meshes"]) == 3
    assert set(cues["scenes"][0]["nodes"]) == {0, 1, 2}
    assert "KHR_materials_unlit" in doc["extensionsUsed"]
    doc["materials"].append({"name": "coast-reflector", "doubleSided": True,
                             "extensions": {"KHR_materials_unlit": {}}})
    # Only append. Never run the race asset through an importer or remap any of its indices.
    for view in cues["bufferViews"]:
        doc["bufferViews"].append({**view, "byteOffset": view.get("byteOffset", 0) + len(raw)})
    for acc in cues["accessors"]:
        doc["accessors"].append({**acc, "bufferView": acc["bufferView"] + len(original["bufferViews"])})
    clearance = math.inf
    for node in cues["nodes"]:
        assert set(node) == {"name", "mesh"} and node["name"].startswith("coast-turn1-")
        for v in positions(cues, payload, node["mesh"]):
            # Check actual exported positions against all track centerline segments in XZ.
            for (a, _), (b, _) in zip(frames, frames[1:]):
                ab, av = b - a, v - a
                ab.y = av.y = 0
                t = max(0, min(1, av.dot(ab) / ab.length_squared))
                clearance = min(clearance, (av - ab * t).length)
        mesh = cues["meshes"][node["mesh"]]
        prim, = mesh["primitives"]
        assert set(prim["attributes"]) == {"POSITION", "COLOR_0"}
        prim["material"] = len(doc["materials"]) - 1
        prim["indices"] += len(original["accessors"])
        prim["attributes"] = {k: v + len(original["accessors"]) for k, v in prim["attributes"].items()}
        parent["children"].append(len(doc["nodes"]))
        doc["nodes"].append({**node, "mesh": len(doc["meshes"])})
        doc["meshes"].append(mesh)
    assert clearance > 9.2, "Sign entered driving envelope"
    doc["buffers"][0]["byteLength"] = len(raw) + len(payload)
    write_glb(KIT / "coast.glb", doc, raw + payload)

    check, binary = read_glb(KIT / "coast.glb")
    assert binary == raw + payload
    for field in ("nodes", "meshes", "materials", "accessors", "bufferViews"):
        del check[field][len(original[field]):]
    del check["nodes"][root]["children"][-3:]
    check["buffers"][0]["byteLength"] = len(raw)
    assert check == original
    return clearance


def main():
    DONE.unlink(missing_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    original, raw = read_glb(SOURCE / "coast.glb")
    frames = road_frames(original, raw)
    draw_cues(frames)
    bpy.ops.wm.save_as_mainfile(filepath=str(WORK / "markers.blend"))
    bpy.ops.export_scene.gltf(filepath=str(DECOR), export_format="GLB", export_materials="NONE",
                              export_vertex_color="ACTIVE", export_normals=False, export_texcoords=False,
                              export_animations=False)
    KIT.mkdir(exist_ok=True)
    for path in SOURCE.glob("*.glb"):
        if path.name != "coast.glb":
            shutil.copyfile(path, KIT / path.name)
    clearance = append_cues(original, raw, frames)
    DONE.write_text(json.dumps({"blender": bpy.app.version_string, "clearance": clearance,
                                "bytes": DECOR.stat().st_size, "meshes": 3}), encoding="utf8")


if __name__ == "__main__":
    main()
