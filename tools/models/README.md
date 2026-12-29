# Modelos 3D dos cenários

Do Blender ao `scenarios/<cenário>/model.glb` (D12, D107). Precisa do Blender 5.3 e do Node 24 ou mais novo.

```text
cd tools/models
npm ci
npm run export -- caldeira              # caldeira.blend → scenarios/caldeira/model.glb
npm run export -- caldeira --rebuild    # refaz antes o .blend pelo build.py
```

O mesmo `.blend` gera sempre o mesmo arquivo, byte a byte. Se o Blender não for achado, diga o caminho do programa na variável `BLENDER`.

| Arquivo | O que faz |
| --- | --- |
| `geometry.py` | Peças básicas (caixa, tubo, flange, volante) para montar plantas por script. |
| `caldeira/build.py` | Maquete da casa de caldeira (Etapa 14A), nas medidas do cenário. |
| `caldeira/caldeira.blend` | Fonte do modelo, no Git LFS (`git lfs install` antes de clonar). |
| `export_glb.py`, `export.mjs` | Exportação e compressão: malhas em Meshopt, texturas em KTX2 (UASTC). |
| `environment.py` | Panorama HDR do interior, para a luz ambiente e os reflexos (`web/src/scene/assets`). |

## Qualidade de render (Etapa 14B)

O que vai substituir a maquete, aprovado primeiro em render. Medidas de norma e texturas de foto; o CAD de terceiros e as texturas ficam em `sources/`, fora do Git ([créditos](../../docs/modelos-3d.md)).

| Arquivo | O que faz |
| --- | --- |
| `fetch_textures.py` | Baixa as texturas CC0 e confere o MD5. |
| `kit.py` | Tubos com curva de raio longo, flanges com junta e parafusos, isolamento, perfis laminados; UV em metros. |
| `surfaces.py` | Materiais: a foto com a cor da tinta trocada, em três imagens (cor, normal e oclusão/rugosidade/metal). |
| `caldeira/hall.py` | Galpão, plataforma, tubulação e instalações. |
| `convert_cad.py` | Converte CAD baixado (STEP, IGES, SolidWorks, Inventor) em `.glb`, com `uv run convert_cad.py entrada saida.glb`. Montagem do SolidWorks: `--parts pasta-das-pecas`. Testes em `test_convert_cad.py`. |
| `clean_parts.py`, `clean_boiler.py` | Limpam o CAD da bomba, da válvula, do transmissor e da caldeira. |
| `dials.py` | Desenha o mostrador do manômetro e a tela da IHM. |
| `caldeira/equipment.py` | Separa, reduz e pinta o CAD convertido: uma coleção por equipamento. |
| `caldeira/plant.py` | Monta a planta: galpão, equipamentos, chaparia da caldeira e plaquetas. |
| `render_equipment.py` | Foto de estúdio de um equipamento. |
| `render_view.py` | Renderiza uma vista da planta montada. |

Ordem para refazer tudo: `dials.py`, depois `hall.py` e `equipment.py`, depois `plant.py`. O comando de cada um está no começo do arquivo.

## Nomes dos objetos

`TAG_parte`, sem repetir, em metros:

| Nome | O que é |
| --- | --- |
| `FV-101_corpo`, `FV-101_disco` | Peça de um equipamento. A que se move é um objeto à parte, com a origem no eixo de giro. |
| `PREDIO_…`, `PLATAFORMA_…`, `L-101_…` | Prédio, acessos e linhas de tubulação. O que começa com `PREDIO_` não faz sombra. |
| `COL_…` | Só colisão: não aparece. As peças visíveis não param ninguém, então todo obstáculo precisa de um `COL_`. |
| `VISTA_x`, `ALVO_x` | Onde a pessoa fica (nos pés) e para onde olha. Viram a lista “Ir para”; `VISTA_inicio` é onde se começa. O nome de cada lugar fica em `scene.places` nos arquivos de idioma. |

Texturas em PNG dentro do `.blend`. Os testes `web/src/scene/model.test.ts` e `walker.test.ts` conferem nomes, orçamento e se alguém consegue atravessar ou cair.

## Licenças

As dependências são só da ferramenta, não vão para o site: MIT, Apache-2.0, ISC e 0BSD, além do `sharp`, opcional do glTF Transform, que usa a `libvips` (LGPL-3.0, ligada dinamicamente e sem alteração).
