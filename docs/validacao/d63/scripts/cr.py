"""Valores corretamente arredondados (referência) com decimal de 60 dígitos."""
import struct, math, sys
from decimal import Decimal, getcontext
getcontext().prec = 70

def h2d(h): return struct.unpack('>d', bytes.fromhex(h))[0]
def d2h(d): return struct.pack('>d', d).hex().upper()
def D(x): return Decimal(x)  # exato: Decimal(float) é exato

def cr_log(x): return float(D(x).ln())
def cr_exp(x): return float(D(x).exp())
def cos_dec(x):
    x = D(x); s = Decimal(1); t = Decimal(1); k = 0
    x2 = x * x
    while True:
        k += 2; t = -t * x2 / (k * (k - 1)); s += t
        if abs(t) < Decimal(10) ** -68: return s
def cr_cos(x): return float(cos_dec(x))
def cr_pow(b, e): return float((D(e) * D(b).ln()).exp())
def ulpdiff(a, b):
    ia = struct.unpack('<q', struct.pack('<d', a))[0]; ib = struct.unpack('<q', struct.pack('<d', b))[0]
    return ia - ib
