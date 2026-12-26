import sys, math
from cr import *
from decimal import Decimal
def frac_ulp(exact_dec, got):
    # posição do valor exato em ULPs a partir do double devolvido
    u = math.ulp(got); return float((exact_dec - Decimal(got)) / Decimal(u))
rep = [r.strip().split(',') for r in open(sys.argv[1])]
seen=set()
for p in rep:
    pos, op = h2d(p[9]), h2d(p[10])
    if pos in seen: continue
    seen.add(pos); e = pos - 1.0
    ex = (Decimal(e) * Decimal(50).ln()).exp()
    if float(ex) != op:
        print(f"pow passo {p[0]}: pos={pos!r} Windows={op!r} correto={float(ex)!r}; exato está a {frac_ulp(ex, op):+.4f} ULP do valor do Windows")
# casos do cos no FT-102 passo 1038 e FT-101 passo 2378
for f, s in (('d104.csv',1038), ('d103.csv',2378)):
    r = open(f).read().splitlines()[s-1].split(','); arg, c = h2d(r[5]), h2d(r[6])
    ex = cos_dec(arg); print(f"cos {f} passo {s}: arg={arg!r} Windows={c!r} correto={float(ex)!r}; exato a {frac_ulp(ex,c):+.4f} ULP do Windows")
# distribuição: quão perto do meio estão os casos em que o cos do Windows erra
import statistics
errs=[]
for f in ('d101.csv','d102.csv','d103.csv','d104.csv'):
    for r in open(f):
        q=r.split(','); arg,c=h2d(q[5]),h2d(q[6]); ex=cos_dec(arg)
        errs.append(abs(frac_ulp(ex,c)))
bad=[x for x in errs if x>0.5]
print(f"cos: {len(errs)} chamadas; erro máximo do Windows {max(errs):.4f} ULP; {len(bad)} mal arredondadas ({100*len(bad)/len(errs):.2f}%)")
