# Modelos e texturas de terceiros na planta em 3D

Tudo o que não foi feito pelo projeto, com autor, endereço e licença. A lista fica só aqui, no repositório: o site leva ao GitHub pelo rodapé. O CAD original fica fora do repositório, em `tools/models/sources/` (ignorada pelo Git).

O GrabCAD aceita [uso público não comercial com crédito ao autor e link do modelo](https://help.grabcad.com/article/246-how-can-models-be-used-and-shared). Uso comercial exige a permissão do autor: se o Instrumenta um dia for vendido, estes modelos precisam dela ou são trocados.

| Peça | Modelo | Autor | Endereço | Licença | Situação |
| --- | --- | --- | --- | --- | --- |
| Caldeira com tubulão | GIB 30/57 Gas Boiler (no protótipo, objeto `GIB Linde.338`) | jostothu | [página](https://grabcad.com/library/gib-30-57-gas-boiler-1) | GrabCAD, uso não comercial | Refazer os tubos, manter a forma |
| Bomba P-101 | Centrifugal Water Pump (no protótipo, objeto `101.012`) | SUBASH RAVI KUMAR S | [página](https://grabcad.com/library/centrifugal-water-pump-5) | GrabCAD, uso não comercial | Limpa, com materiais novos em teste |
| Válvula borboleta FV-101 | Burkert Type 8802, DN50 Butterfly Valve with pneumatic controller and electric actuator (no protótipo, objeto `9000162780`) | Wizbitt | [página](https://grabcad.com/library/burkert-type-8802-dn50-butterfly-valve-with-pneumatic-controller-and-electric-actuator-1) | GrabCAD, uso não comercial | Limpa; falta tirar o logotipo e separar o disco |
| Transmissores | Endress Hauser Deltabar S (no protótipo, objeto `Surface 844`) | Andrii K | [página](https://grabcad.com/library/endress-hauser-deltabar-s-1) | GrabCAD, uso não comercial | Limpo, com materiais novos em teste |
| Painel elétrico com IHM | Industrial Electrical Panel / Painel Eletrico Industrial | Nicolas Mafra | [página](https://grabcad.com/library/industrial-electrical-panel-painel-eletrico-industrial-1) | GrabCAD, uso não comercial | Montado, com a porta aberta e tela própria; reduzido de 3,6 milhões para 85 mil triângulos |
| Queimador Q-101 | Riello RS 28/38/50 gas burner | Leo Ho | [página](https://grabcad.com/library/riello-rs-28-38-50-gas-burner-1) | GrabCAD, uso não comercial | Montado, em outra cor |
| Válvula de alívio PSV-101 | PRESSURE RELIEF VALVE | Steve Montero | [página](https://grabcad.com/library/pressure-relief-valve-7) | GrabCAD, uso não comercial | Montado, com tubo de descarga. Acrescentar a alavanca de teste |
| Visor de nível LG-101 | Glass Gauge Level Configurations | Daniel Roberts | [página](https://grabcad.com/library/glass-gauge-level-configurations-1) | GrabCAD, uso não comercial | Montado, com vidro de 0,30 a 0,90 m e a coluna de água |
| Pressostato PSH-101 | Pressostato Danfoss KP36 | Alessio Alberghini | [página](https://grabcad.com/library/pressostato-danfoss-kp36-1) | GrabCAD, uso não comercial | Montado |
| Chaves de nível LSLL-101 e LSHH-101 | KOBOLD Bypass Level Switch, Model NBE-2 | Ali AL ALI | [página](https://grabcad.com/library/kobold-bypass-level-switch-model-nbe-2-1) | GrabCAD, uso não comercial | Montado |
| Manômetro PI-101 | Industrial Pressure Gauge 100 mm (4 Inch), 0–30 Bar | Oktian Abdulhafizh Hadi | [página](https://grabcad.com/library/industrial-pressure-gauge-100-mm-4-inch-0-30-bar-bottom-back-connection-variants-1) | GrabCAD, uso não comercial | Montado, com mostrador de 0 a 16 bar e ponteiro que gira |
| Válvulas de controle FV-102 e FV-103 | Control Valve | Jesus Sobalvarro | [página](https://grabcad.com/library/control-valve--1) | GrabCAD, uso não comercial | Montado. Tirar a marca em relevo do corpo e do posicionador |
| Válvulas manuais HV-101 a HV-104 | 4" GATE VALVE - #150 | Iwan Wahyudi | [página](https://grabcad.com/library/4-gate-valve-150-1) | GrabCAD, uso não comercial | Montado, com o volante separado |
| Rampa de gás (bloqueios e pressostato) | VGD20 Gas Train | Ariel | [página](https://grabcad.com/library/vgd20-gas-train) | GrabCAD, uso não comercial | Montado |

**Descartado:** [Water Heater Phase / Aşamalı Su Isıtıcı Skid Unit](https://grabcad.com/library/water-heater-phase-asamali-su-isitici-skid-unit-1), de onde sairiam as válvulas de controle e manuais. As sete peças do zip não têm geometria: o autor publicou só as imagens.

Os arquivos foram convertidos por `tools/models/convert_cad.py`, que lê STEP, IGES e a malha guardada nos arquivos do SolidWorks e do Inventor. Autor e título vêm da página de cada modelo, vista em 28/12/2026. As peças que vieram do protótipo foram reconhecidas comparando o nome do arquivo e a forma com a página.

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
