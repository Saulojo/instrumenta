"""Baixa as texturas CC0 do Poly Haven usadas nos modelos (docs/modelos-3d.md) para sources/textures, fora do Git.

    python tools/models/fetch_textures.py

Cada arquivo é conferido pelo tamanho e pelo MD5 que o Poly Haven publica; o que já está certo não é baixado de novo.
"""

import hashlib
import json
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

TEXTURES = [
    "hangar_concrete_floor",
    "concrete_floor_painted",
    "factory_wall",
    "container_side",
    "metal_plate",
    "green_metal_rust",
    "rusty_painted_metal",
    "painted_plaster_wall",
    "metal_grate_rusty",
    "asphalt_02",
]
MAPS = {"Diffuse": "color", "nor_gl": "normal", "arm": "arm"}  # arm: oclusão, rugosidade e metal em R, G e B
OUTPUT = Path(__file__).parent / "sources" / "textures"


def get(url):
    request = urllib.request.Request(url, headers={"User-Agent": "texture-fetch/1.0"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def fetch(name):
    files = json.loads(get(f"https://api.polyhaven.com/files/{name}"))
    lines = []
    for source, target in MAPS.items():
        info = files[source]["2k"]["jpg"]
        path = OUTPUT / f"{name}_{target}.jpg"
        if not path.exists() or hashlib.md5(path.read_bytes()).hexdigest() != info["md5"]:
            data = get(info["url"])
            if len(data) != info["size"] or hashlib.md5(data).hexdigest() != info["md5"]:
                raise SystemExit(f"{path.name}: arquivo diferente do publicado")
            path.write_bytes(data)
        lines.append(f"{path.name}: {info['size'] / 1e6:.1f} MB")
    return lines


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(4) as pool:
        for lines in pool.map(fetch, TEXTURES):
            print("\n".join(lines))
