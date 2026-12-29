# Validação — Etapa 14A: Base 3D

> **Em validação.** Falta o roteiro manual, que é do autor. Integrada à `main` em 29/12/2026, com o CI verde (pull request 24 do repositório anterior; veja o [README](README.md)). Os números abaixo são de 29/12/2026, já com os modelos fiéis da 14B e o galpão moderno. Em 28/12/2026 o autor recusou a aparência da maquete: ela é toda refeita na 14B, que aproveita só a disposição, as vistas e a colisão. O 3D ainda não é a tela inicial: isso é a 14F (D103).

- Branch: `etapa-14a-base-3d`
- Evidências: `docs/validacao/etapa-14a/` e `docs/validacao/img/etapa-14a-*.png`

## Ambiente

| Item | Versão |
| --- | --- |
| Local | Windows 11 Pro 10.0.26300, NVIDIA GeForce RTX 4060 Ti, .NET SDK 10.0.405, Node 26.13.0, Blender 5.3.1 |
| Dependências do site | `@babylonjs/core`, `@babylonjs/loaders` e `@babylonjs/ktx2decoder` 9.40.0 (Apache-2.0) |
| Dependências só da ferramenta | `tools/models/package.json`; licenças no README da pasta |

## Inventário dos modelos do protótipo

De `Assets/Models`, no commit `e337358`. O arquivo da planta final (Git LFS) foi conferido pelo SHA-256.

| Modelo | Triângulos: original / com o redutor | Texturas | Sinal de origem | Decisão |
| --- | --- | --- | --- | --- |
| Caldeira com tubulão (`BoilerTank`) | 4.557.824 / 455.772 | Nenhuma | Objeto `GIB Linde.338` | Refazer; serve de referência (aquatubular tipo D, dois tubulões) |
| Válvula borboleta com atuador | 189.059 / 37.810 | Nenhuma | Objeto `9000162780`; logotipo em relevo no atuador | Refazer; referência |
| Transmissor (`FlowSensor`) | 183.319 / 36.663 | Nenhuma | Objeto `Surface 844` | Refazer; referência |
| Bomba com motor | 33.344 / 33.344 | Nenhuma | Objeto `101.012` | Refazer; referência |
| Planta final | 5.169.931 / 621.725 | Nenhuma imagem: materiais procedurais, que não vão para o navegador | As peças acima, com tubos, suportes e textos; enviada por Pedro-Henrique-Macedo em 27/10/2026 | Referência de disposição; a tubulação é refeita |

Os nomes dos objetos e os materiais com nome de cor (`0.792157_0.819608_…`) são típicos de CAD de fabricante importado. A 14A não publicou nenhum deles. Em 28/12/2026 o autor informou que vieram do GrabCAD, cuja [ajuda](https://help.grabcad.com/article/246-how-can-models-be-used-and-shared) aceita uso público não comercial com crédito ao autor e link do modelo; os termos completos não puderam ser lidos (o site recusou o acesso automático). A decisão da tabela mudou: a 14B usa os quatro, limpos e com materiais novos, assim que houver o endereço de cada um. Outros problemas: cada peça é um objeto só (o disco da válvula não gira separado), sem interior e em escalas diferentes.

**O que falta, comparado com a lista da 14B:** fornalha com queimador e chaminé, FV-102, FV-103, HV-101 a HV-104, PSV-101, LSLL-101, LSHH-101, PSH-101, PI-101, LG-101, painel com IHM, plataforma e escada, toda a tubulação com flanges, e o galpão.

## O que foi feito

| Parte | O quê |
| --- | --- |
| Modelo | `tools/models`: maquete por script, exportação e compressão (Meshopt e KTX2) |
| Servidor | `GET /api/scenarios` diz o endereço do modelo, com o hash do conteúdo; o modelo e `/assets` ficam no cache para sempre |
| Cena | `web/src/scene`: Babylon.js com PBR, sombra e reflexos; andar com colisão, girar em volta, “Ir para” |
| Tela | Botão 2D/3D (Alt+2, Alt+3), tela cheia (botão ou F), avisos de carregamento, falha e falta de WebGL |

## Critérios

| # | Critério | Como foi verificado | Resultado |
| --- | --- | --- | --- |
| 1 | Mesmo `model.glb` duas vezes; nomes, tamanho e triângulos conferidos | `npm run export -- caldeira --out` duas vezes; `model.test.ts` | Passa: SHA-256 `dca09e09401897e8…` nas duas e no repositório; 40,58 MB e 846.702 triângulos |
| 2 | Inventário, com a autoria confirmada | Tabela acima | Passa: os endereços vieram do autor, e a autoria está em `docs/modelos-3d.md` |
| 3 | Até 10 s a 50 Mbit/s, e até 3 s com o cache | `scene.spec.ts`, com a rede limitada pelo Chromium (50 Mbit/s, 60 ms) e a placa de vídeo (`E2E_GPU=1`); `carregamento.json` | Passa: 9,3 s e 1,5 s, com 45,9 MB na primeira vez |
| 4 | Sem 3D, nada do Babylon; com 3D, nenhum outro domínio | `scene.spec.ts`: lista todos os pedidos da página | Passa |
| 5 | Não atravessar nem cair | `walker.test.ts`: no modelo de verdade, correndo em 16 direções a partir de cada vista do térreo e da plataforma, subindo a escada e caindo, com a posição conferida a cada quadro | Automático passa, com a sala de controle. O autor andou pela cena em 28/12/2026, e os defeitos que achou viraram teste (`etapa-14b.md`); **falta preencher o roteiro manual** |
| 6 | Pareamento e alarme em tela cheia | `scene.spec.ts`: com o mouse preso na cena, chega um mestre, a pessoa aceita, e PSH-101 dispara | Passa |
| 7 | Sem WebGL, 2D com aviso; 20 trocas sem acumular memória | `scene.spec.ts`; `memoria.json` | Passa: de 22,4 para 25,5 MB depois da coleta (limite: 15 MB a mais), e nenhum contexto WebGL aberto |

Quadros por segundo no PC de desenvolvimento, em 1920 × 1080: 60. A medida que vale é a do notebook de referência (14F), ainda a definir.

## Defeitos achados pelos testes

- **Atravessava paredes:** o Babylon só relê a posição do corpo uma vez por quadro, e há vários passos por quadro. Agora ela é atualizada a cada passo (`walker.ts`).
- **Caía da plataforma:** dava para pisar no teto da fornalha e sair pelo outro lado. A maquete ganhou o guarda-corpo que faltava.
- **Cena esperando para sempre:** o servidor respondia 404 ao panorama `.hdr`. O tipo foi registrado, e, se a luz ambiente falhar, a cena abre sem ela.
- **Babylon na página inicial:** ao juntar os módulos, uma função comum do Vite foi parar no pacote dele. Ela ficou num arquivo à parte, e o critério 4 confere.

- **Qualidade automática presa na alta** (29/12/2026): com menos de 2 quadros por segundo, os quadros longos eram ignorados, e a cena nunca descia de qualidade. Agora três seguidos, ou menos de 15 quadros por segundo, levam direto à baixa.
- **Cena que não abria sem os panoramas** (29/12/2026, achado no CI): se a imagem dos reflexos não chegava, a cena ficava em “carregando”. Agora ela abre com um reflexo cinza por igual.
- **Página presa num computador lento** (29/12/2026, achado no CI): a cena redesenhava sem parar, e os botões não respondiam. Agora, com a pessoa parada e nada mudando à vista, ela não é desenhada; sem placa de vídeo, a suíte da cena caiu de 5,9 para 3,3 minutos.

## Testes

Em 29/12/2026, com a placa de vídeo: `npm test`, 34 arquivos e 293 testes; `npm run lint`; os 7 testes de `scene.spec.ts`; e `dotnet test` do servidor, 63 testes. Todos passam. No CI, sem placa de vídeo, os testes que conferem andar, botões e avisos usam só o prédio do modelo, sem os reflexos (`web/e2e/lightModel.ts`), porque a planta inteira desenhada pela CPU prendia a página nos servidores mais lentos; o do carregamento usa o modelo inteiro.

Em 28/12/2026, com a maquete:

```text
npm test                         32 arquivos, 275 testes: passam
npm run lint                     passa
npm run ui                       cena 3D nos dois temas, sem violação grave do axe; as outras telas também
e2e: scene, plant                7 e 6: passam
e2e: communication               6: passam (o critério 2, que mede tempo, falhou com 237 ms rodando ao lado da cena
                                 desenhada pela CPU; sozinho, máximo de 96 ms; no CI, a cena roda por último)
dotnet test (Server, Contracts, Sessions)   63, 7 e 131: passam
```

As outras suítes .NET e os outros testes de ponta a ponta ficam para o CI, para poupar a CPU do PC. As capturas de referência das telas mudam, porque o painel ganhou o botão 2D/3D: são refeitas no CI (`[atualizar capturas]`).

## Roteiro manual

1. Abrir uma planta, clicar em **3D** e clicar na cena. Olhar em volta com o mouse; Esc solta.
2. Andar com W, A, S, D e correr com Shift contra: a caldeira, a bomba, o painel, as linhas de gás e de vapor e as quatro paredes. Nada deve ser atravessado.
3. Subir a escada, dar a volta na plataforma encostado no guarda-corpo, correr contra ele e descer.
4. Em **Ir para**, passar por todos os lugares: cada um deve mostrar o equipamento.
5. Trocar para **Girar em volta**, arrastar e aproximar com a roda.
6. Entrar em tela cheia pelo botão e pela tecla F, e sair com Esc.

| Data | Quem | Resultado |
| --- | --- | --- |
| | | |
