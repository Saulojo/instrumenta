"""Galpão moderno, das fotos de referência: piso epóxi com passarela azul, painéis isolantes, teto escuro treliçado, luminárias
de LED, bases com cantoneiras e sala de controle envidraçada. Quem o chama é o hall.py, com PLANT_HALL=moderno."""

from caldeira.common import *  # noqa: F403

PANEL = bare("painel_isolante", "#CDD2D2", 0.0, 0.42, 2.4, contrast=0.05, strength=0.008)
PANEL_DARK = bare("painel_grafite", "#6D7980", 0.0, 0.42, 2.4, contrast=0.05, strength=0.008)
ACCENT = bare("painel_azul", "#1C5C99", 0.0, 0.42, 2.4, contrast=0.05, strength=0.008)
BLUE = bare("passarela_azul", "#1E5F9F", 0.0, 0.22, 3.0, contrast=0.14, strength=0.012)
MARK = bare("faixa_branca", "#E4E8E8", 0.0, 0.24, 3.0, contrast=0.1, strength=0.01)
BASE = bare("base_pintada", "#8D979C", 0.0, 0.42, 1.8, contrast=0.35, strength=0.05)
PROFILE = bare("perfil_aluminio", "#C3C7C9", 0.95, 0.3, 0.8, contrast=0.12, strength=0.03)
PANE = plain("vidro_sala", "#DCE9EA", 0.04, alpha=0.12)
CEILING = plain("forro_sala", "#EEF1F1", 0.6)
PANEL_LED = plain("led_sala", "#F7FAFF", 0.5, emission=5.0)
DESK = paint("tampo_mesa", "#D9DAD6", 1.2, wear=0.0, contrast=0.2, strength=0.15)
SCREEN = picture("tela_supervisorio", IMAGES / "moderno_supervisorio.png", 0.2, emission=1.3)

# --- Piso ------------------------------------------------------------------------------------------------------
floor = Part("PREDIO_piso")
TX0, TX1, TY0, TY1 = 1.2, 9.2, 3.35, 3.65  # canaleta
FX0, FX1, FY0, FY1 = X0 - 0.2, X1 + 0.21, Y0 - 0.2, Y1 + 0.2
for x0, x1, y0, y1 in ((FX0, FX1, FY0, TY0), (FX0, FX1, TY1, FY1), (FX0, TX0, TY0, TY1), (TX1, FX1, TY0, TY1)):
    floor.flat([(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)], [(0, 1, 2, 3)], FLOOR)
floor.box(((TX0 + TX1) / 2, (TY0 + TY1) / 2, -0.33), (TX1 - TX0, TY1 - TY0, 0.06), CURB)
for y in (TY0 - 0.01, TY1 + 0.01):
    floor.box(((TX0 + TX1) / 2, y, -0.17), (TX1 - TX0, 0.02, 0.32), CURB)
    floor.box(((TX0 + TX1) / 2, y, -0.004), (TX1 - TX0 + 0.08, 0.04, 0.01), PROFILE)
floor.build()

grate = Part("PREDIO_grade")
for k in range(int((TX1 - TX0) / 0.034)):
    grate.box((TX0 + 0.02 + 0.034 * k, (TY0 + TY1) / 2, -0.018), (0.004, TY1 - TY0 - 0.01, 0.03), GRATE)
for y in (TY0 + 0.03, (TY0 + TY1) / 2, TY1 - 0.03):
    grate.rod((TX0, y, -0.006), (TX1, y, -0.006), 0.004, GRATE, 6)
grate.build()

# passarela do portão ao quadro, com faixas brancas e setas
stripes = Part("PREDIO_faixas")
WX0, WX1, WY0, WY1 = -9.1, 9.95, -5.35, -3.95
stripes.box(((WX0 + WX1) / 2, (WY0 + WY1) / 2, 0.0005), (WX1 - WX0, WY1 - WY0, 0.001), BLUE)
stripes.box((-6.0, (WY0 - 6.9) / 2, 0.0005), (1.1, WY0 + 6.9, 0.001), BLUE)  # ramal da sala de controle
for y, x0, x1 in ((WY1 + 0.05, WX0 - 0.1, WX1), (WY0 - 0.05, WX0 - 0.1, -6.65), (WY0 - 0.05, -5.35, WX1)):
    stripes.box(((x0 + x1) / 2, y, 0.0006), (x1 - x0, 0.1, 0.0012), MARK)
stripes.box((WX0 - 0.05, (WY0 + WY1) / 2, 0.0006), (0.1, WY1 - WY0, 0.0012), MARK)
for x in (-6.6, -5.4):
    stripes.box((x, (WY0 - 6.9) / 2, 0.0006), (0.1, WY0 + 6.9, 0.0012), MARK)
for x in (-4.2, 1.2, 6.6):
    for k in range(3):
        a, y = x + 0.42 * k, (WY0 + WY1) / 2
        for s in (-1, 1):  # seta para a saída
            stripes.flat([(a, y + s * 0.36, 0.0016), (a + 0.16, y + s * 0.36, 0.0016), (a + 0.46, y, 0.0016), (a + 0.30, y, 0.0016)], [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], MARK)
# área de manutenção em volta da caldeira
for cx, cy, sx, sy in ((0, -1.62, 6.06, 0.08), (0, 2.82, 6.06, 0.08), (-3.0, 0.6, 0.08, 4.36), (3.0, 0.6, 0.08, 4.36)):
    stripes.box((cx, cy, 0.0006), (sx, sy, 0.0012), STRIPE)

# --- Bases com cantoneiras amarelas ----------------------------------------------------------------------------
bases = Part("PREDIO_bases")
base(bases, 0, 0.6, 5.0, 3.9, 0.24, BASE)
base(bases, -8.05, 2.7, 1.25, 0.62, 0.28, BASE)
bases.build()

# --- Estrutura: colunas e treliças -----------------------------------------------------------------------------
steel = Part("PREDIO_estrutura")
CHORD = 8.35


def tube(a, b, w):
    steel.extrude([(-w / 2, -w / 2), (w / 2, -w / 2), (w / 2, w / 2), (-w / 2, w / 2)], a, b, FRAME, up=(0, 0, 1) if abs(b[2] - a[2]) < abs(b[1] - a[1]) + abs(b[0] - a[0]) else (0, 1, 0))


for x in FRAMES:
    for y, s in ((Y0 + 0.13, 1), (Y1 - 0.13, -1)):
        steel.beam("HEA240", (x, y, 0.02), (x, y, slope(y)), FRAME, up=(0, 1, 0))
        steel.box((x, y, 0.012), (0.42, 0.42, 0.024), FRAME)
        for dx in (-0.16, 0.16):
            for dy in (-0.16, 0.16):
                steel.bolt((x + dx, y + dy, 0.022), (0, 0, 1), 0.024, 0.01, BOLT)
        if abs(x) < 9:
            guard(steel, x, y, s)
        steel.box((x, y + s * 0.13, (CHORD + slope(y)) / 2 - 0.02), (0.2, 0.02, slope(y) - CHORD + 0.3), FRAME)
    nodes = 10
    span = Y1 - Y0 - 0.5
    ys = [Y0 + 0.25 + span * k / nodes for k in range(nodes + 1)]
    tube((x, ys[0], CHORD), (x, ys[-1], CHORD), 0.12)
    for a, b in ((ys[0], YR), (YR, ys[-1])):
        tube((x, a, slope(a) + 0.03), (x, b, slope(b) + 0.03), 0.12)
    for k in range(nodes):
        low, high = (ys[k], ys[k + 1]) if k % 2 else (ys[k + 1], ys[k])
        tube((x, low, CHORD + 0.05), (x, high, slope(high) - 0.02), 0.07)
        if k:
            tube((x, ys[k], CHORD + 0.05), (x, ys[k], slope(ys[k]) - 0.02), 0.05)
        steel.box((x, ys[k + 1], CHORD + 0.07), (0.012, 0.32, 0.18), FRAME)
PURLIN = [(0, -0.1), (0.075, -0.1), (0.075, -0.08), (0.072, -0.08), (0.072, -0.097), (0.003, -0.097), (0.003, 0.097), (0.072, 0.097), (0.072, 0.08), (0.075, 0.08), (0.075, 0.1), (0, 0.1)]
for s in (-1, 1):
    for k in range(7):
        y = YR + s * (PURLIN_START + k * 1.12)
        steel.extrude(PURLIN, (X0, y, slope(y) + 0.19), (X1, y, slope(y) + 0.19), FRAME, up=(0, 0, 1))
for y in (-6.2, -2.0, 2.2):  # travamento das treliças
    tube((X0, y, CHORD), (X1, y, CHORD), 0.07)
steel.build()

# --- Fechamento: painéis de 1 m com junta e frisos -------------------------------------------------------------
PLINTH, SILL, HEAD = 0.3, 5.3, 6.9
DY0, DY1, DH = -6.1, -2.7, 4.3
walls = Part("PREDIO_paredes")


def panel(a, b, z0, z1, inward, mat):
    """Painel deitado de `a` a `b` (x, y), com a face de dentro nessa linha, junta rebaixada nas bordas e três frisos."""
    a, b, n = Vector((*a, 0)), Vector((*b, 0)), Vector((*inward, 0))
    front = [(0.012, z0), (0.012, z0 + 0.008), (0.0, z0 + 0.016)]
    for k in range(1, 4):
        z = z0 + (z1 - z0) * k / 4
        front += [(0.0, z - 0.005), (0.003, z - 0.003), (0.003, z + 0.003), (0.0, z + 0.005)]
    front += [(0.0, z1 - 0.016), (0.012, z1 - 0.008), (0.012, z1)]
    direct = (b - a).cross(Vector((0, 0, 1))).dot(n) > 0
    for (d0, h0), (d1, h1) in zip(front, front[1:]):  # faixa por faixa, para as quinas ficarem vivas
        strip = [a - n * d0 + Vector((0, 0, h0)), b - n * d0 + Vector((0, 0, h0)), b - n * d1 + Vector((0, 0, h1)), a - n * d1 + Vector((0, 0, h1))]
        walls.flat(strip, [(0, 1, 2, 3) if direct else (3, 2, 1, 0)], mat)
    back = [p - n * 0.1 + Vector((0, 0, z)) for p, z in ((a, z0), (b, z0), (b, z1), (a, z1))]
    walls.flat(back, [(3, 2, 1, 0) if direct else (0, 1, 2, 3)], mat)


def rows(z0, z1):
    cuts = [z0]
    while cuts[-1] < z1 - 1e-6:
        cuts.append(min(z1, cuts[-1] + 1.0) if z1 - cuts[-1] > 1.3 else z1)
    return list(zip(cuts, cuts[1:]))


def closing(a, b, inward, z0, z1):
    for low, high in rows(z0, z1):
        panel(a, b, low, high, inward, PANEL_DARK if high <= 1.31 else PANEL)


for y, n in ((Y0, (0, 1)), (Y1, (0, -1))):
    out = y - n[1] * 0.075
    walls.box((0, out + n[1] * 0.01, PLINTH / 2), (X1 - X0 + 0.3, 0.13, PLINTH), CURB)
    for x0, x1 in zip(FRAMES, FRAMES[1:]):
        closing((x0, y), (x1, y), n, PLINTH, SILL - 0.3)
        panel((x0, y), (x1, y), SILL - 0.3, SILL, n, ACCENT)
        closing((x0, y), (x1, y), n, HEAD, slope(y) + 0.35)
    walls.box((0, y - n[1] * 0.05, SILL + 0.006), (X1 - X0, 0.12, 0.012), PROFILE)
for x, n, holes in ((X0, (1, 0), False), (X1, (-1, 0), True)):
    spans = [(Y0, DY0), (DY1, Y1)] if holes else [(Y0, -4.0), (-4.0, 1.0), (1.0, Y1)]
    for y0, y1 in spans:
        walls.box((x - n[0] * 0.065, (y0 + y1) / 2, PLINTH / 2), (0.13, y1 - y0, PLINTH), CURB)
        closing((x, y0), (x, y1), n, PLINTH, DH)
        if not holes and y0 > Y0:  # perfil nas emendas
            walls.box((x + n[0] * 0.004, y0, (PLINTH + DH) / 2), (0.008, 0.06, DH - PLINTH), PROFILE)
    closing((x, Y0), (x, Y1), n, DH, SILL - 0.3)
    panel((x, Y0), (x, Y1), SILL - 0.3, SILL, n, ACCENT)
    closing((x, Y0), (x, Y1), n, SILL, RIDGE + 0.35)
walls.build()

win, glass = Part("PREDIO_caixilhos"), Part("PREDIO_vidros")
for y in (Y0 - 0.05, Y1 + 0.05):
    for z in (SILL + 0.03, HEAD - 0.03):
        win.box((0, y, z), (X1 - X0, 0.08, 0.06), PROFILE)
    for k in range(17):
        win.box((X0 + 1.25 * k, y, (SILL + HEAD) / 2), (0.05, 0.08, HEAD - SILL), PROFILE)
    glass.flat([(X0, y, SILL), (X1, y, SILL), (X1, y, HEAD), (X0, y, HEAD)], [(0, 1, 2, 3)], GLASS)

roof = Part("PREDIO_cobertura")
for s in (-1, 1):
    top, low = Vector((X0, YR, RIDGE + 0.3)), Vector((X0, YR + s * 7.25, slope(YR + s * 7.25) + 0.3))
    sheet(roof, low, top - low, (1, 0, 0), (top - low).length, X1 - X0, ROOF)
roof.box((0, YR, RIDGE + 0.36), (X1 - X0 + 0.3, 0.5, 0.02), ROOF)
roof.build()

# --- Portão seccionado, com duas fileiras de vidro -------------------------------------------------------------
door = Part("PREDIO_portao")
for y in (DY0, DY1):
    door.box((X1 + 0.0, y, DH / 2), (0.12, 0.1, DH), PROFILE, chamfer=0.004)
door.box((X1 + 0.0, (DY0 + DY1) / 2, DH - 0.05), (0.12, DY1 - DY0 + 0.1, 0.1), PROFILE, chamfer=0.004)
ROW = (DH - 0.12) / 7
for k in range(7):
    z0, x = 0.02 + ROW * k, X1 + 0.05
    if k in (2, 3, 4):  # quadro de alumínio com quatro vidros
        for z in (z0 + 0.035, z0 + ROW - 0.035):
            door.box((x, (DY0 + DY1) / 2, z), (0.045, DY1 - DY0, 0.066), PROFILE)
        for j in range(5):
            door.box((x, DY0 + (DY1 - DY0) * j / 4, z0 + ROW / 2), (0.045, 0.07, ROW - 0.004), PROFILE)
        glass.flat([(x, DY0, z0), (x, DY1, z0), (x, DY1, z0 + ROW), (x, DY0, z0 + ROW)], [(0, 1, 2, 3)], GLASS)
    else:
        for j in range(3):
            h = ROW / 3
            door.box((x, (DY0 + DY1) / 2, z0 + h * (j + 0.5)), (0.04, DY1 - DY0, h - (0.004 if j else 0.007)), PANEL_DARK, chamfer=0.004)
door.box((X1 + 0.05, (DY0 + DY1) / 2, 0.012), (0.05, DY1 - DY0, 0.024), GASKET)
door.build()

yard = Part("EXTERIOR_patio")
yard.flat([(X1 + 0.2, -40, -0.03), (60, -40, -0.03), (60, 40, -0.03), (X1 + 0.2, 40, -0.03)], [(0, 1, 2, 3)], YARD)
yard.box((26, 0, 1.2), (0.2, 60, 2.4), WALL_HIGH)
yard.build()

# --- Luminárias de LED -----------------------------------------------------------------------------------------
lamps = Part("PREDIO_luminarias")
for x, y in LAMPS:
    z = LAMP_Z
    lamps.lathe((x, y, z), (0, 0, 1), [(0, 0), (0, 0.165), (0, 0.165)], LED, 40)
    lamps.lathe((x, y, z - 0.006), (0, 0, 1), [(0, 0.167), (0, 0.19), (0.012, 0.195), (0.03, 0.19), (0.045, 0.12), (0.045, 0.0)], PRIMER, 40)
    for k in range(18):
        lamps.box((x + 0.1 * math.cos(k * math.pi / 9), y + 0.1 * math.sin(k * math.pi / 9), z + 0.062), (0.11, 0.004, 0.05), PRIMER, yaw=k * 20)
    lamps.rod((x, y, z + 0.04), (x, y, z + 0.17), 0.06, PRIMER, 24)
    lamps.rod((x, y, z + 0.17), (x, y, slope(y) + 0.1), 0.003, GALV, 6)
    lamps.sweep([(x + 0.03, y, z + 0.16), (x + 0.09, y, z + 0.4), (x + 0.04, y, slope(y) + 0.05)], 0.005, RUBBER, 6)

# --- Duto de ventilação ----------------------------------------------------------------------------------------
duct = Part("PREDIO_duto")
AY, AZ, AR = -7.7, 7.55, 0.27
duct.rod((X0, AY, AZ), (X1 - 0.6, AY, AZ), AR, GALV, 40)
duct.lathe((X1 - 0.6, AY, AZ), (1, 0, 0), [(0, AR), (0.012, AR * 0.98), (0.012, 0)], GALV, 40)
x = X0 + 0.6
while x < X1 - 0.7:
    duct.lathe((x, AY, AZ), (1, 0, 0), [(-0.02, AR), (-0.018, AR + 0.007), (0.018, AR + 0.007), (0.02, AR)], GALV, 40)
    x += 1.2
for x in (-8.75, -3.75, 1.25, 6.25):  # cintas e pendurais
    duct.lathe((x, AY, AZ), (1, 0, 0), [(-0.016, AR + 0.001), (-0.016, AR + 0.005), (0.016, AR + 0.005), (0.016, AR + 0.001)], BOLT, 40)
    for s in (-1, 1):
        duct.rod((x, AY + s * (AR + 0.012), AZ), (x, AY + s * (AR + 0.012), slope(AY) + 0.1), 0.005, GALV, 8)
for x in (-7.2, -2.2, 2.8, 7.8):  # grelhas viradas para o corredor
    c = Vector((x, AY + AR * 0.78, AZ - AR * 0.78))
    n = Vector((0, 1, -1)).normalized()
    up = Vector((0, 1, 1)).normalized()
    for t in (-1, 1):
        duct.extrude([(-0.012, -0.03), (0.012, -0.03), (0.012, 0.03), (-0.012, 0.03)], c + up * 0.1 * t - Vector((0.3, 0, 0)), c + up * 0.1 * t + Vector((0.3, 0, 0)), PROFILE, up=n)
        duct.extrude([(-0.012, -0.03), (0.012, -0.03), (0.012, 0.03), (-0.012, 0.03)], c - up * 0.1 + Vector((0.3 * t, 0, 0)), c + up * 0.1 + Vector((0.3 * t, 0, 0)), PROFILE, up=n)
    duct.flat([c + n * 0.005 + Vector((a, 0, 0)) + up * b for a, b in ((-0.29, -0.09), (0.29, -0.09), (0.29, 0.09), (-0.29, 0.09))], [(0, 1, 2, 3)], BLACK)
    for k in range(5):
        duct.extrude([(-0.002, -0.012), (0.002, -0.012), (0.002, 0.012), (-0.002, 0.012)], c + n * 0.012 + up * (-0.066 + 0.033 * k) - Vector((0.29, 0, 0)), c + n * 0.012 + up * (-0.066 + 0.033 * k) + Vector((0.29, 0, 0)), PROFILE, up=n)
duct.build()

# --- Sala de controle ------------------------------------------------------------------------------------------
room = Part("PREDIO_sala")
RX, RY, RH = -5.0, -6.9, 3.0  # quina livre: a sala vai de X0 a RX e de Y0 a RY
room.box(((X0 + RX) / 2, (Y0 + RY) / 2, RH + 0.12), (RX - X0 + 0.16, RY - Y0 + 0.16, 0.24), PANEL_DARK)
room.box(((X0 + RX) / 2, (Y0 + RY) / 2, RH - 0.01), (RX - X0, RY - Y0, 0.02), CEILING)
room.box(((X0 + RX) / 2, (Y0 + RY) / 2, 0.004), (RX - X0, RY - Y0, 0.008), PANEL_DARK)
DOOR0, DOOR1 = -6.5, -5.5  # vão da porta, na face do corredor
posts = [X0 + 0.03, -8.85, -7.67, DOOR0, DOOR1, RX]
for x in posts:
    room.box((x, RY, RH / 2), (0.06, 0.08, RH), PROFILE)
for x0, x1 in zip(posts, posts[1:]):
    for z in (0.05, 2.2, RH - 0.03):
        if not (z == 0.05 and x0 == DOOR0):
            room.box(((x0 + x1) / 2, RY, z), (x1 - x0, 0.07, 0.06), PROFILE)
    glass.flat([(x0, RY, 0.05), (x1, RY, 0.05), (x1, RY, RH), (x0, RY, RH)], [(0, 1, 2, 3)], PANE)
for y in (Y0 + 0.03, (Y0 + RY) / 2):
    room.box((RX, y, RH / 2), (0.08, 0.06, RH), PROFILE)
for z in (0.05, 2.2, RH - 0.03):
    room.box((RX, (Y0 + RY) / 2, z), (0.07, RY - Y0, 0.06), PROFILE)
glass.flat([(RX, Y0, 0.05), (RX, RY, 0.05), (RX, RY, RH), (RX, Y0, RH)], [(0, 1, 2, 3)], PANE)
# puxador da porta
for s in (-1, 1):
    room.rod((DOOR1 - 0.14, RY + s * 0.075, 0.8), (DOOR1 - 0.14, RY + s * 0.075, 1.4), 0.014, PROFILE, 16)
    for z in (0.86, 1.34):
        room.rod((DOOR1 - 0.14, RY, z), (DOOR1 - 0.14, RY + s * 0.075, z), 0.008, PROFILE, 12)
# telão na parede do fundo da sala e mesa de frente para a planta
room.box((-7.7, Y0 + 0.05, 1.75), (2.46, 0.07, 1.42), BLACK, chamfer=0.008)
room.picture((-7.7, Y0 + 0.0862, 1.75), (-1, 0, 0), (0, 0, 1), 2.4, 1.35, SCREEN)
DX, DYC = -8.2, -7.45
room.box((DX, DYC, 0.735), (2.6, 0.75, 0.03), DESK, chamfer=0.004)
for s in (-1, 1):
    room.box((DX + s * 1.2, DYC, 0.36), (0.05, 0.65, 0.72), PANEL_DARK)
room.box((DX, DYC + 0.28, 0.5), (2.34, 0.02, 0.4), PANEL_DARK)
for k in range(3):
    x = DX - 0.72 + 0.72 * k
    room.box((x, DYC + 0.12, 0.76), (0.24, 0.18, 0.012), BLACK, chamfer=0.004)
    room.rod((x, DYC + 0.15, 0.76), (x, DYC + 0.15, 1.1), 0.018, BLACK, 16)
    room.box((x, DYC + 0.115, 1.12), (0.62, 0.035, 0.37), BLACK, chamfer=0.006)
    room.picture((x, DYC + 0.0968, 1.12), (1, 0, 0), (0, 0, 1), 0.6, 0.3375, SCREEN)
    room.box((x, DYC - 0.17, 0.757), (0.42, 0.14, 0.014), BLACK, chamfer=0.003)
# cadeira de escritório
CX, CY = -8.0, -8.2
room.box((CX, CY, 0.48), (0.48, 0.48, 0.08), GASKET, chamfer=0.03)
room.box((CX, CY - 0.25, 0.86), (0.44, 0.06, 0.58), GASKET, chamfer=0.025)
room.box((CX, CY - 0.27, 0.56), (0.07, 0.02, 0.2), BLACK)
room.rod((CX, CY, 0.1), (CX, CY, 0.45), 0.025, BLACK, 16)
for s in (-1, 1):
    room.box((CX + s * 0.27, CY - 0.02, 0.68), (0.06, 0.26, 0.03), BLACK, chamfer=0.01)
    room.rod((CX + s * 0.25, CY - 0.04, 0.46), (CX + s * 0.27, CY - 0.04, 0.67), 0.012, BLACK, 12)
for k in range(5):
    q = 2 * math.pi * k / 5 + 0.3
    room.rod((CX, CY, 0.1), (CX + 0.29 * math.cos(q), CY + 0.29 * math.sin(q), 0.075), 0.016, BLACK, 12)
    room.lathe((CX + 0.29 * math.cos(q) - 0.02, CY + 0.29 * math.sin(q), 0.034), (1, 0, 0), [(0, 0), (0, 0.026), (0.04, 0.026), (0.04, 0)], GASKET, 16)
for x in (-9.0, -7.4, -5.9):
    lamps.box((x, (Y0 + RY) / 2, RH - 0.024), (1.1, 0.28, 0.008), PANEL_LED)
room.build()
lamps.build()
win.build()
glass.build()

# --- Placas ----------------------------------------------------------------------------------------------------
signs = Part("PREDIO_placas")
plate(signs, (7.5, Y1 - 0.009, 2.7), (1, 0, 0), 2.4, 0.6, "caldeira")
plate(signs, (-6.0, RY + 0.049, 2.6), (-1, 0, 0), 0.95, 0.209, "sala")
plate(signs, (X1 - 0.009, (DY0 + DY1) / 2, DH + 0.3), (0, -1, 0), 0.9, 0.3, "saida")
plate(signs, (X1 - 0.009, -2.2, 1.75), (0, -1, 0), 0.42, 0.54, "epi")
signs.build()

tray = Part("PREDIO_eletrocalha")
ladder(tray, (-9.6, 4.3), (9.0, 4.3), 3.6)
ladder(tray, (-9.55, 4.15), (-9.55, -4.6), 3.6)
# Bomba P-101; os cabos dos instrumentos estão no plant.py, junto deles.
tray.conduit([(-7.9, 4.2, 3.6), (-7.9, 4.86, 3.6), (-7.9, 4.86, 0.03), (-7.9, 3.14, 0.03), (-7.9, 3.14, 0.69), (-7.9, 2.82, 0.69)], GALV)
tray.build()
