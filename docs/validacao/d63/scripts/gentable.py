"""Gera a tabela de referência: argumentos reais do ensaio e o resultado corretamente arredondado
(decimal de 70 dígitos, arredondado ao double mais próximo)."""
import sys
from cr import *
out = []
cos_args, log_args = [], []
for s in (101,102,103,104):
    rows = open(f'd{s}.csv').read().splitlines()
    for r in rows[:300]:
        q = r.split(','); log_args.append(q[2]); cos_args.append(q[5])
# casos que apareceram nas gravações (FT-102 passo 1038, FT-101 passo 2378, FT-102 passo 7811 da gravação antiga)
for f, s in (('d104.csv',1038), ('d103.csv',2378), ('e104.csv',7811)):
    q = open(f).read().splitlines()[s-1].split(','); log_args.append(q[2]); cos_args.append(q[5])
pow_args = []
seen = set()
for r in open('../probe/replay_antes.csv'):
    p = r.strip().split(','); 
    if p[9] not in seen: seen.add(p[9]); pow_args.append(p[9])
pow_args = pow_args[::8][:1100] + [a for a in pow_args if False]
# garantir os argumentos de pow mal arredondados no Windows
for r in open('../probe/replay_antes.csv'):
    p = r.strip().split(','); x = h2d(p[9])
    if cr_pow(50.0, x-1.0) != h2d(p[10]) and p[9] not in pow_args: pow_args.append(p[9])
lines = ["# Tabela de referência das funções da biblioteca matemática usadas pelo núcleo (investigação de 1 ULP, D63).",
         "# Argumentos: os do próprio ensaio da caldeira (u1 e 2*pi*u2 do ruído; expoente x-1 da FV-101).",
         "# Esperado: valor exato arredondado ao double mais próximo (Python decimal, 70 dígitos). Bits em hexadecimal.",
         "function,argument,expected"]
for a in log_args: lines.append(f"log,{a},{d2h(cr_log(h2d(a)))}")
for a in cos_args: lines.append(f"cos,{a},{d2h(cr_cos(h2d(a)))}")
for a in pow_args:
    e = h2d(a) - 1.0
    lines.append(f"pow50,{d2h(e)},{d2h(cr_pow(50.0, e))}")
open(sys.argv[1],'w',newline='\n').write('\n'.join(lines)+'\n')
print(len(log_args), len(cos_args), len(pow_args))
