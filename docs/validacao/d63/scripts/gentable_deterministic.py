"""Tabela de referência para DeterministicMath (D63): argumentos em todo o domínio e nos usos do núcleo,
com o valor exato arredondado ao double mais próximo (decimal a 80 dígitos). Só biblioteca padrão.
Uso: python gentable_deterministic.py <saida.csv>"""
import random, struct, sys, math
from decimal import Decimal, getcontext
getcontext().prec = 80
rnd = random.Random(63)
def d2h(d): return struct.pack('>d', d).hex().upper()
def bits2d(b): return struct.unpack('<d', struct.pack('<Q', b))[0]
def cr_log(x): return float(Decimal(x).ln())
def cr_exp(x):
    v = Decimal(x).exp()
    return float(v) if v < Decimal('1.8e308') else math.inf
log_args = []
log_args += [bits2d(rnd.getrandbits(63)) for _ in range(1500)]                  # todos os expoentes, subnormais inclusive
log_args = [a for a in log_args if a > 0 and math.isfinite(a)]
log_args += [1.0 + rnd.uniform(-2**-20, 2**-20) for _ in range(200)]           # perto de 1 (ramo |f| < 2^-20)
log_args += [rnd.uniform(0.5, 2.0) for _ in range(300)]
log_args += [rnd.random() or 0.5 for _ in range(700)]                           # s do método polar, em (0, 1)
log_args += [50.0, 2.0, 0.5, math.e, 10.0, 5e-324, 2.2250738585072014e-308, 1.7976931348623157e308, 1.0 + 2**-52, 1.0 - 2**-53]
exp_args = []
exp_args += [rnd.uniform(-745.0, 709.78) for _ in range(1200)]
exp_args += [rnd.uniform(-4.0, 0.0) for _ in range(800)]                        # (x−1)·ln R da válvula, R até 50
exp_args += [rnd.uniform(-0.35, 0.35) for _ in range(300)]                      # k = 0
exp_args += [rnd.uniform(-1.04, 1.04) for _ in range(300)]                      # |x| < 1,5·ln 2
exp_args += [rnd.uniform(-2**-28, 2**-28) for _ in range(50)]
exp_args += [0.0, 1.0, -1.0, 709.78, -708.39, -744.4, 0.34657359027997264, -0.34657359027997264]
lines = ["# Referência para DeterministicMath (D63): valor exato arredondado ao double mais próximo (Python decimal, 80 dígitos).",
         "# Gerada por docs/validacao/d63/scripts/gentable_deterministic.py. Bits em hexadecimal.",
         "function,argument,expected"]
lines += [f"log,{d2h(a)},{d2h(cr_log(a))}" for a in log_args]
lines += [f"exp,{d2h(a)},{d2h(cr_exp(a))}" for a in exp_args]
open(sys.argv[1], 'w', newline='\n').write('\n'.join(lines) + '\n')
print(len(log_args), len(exp_args))
