"""Render the existing CRM mark to the website's raster/geometry formats.

No downloaded artwork. The reflection map is a neutral procedural light rig.
Run from the checkout root with Pillow. The GLB generator is dependency-free.
"""
from __future__ import annotations

import base64
import json
import math
import struct
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
FRONT = ROOT / "packages/twenty-front/public"
WEBSITE = ROOT / "packages/twenty-website"
PUBLIC = WEBSITE / "public"

def pack_glb(path: Path) -> None:
    # Centerline of approved crm.svg's rounded C; coordinates are SVG units.
    # Extruded as a smooth tube for the existing rotating halftone renderer.
    points = [(28, 12), (18, 12)]
    points += [
        (18 - 8 * math.sin(math.pi * i / 48), 20 - 8 * math.cos(math.pi * i / 48))
        for i in range(1, 49)
    ]
    points.append((28, 28))
    positions: list[tuple[float, float, float]] = []
    normals: list[tuple[float, float, float]] = []
    indices: list[int] = []
    samples = 24
    for i, (x, y) in enumerate(points):
        prev = points[max(0, i - 1)]
        nex = points[min(len(points) - 1, i + 1)]
        dx, dy = nex[0] - prev[0], prev[1] - nex[1]
        length = math.hypot(dx, dy)
        nx, ny = -dy / length, dx / length
        for j in range(samples):
            angle = 2 * math.pi * j / samples
            c, s = math.cos(angle), math.sin(angle)
            positions.append(((x - 19 + 2 * nx * c) / 8, (20 - y + 2 * ny * c) / 8, 2 * s / 8))
            normals.append((nx * c, ny * c, s))
    for i in range(len(points) - 1):
        for j in range(samples):
            a, b = i * samples + j, i * samples + (j + 1) % samples
            c, d = a + samples, b + samples
            indices.extend((a, b, c, b, d, c))
    # Round stroke ends, in the direction of the two horizontal legs.
    for end in (0, len(points) - 1):
        x, y = points[end]
        prior = end * samples
        for step in range(1, 7):
            phi = math.pi * step / 14
            base = len(positions)
            for j in range(samples):
                k = end * samples + j
                nx, ny, nz = normals[k]
                radial = math.cos(phi)
                positions.append(((x - 19 + 2 * math.sin(phi)) / 8,
                                  (20 - y + 2 * ny * radial) / 8,
                                  2 * nz * radial / 8))
                normals.append((math.sin(phi), ny * radial, nz * radial))
            for j in range(samples):
                a, b = prior + j, prior + (j + 1) % samples
                c, d = base + j, base + (j + 1) % samples
                indices.extend((a, c, b, b, c, d) if end == 0 else (a, b, c, b, d, c))
            prior = base
        tip = len(positions)
        positions.append(((x - 19 + 2) / 8, (20 - y) / 8, 0))
        normals.append((1, 0, 0))
        for j in range(samples):
            a, b = prior + j, prior + (j + 1) % samples
            indices.extend((a, tip, b) if end == 0 else (a, b, tip))
    def packed_vec(values):
        return b"".join(struct.pack("<3f", *v) for v in values)
    parts = [packed_vec(positions), packed_vec(normals), struct.pack(f"<{len(indices)}H", *indices)]
    offsets = [0, len(parts[0]), sum(map(len, parts[:2]))]
    binary = b"".join(parts)
    binary += b"\0" * (-len(binary) % 4)
    data = {
        "asset": {"version": "2.0", "generator": "CRM mark geometry"},
        "scene": 0, "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "CRM mark", "mesh": 0}],
        "meshes": [{"name": "CRM mark", "primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1}, "indices": 2}]}],
        "buffers": [{"byteLength": len(binary)}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": offset, "byteLength": len(part), "target": target}
            for offset, part, target in zip(offsets, parts, [34962, 34962, 34963])
        ],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": len(positions), "type": "VEC3",
             "min": [min(v[i] for v in positions) for i in range(3)], "max": [max(v[i] for v in positions) for i in range(3)]},
            {"bufferView": 1, "componentType": 5126, "count": len(normals), "type": "VEC3"},
            {"bufferView": 2, "componentType": 5123, "count": len(indices), "type": "SCALAR"},
        ],
    }
    encoded = json.dumps(data, separators=(",", ":")).encode()
    encoded += b" " * (-len(encoded) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(encoded) + 8 + len(binary))
                     + struct.pack("<I4s", len(encoded), b"JSON") + encoded
                     + struct.pack("<I4s", len(binary), b"BIN\0") + binary)

def main() -> None:
    mark = (FRONT / "crm.svg").read_bytes()
    if mark != (PUBLIC / "crm.svg").read_bytes() or b'M28 12H18a8 8 0 0 0 0 16h10' not in mark:
        raise SystemExit("Review geometry after changing the approved CRM mark")
    logo = Image.open(FRONT / "images/icons/android/android-launchericon-512-512.png").convert("RGBA")
    logo.save(WEBSITE / "src/app/favicon.ico", sizes=[(n, n) for n in (16, 24, 32, 48, 64, 72, 96, 128, 256)])
    og = Image.new("RGB", (1200, 630), "#151515")
    logo = logo.resize((216, 216), Image.Resampling.LANCZOS)
    og.paste(logo, ((1200 - 216) // 2, (630 - 216) // 2), logo)
    og.save(PUBLIC / "images/og/crm-default.png", optimize=True)
    pack_glb(PUBLIC / "models/crm-mark.glb")

    # Periodic longitude softboxes and a neutral floor/ceiling. This replaces
    # an image of a studio with the former product logo in its reflected scene.
    width, height = 1024, 512
    image = Image.new("RGB", (width, height))
    pixels = []
    for y in range(height):
        lat = (y / (height - 1) - .5) * math.pi
        for x in range(width):
            lon = x / width * math.tau
            top = .4 + .42 * math.sin(lat + math.pi / 2) ** 2
            softbox = max(0, math.cos(lon - .6)) ** 36 * math.exp(-((lat + .22) / .45) ** 4)
            fill = max(0, math.cos(lon - 3.4)) ** 18 * math.exp(-((lat + .13) / .62) ** 4)
            level = round(255 * min(1, top + .40 * softbox + .22 * fill))
            pixels.append((level, level, level))
    image.putdata(pixels)
    jpg = PUBLIC / "images/halftone/crm-environment.jpg"
    image.save(jpg, quality=90, optimize=True, progressive=False)
    data = base64.b64encode(jpg.read_bytes()).decode()
    (WEBSITE / "src/platform/visuals/halftone-studio/engine/glass-environment-data.ts").write_text(
        "export const GLASS_ENVIRONMENT_DATA_URL =\n  'data:image/jpeg;base64," + data + "';\n", encoding="utf-8")
if __name__ == "__main__":
    main()
