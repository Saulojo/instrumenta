# Modelos e texturas de terceiros na planta em 3D

Tudo o que não foi feito pelo projeto, com autor, endereço e licença. A lista vai para os créditos do site (Etapa 14B). O CAD original fica fora do repositório, em `tools/models/sources/` (ignorada pelo Git).

O GrabCAD aceita [uso público não comercial com crédito ao autor e link do modelo](https://help.grabcad.com/article/246-how-can-models-be-used-and-shared). Uso comercial exige a permissão do autor: se o Instrumenta um dia for vendido, estes modelos precisam dela ou são trocados.

| Peça | Modelo | Autor | Endereço | Licença | Situação |
| --- | --- | --- | --- | --- | --- |
| Caldeira com tubulão | Arquivo do protótipo (objeto `GIB Linde.338`) | a informar | a informar | GrabCAD, uso não comercial | Refazer os tubos, manter a forma |
| Bomba P-101 | Arquivo do protótipo (objeto `101.012`) | a informar | a informar | GrabCAD, uso não comercial | Limpa, com materiais novos em teste |
| Válvula borboleta FV-101 | Arquivo do protótipo (objeto `9000162780`) | a informar | a informar | GrabCAD, uso não comercial | Limpa; falta tirar o logotipo e separar o disco |
| Transmissores | Arquivo do protótipo (objeto `Surface 844`) | a informar | a informar | GrabCAD, uso não comercial | Limpo, com materiais novos em teste |
| Painel elétrico com IHM | Porta aberta, com o interior montado (terceira opção que o autor mostrou em 28/12/2026) | a informar | a informar | GrabCAD, uso não comercial | Escolhido; o autor vai baixar |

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
