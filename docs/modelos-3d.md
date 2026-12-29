# Modelos e texturas de terceiros na planta em 3D

Tudo o que não foi feito pelo projeto, com autor, endereço e licença. A lista vai para os créditos do site (Etapa 14B). O CAD original fica fora do repositório, em `tools/models/sources/` (ignorada pelo Git).

O GrabCAD aceita [uso público não comercial com crédito ao autor e link do modelo](https://help.grabcad.com/article/246-how-can-models-be-used-and-shared). Uso comercial exige a permissão do autor: se o Instrumenta um dia for vendido, estes modelos precisam dela ou são trocados.

| Peça | Modelo | Autor | Endereço | Licença | Situação |
| --- | --- | --- | --- | --- | --- |
| Caldeira com tubulão | Arquivo do protótipo (objeto `GIB Linde.338`) | a informar | a informar | GrabCAD, uso não comercial | Refazer os tubos, manter a forma |
| Bomba P-101 | Arquivo do protótipo (objeto `101.012`) | a informar | a informar | GrabCAD, uso não comercial | Limpa, com materiais novos em teste |
| Válvula borboleta FV-101 | Arquivo do protótipo (objeto `9000162780`) | a informar | a informar | GrabCAD, uso não comercial | Limpa; falta tirar o logotipo e separar o disco |
| Transmissores | Arquivo do protótipo (objeto `Surface 844`) | a informar | a informar | GrabCAD, uso não comercial | Limpo, com materiais novos em teste |
| Painel elétrico com IHM | Industrial Electrical Panel / Painel Eletrico Industrial | Nicolas Mafra | [página](https://grabcad.com/library/industrial-electrical-panel-painel-eletrico-industrial-1) | GrabCAD, uso não comercial | Convertido: 92 peças separadas, com a porta aberta. Trocar as marcas; 3,6 milhões de triângulos, a reduzir |
| Queimador Q-101 | Riello RS 28/38/50 gas burner | Leo Ho | [página](https://grabcad.com/library/riello-rs-28-38-50-gas-burner-1) | GrabCAD, uso não comercial | Convertido. Tirar a marca |
| Válvula de alívio PSV-101 | PRESSURE RELIEF VALVE | Steve Montero | [página](https://grabcad.com/library/pressure-relief-valve-7) | GrabCAD, uso não comercial | Convertido. Acrescentar a alavanca de teste |
| Visor de nível LG-101 | Glass Gauge Level Configurations | Daniel Roberts | [página](https://grabcad.com/library/glass-gauge-level-configurations-1) | GrabCAD, uso não comercial | Convertido. Alongar para 0,30 a 0,90 m e pôr a água |
| Pressostato PSH-101 | Pressostato Danfoss KP36 | Alessio Alberghini | [página](https://grabcad.com/library/pressostato-danfoss-kp36-1) | GrabCAD, uso não comercial | Convertido. Tirar a marca |
| Chaves de nível LSLL-101 e LSHH-101 | KOBOLD Bypass Level Switch, Model NBE-2 | Ali AL ALI | [página](https://grabcad.com/library/kobold-bypass-level-switch-model-nbe-2-1) | GrabCAD, uso não comercial | Convertido. Tirar a marca |
| Manômetro PI-101 | Industrial Pressure Gauge 100 mm (4 Inch), 0–30 Bar | Oktian Abdulhafizh Hadi | [página](https://grabcad.com/library/industrial-pressure-gauge-100-mm-4-inch-0-30-bar-bottom-back-connection-variants-1) | GrabCAD, uso não comercial | Convertido, com ponteiro e números em relevo. Refazer a escala para 0 a 16 bar |
| Válvulas de controle FV-102 e FV-103 | Control Valve | Jesus Sobalvarro | [página](https://grabcad.com/library/control-valve--1) | GrabCAD, uso não comercial | Escolhido (IGES e STL); falta baixar |
| Válvulas manuais HV-101 a HV-104 | 4" GATE VALVE - #150 | Iwan Wahyudi | [página](https://grabcad.com/library/4-gate-valve-150-1) | GrabCAD, uso não comercial | Escolhido (STEP); falta baixar |

**Descartado:** [Water Heater Phase / Aşamalı Su Isıtıcı Skid Unit](https://grabcad.com/library/water-heater-phase-asamali-su-isitici-skid-unit-1), de onde sairiam as válvulas de controle e manuais. As sete peças do zip não têm geometria: o autor publicou só as imagens.

Os arquivos foram convertidos por `tools/models/convert_cad.py`, que lê STEP, IGES e a malha guardada nos arquivos do SolidWorks e do Inventor. Autor e título vêm da página de cada modelo, vista em 28/12/2026.

## Texturas

Todas do [Poly Haven](https://polyhaven.com/license), licença CC0 (uso livre, sem crédito obrigatório), em 2K. `tools/models/fetch_textures.py` as baixa para `tools/models/sources/textures` e confere o MD5.

| Textura | Onde é usada |
| --- | --- |
| [`hangar_concrete_floor`](https://polyhaven.com/a/hangar_concrete_floor) | Piso; variação do brilho dos metais |
| [`painted_plaster_wall`](https://polyhaven.com/a/painted_plaster_wall) | Blocos pintados das paredes e bases de concreto |
| [`green_metal_rust`](https://polyhaven.com/a/green_metal_rust) | Riscos e ferrugem de toda peça pintada, com a cor trocada |
| [`container_side`](https://polyhaven.com/a/container_side) | Telhas de fechamento e portão |
| [`metal_plate`](https://polyhaven.com/a/metal_plate) | Chapa xadrez da plataforma |
| [`asphalt_02`](https://polyhaven.com/a/asphalt_02) | Pátio visto pelo portão |
| `concrete_floor_painted`, `factory_wall`, `rusty_painted_metal`, `metal_grate_rusty` | Baixadas; ainda sem uso |
