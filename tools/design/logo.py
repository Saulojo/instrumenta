"""Gera os SVGs do logotipo do Instrumenta (D61) a partir da geometria de instrumenta-ciclo-simbolo.svg.

O nome é convertido em curvas com a IBM Plex Sans SemiBold (fontsource 5.3.0, latin 600), moldado pelo
HarfBuzz (com kerning), para não depender da fonte instalada.

Ferramenta do autor, fora do build e do CI; precisa de fontTools (MIT) e uharfbuzz (Apache-2.0):
    python -m pip install fonttools uharfbuzz
    python tools/design/logo.py docs/design/logo web/node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff
    cp docs/design/logo/favicon.svg web/public/favicon.svg
Se mudar simbolo-36.svg, passe a mesma geometria para web/src/ui/shell/Logo.tsx (logo.test.mjs confere).
Depois, confira o favicon em 16 px com tools/design/logo-prancha.mjs.
"""

import io
import sys
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

out = Path(sys.argv[1])
font_path = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)

LIGHT = {"ink": "#1A1D21", "acc": "#1C5A91"}  # --color-text e --color-accent, tema claro
DARK = {"ink": "#E7EAED", "acc": "#8CC2F2"}  # tema escuro
MONO = {"ink": "#1A1D21", "acc": "#1A1D21"}

NAME = "Instrumenta"
FONT_SIZE = 28
TEXT_X = 76
BASELINE = 42


def symbol_body(c):
    """Corpo do símbolo em 64 x 64: malha (arco com seta) e tubulão com o nível (geometria da origem)."""
    return f"""  <path d="M51.05 43 A22 22 0 1 1 51.05 21" fill="none" stroke="{c['ink']}" stroke-width="5" stroke-linecap="round"/>
  <path d="M54.4 27.5 L55.8 17.8 L46.3 22.9 Z" fill="{c['ink']}"/>
  <path d="M20 32 H44 A7 7 0 0 1 37 39 H27 A7 7 0 0 1 20 32 Z" fill="{c['acc']}"/>
  <rect x="20" y="25" width="24" height="14" rx="7" fill="none" stroke="{c['ink']}" stroke-width="3"/>"""


def name_path():
    """Caminho SVG do nome, em unidades do logotipo, e a largura avançada."""
    woff = TTFont(str(font_path))
    woff.flavor = None
    buffer = io.BytesIO()
    woff.save(buffer)
    data = buffer.getvalue()
    font = TTFont(io.BytesIO(data))
    upem = font["head"].unitsPerEm
    scale = FONT_SIZE / upem

    face = hb.Face(data)
    hbfont = hb.Font(face)
    buf = hb.Buffer()
    buf.add_str(NAME)
    buf.guess_segment_properties()
    hb.shape(hbfont, buf, {"kern": True, "liga": True})

    glyph_set = font.getGlyphSet()
    order = font.getGlyphOrder()
    pen = SVGPathPen(glyph_set, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
    x = 0
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        name = order[info.codepoint]
        # unidades da fonte -> logotipo: escala, y para baixo, deslocado para a linha de base
        t = (scale, 0, 0, -scale, TEXT_X + (x + pos.x_offset) * scale, BASELINE - pos.y_offset * scale)
        glyph_set[name].draw(TransformPen(pen, t))
        x += pos.x_advance
    return pen.getCommands(), x * scale


def write(name, text):
    (out / name).write_text(text, encoding="utf-8", newline="\n")


path, width = name_path()
logo_w = round(TEXT_X + width + 4)

notes = {
    "claro": "versão clara: traço no token color-text e nível no token color-accent do tema claro",
    "escuro": "versão para fundo escuro: traço no token color-text e nível no token color-accent do tema escuro",
    "mono": "versão monocromática (impressão em uma cor, carimbos, documentos)",
}
for suffix, colors, note in (("", LIGHT, notes["claro"]), ("-escuro", DARK, notes["escuro"]), ("-mono", MONO, notes["mono"])):
    write(
        f"simbolo{suffix}.svg",
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-labelledby="t">
  <title id="t">Instrumenta</title>
  <!-- Símbolo do Instrumenta (D61, 21/12/2026): a malha de controle em volta de um tubulão com o nível de água;
       {note}. Só formas, sem texto; a partir de 24 px (abaixo disso, favicon.svg). -->
{symbol_body(colors)}
</svg>
""",
    )
    write(
        f"logo{suffix}.svg",
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {logo_w} 64" role="img" aria-labelledby="t">
  <title id="t">Instrumenta</title>
  <!-- Logotipo do Instrumenta (D61): símbolo e nome; {note}. O nome está em curvas
       (IBM Plex Sans SemiBold, 28 px, com kerning), sem depender da fonte instalada. -->
{symbol_body(colors)}
  <path d="{path}" fill="{colors['ink']}"/>
</svg>
""",
    )

# Cabeçalho do site: o símbolo desenhado na grade de 36 px, para o traço não cair entre dois pixels (em 32 px,
# o de 64 x 64 dava traços de 2,5 e 1,5 px, borrados). Mesmas proporções, arredondadas ao pixel: malha com raio
# 12,5 e traço de 3 px (bordas de cima e de baixo em 4 e 7 px), tubulão de 14 x 8 com traço de 2 px e a linha
# d'água no pixel 18; a seta é a da origem na escala do raio (12,5/22). O componente Logo.tsx segue este arquivo.
write(
    "simbolo-36.svg",
    f"""<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" role="img" aria-labelledby="t">
  <title id="t">Instrumenta</title>
  <!-- Símbolo do Instrumenta (D61) na grade de 36 px, usado no cabeçalho do site: {notes["claro"]}. -->
  <path d="M28.83 24.25 A12.5 12.5 0 1 1 28.83 11.75" fill="none" stroke="{LIGHT['ink']}" stroke-width="3" stroke-linecap="round"/>
  <path d="M30.73 15.44 L31.52 9.93 L26.13 12.83 Z" fill="{LIGHT['ink']}"/>
  <path d="M11 18 H25 A4 4 0 0 1 21 22 H15 A4 4 0 0 1 11 18 Z" fill="{LIGHT['acc']}"/>
  <rect x="11" y="14" width="14" height="8" rx="4" fill="none" stroke="{LIGHT['ink']}" stroke-width="2"/>
</svg>
""",
)

# Favicon: para 16 e 32 px o traço da malha e do tubulão engrossam, a seta cresce e o tubulão ocupa mais
# espaço; as cores seguem o tema do sistema.
write(
    "favicon.svg",
    """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <!-- Favicon do Instrumenta (D61): o símbolo reforçado para 16 e 32 px (malha e tubulão com traço mais grosso,
       seta maior e tubulão maior), com cores que seguem o tema do sistema. -->
  <style>
    .ink { stroke: #1A1D21; }
    .head { fill: #1A1D21; }
    .acc { fill: #1C5A91; }
    @media (prefers-color-scheme: dark) {
      .ink { stroke: #E7EAED; }
      .head { fill: #E7EAED; }
      .acc { fill: #8CC2F2; }
    }
  </style>
  <path class="ink" d="M52.78 44 A24 24 0 1 1 52.78 20" fill="none" stroke-width="7" stroke-linecap="round"/>
  <path class="head" d="M57.78 28.66 L59.28 16.25 L46.29 23.75 Z"/>
  <path class="acc" d="M16 32 H48 A11 11 0 0 1 37 43 H27 A11 11 0 0 1 16 32 Z"/>
  <rect class="ink" x="16" y="21" width="32" height="22" rx="11" fill="none" stroke-width="5"/>
</svg>
""",
)
print(f"logo: {logo_w} x 64; nome com {width:.1f} de largura")
