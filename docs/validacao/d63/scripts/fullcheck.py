"""Recalcula, passo a passo, a medição dos 4 transmissores com log/cos corretamente arredondados
(o que o glibc entrega na prática) e compara com o Windows. Também confere Math.Pow da FV-101."""
import sys, math, csv
from cr import *
sys.path.insert(0, '.')
draws = {}
for path in sys.argv[2:6]:
    for r in open(path):
        p = r.strip().split(','); draws[(int(p[0]), int(p[1]))] = list(map(h2d, p[2:]))
seeds = {'LT-101':(101,0.001), 'PT-101':(102,500.0), 'FT-101':(103,0.005), 'FT-102':(104,0.005)}
names = list(seeds)
rep = [r.strip().split(',') for r in open(sys.argv[1])]
stats = {n: dict(log=0, cos=0, g=0, out=0) for n in names}
outdiff = []
powdiff = 0; powargs = set()
for p in rep:
    s = int(p[0])
    for k, n in enumerate(names):
        clean, meas = h2d(p[1+2*k]), h2d(p[2+2*k])
        seed, sd = seeds[n]
        u1, u2, L, arg, c, g = draws[(seed, s)]
        assert clean + (0.0 + sd*g) == meas, (n, s)   # a sonda reproduz exatamente o Windows
        Lc, cc = cr_log(u1), cr_cos(arg)
        gc = math.sqrt(-2.0*Lc)*cc
        m2 = clean + (0.0 + sd*gc)
        st = stats[n]; st['log'] += L != Lc; st['cos'] += c != cc; st['g'] += g != gc
        if m2 != meas: st['out'] += 1; outdiff.append((s, n, meas, m2))
    pos, opening = h2d(p[9]), h2d(p[10])
    if pos >= 0.0 and pos not in powargs:
        powargs.add(pos)
        e = min(max(pos,0.0),1.0) - 1.0
        if cr_pow(50.0, e) != opening: powdiff += 1
N = len(rep)
print(f"passos: {N}")
for n in names:
    st = stats[n]; print(f"{n}: log difere {st['log']}, cos difere {st['cos']}, g difere {st['g']}, MEDIÇÃO difere {st['out']} de {N}")
print(f"FV-101: Math.Pow(50, x-1) difere do correto em {powdiff} de {len(powargs)} argumentos distintos")
print("Passos com medição diferente (Windows -> referência correta):")
sampled = set()
for r in open(sys.argv[6]):
    if r[0].isdigit(): sampled.add(int(r.split(',')[0]))
for s, n, a, b in outdiff:
    print(f"  passo {s} {n}: {a!r} -> {b!r}  {'<-- linha gravada' if s in sampled else ''}")
