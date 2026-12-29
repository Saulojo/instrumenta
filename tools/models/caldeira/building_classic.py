"""Galpão clássico: piso de concreto, blocos, telha trapezoidal e pórticos. Quem o chama é o hall.py, com PLANT_HALL=classico."""

from caldeira.common import *  # noqa: F403

PATH = paint("passarela_verde", "#3E6A56", 1.6, "hangar_concrete_floor", 0.0, contrast=0.8, rough=0.05)

# --- Piso, bases e canaleta ------------------------------------------------------------------------------------
floor = Part("PREDIO_piso")
TX0, TX1, TY0, TY1 = 1.2, 9.2, 3.35, 3.65  # canaleta
# o piso passa por baixo das paredes
FX0, FX1, FY0, FY1 = X0 - 0.2, X1 + 0.21, Y0 - 0.2, Y1 + 0.2
for x0, x1, y0, y1 in ((FX0, FX1, FY0, TY0), (FX0, FX1, TY1, FY1), (FX0, TX0, TY0, TY1), (TX1, FX1, TY0, TY1)):
    floor.flat([(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)], [(0, 1, 2, 3)], FLOOR)
floor.box(((TX0 + TX1) / 2, (TY0 + TY1) / 2, -0.33), (TX1 - TX0, TY1 - TY0, 0.06), CURB)
for y in (TY0 - 0.01, TY1 + 0.01):
    floor.box(((TX0 + TX1) / 2, y, -0.17), (TX1 - TX0, 0.02, 0.32), CURB)
    floor.box(((TX0 + TX1) / 2, y, -0.004), (TX1 - TX0 + 0.08, 0.04, 0.01), GALV)
for x in (-6.0, -2.0, 2.0, 6.0):  # juntas serradas
    floor.box((x, (Y0 + Y1) / 2, 0), (0.005, Y1 - Y0, 0.0012), GASKET)
for y in (-3.4, 1.9):
    floor.box((0, y, 0), (X1 - X0, 0.005, 0.0012), GASKET)
floor.build()

grate = Part("PREDIO_grade")
for k in range(int((TX1 - TX0) / 0.034)):
    grate.box((TX0 + 0.02 + 0.034 * k, (TY0 + TY1) / 2, -0.018), (0.004, TY1 - TY0 - 0.01, 0.03), GRATE)
for y in (TY0 + 0.03, (TY0 + TY1) / 2, TY1 - 0.03):
    grate.rod((TX0, y, -0.006), (TX1, y, -0.006), 0.004, GRATE, 6)
grate.build()

stripes = Part("PREDIO_faixas")
for cx, cy, sx, sy in ((-0.2, -3.75, 15.6, 0.1), (-0.2, -5.15, 15.6, 0.1), (-8.0, -4.45, 0.1, 1.3)):
    stripes.box((cx, cy, 0.0006), (sx, sy, 0.0012), STRIPE)

stripes.box((-0.2, -4.45, 0.0003), (15.6, 1.4, 0.0006), PATH)

bases = Part("PREDIO_bases")
base(bases, 0, 0.6, 5.0, 3.9, 0.24, CURB)
base(bases, -8.05, 2.7, 1.25, 0.62, 0.28, CURB)
bases.build()

# --- Estrutura -------------------------------------------------------------------------------------------------
steel = Part("PREDIO_estrutura")
for x in FRAMES:
    for y, s in ((Y0 + 0.13, 1), (Y1 - 0.13, -1)):
        steel.beam("HEA240", (x, y, 0.02), (x, y, EAVE), FRAME, up=(0, 1, 0))
        steel.box((x, y, 0.012), (0.42, 0.42, 0.024), FRAME)
        if abs(x) < 9:
            guard(steel, x, y, s)
        for dx in (-0.16, 0.16):
            for dy in (-0.16, 0.16):
                steel.bolt((x + dx, y + dy, 0.022), (0, 0, 1), 0.024, 0.01, BOLT)
        a, b = Vector((x, y + s * 0.1, slope(y) - 0.05)), Vector((x, YR, RIDGE - 0.05))
        steel.beam("IPE330", a, b, FRAME, up=(0, 0, 1))
        # mísula, chapa de topo e parafusos da ligação
        d = (b - a).normalized()
        q = a + Vector((0, 0, -0.16))
        web = [(x, a.y, q.z), (x, a.y, q.z - 0.42), (x, a.y + s * 1.5, q.z + d.z * 1.5)]
        for off in (-0.005, 0.005):
            steel.flat([(x + off, p[1], p[2]) for p in web], [(0, 1, 2) if (off > 0) == (s < 0) else (2, 1, 0)], FRAME)
        steel.extrude([(-0.08, -0.006), (0.08, -0.006), (0.08, 0.006), (-0.08, 0.006)], web[1], web[2], FRAME, up=(0, 0, 1))
        steel.box((x, a.y - s * 0.008, q.z - 0.02), (0.2, 0.02, 0.95), FRAME)
        for z in (0.33, 0.12, -0.12, -0.34):
            for dx in (-0.06, 0.06):
                steel.bolt((x + dx, a.y - s * 0.008, q.z + z), (0, 1, 0), 0.02, 0.045, BOLT)
        steel.box((x, YR - s * 0.012, RIDGE - 0.07), (0.18, 0.02, 0.46), FRAME)
PURLIN = [(0, -0.1), (0.075, -0.1), (0.075, -0.08), (0.072, -0.08), (0.072, -0.097), (0.003, -0.097), (0.003, 0.097), (0.072, 0.097), (0.072, 0.08), (0.075, 0.08), (0.075, 0.1), (0, 0.1)]
for s in (-1, 1):
    for k in range(6):
        y = YR + s * (PURLIN_START + k * 1.12)
        steel.extrude(PURLIN, (X0, y, slope(y) + 0.22), (X1, y, slope(y) + 0.22), GALV, up=(0, 0, 1))
for y, s in ((Y0 + 0.02, 1), (Y1 - 0.02, -1)):
    for z in (4.35, 6.35, 7.35):
        steel.extrude(PURLIN, (X0, y, z), (X1, y, z), GALV, up=(0, 0, 1))
# contraventos com esticador nos vãos das pontas
for x0, x1 in ((-10, -5), (5, 10)):
    for y in (Y1 - 0.2,):
        for a, b in (((x0, 2.6), (x1, 7.3)), ((x0, 7.3), (x1, 2.6))):
            steel.rod((a[0], y, a[1]), (b[0], y, b[1]), 0.01, GALV, 8)
    for s in (-1, 1):
        ya, yb = YR + s * 5.6, YR + s * 0.4
        for u, v in ((x0, x1), (x1, x0)):
            steel.rod((u, ya, slope(ya) + 0.05), (v, yb, slope(yb) + 0.05), 0.01, GALV, 8)
steel.build()

# --- Fechamento ------------------------------------------------------------------------------------------------
LOW, SILL, HEAD = 1.4, 4.4, 6.2
DY0, DY1, DH = -6.1, -2.7, 4.2  # portão na parede direita
walls = Part("PREDIO_paredes")


def masonry(x0, y0, x1, y1, z0, z1, mat):
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    walls.box((cx, cy, (z0 + z1) / 2), (max(x1 - x0, 0.19), max(y1 - y0, 0.19), z1 - z0), mat)


for y in (Y0 - 0.1, Y1 + 0.1):
    masonry(X0 - 0.2, y, X1 + 0.2, y, 0, LOW, WALL_LOW)
    masonry(X0 - 0.2, y, X1 + 0.2, y, LOW, 2.8, WALL_HIGH)
for z0, z1, mat in ((0, LOW, WALL_LOW), (LOW, 2.8, WALL_HIGH)):
    masonry(X0 - 0.1, Y0, X0 - 0.1, Y1, z0, z1, mat)
    masonry(X1 + 0.1, Y0, X1 + 0.1, DY0, z0, z1, mat)
    masonry(X1 + 0.1, DY1, X1 + 0.1, Y1, z0, z1, mat)
for y in (Y0 - 0.1, Y1 + 0.1):
    walls.box((0, y, 2.84), (X1 - X0 + 0.44, 0.24, 0.08), CURB)
    for z0, z1 in ((2.88, SILL), (HEAD, EAVE + 0.35)):
        sheet(walls, (X0, y, z0), (0, 0, 1), (1, 0, 0), z1 - z0, X1 - X0, SHEET)
for x, holes in ((X0 - 0.1, False), (X1 + 0.1, True)):
    # empena em faixas, para acompanhar a inclinação; ao lado e acima do portão, elas param no batente
    cuts = sorted({Y0 + k for k in range(13)} | ({DY0, DY1} if holes else set()))
    for y0, y1 in zip(cuts, cuts[1:]):
        z0 = DH + 0.1 if holes and y0 >= DY0 - 1e-6 and y1 <= DY1 + 1e-6 else 2.8
        sheet(walls, (x, y0, z0), (0, 0, 1), (0, 1, 0), slope((y0 + y1) / 2) + 0.3 - z0, y1 - y0, SHEET)
walls.build()

win, glass = Part("PREDIO_caixilhos"), Part("PREDIO_vidros")
for y in (Y0 - 0.06, Y1 + 0.06):
    for z in (SILL, HEAD, (SILL + HEAD) / 2):
        win.box((0, y, z), (X1 - X0, 0.09 if z != (SILL + HEAD) / 2 else 0.05, 0.06), FRAME)
    for k in range(17):
        x = X0 + 1.25 * k
        win.box((x, y, (SILL + HEAD) / 2), (0.045, 0.06, HEAD - SILL), FRAME)
    glass.flat([(X0, y, SILL), (X1, y, SILL), (X1, y, HEAD), (X0, y, HEAD)], [(0, 1, 2, 3)], GLASS)
win.build()
glass.build()

roof = Part("PREDIO_cobertura")
for s in (-1, 1):
    top, low = Vector((X0, YR, RIDGE + 0.33)), Vector((X0, YR + s * 6.25, slope(YR + s * 6.25) + 0.33))
    x = X0
    while x < X1:
        clear = round((x - X0) / 1.0) % 5 == 2
        sheet(roof, (x, low.y, low.z), top - low, (1, 0, 0), (top - low).length, 1.0, SKYLIGHT if clear else ROOF)
        x += 1.0
roof.box((0, YR, RIDGE + 0.4), (X1 - X0 + 0.3, 0.5, 0.02), ROOF)
roof.build()

door = Part("PREDIO_portao")
for y in (DY0, DY1):
    door.box((X1 + 0.02, y, DH / 2), (0.16, 0.12, DH), FRAME, chamfer=0.004)
door.box((X1 - 0.12, (DY0 + DY1) / 2, DH + 0.18), (0.42, DY1 - DY0 + 0.3, 0.4), FRAME, chamfer=0.01)
OPEN = 2.6
for k in range(int((DH - OPEN) / 0.09)):
    z = OPEN + 0.045 + 0.09 * k
    door.extrude([(-0.012, -0.045), (0.006, -0.03), (0.012, 0), (0.006, 0.03), (-0.012, 0.045)], (X1 + 0.04, DY0, z), (X1 + 0.04, DY1, z), DOOR, up=(0, 0, 1))
door.box((X1 + 0.04, (DY0 + DY1) / 2, OPEN), (0.05, DY1 - DY0, 0.06), GASKET)
door.build()

yard = Part("EXTERIOR_patio")
yard.flat([(X1 + 0.2, -40, -0.03), (60, -40, -0.03), (60, 40, -0.03), (X1 + 0.2, 40, -0.03)], [(0, 1, 2, 3)], YARD)
yard.box((26, 0, 1.2), (0.2, 60, 2.4), WALL_HIGH)
yard.build()

# --- Instalações -----------------------------------------------------------------------------------------------
lamps = Part("PREDIO_luminarias")
for x, y in LAMPS:
    z = LAMP_Z
    lamps.lathe((x, y, z), (0, 0, 1), [(0, 0), (0, 0.15), (0, 0.15)], LED, 32)
    lamps.lathe((x, y, z - 0.004), (0, 0, 1), [(0, 0.152), (0, 0.17), (0.02, 0.172), (0.05, 0.165), (0.055, 0.12), (0.055, 0.0)], PRIMER, 32)
    for k in range(20):
        lamps.box((x + 0.1 * math.cos(k * math.pi / 10), y + 0.1 * math.sin(k * math.pi / 10), z + 0.085), (0.1, 0.004, 0.06), PRIMER, yaw=k * 18)
    lamps.rod((x, y, z + 0.05), (x, y, z + 0.2), 0.05, GALV, 20)
    lamps.rod((x, y, z + 0.2), (x, y, slope(y) + 0.1), 0.003, GALV, 6)
    lamps.sweep([(x + 0.03, y, z + 0.18), (x + 0.09, y, z + 0.35), (x + 0.04, y, slope(y) + 0.05)], 0.005, RUBBER, 6)
lamps.build()

signs = Part("PREDIO_placas")
plate(signs, (7.5, Y1 - 0.009, 2.15), (1, 0, 0), 2.0, 0.5, "caldeira")
plate(signs, (X1 - 0.03, (DY0 + DY1) / 2, DH + 0.75), (0, -1, 0), 0.9, 0.3, "saida")
plate(signs, (X1 - 0.009, -2.2, 1.75), (0, -1, 0), 0.42, 0.54, "epi")
signs.build()

tray = Part("PREDIO_eletrocalha")


ladder(tray, (-9.6, 4.3), (9.0, 4.3), 3.6)
ladder(tray, (-9.55, 4.15), (-9.55, -4.6), 3.6)


# Bomba P-101; os cabos dos instrumentos estão no plant.py, junto deles.
tray.conduit([(-7.9, 4.2, 3.6), (-7.9, 4.86, 3.6), (-7.9, 4.86, 0.03), (-7.9, 3.14, 0.03), (-7.9, 3.14, 0.69), (-7.9, 2.82, 0.69)], GALV)
tray.build()
