import math
from cr import *
for tag in ('d','n'):
    bad=0; tot=0
    for s in (101,102,103,104):
        for r in open(f'{tag}{s}.csv'):
            q=r.split(','); u1=h2d(q[2]); L=h2d(q[4]); arg=h2d(q[5]); c=h2d(q[6]); tot+=1
            bad += (c != cr_cos(arg)) or (L != cr_log(u1))
    print(f"FMA3={'ligado' if tag=='d' else 'desligado'}: {bad} de {tot} sorteios com log ou cos diferente do correto")
for tag in ('1','0'):
    bad=0; rows=open(f'pow{tag}.csv').read().splitlines()[:20000]
    for r in rows:
        e,v=map(h2d,r.split(',')); bad += v != cr_pow(50.0,e)
    print(f"pow FMA3={tag}: {bad} de {len(rows)} diferentes do correto")
