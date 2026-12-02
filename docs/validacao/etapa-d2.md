# Validação — Etapa D2: Sistema de design aplicado

- Branch: `etapa-d2-design`
- Pull request: (a abrir, com a confirmação do autor)
- Data: 29/11/2026

## Ambiente

| Item | Versão |
| --- | --- |
| Sistema (local) | Windows 11 Pro 10.0.26300 |
| .NET SDK | 10.0.404 (fixado em `global.json`) |
| Node / npm | 26.13.0 / 11.20.0 |
| Navegador dos testes | Chromium do Playwright 1.65.1 |
| CI | GitHub Actions; job novo "Telas" no contêiner `mcr.microsoft.com/playwright:v1.65.1-noble` |

Dependências novas no web, todas sem GPL nem licença comercial:

| Pacote | Versão | Licença | Uso |
| --- | --- | --- | --- |
| `@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-mono` | 5.3.0 | OFL-1.1 | Fontes da identidade visual (D48), servidas pelo próprio site |
| `lucide-react` | 1.84.0 | ISC | Ícones (D48) |
| `marked` | 18.4.0 | MIT | Lê os guias em Markdown na documentação do site (parte I), só na página `/docs`, baixada sob demanda |
| `@axe-core/playwright` (traz `axe-core`) | 4.14.1 | MPL-2.0 | Só desenvolvimento: teste de acessibilidade (decisão nova, abaixo) |

## O que foi feito, por parte

| Parte | Onde | O quê |
| --- | --- | --- |
| A | `tools/design/tokens.mjs`, `docs/design/tokens.json` (versão D2-1), `web/src/design/tokens.css` e `tokens.ts` (gerados) | Tokens finais em variáveis CSS, temas claro e escuro (`data-theme` e `prefers-color-scheme`); o CI confere que os gerados estão em dia. Fontes IBM Plex, ícones Lucide, troca de tema guardada no navegador. Lint mais rígido: Stylelint recusa valor fora de token em cor, fonte, espaçamento, raio, borda e traço; ESLint recusa cor literal em `style` e em atributos SVG. |
| B | `web/src/design/components`, `web/catalog` | Componentes: botão, campos (texto, seleção, caixa, interruptor, escolha em cartões, botões segmentados), painel, marcas de estado, avisos, tabela, diálogo e confirmação (`<dialog>` nativo), menu e menu em botão, popover, aviso temporário, barra de abas. Catálogo numa página própria (`npm run catalog`), fora do build do site, com cada seção nos dois temas lado a lado. |
| C | `web/src/design/process`; servidor (D50) | Indicadores de processo: prioridade de alarme (forma, número e cor), faixa de alarmes, barra de faixa, valor e etiqueta de medição (FORÇADO e FALHA escritos), símbolos (bomba, válvula, balão, tubulão), tendência e faceplate. No servidor, a prioridade de alarme passa a vir do cenário (protocolo versão 3). |
| D | `web/src/ui/shell`, `home`, `scenarios`; servidor | Barra global (T02), página inicial (T01), cenários (T03) com resumo do mapa Modbus, criar planta (T04) com formato e Unit ID, rodapé com a versão. |
| E | `web/src/ui/plant` | Planta sem barra global (D49): barra de abas (⌂, menu da planta T24, Processo fixa, + com o menu de nova aba T23), barra de estado, Processo (T06) com sinóptico refeito, detalhe do instrumento (T07), pareamento (T05b), estados E01–E06. |
| F | `web/src/ui/plant`, `IoMapPrintPage.tsx`; servidor | Conexão (T05), Configurações (T08), Monitor (T09), Log (T10), Mapa de I/O (T11). Histórico da sessão no servidor (D47, protocolo versão 4) e aba Gráficos (T25). `hmi.css` removido. |
| G | `web/src/design/babylon.ts`, `web/ui-tests`, `.github/workflows/ci.yml` | Estilos do Babylon GUI a partir dos tokens; telas com dados fixos para o axe e as capturas; job "Telas" no CI. Correções achadas pelo axe e pela revisão (abaixo). |
| H | `docs/design/tokens.json` (D2-2), `web/src/design/motion.css`, `base.css`, `site.css`, `plant.css` | Movimento e acabamento, pedido na revisão: tokens de movimento (durações de 120, 180 e 260 ms e curvas) e a sombra de destaque; hover e clique nos controles, entradas de menus, diálogos, avisos e do detalhe do instrumento, esmaecer ao trocar de aba. Valores de processo, alarmes e tendências não animam (ISA-101); com "reduzir movimento", nada se mexe (WCAG 2.3.3). O lint exige os tokens nas durações e curvas. |
| I | `web/src/ui/docs`, `docs/guias` | Documentação no site (T26), pedida na revisão no lugar do link para o GitHub: `/docs`, pública e sem login, com navegação, busca, sumário, figuras com zoom, avisos e código com Copiar. Os guias continuam em `docs/guias/*.md`; o guia geral foi reescrito para usar as telas, com imagens geradas pelos testes. |

### Decisões novas (registradas no descritivo em 02/12/2026)

Propostas de texto, numeradas a partir da última do descritivo (D51):

- **D52 (Etapa D2):** catálogo de componentes numa página própria do Vite (`catalog.html`, `npm run catalog`; build à parte com `npm run build:catalog`), fora do site. Cada seção mostra o componente nos temas claro e escuro lado a lado; um teste confere que todo componente exportado aparece no catálogo.
  - *Motivo:* nenhuma dependência nova; os mesmos componentes, tokens e textos do site; serve também às capturas comparadas.
  - *Descartado:* Storybook (cerca de 100 pacotes a mais, e outra configuração de build para manter).
- **D53 (Etapa D2):** acessibilidade e regressão visual com telas de dados fixos (`web/ui-tests`).
  - As mensagens de uma planta de verdade são gravadas uma vez (`node ui-tests/record-fixtures.mjs`) e repetidas no navegador no lugar do servidor; nada é calculado (D01).
  - Cada tela passa pelo axe (`@axe-core/playwright`, MPL-2.0, só em desenvolvimento), com as regras WCAG 2.0 a 2.2 nível A e AA; violação grave ("serious" ou "critical") reprova.
  - As capturas são comparadas só no Linux, no contêiner oficial do Playwright da versão usada (`mcr.microsoft.com/playwright:v1.65.1-noble`), que gera também as de referência. Para refazê-las: commit com "[atualizar capturas]" na mensagem, ou o disparo manual do CI na main; o artefato "capturas-de-referencia" é conferido e juntado à mão.
  - *Motivo:* as capturas só são estáveis com as mesmas fontes, o mesmo Chromium e os mesmos dados.
  - *Descartado:* capturas no Windows de quem desenvolve (renderização de fonte diferente da do CI); comparar com a planta rodando (ruído e tempo mudam a tela).
- **D54 (Etapa D2):** prioridade de alarme obrigatória em cada alarme de `hmi.alarms` (D50): `priority` de 1 (mais alta) a 3. Na caldeira: LSLL-101, LSHH-101 e PSH-101 com 2; PSV-101 aberta com 3; o watchdog sempre com 1. O WebSocket passou à versão 3 (`priority` em cada alarme ativo). O `schemaVersion` do cenário não mudou; um arquivo sem prioridade é recusado com mensagem que diz o que falta.
- **D55 (Etapa D2):** criar planta já com o formato analógico e o Unit ID escolhidos (T04). `POST /api/plants` aceita `format` e `unitId` opcionais; valor inválido devolve `invalid-settings` e nenhuma planta é criada. `GET /api/scenarios` informa quantos pontos o cenário tem em cada área do Modbus (cartão do T03).
- **D56 (Etapa D2):** histórico da sessão (D47) com os últimos 2 minutos a 20 Hz e o resto a 1 Hz, até 12 h por planta (cerca de 3,5 MB na caldeira; as mais antigas saem). O servidor grava com ou sem alguém olhando; o reinício zera. O WebSocket passou à versão 4: logo depois do `welcome` vem `history`. A IHM aplica a mesma redução ao que recebe; os gráficos desenham no máximo 800 pontos por linha, só para desenhar.
  - *Descartado:* histórico sem limite (uma planta com mestre conectado por dias passaria de dezenas de MB).
- **D57 (Etapa D2):** valor forçado mostrado como o mestre o lê em toda a IHM (sinóptico, detalhe do instrumento, painel de forçados e monitor), com a marca FORÇADO; o detalhe mostra a medição da planta como dado à parte. A faixa de tendências e os gráficos continuam com a medição da planta.

- **D58 (Etapa D2):** documentação no próprio site (T26), pública e sem login, em `/docs`, no lugar do link para os guias no GitHub (pedido do autor na revisão de 01/12/2026).
  - Os guias continuam em `docs/guias/*.md`, a fonte única (o GitHub mostra os mesmos arquivos). Entram no build e são lidos pelo `marked` (MIT) só para virar componentes do sistema de design; nenhum HTML do texto vai para a página. Links para outro guia ficam no site; para arquivos do repositório, vão ao GitHub. A página é baixada só quando alguém a abre.
  - Imagens em `docs/guias/img`: as telas do IndustrialSim saem dos testes de telas (`DOCS_IMAGES=1`), sempre atualizáveis; as dos mestres (CODESYS, TIA Portal, OpenPLC) são feitas pelo autor (lista em `docs/guias/img/README.md`).
  - Dentro da planta, a documentação abre numa aba nova do navegador, para não sair da planta.
  - Conteúdo de uso, organizado pelo modelo Diátaxis (https://diataxis.fr/; adotado pela Canonical/Ubuntu): **Começar** (tutorial "Primeiros passos" e a explicação "Como o simulador funciona"), **Conectar o mestre** (guias de tarefa), **Usar a planta** (uma página por ferramenta) e **Referência** (cenário, mapa Modbus e escala, solução de problemas). Estilo pelo guia do Google (https://developers.google.com/style): títulos com só a primeira letra maiúscula e sem números, passos numerados, falando com "você". Cada página tem um nome só, igual no título, na navegação, nos cartões e nos links (um teste confere); nada de etapas do projeto nem links para validações (outro teste confere). Pedido do autor na revisão de 01/12/2026.
  - Os guias estão em português; com as traduções (Etapa 13), cada idioma ganha a sua pasta.
  - *Descartado:* manter os guias só no GitHub (sem imagens no fluxo, sai do site); escrever os guias como páginas React (o texto deixaria de ser legível no repositório).
- **D59 (Etapa D2):** movimento só nos controles e painéis, com os tokens `motion.*` (`tokens.json` D2-2): hover e clique, entrada de menus, diálogos, avisos e do detalhe do instrumento, esmaecer ao trocar de aba; de 120 a 260 ms. Nunca nos valores de processo, nas barras de faixa, nos alarmes e nas tendências, e nada pisca nem repete (ISA-101). Com "reduzir movimento" no sistema, nada se mexe (WCAG 2.3.3). O lint recusa duração ou curva fora dos tokens.

Também a registrar: `docs/design/identidade-visual.md` passa a citar as versões fixadas (Lucide 1.84.0, IBM Plex 5.3.0) e o arquivo dos estilos do Babylon GUI.

## Critérios

| # | Critério | Como foi verificado | Resultado |
| --- | --- | --- | --- |
| 1 | Nenhuma cor, fonte ou espaçamento fora dos tokens (verificado no lint) | `npm run lint`: confere os tokens gerados, ESLint (cor literal em `style` e em SVG) e Stylelint (`stylelint-declaration-strict-value` em cor, fundo, borda, fonte, tamanho de fonte, peso, altura de linha, margem, espaçamento, raio, larguras de borda e de traço, sombra). `tests/lint-rules.test.ts` prova que as regras reprovam casos errados; `tests/design-tokens.test.ts` confere que toda `var(--x)` existe. Os estilos do Babylon GUI saem dos tokens (`babylon.test.ts`: toda cor é do tema). Contraste: `node tools/design/contraste.mjs` | ✅ Lint limpo. `hmi.css` (a folha antiga das Etapas 7 e 8) foi removido; tudo vem dos componentes e de `plant.css`/`site.css`, só com tokens. Contraste: 98 de 98 pares passam o AA da WCAG 2.2 |
| 2 | O catálogo mostra todos os componentes nos dois temas | `catalog/Catalog.test.tsx`: toda função exportada de `design/components` e `design/process` aparece no catálogo, e cada seção tem as duas colunas (claro e escuro). `ui-tests/catalog.spec.ts`: o catálogo abre, tem as 14 seções e passa no axe | ✅ 34 componentes em 14 seções, cada uma nos dois temas. Captura: [etapa-d2/telas/catalogo.png](etapa-d2/telas/catalogo.png) |
| 3 | Menu, seleção de cenários e telas das Etapas 7 e 8 conferem com o protótipo (revisão lado a lado registrada) | Revisão abaixo, tela por tela, contra as pranchas do protótipo da D1 (código em `docs/design/fontes/prototipo`), com as capturas das telas implementadas; o autor comparou as telas com o protótipo e com a planta rodando | ✅ **Confirmada pelo autor em 01/12/2026** ("confere"). Na revisão, ele pediu: o espaço no menu de nova aba (corrigido), movimento e acabamento (parte H), a documentação no próprio site (parte I) e, depois, um desenho melhor para ela (feito: navegação em painel com ícones, destaque "Comece por aqui", cartões com situação e tempo de leitura, cabeçalho do guia, avisos com ícone). Diferenças que ficam e o motivo de cada uma: tabela abaixo |
| 4 | Teste automático de acessibilidade (ex.: axe) sem violações graves | `npm run ui` (`ui-tests/screens.spec.ts` e `catalog.spec.ts`): 20 telas e estados, 6 deles também no tema escuro (26 testes), o catálogo e 2 testes de movimento | ✅ 29 testes, **nenhuma violação de nenhum nível** (nem as menores, que são só anexadas). Na primeira rodada o axe achou 4 problemas, corrigidos (ver Observações) |
| 5 | Testes de captura de tela estáveis no CI | Job "Telas" (`.github/workflows/ci.yml`), no contêiner `mcr.microsoft.com/playwright:v1.65.1-noble`: as 26 telas e estados e as 14 seções do catálogo comparadas com as capturas de referência (`maxDiffPixelRatio` 0,2 %), mais o axe e os 2 testes de movimento. As referências são geradas pelo próprio job (commit com "[atualizar capturas]"), conferidas e juntadas à branch (`web/ui-tests/__screenshots__`, 40 imagens) | ✅ Primeira rodada (antes das partes H e I): referências da execução [46309150744](https://github.com/Saulojo/industrialsim-web/actions/runs/46309150744), duas comparações seguidas sem diferença (execução [46309581599](https://github.com/Saulojo/industrialsim-web/actions/runs/46309581599), duas tentativas). Depois das partes H e I: referências refeitas na execução [46660748148](https://github.com/Saulojo/industrialsim-web/actions/runs/46660748148); de novo duas comparações seguidas sem diferença, na execução [46661785647](https://github.com/Saulojo/industrialsim-web/actions/runs/46661785647) (29 passed em 32,7 s e 29 passed em 26,5 s). Depois do novo desenho da documentação: referências refeitas na execução [46668216551](https://github.com/Saulojo/industrialsim-web/actions/runs/46668216551) (só as três telas da documentação mudaram) e duas comparações seguidas sem diferença na execução [46669187059](https://github.com/Saulojo/industrialsim-web/actions/runs/46669187059) (29 passed em 29,2 s e 29 passed em 27,1 s). Depois da documentação reescrita para quem usa o simulador: referências refeitas na execução [46672995473](https://github.com/Saulojo/industrialsim-web/actions/runs/46672995473) (telas da documentação e o rodapé de T01, T03 e T04) e duas comparações seguidas sem diferença na execução [46674068141](https://github.com/Saulojo/industrialsim-web/actions/runs/46674068141) (29 passed em 26,5 s e 29 passed em 27,4 s). Nessa execução, o job de ponta a ponta caiu duas vezes antes de rodar testes, por time-out do `apt` ao instalar o Chromium (rede do runner), e passou na quarta tentativa; os outros jobs do CI também passaram |
| 6 | Todos os testes de ponta a ponta das Etapas 7 e 8 continuam passando | `npm run e2e` com o servidor de verdade | ✅ 13 de 13 (6 da Etapa 7, 6 da Etapa 8 e 1 novo do D47). Mudou só a navegação até cada ferramenta (o + e o menu Exportar), a escolha do formato (cartões em vez de lista) e o forçar (menu da linha); o que cada teste confere não mudou |

Medidas dos testes de ponta a ponta, em JSON: [etapa-d2/e2e/](etapa-d2/e2e/). Alguns números:

- Formato `float32` lido pelo mestre logo depois de "Aplicar"; Unit ID antigo recusado com a exceção 11.
- Escrita do mestre no monitor: [criterio-2-escrita-no-monitor.json](etapa-d2/e2e/criterio-2-escrita-no-monitor.json).
- Banda do WebSocket sem o monitor: **35,0 kbit/s** em 60 s (limite: 100).
- D47: uma segunda aba aberta com a planta rodando há 4,05 s recebeu **86 pontos** de histórico e mostrou o primeiro em t = 0,050 s, pronta em 128 ms.

## Revisão lado a lado com o protótipo

Pranchas do protótipo: https://claude.ai/artifact/BATxECGZStkjMLSwVSitZk (link público). Capturas da implementação, 1440 × 1000, com os dados fixos: [etapa-d2/telas/](etapa-d2/telas/).

| Tela | Prancha | Implementação | Confere? | Diferenças e motivo |
| --- | --- | --- | --- | --- |
| T01 Início | `Main` | [claro](etapa-d2/telas/t01-inicio-claro.png), [escuro](etapa-d2/telas/t01-inicio-escuro.png) | Sim, com diferenças | O esquema da caldeira é fixo, sem valores ao vivo (D01: o cliente não calcula a planta). Sem "Entrar ou criar conta", aviso de 60 min e cartão de professores até as Etapas 10 a 12 |
| T02 Menu principal | `T02-Menu` | nas capturas de T01 e T03 | Sim, com diferenças | Sem Minhas plantas, Turmas, idioma e conta até as Etapas 10 a 13 |
| T03 Cenários | `T03-Cenarios` | [claro](etapa-d2/telas/t03-cenarios-claro.png) | Sim | Sem "Ver o mapa de I/O" no cartão (o mapa só existe depois de abrir a planta) |
| T04 Criar planta | `T04-CriarPlanta` | [claro](etapa-d2/telas/t04-criar-planta-claro.png) | Sim | Aviso de visitante (60 min) só com as contas |
| T05 Conexão | `T05-Conexao` | [claro](etapa-d2/telas/t05-conexao-claro.png) | Sim, com diferenças | Mestres autorizados sem a coluna "Desde" (o servidor não guarda quando o IP foi autorizado); conexões com origem, hora e situação, e os contadores de requisições num painel próprio (o servidor não os separa por conexão) |
| T05b Pareamento | `T05b-Pareamento` | [claro](etapa-d2/telas/t05b-pareamento-claro.png) | Sim | Diálogo nativo (`<dialog>`) em vez de `alertdialog`; fechado sem resposta, o pedido fica na barra de estado com "Responder" (E02) |
| T06 Processo, E01 | `E01-SemMestre`, `T06-IHM` | [claro](etapa-d2/telas/t06-e01-sem-mestre-claro.png), [escuro](etapa-d2/telas/t06-e01-sem-mestre-escuro.png) | Sim, com diferenças | Sem o seletor 2D/3D (a cena 3D é da Etapa 14). PSH-101 e PSV-101 em etiquetas separadas. A faixa de tendências é um painel fixo, e não recolhível (o botão dentro do `summary` reprovava no axe) |
| T06 alarmes e forçado (E03, E04) | `EA-Alarme`, `T06-Escuro` | [claro](etapa-d2/telas/t06-e03-e04-alarmes-e-forcado-claro.png), [escuro](etapa-d2/telas/t06-e03-e04-alarmes-e-forcado-escuro.png) | Sim | O detalhe "LT-101 está forçado" do LSHH-101 não aparece: a IHM não sabe qual medição dispara cada chave |
| T07 Detalhe do instrumento | `T07-Faceplate` | [claro](etapa-d2/telas/t07-detalhe-do-instrumento-claro.png) | Sim, com diferenças | Sem corrente em mA nem amortecimento (vêm com o HART, Etapas 17 e 18). No lugar do valor bruto, o endereço no Modbus (o bruto está no Monitor). Sem faixa normal nem limites de alarme na barra (o cenário não manda esses dados para a IHM). Com valor forçado, mostra também a medição da planta (D57) |
| T08 Configurações | `T08-Configuracoes` | [claro](etapa-d2/telas/t08-configuracoes-claro.png) | Sim | O exemplo de cada formato é o topo da faixa (20 mA), que dá número exato em todos os formatos; a barra de pendentes fica sempre visível, com "Sem alterações pendentes" quando não há |
| T09 Monitor | `T09-Monitor` | [claro](etapa-d2/telas/t09-monitor-claro.png), [escuro](etapa-d2/telas/t09-monitor-escuro.png) | Sim | Forçar abre um diálogo pelo menu da linha |
| T10 Log | `T10-Log` | [claro](etapa-d2/telas/t10-log-claro.png) | Sim | — |
| T11 Mapa de I/O | `T11-MapaIO` | [claro](etapa-d2/telas/t11-mapa-de-io-claro.png) | Sim, com diferenças | Sem o seletor de formato: o mapa sai no formato da planta. Sem o IP do servidor no cabeçalho (a API do mapa não o informa) |
| T23 Nova aba | `T23-NovaAba` | [claro](etapa-d2/telas/t23-nova-aba-claro.png) | Sim | Configurador HART e Programa Ladder ocultos até as Etapas 17 e 22. Corrigido na revisão do autor (01/12): os cartões da mesma linha têm a mesma altura, como no protótipo |
| T24 Menu da planta | `T24-MenuPlanta` | [claro](etapa-d2/telas/t24-menu-da-planta-claro.png) | Sim, com diferenças | Sem Minhas plantas, Turmas, renomear, idioma e conta até as Etapas 10 a 13. O aviso diz o que vale hoje: sem ninguém, a planta é encerrada em 30 minutos (D35) |
| T25 Gráficos | `T25-Graficos` | [claro](etapa-d2/telas/t25-graficos-claro.png), [escuro](etapa-d2/telas/t25-graficos-escuro.png) | Sim, com diferenças | Sem "+ Gráfico", zoom por arraste, marcas de eventos e escala em engenharia (linhas em % da faixa; valores em engenharia na legenda e no cursor). O cursor mostra os valores na legenda, e não num balão. A posição da FV-103 não entra (sem faixa no cenário) |
| T26 Documentação | sem prancha (criada na D2, D58) | [início](etapa-d2/telas/t26-documentacao-claro.png), [guia claro](etapa-d2/telas/t26-guia-claro.png), [guia escuro](etapa-d2/telas/t26-guia-escuro.png) | Aprovada pelo autor | Desenho novo, seguindo a identidade visual: navegação num painel com ícones e busca (atalho "/"), destaque "Comece por aqui", cartões com o resumo e o tempo de leitura, o guia num painel em largura de leitura, "Nesta página" à direita; em telas estreitas, a navegação vira lista recolhível |
| E05 Pausada | `EB-Pausada` | [claro](etapa-d2/telas/e05-pausada-claro.png) | Sim | E09 (professor observando) só com as turmas (Etapa 12) |
| E06 Avisos | `EC-Avisos` | [versão](etapa-d2/telas/e06-versao-incompativel-claro.png), [encerrada](etapa-d2/telas/e06-planta-encerrada-claro.png) | Sim | "Reconectando" verificado por teste de unidade (aparece depois de 1 s, com a hora em que os valores pararam); E08 (visitante perto do limite) só com as contas |

Estados que dependem de etapas futuras: E07 (servidor lotado) está no T04 e foi testado em `site.test.tsx`; E10 (falha de instrumento) tem o componente no catálogo e aparece na planta quando o servidor puder injetar falhas (Etapa 16).

## Comandos e saídas

```bash
node --test tools/design/            # 20 testes
node tools/design/tokens.mjs --check
node tools/design/contraste.mjs      # 98 pares conferidos, 98 passam
node tools/design/mapa-prototipo.mjs

cd server && dotnet build -warnaserror && dotnet test
```

```text
Resumo da execução de teste: Aprovado!
  total: 496
```

```bash
cd web
npm run lint && npm run typecheck && npm test
npm run build && npm run build:catalog
npm run ui                           # axe (e capturas, no Linux)
EVIDENCE_DIR=../docs/validacao/etapa-d2/e2e npm run e2e
```

```text
All matched files use Prettier code style!
 Test Files  20 passed (20)
      Tests  150 passed (150)
  24 passed (8.5s)                   # npm run ui, no Windows: só o axe
  13 passed (1.7m)                   # npm run e2e
```

Testes novos na etapa: 12 no .NET (prioridade de alarme no cenário e no WebSocket, criar planta com configurações, resumo de I/O, histórico da sessão) e 106 no web (componentes, catálogo, tokens e lint, telas do site, abas, barra de estado, Processo, ferramentas, histórico e gráficos, estilos do Babylon).

## Observações

- **O axe achou 4 problemas na primeira rodada, todos corrigidos:**
  - botão dentro do `summary` da faixa de tendências (controle dentro de controle);
  - os botões "mudar" e "log" nos textos da Conexão ficavam sem nome: `<link>` numa tradução é elemento vazio do HTML, e o `Trans` não punha o texto dentro; a marca passou a ser `<btn>`;
  - o link do Mapa de I/O no menu de nova aba tinha nome acessível diferente do texto visível;
  - links de texto com alvo menor que 24 px (WCAG 2.5.8).
- **A revisão das capturas achou uma incoerência**, também corrigida (D57): com LT-101 forçado, o sinóptico mostrava a medição da planta, e o detalhe mostrava o valor forçado com a barra e a % da medição.
- **Estilos do Babylon GUI** (`web/src/design/babylon.ts`): objetos com as propriedades dos controles do Babylon (`Rectangle`, `TextBlock`, `Button`) para o tema claro e o escuro, sem depender do Babylon. A aplicação fica para as Etapas 14 (cena 3D) e 19 (VR).
- **Protocolo.** O WebSocket foi da versão 2 para a 4 nesta etapa (3: prioridade de alarme; 4: histórico). Uma página antiga em cache recebe a tela "O site foi atualizado".
- **`npm audit`.** Continua o aviso moderado do `minimatch`, trazido pelo `typescript-eslint` antes desta etapa; não muda sem mudar a versão fixada (D21).

## Próximos passos (com a confirmação do autor)

1. ~~Capturas de referência geradas no CI e juntadas à branch.~~ Feito.
2. ~~Duas rodadas do CI sem diferença (critério 5).~~ Feito.
3. ~~Revisão lado a lado confirmada pelo autor (critério 3).~~ Feito em 01/12/2026.
4. ~~Marcar os critérios em `docs/plano.md`, atualizar "Estado atual" e registrar D52 a D59 em `docs/descritivo.md`; abrir o pull request.~~ Feito em 02/12/2026, com a confirmação do autor.
