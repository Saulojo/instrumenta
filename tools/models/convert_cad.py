# /// script
# requires-python = ">=3.12,<3.14"
# dependencies = ["cascadio==0.1.1", "numpy", "olefile"]
# ///
"""Converte CAD de terceiros em .glb, para abrir no Blender, sem programa pago nem site.

    uv run convert_cad.py sources/cad/pressostato/peca.STEP sources/work/cad/pressostato.glb
    uv run convert_cad.py peca.SLDPRT saida.glb

- STEP e IGES (.step, .stp, .igs, .iges): geometria exata, triangulada pelo Open CASCADE (biblioteca cascadio). O melhor resultado.
- SolidWorks (.sldprt, .sldasm) e Inventor (.ipt): lê a malha que o próprio programa guarda no arquivo para mostrar a
  peça. Não é a geometria exata: a finura é a de quando o autor salvou.

O arquivo sai em metros. Arquivo sem malha guardada é recusado com a explicação.
"""

import argparse
import json
import struct
import sys
import zlib
from pathlib import Path

import numpy as np

# --- SolidWorks ------------------------------------------------------------------------------------------------
# O arquivo é uma sequência de blocos comprimidos (deflate), cada um com nome. O bloco "DisplayLists" tem, por face, cinco
# vetores seguidos: tamanho das tiras de triângulos, posições, normais e dois de arestas. Cada vetor começa com o tamanho
# do elemento, o tipo, o número 2 e a quantidade. Formato deduzido dos próprios arquivos; não há documentação pública.
BLOCK = b"\x14\x00\x06\x00\x08\x00"


def solidworks_blocks(data):
    """Pares (nome, conteúdo). Até a versão 2014, o arquivo é composto (OLE), com os blocos grandes em pedaços."""
    if data[:4] == b"\xd0\xcf\x11\xe0":
        import io

        import olefile

        with olefile.OleFileIO(io.BytesIO(data)) as ole:
            for entry in ole.listdir():
                name, content = "/".join(entry), ole.openstream(entry).read()
                yield name.removesuffix("__ZLB"), unpack_chunks(content) if name.endswith("__ZLB") else content
        return
    at = data.find(BLOCK)
    while at >= 0:
        head = data[at + 6 : at + 26]
        if len(head) == 20:
            _, _, packed, _, name_size = struct.unpack("<5I", head)
            if name_size < 1024:
                start = at + 26 + name_size
                name = bytes(((c << 4) | (c >> 4)) & 255 for c in data[at + 26 : start]).decode("latin1")
                try:
                    yield name, zlib.decompress(data[start : start + packed], -15)
                except zlib.error:
                    pass
        at = data.find(BLOCK, at + 6)


def unpack_chunks(content):
    """16 bytes de identificação e, por pedaço, o tamanho aberto, o comprimido e os dados (zlib)."""
    out, at = b"", 16
    while at + 8 < len(content):
        _, packed = struct.unpack_from("<2I", content, at)
        out += zlib.decompress(content[at + 8 : at + 8 + packed])
        at += 8 + packed
    return out


def solidworks_faces(data):
    raw = next((r for name, r in solidworks_blocks(data) if name.endswith("DisplayLists")), b"")
    vector3 = struct.pack("<3I", 12, 100, 2)
    faces, at = [], raw.find(vector3)
    while at >= 0:
        count = struct.unpack_from("<I", raw, at + 12)[0]
        size = 12 * count
        second = at + 16 + size
        if count >= 3 and raw[second : second + 16] == raw[at : at + 16]:
            points = np.frombuffer(raw, "<f4", 3 * count, at + 16).reshape(-1, 3)
            normals = np.frombuffer(raw, "<f4", 3 * count, second + 16).reshape(-1, 3)
            strips = strips_before(raw, at, count)
            if strips is not None:
                faces.append((at, points, normals, strips))
            at = raw.find(vector3, second + 16 + size)
        else:
            at = raw.find(vector3, at + 4)
    return raw, faces


def strips_before(raw, at, count):
    """Vetor de inteiros logo antes das posições, cuja soma é o número de pontos."""
    total, back = 0, at - 4
    for n in range(1, count // 3 + 1):
        total += struct.unpack_from("<I", raw, back)[0]
        if total >= count:
            head = struct.unpack_from("<4I", raw, back - 16) if back >= 16 else ()
            return np.frombuffer(raw, "<u4", n, back) if total == count and head == (4, 8, 2, n) else None
        back -= 4
    return None


def strip_triangles(strips, points, normals):
    """Tiras em triângulos, todos virados para o lado da normal guardada."""
    out, start = [], 0
    for n in strips:
        i = np.arange(start, start + n - 2)
        out.append(np.stack([i, i + 1, i + 2], 1))
        start += n
    tri = np.concatenate(out)
    a, b, c = points[tri[:, 0]], points[tri[:, 1]], points[tri[:, 2]]
    cross = np.cross(b - a, c - a)
    tri = tri[np.linalg.norm(cross, axis=1) > 1e-14]
    cross = np.cross(points[tri[:, 1]] - points[tri[:, 0]], points[tri[:, 2]] - points[tri[:, 0]])
    flip = (cross * normals[tri].sum(1)).sum(1) < 0
    tri[flip] = tri[flip][:, ::-1]
    return tri


def read_solidworks(path):
    _, faces = solidworks_faces(path.read_bytes())
    return [(p, n, strip_triangles(s, p, n)) for _, p, n, s in faces]


def read_assembly(path, folder):
    """Montagem (.sldasm): cada peça de `folder`, tantas vezes e nas posições em que aparece.

    O bloco "SwDocContentMgrInfo" lista as ocorrências: o caminho da peça (UTF-16) e, 5 bytes depois, a posição em números
    de 64 bits, em metros (veja `placement`).
    """
    blocks = dict(solidworks_blocks(path.read_bytes()))
    files = {part.stem.lower(): part for part in folder.rglob("*") if part.suffix.lower() == ".sldprt"}
    recent = next((raw for name, raw in blocks.items() if name.endswith("SwDocContentMgrInfo")), None)
    found = occurrences(recent) if recent is not None else old_occurrences(blocks["Contents/Config-0"], files)
    groups, meshes, used, missing = {}, {}, {}, set()
    for name, (rotation, move) in found:
        part = files.get(name.lower())
        if part is None:
            missing.add(name)
            continue
        if part not in meshes:
            meshes[part] = read_solidworks(part)
        used[part.stem] = used.get(part.stem, 0) + 1
        placed = [((p @ rotation + move).astype("<f4"), (n @ rotation).astype("<f4"), t) for p, n, t in meshes[part]]
        if placed:
            groups[f"{part.stem}#{used[part.stem]}"] = placed
    for name in sorted(missing):
        print(f"  peça sem arquivo: {name}", file=sys.stderr)
    return groups


def occurrences(raw):
    needle, at = ".sldprt".encode("utf-16le"), 0
    lower = raw.lower()
    while (at := lower.find(needle, at)) >= 0:
        start = at
        while start >= 2 and raw[start - 2 : start] not in (b"\\\0", b"/\0") and at - start < 400:
            start -= 2
        end = at + len(needle)
        where = placement(raw, end + 5)
        if where is not None:
            yield raw[start:at].decode("utf-16le", "replace"), where
        at = end


def old_occurrences(raw, files):
    """Até 2014: no bloco de configuração, o nome "peça-1" e a posição um pouco adiante, sem distância fixa."""
    marks = []
    for stem in files:
        code, at, lower = f"{stem}-".encode("utf-16le"), 0, raw.lower()
        while (at := lower.find(code, at)) >= 0:
            if raw[at + len(code) : at + len(code) + 1].isdigit() and raw[at - 4 : at - 1] == b"\xff\xfe\xff":
                marks.append((at, stem))
            at += len(code)
    marks.sort()
    for (start, stem), stop in zip(marks, [m[0] for m in marks[1:]] + [len(raw)]):
        options = [w for at in range(start, min(stop, start + 1500)) if (w := placement(raw, at)) is not None]
        turned = [w for w in options if np.abs(w[0] - np.eye(3)).max() > 1e-9 or np.abs(w[1]).max() > 1e-9]
        if options:
            yield stem, (turned or options)[0]


def placement(raw, at):
    """Rotação e translação: 12 números, ou só a translação seguida da escala 1 quando a peça não foi girada."""
    if at + 96 <= len(raw):
        values = np.frombuffer(raw, "<f8", 12, at)
        rotation = values[:9].reshape(3, 3)
        if np.isfinite(values).all() and (np.abs(values) < 50).all() and np.abs(rotation @ rotation.T - np.eye(3)).max() < 1e-4:
            return rotation, values[9:]
    if at + 32 <= len(raw):
        values = np.frombuffer(raw, "<f8", 4, at)
        if np.isfinite(values).all() and values[3] == 1.0 and (np.abs(values[:3]) < 50).all():
            return np.eye(3), values[:3]
    return None


# --- Inventor --------------------------------------------------------------------------------------------------
# Arquivo composto (OLE) com segmentos comprimidos (gzip ou zlib). O segmento gráfico tem, por face, posições em centímetros,
# índices e normais, cada vetor com o cabeçalho 0x30000002, a quantidade duas vezes e o tipo.
INVENTOR_VECTOR = b"\x02\x00\x00\x30"
POSITIONS, INDICES, NORMALS = 0x11E, 0x8, 0x11F


def inventor_segments(path):
    import olefile

    with olefile.OleFileIO(str(path)) as ole:
        for entry in ole.listdir():
            if entry[0] == "RSeStorage" and len(entry) == 2 and entry[1].startswith("B"):
                data = ole.openstream(entry).read()
                for start in range(min(64, len(data) - 2)):
                    # gzip (1f 8b) ou zlib (78), logo depois de um cabeçalho de tamanho variável
                    mode = 31 if data[start : start + 2] == b"\x1f\x8b" else 15 if data[start] == 0x78 else 0
                    try:
                        raw = zlib.decompressobj(mode).decompress(data[start:]) if mode else b""
                    except zlib.error:
                        continue
                    if len(raw) > 200:
                        yield raw
                        break


def read_inventor(path):
    faces = []
    for raw in inventor_segments(path):
        vectors, at = [], raw.find(INVENTOR_VECTOR)
        while at >= 0:
            if at + 16 <= len(raw):
                n, again, kind = struct.unpack_from("<3I", raw, at + 4)
                if n == again and n > 0 and kind in (POSITIONS, INDICES, NORMALS) and at + 16 + 4 * n <= len(raw):
                    vectors.append((kind, n, at + 16))
            at = raw.find(INVENTOR_VECTOR, at + 4)
        for (k0, n0, a0), (k1, n1, a1), (k2, n2, a2) in zip(vectors, vectors[1:], vectors[2:]):
            if (k0, k1, k2) != (POSITIONS, INDICES, NORMALS) or n0 != n2 or n1 % 3:
                continue
            points = np.frombuffer(raw, "<f4", 3 * n0, a0).reshape(-1, 3) / 100
            normals = np.frombuffer(raw, "<f4", 3 * n0, a2).reshape(-1, 3)
            triangles = np.frombuffer(raw, "<u4", n1, a1).reshape(-1, 3).astype(np.int64)
            if triangles.max() < n0 and np.isfinite(points).all():
                faces.append((points, normals, triangles))
    return faces


# --- Saída -----------------------------------------------------------------------------------------------------


def write_glb(path, groups):
    """Um objeto por grupo (nome → faces). Tudo em metros."""
    gltf = {"asset": {"version": "2.0", "generator": "Instrumenta convert_cad"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "accessors": [], "bufferViews": []}
    body, low, high, total = b"", np.full(3, np.inf), np.full(3, -np.inf), 0

    def add(array, kind, component, bounds=False):
        nonlocal body
        gltf["bufferViews"].append({"buffer": 0, "byteOffset": len(body), "byteLength": array.nbytes})
        accessor = {"bufferView": len(gltf["bufferViews"]) - 1, "componentType": component, "count": len(array), "type": kind}
        if bounds:
            accessor |= {"min": array.min(0).tolist(), "max": array.max(0).tolist()}
        gltf["accessors"].append(accessor)
        body += array.tobytes()
        return len(gltf["accessors"]) - 1

    for name, faces in groups.items():
        points = np.concatenate([f[0] for f in faces]).astype("<f4")
        normals = np.concatenate([f[1] for f in faces]).astype("<f4")
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
        starts = np.cumsum([0] + [len(f[0]) for f in faces])
        index = np.concatenate([f[2] + s for f, s in zip(faces, starts)]).astype("<u4").ravel()
        attributes = {"POSITION": add(points, "VEC3", 5126, True), "NORMAL": add(normals, "VEC3", 5126)}
        gltf["meshes"].append({"name": name, "primitives": [{"attributes": attributes, "indices": add(index, "SCALAR", 5125)}]})
        gltf["scenes"][0]["nodes"].append(len(gltf["nodes"]))
        gltf["nodes"].append({"name": name, "mesh": len(gltf["meshes"]) - 1})
        low, high, total = np.minimum(low, points.min(0)), np.maximum(high, points.max(0)), total + len(index) // 3
    gltf["buffers"] = [{"byteLength": len(body)}]
    text = json.dumps(gltf).encode()
    text += b" " * (-len(text) % 4)
    size = 28 + len(text) + len(body)
    path.write_bytes(struct.pack("<4s2I", b"glTF", 2, size) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(body), b"BIN\0") + body)
    return total, high - low


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("--linear", type=float, default=0.1, help="erro máximo da malha, em mm (só STEP e IGES)")
    parser.add_argument("--angular", type=float, default=0.3, help="ângulo máximo entre faces, em radianos (só STEP e IGES)")
    parser.add_argument("--parts", type=Path, help="pasta com as peças da montagem (.sldasm): monta com um objeto por peça")
    args = parser.parse_args()
    args.target.parent.mkdir(parents=True, exist_ok=True)
    kind = args.source.suffix.lower()
    if kind in (".step", ".stp", ".igs", ".iges"):
        import cascadio

        form = cascadio.IGES if kind.startswith(".ig") else cascadio.STEP
        data = cascadio.to_glb_bytes(args.source.read_bytes(), file_type=form, tol_linear=args.linear, tol_angular=args.angular)
        if not data:
            sys.exit(f"{args.source.name}: o Open CASCADE não leu o arquivo.")
        args.target.write_bytes(data)
        print(f"{args.target.name}: {len(data) / 1e6:.1f} MB")
        return
    readers = {".sldprt": read_solidworks, ".sldasm": read_solidworks, ".ipt": read_inventor}
    if kind not in readers:
        sys.exit(f"Formato {kind} não aceito.")
    if kind == ".sldasm" and args.parts:
        groups = read_assembly(args.source, args.parts)
    else:
        faces = readers[kind](args.source)
        groups = {args.source.stem: faces} if faces else {}
    if not groups:
        sys.exit(f"{args.source.name}: não há malha guardada no arquivo. Ele pode estar vazio ou ter sido salvo sem a exibição.")
    triangles, size = write_glb(args.target, groups)
    print(f"{args.target.name}: {len(groups)} objetos, {triangles} triângulos, {' x '.join(f'{s * 1000:.0f}' for s in size)} mm")


if __name__ == "__main__":
    main()
