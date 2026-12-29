"""Miudezas que se leem de perto: régua, água e iluminador do visor de nível, e as plaquetas do queimador."""

from pathlib import Path

from kit import Part
from surfaces import picture, plain

IMAGES = Path(__file__).resolve().parents[1] / "sources" / "work"
ZERO = 3.57  # cota do nível 0 do tubulão
SLOT = -0.436  # centro da fenda do visor, em y; ela tem 18 mm


def add_details(inox, bolt):
    """Devolve os objetos criados."""
    # O iluminador atrás do vidro, comum em visor de caldeira, faz a água aparecer de longe.
    back = Part("LG-101_fundo")
    back.box((2.612, SLOT, ZERO + 0.6), (0.002, 0.021, 0.60), plain("fundo_visor", "#EEF3F1", 0.4, emission=0.9))
    # A altura muda com o nível na 14C: escala em Z a partir da origem, que é 0,30 m.
    water = Part("LG-101_agua")
    water.box((2.6145, SLOT, ZERO + 0.45), (0.003, 0.0205, 0.30), plain("agua_do_visor", "#1F7FB8", 0.1, emission=0.8))
    scale = Part("LG-101_regua")
    scale.box((2.6555, -0.512, ZERO + 0.6), (0.002, 0.056, 0.64), inox)
    scale.picture((2.6570, -0.512, ZERO + 0.6), (0, 1, 0), (0, 0, 1), 0.052, 0.63, picture("regua_nivel", IMAGES / "regua_nivel.png", 0.5))
    for z in (-0.26, 0.26):  # presa à placa do visor
        scale.box((2.650, -0.482, ZERO + 0.6 + z), (0.004, 0.05, 0.02), inox)
    for z in (-0.30, 0.30):
        scale.lathe((2.6565, -0.512, ZERO + 0.6 + z * 1.04), (1, 0, 0), [(0, 0.004), (0.002, 0.004), (0.002, 0)], bolt, 8)
    # O lado do queimador virado para o corredor é quase plano: y = 0,164 em x = −3,1 e 0,157 em x = −2,9.
    plates = Part("Q-101_plaquetas")
    along = (1, -0.035, 0)
    for name, x, z, w, h in (("plaqueta_queimador", -3.02, 1.50, 0.20, 0.13), ("aviso_quente", -2.90, 1.50 - 0.17, 0.11, 0.11)):
        y = 0.157 + (-2.9 - x) * 0.035 - 0.0015
        plates.picture((x, y, z), along, (0, 0, 1), w, h, picture(name, IMAGES / f"{name}.png", 0.45))
    return [back.build(), water.build(origin=(2.6145, SLOT, ZERO + 0.30)), scale.build(), plates.build()]
