# Validação — Etapa 14B: Modelos fiéis

> **Em validação.** A planta aprovada em render está na cena do site. Faltam as fichas dos equipamentos (normas e dimensões), a aprovação do autor na cena e a medição no PC do laboratório, cuja placa ainda não foi informada. O 3D ainda não é a tela inicial: isso é a 14F (D103).

- Branch: `etapa-14a-base-3d`
- Capturas: `docs/validacao/img/etapa-14b-*.jpg`

## Ambiente

Windows 11 Pro 10.0.26300, NVIDIA GeForce RTX 4060 Ti, Node 26.13.0, Blender 5.3.1, `@babylonjs/core` 9.40.0.

## Do render ao site

| Assunto | Como ficou |
| --- | --- |
| Malha | 847 mil triângulos em 276 grupos de desenho (731 mil até 28/12/2026); o render tem 1,12 milhão, com o miolo da caldeira, que volta na vista em corte (14E) |
| Luz e sombra | Calculadas no Blender e gravadas: textura de 3520 × 3520 nas superfícies grandes e luz por vértice nas peças. Nada é calculado no navegador |
| Tom da imagem | Tabela tirada do próprio Blender (AgX), em vez de uma fórmula parecida |
| Reflexos | Dois panoramas da planta: um do galpão, corrigido pela caixa do prédio, e um do alto da plataforma |
| Arquivo | 40,6 MB; depois da primeira vez, fica guardado no navegador (Cache Storage, porque o cache comum recusa arquivos desse tamanho) |

A primeira versão no site, com 309 mil triângulos, foi recusada pelo autor ("está parecendo massinha ainda"). A comparação com o render, na mesma câmera, mostrou as causas: peças reduzidas demais, tom de cor aproximado, reflexo borrado e faces com a luz gravada no lado errado.

**Render do Blender (esquerda) e site na qualidade alta (direita), na mesma câmera:**

![Vista geral, gás, tubulão e visor](img/etapa-14b-render-e-site-1.jpg)
![Transmissor, painel, bomba e vapor](img/etapa-14b-render-e-site-2.jpg)

O que ainda difere: os metais polidos refletem um panorama fixo, então o desenho do reflexo não coincide ponto a ponto com o do render. As peças do render que não existem no site são a orelha de içamento e o bocal do CAD, que fazem parte do miolo da caldeira. As do site que não existem no render foram acrescentadas depois: alavanca de teste da PSV-101 e eletrodutos dos instrumentos.

## Inspeção de perto

O autor andou pela cena em 28/12/2026 e apontou 13 defeitos. Todos foram corrigidos, e 32 pontos da planta foram fotografados de perto na cena do site:

| Defeito | Correção |
| --- | --- |
| Peças com aparência de sucata (FV-101, rampa de gás, quadro, posicionador) | A redução do CAD deformava o sombreamento. As normais agora vêm da peça original (`tools/models/cad_mesh.py`), e os metais têm menos manchas |
| Extintores flutuando, um sem placa | Suporte na parede, rótulo, manômetro, placa e quadrado de 1 m demarcado no piso |
| Eletroduto que não chegava ao transmissor | Prensa-cabo, flexível e eletroduto até a eletrocalha em FT-101, FT-102, LT-101, PT-101, FV-101 a FV-103, solenoides, chaves de nível e pressostato. A segunda entrada do transmissor fica com bujão |
| Válvulas de esfera douradas | Latão envelhecido, com alavanca amarela |
| Junta com fresta | Junta de face inteira, e isolamento com ponta cônica |
| Visor de chama com cor lisa | Imagem de chama; o movimento, conforme o queimador, é da 14E |
| Manômetros do posicionador sem desenho | Mostradores de 0 a 7 bar |
| Tubulão atravessando o corpo da caldeira sem acabamento | Rufos parafusados ao longo do tubulão e colarinho nas pontas |
| PI-101 ilegível de longe | Mostrador de 250 mm com números maiores, e zoom (tecla Z ou botão direito) |
| Chaminé cruzando a estrutura do telhado | Passa entre duas terças, com travessas, chapa e colarinho; o mesmo na descarga da PSV-101 |
| Quadro sem fiação | Fios de comando dos bornes e módulos até as calhas, chicote da porta e corpo da IHM por dentro |

![Peças apontadas, com o zoom da cena](img/etapa-14b-perto-1.jpg)
![Outros pontos, de perto](img/etapa-14b-perto-2.jpg)

Na volta seguinte, o autor apontou mais três pontos:

| Defeito | Correção |
| --- | --- |
| Listras na FV-102 e no queimador | Vinham de uma textura fina já retirada do código: o navegador do autor usava a página antiga. O servidor agora manda conferir a página inicial a cada visita (`no-cache`), com teste em `scene.spec.ts` |
| Pintura do queimador e da FV-102 com bolhas de chapa velha | Pintura lisa; o queimador ganhou plaqueta de dados e aviso de superfície quente |
| Medidor de nível difícil de achar | A água do LG-101 estava 1,6 cm fora da fenda. Foi centrada, com iluminador atrás e régua de 0,30 a 0,90 m ao lado |

![FV-102, queimador e visor de nível](img/etapa-14b-perto-3.jpg)

## Galpão moderno e quadro elétrico

Em 29/12/2026 o autor pediu um galpão mais bonito e próximo de fotos reais que enviou, e os componentes do quadro refeitos. Aprovou os dois nos renders ("O galpão moderno está muito bom e o quadro elétrico também") e escolheu o moderno para o site. O clássico fica guardado (`tools/models/README.md`).

| Assunto | Como ficou |
| --- | --- |
| Galpão | 20 × 14 m: piso epóxi, passarela azul, painéis isolantes, treliças, 12 luminárias de LED, bases com cantoneiras, duto de ventilação e placas |
| Sala de controle | Entra-se pela porta aberta; telão e monitores com imagem fixa até a 14C |
| Quadro | Componentes com as cores e etiquetas de cada parte, calhas, bornes numerados, relés de interface, remota de E/S e fios |
| Luzes que piscam | RUN a 1 Hz, LINK e DADOS com o ritmo da rede (`lamps.ts`); com "reduzir movimento", ficam acesas |
| Leitura sem zoom | Campo de visão de 49° na vertical (eram 60°) e pelo menos 1,4 ponto desenhado por ponto da tela na qualidade alta |

![Cena do site com o galpão moderno](img/etapa-14b-galpao-moderno.jpg)

## Critérios

| Critério | Como foi verificado | Resultado |
| --- | --- | --- |
| Toda tag tem objeto na cena, e as peças móveis existem | `model.test.ts` | Passa: 20 tags; volantes, hastes, ponteiro, água do visor e tela do painel separados |
| Modelos de terceiros em `docs/modelos-3d.md` | Conferência das páginas em 28/12/2026 | Passa: 14 modelos com autor e endereço. Os créditos ficam só no GitHub, por decisão do autor |
| Instrumento que indica tem escala legível e parte móvel separada | Capturas | Em parte: PI-101 e LG-101 prontos; os mostradores dos transmissores estão apagados até a 14C |
| Quatro opções de qualidade, sem recarregar, e a escolha guardada | `quality.test.ts` e uso na tela | Passa |
| Ficha de cada equipamento com fonte e dimensões | — | **Não feito** |
| Cena dentro do orçamento e 60 fps no computador de referência | `scene.spec.ts` com `E2E_GPU=1`; custo por quadro medido à parte | Orçamento: passa (40,6 de 42 MB, 847 de 850 mil triângulos). 60 fps: só na RTX 4060 Ti; **falta medir no laboratório** |
| Capturas aprovadas pelo autor | Renders aprovados em 28/12/2026 | Renders do galpão moderno e do quadro aprovados em 29/12/2026. **Falta** a aprovação da cena no site |

## Medidas

| Medida | Resultado |
| --- | --- |
| Primeira abertura a 50 Mbit/s e 60 ms | 9,2 a 9,5 s, com cerca de 46 MB transferidos (limite: 10 s) |
| Abertura seguinte | 1,5 a 2,2 s (antes do Cache Storage, 8,2 s) |
| Quadro em 1920 × 1080, alta / média / baixa (28/12/2026, antes do galpão moderno) | 1,19 / 0,76 / 0,69 ms na RTX 4060 Ti |

O custo por quadro não se converte direto para uma placa da série GT 700, que é dezenas de vezes mais lenta: só a medição no laboratório decide se a baixa basta.

## Andar pela planta

Defeitos relatados pelo autor em 28/12/2026 e corrigidos, cada um com teste em `walker.test.ts` ou `scene.spec.ts`:

- **Corrimão atravessável:** as faces de colisão dos dois corrimãos estavam viradas para dentro. O teste corre e pula contra eles por dentro e por fora, em toda a escada.
- **Preso debaixo da escada:** o vão mais baixo que uma pessoa agora é fechado até o chão.
- **Roda e espaço rolavam a página:** agora ficam na cena. O espaço pula uns 40 cm; os guarda-corpos param a pessoa mesmo pulando.
- **Botões e tela cheia:** a cena vai de borda a borda, com os botões por cima, e a tecla M solta e prende o mouse sem sair da tela cheia.
