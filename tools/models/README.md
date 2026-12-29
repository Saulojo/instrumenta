# Modelos 3D dos cenários

Do Blender ao `scenarios/<cenário>/model.glb` (D12, D107). Precisa do Blender 5.3 e do Node 24 ou mais novo.

```text
cd tools/models
npm ci
npm run export -- caldeira              # caldeira.blend → scenarios/caldeira/model.glb
npm run export -- caldeira --rebuild    # refaz antes o .blend, do CAD à luz gravada
```

O mesmo `.blend` gera sempre o mesmo arquivo, byte a byte. O `--rebuild` precisa de `sources/` (texturas e CAD) e de uma placa de vídeo da NVIDIA para gravar a luz em poucos minutos. Se o Blender não for achado, diga o caminho do programa na variável `BLENDER`.

| Arquivo | O que faz |
| --- | --- |
| `caldeira/caldeira.blend` | Fonte do modelo, no Git LFS (`git lfs install` antes de clonar). |
| `export_glb.py`, `export.mjs`, `ktx2-worker.mjs` | Exportação e compressão: malhas em Meshopt, texturas em KTX2 (UASTC), guardadas em `sources/work/ktx2` para não refazer as que não mudaram. |
| `lighting.py` | Sol, céu e luminárias: a mesma luz no render, na gravação e nos panoramas. |
| `environment.py` | Dois panoramas HDR, do galpão e do alto da plataforma, para os reflexos (`web/src/scene/assets`). |
| `tone.py` | Tabela com a transformação de cores do Blender (AgX), para o site ter o mesmo tom dos renders. |

## Qualidade de render (Etapa 14B)

A planta é aprovada primeiro em render. Medidas de norma e texturas de foto; o CAD de terceiros e as texturas ficam em `sources/`, fora do Git ([créditos](../../docs/modelos-3d.md)).

| Arquivo | O que faz |
| --- | --- |
| `fetch_textures.py` | Baixa as texturas CC0 e confere o MD5. |
| `kit.py` | Tubos com curva de raio longo, flanges com junta e parafusos, isolamento, perfis laminados; UV em metros. |
| `surfaces.py` | Materiais: a foto com a cor da tinta trocada, em três imagens (cor, normal e oclusão/rugosidade/metal). |
| `caldeira/hall.py` | Prédio, plataforma e tubulação. Há dois prédios: o moderno (`building_modern.py`), que está no site, e, com `PLANT_HALL=classico`, o clássico (`building_classic.py`). |
| `caldeira/sizes.py`, `caldeira/common.py` | Medidas de cada prédio; materiais e peças que os dois usam. |
| `caldeira/panel.py` | Interior do quadro elétrico: cores de cada componente, calhas, bornes, remota de E/S, fios e etiquetas. |
| `panel_labels.py`, `hall_signs.py` | Desenham as etiquetas do quadro, e as placas e telas dos prédios. |
| `convert_cad.py` | Converte CAD baixado (STEP, IGES, SolidWorks, Inventor) em `.glb`, com `uv run convert_cad.py entrada saida.glb`. Montagem do SolidWorks: `--parts pasta-das-pecas`. Testes em `test_convert_cad.py`. |
| `clean_parts.py`, `clean_boiler.py` | Limpam o CAD da bomba, da válvula, do transmissor e da caldeira. |
| `dials.py` | Desenha as imagens das peças: mostradores, tela da IHM, placa e rótulo do extintor e a chama do visor. |
| `cad_mesh.py` | Reduz a malha do CAD e copia as normais da peça original, para as faces planas continuarem planas. |
| `caldeira/equipment.py` | Separa, reduz e pinta o CAD convertido: uma coleção por equipamento. |
| `caldeira/plant.py` | Monta a planta: galpão, equipamentos, chaparia da caldeira e plaquetas. |
| `caldeira/details.py` | Régua, água e iluminador do visor de nível, e as plaquetas do queimador. |
| `render_equipment.py` | Foto de estúdio de um equipamento. |
| `render_view.py` | Renderiza uma vista da planta montada. |

Ordem para refazer tudo: `dials.py`, `panel_labels.py` e `hall_signs.py`, depois `hall.py` e `equipment.py`, depois `plant.py`. O comando de cada um está no começo do arquivo.

O prédio clássico fica guardado, pronto para voltar, em `caldeira/caldeira-classico.blend`. Para pôr esse prédio no site:

1. exporte-o: `PLANT_HALL=classico npm run export -- caldeira --blend caldeira/caldeira-classico.blend`;
2. refaça os panoramas com o `environment.py` a partir da planta clássica;
3. volte a caixa do galpão no `web/src/scene/PlantScene.ts` para 20 × 8,2 × 12 m, com centro em (0; 4,1; 1);
4. tire a sala de controle dos testes e dos textos.

## Da planta de render à do site

Com `MODEL_LIGHT=1`, os mesmos roteiros geram uma planta mais leve, com as mesmas medidas (o `--rebuild` já faz tudo, em `sources/work/site`). Depois, `caldeira/site.py`:

1. junta as peças de cada equipamento e deixa à parte o que se move, brilha ou é transparente;
2. grava a luz do `lighting.py`: uma textura para as superfícies grandes (no lugar da oclusão do glTF, com a segunda UV) e a cor de cada vértice para as peças. O navegador não calcula luz nem sombra: quem lê as duas é o `web/src/scene/bakedLight.ts`, com as mesmas escalas;
3. chama o `caldeira/places.py`, que põe as colisões (`COL_`) e os lugares (`VISTA_` e `ALVO_`) e também roda sozinho, sem gravar a luz de novo.

`BAKE_QUALITY=0.1` grava com menos amostras, para testar depressa.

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
