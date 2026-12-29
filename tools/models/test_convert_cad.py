"""Testes do conversor com arquivos montados aqui (o CAD de terceiros não vai para o repositório).

uv run --with numpy --with olefile --python 3.13 python -m unittest test_convert_cad -v
"""

import json
import struct
import tempfile
import unittest
import zlib
from pathlib import Path

import numpy as np

import convert_cad as cad

SQUARE = np.array([[0, 0, 0], [0, 1, 0], [1, 0, 0], [1, 1, 0]], "<f4")
UP = np.array([[0, 0, 1]] * 4, "<f4")


def block(name, content):
    packer = zlib.compressobj(wbits=-15)
    packed = packer.compress(content) + packer.flush()
    coded = bytes(((c << 4) | (c >> 4)) & 255 for c in name.encode("latin1"))
    return cad.BLOCK + struct.pack("<5I", 0, 0, len(packed), len(content), len(coded)) + coded + packed


def face(points, normals, strips):
    vectors = struct.pack("<4I", 4, 8, 2, len(strips)) + np.array(strips, "<u4").tobytes()
    for array in (points, normals):
        vectors += struct.pack("<4I", 12, 100, 2, len(array)) + array.tobytes()
    return vectors


def solidworks(*faces):
    return b"cabecalho" + block("Contents/DisplayLists", b"\7" * 37 + b"\0\0\0".join(faces))


class ConvertCad(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)

    def write(self, name, data):
        path = self.folder / name
        path.write_bytes(data)
        return path

    def test_strips_become_triangles_facing_the_stored_normal(self):
        [(points, normals, triangles)] = cad.read_solidworks(self.write("a.SLDPRT", solidworks(face(SQUARE, UP, [4]))))
        self.assertEqual(len(triangles), 2)
        cross = np.cross(points[triangles[:, 1]] - points[triangles[:, 0]], points[triangles[:, 2]] - points[triangles[:, 0]])
        self.assertTrue((cross[:, 2] > 0).all())
        self.assertAlmostEqual(np.linalg.norm(cross, axis=1).sum() / 2, 1.0)
        self.assertTrue((normals == UP).all())

    def test_two_faces_and_a_file_without_mesh(self):
        two = cad.read_solidworks(self.write("b.SLDPRT", solidworks(face(SQUARE, UP, [4]), face(SQUARE[:3], UP[:3], [3]))))
        self.assertEqual([len(t) for _, _, t in two], [2, 1])
        self.assertEqual(cad.read_solidworks(self.write("vazio.SLDPRT", block("Contents/Config-0-Partition", b"x" * 578))), [])

    def test_assembly_places_each_occurrence(self):
        self.write("Peca.SLDPRT", solidworks(face(SQUARE, UP, [4])))
        path = "C:\\pasta\\Peca.SLDPRT".encode("utf-16le")
        moved = path + b"\0" * 5 + struct.pack("<4d", 10, 0, 0, 1)
        turned = path + b"\0" * 5 + struct.pack("<12d", 0, 1, 0, -1, 0, 0, 0, 0, 1, 0, 0, 5)
        lost = "C:\\pasta\\Sumiu.SLDPRT".encode("utf-16le") + b"\0" * 5 + struct.pack("<4d", 0, 0, 0, 1)
        assembly = self.write("m.SLDASM", block("SwDocContentMgr/SwDocContentMgrInfo", b"\1" * 9 + moved + turned + lost))
        groups = cad.read_assembly(assembly, self.folder)
        self.assertEqual(list(groups), ["Peca#1", "Peca#2"])
        self.assertEqual(groups["Peca#1"][0][0].min(0).tolist(), [10, 0, 0])
        self.assertEqual(groups["Peca#2"][0][0].min(0).tolist(), [-1, 0, 5])

    def test_glb_has_one_named_object_per_group(self):
        target = self.folder / "s.glb"
        faces = cad.read_solidworks(self.write("a.SLDPRT", solidworks(face(SQUARE, UP, [4]))))
        self.assertEqual(cad.write_glb(target, {"corpo": faces, "porta": faces})[0], 4)
        data = target.read_bytes()
        gltf = json.loads(data[20 : 20 + struct.unpack("<I", data[12:16])[0]])
        self.assertEqual(struct.unpack("<I", data[8:12])[0], len(data))
        self.assertEqual([n["name"] for n in gltf["nodes"]], ["corpo", "porta"])


if __name__ == "__main__":
    unittest.main()
