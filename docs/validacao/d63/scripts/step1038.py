import sys, math
from cr import *
row = open(sys.argv[1]).read().splitlines()[1037].split(',')
seed, i, u1, u2, L, arg, c, g = row[0], row[1], *map(h2d, row[2:])
Lcr, ccr = cr_log(u1), cr_cos(arg)
print(f"passo {i} semente {seed}")
print(f"u1={u1!r} u2={u2!r}")
print(f"log  Windows={L!r}  correto={Lcr!r}  dif={ulpdiff(L,Lcr)} ULP")
print(f"arg={arg!r}  cos Windows={c!r}  correto={ccr!r}  dif={ulpdiff(c,ccr)} ULP")
gcr = math.sqrt(-2.0*Lcr)*ccr
print(f"g    Windows={g!r}  correto={gcr!r}  dif={ulpdiff(g,gcr)} ULP")
nw, ncr = 0.0 + 0.005*g, 0.0 + 0.005*gcr
print(f"ruído Windows={nw!r} correto={ncr!r} dif={ulpdiff(nw,ncr)} ULP")
mwin = 1.9926093709607504; mlin = 1.9926093709607502
# candidatos a 'clean' (valor filtrado) tais que clean + nw == mwin no Windows
import struct
def nxt(x, k): return struct.unpack('<d', struct.pack('<q', struct.unpack('<q', struct.pack('<d', x))[0]+k))[0]
c0 = mwin - nw
cands = [nxt(c0,k) for k in range(-6,7) if nxt(c0,k) + nw == mwin]
print(f"candidatos a clean (clean+ruído_Windows == {mwin!r}): {len(cands)}")
for cl in cands:
    print(f"  clean={cl!r}: Windows -> {cl+nw!r}  correto -> {cl+ncr!r}")
