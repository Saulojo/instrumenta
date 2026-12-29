"""Medidas do prédio, em metros. Há dois galpões para a mesma planta: o clássico (building.py) e, com PLANT_HALL=moderno, o
moderno (building_modern.py). Paredes da esquerda, da direita e do fundo ficam no mesmo lugar nos dois."""

import os

MODERN = os.environ.get("PLANT_HALL") == "moderno"
X0, X1, Y0, Y1 = -10.0, 10.0, (-9.0 if MODERN else -7.0), 5.0
EAVE, RIDGE, YR = (9.05, 9.4, -2.0) if MODERN else (7.6, 8.5, -1.0)
RISE = (RIDGE - EAVE) / (Y1 - YR)
PURLIN_START = 0.13 if MODERN else 0.25  # as terças caem no mesmo y nos dois: a chaminé passa entre duas
FRAMES = (-10.0, -5.0, 0.0, 5.0, 10.0)
LAMP_Z = 7.9 if MODERN else 6.75
LAMPS = [(x, y) for x in (-7.5, -2.5, 2.5, 7.5) for y in ((-6.3, -1.9, 2.9) if MODERN else (-4.6, 2.9))]


def slope(y):
    """Altura do eixo do pórtico em y."""
    return RIDGE - RISE * abs(y - YR)
