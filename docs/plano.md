# Instrumenta — Plano de Desenvolvimento

Nov 9, 2026 · @Saulo

O plano tem 24 etapas em 4 fases, mais uma trilha de design com 2 etapas (D1 e D2). Cada etapa cabe em um chat e só termina com todos os seus critérios de validação verificados. O contexto técnico está no documento “Instrumenta — Descritivo do Projeto”.

## Como usar este plano

Cada etapa é feita em um chat do projeto e só é dada como concluída quando todos os seus critérios de validação estiverem marcados.

**Regras**

1. Siga a numeração. Exceções: a Etapa 2 pode correr junto com a 1; a Etapa 15 (caldeira realista) pode correr em paralelo a partir da Etapa 4; as Fases 2 e 3 podem trocar de ordem, se for melhor para a pesquisa; a trilha de design (D1 e D2) começa depois da Etapa 7 e termina antes da Etapa 10.
2. Comece cada chat dizendo a etapa, por exemplo: “Vamos fazer a Etapa 3”.
3. Se a etapa não couber numa resposta, o Claude a divide em partes (A, B…), cada uma compilando e com testes passando.
4. Marque os critérios aqui conforme forem verificados. Um critério impossível de verificar agora (ex.: sem CLP real) fica desmarcado, com uma nota dizendo em qual etapa será verificado.
5. Portões de decisão (◆) definem o caminho das etapas seguintes. O resultado é registrado no descritivo antes de seguir.
6. Mudanças no plano (etapa nova, critério alterado) são registradas aqui antes de serem executadas.
7. Commits e pull requests saem só no nome do autor do projeto, sem linha de coautoria nem de “gerado com” do Claude. O CI confere e recusa.

**Definição de pronto (vale para todas as etapas)**

- Todos os critérios de validação da etapa marcados.
- CI verde na branch da etapa e pull request integrado à `main`.
- Evidências em `docs/validacao/etapa-NN.md`: comandos, saídas, números medidos e capturas de tela.
- Descritivo atualizado: linha “Estado atual” e decisões novas.

**Formato de cada etapa:** objetivo, dependências, escopo, fora do escopo (quando importa), entregáveis e critérios de validação marcáveis.

## Visão geral

Cada fase termina num marco que já pode ser usado em aula: primeiro o controle por qualquer mestre Modbus, depois a plataforma aberta com contas e turmas, a imersão e, por fim, a programação de CLP no site.

```text
Fase 1 · MVP              Fase 2 · Plataforma        Fase 3 · Imersão           Fase 4 · CLP web
E0  Fundação e CI         EN  Nome Instrumenta       E14 Planta em 3D (14A–F)   E21 Runtime soft-PLC
E1  Núcleo numérico       E10 Contas e plantas       E15 Modelo realista        E22 Editor Ladder
E2  PoC HART serial ◆     E11 Compartilhamento       E16 Núcleo HART            E23 Editor FBD
E3  Motor de cenários     E12 Turmas/professor       E17 HART serial/PACTware
E4  I/O e formatos        E12B Compactar ensaios     E18 Config. HART web
E5  Tempo real            E9C Hospedagem permanente  E19 VR (WebXR)
E6  Modbus por planta     E13 Abertura pública       E20 Efeitos visuais
E7  WebSocket e IHM
E8  Config. e monitor
E9  Implantação (9A)
◆ Marco 1: MVP com        ◆ Marco 2: aberto ao       ◆ Marco 3: 3D, HART e      ◆ Marco 4: Ladder e FBD
  Modbus pela internet      público, contas e turmas   VR funcionando             no soft-PLC
Trilha de design (entre E7 e E10): D1 Protótipo → D2 Sistema de design
(◆ em E2 = portão de decisão do HART)
```

Em destaque, a Etapa 2: a prova de conceito do PACTware pela serial (com0com + Web Serial) vem cedo por ser o maior risco técnico. Ela termina num portão de decisão (◆) e pode correr junto com a Etapa 1; a Etapa 15 pode correr em paralelo a partir da 4; a trilha de design (D1 e D2) fica entre as Etapas 7 e 10.

## Fase 1 — Fundação e MVP

Ao fim da Fase 1, o usuário abre o site, pareia o mestre Modbus dele (CLP, CODESYS, SCADA ou script) e controla a caldeira v1, ainda sem 3D. É o Marco 1.

### Etapa 0 — Fundação do repositório e CI

**Objetivo:** repositório novo compilando e testando de ponta a ponta no CI, antes de qualquer funcionalidade.

**Depende de:** nada.

**Escopo**

- Monorepo com a estrutura do descritivo (`server`, `web`, `scenarios`, `tools`, `deploy`, `docs`).
- Solução .NET 10 com os projetos `Core`, `IO`, `Contracts` e `Server`, mais os de teste; `Directory.Build.props` com `Nullable` e `TreatWarningsAsErrors`.
- Projeto web com Vite, TypeScript `strict`, React, ESLint, Prettier e Vitest; página inicial que chama `GET /api/health`.
- Idiomas desde o início: i18next configurado com pt-BR e uma regra que impede texto fixo nos componentes. Cores, fontes e espaçamentos também vêm de tokens (variáveis CSS), para o design final ser só troca de valores.
- Servidor ASP.NET Core mínimo com `/api/health` (versão e hora do servidor), servindo o build do web.
- GitHub Actions: build e testes do .NET e do web a cada push e pull request.
- `docs/descritivo.md` e `docs/plano.md` com estes documentos; README explicando como rodar localmente.

**Entregáveis:** repositório, pipeline de CI, README.

**Validação**

- [x] `dotnet build` e `dotnet test` passam sem avisos numa máquina limpa.
- [x] `npm ci`, `npm run lint`, `npm test` e `npm run build` passam.
- [x] Com o servidor rodando, a página mostra a versão vinda de `/api/health`.
- [x] Um texto fixo colocado de propósito num componente faz o lint falhar.
- [x] O CI fica verde num pull request e vermelho quando um teste é quebrado de propósito.
- [x] Outra pessoa segue o README e roda o projeto sem ajuda.

Evidências: `docs/validacao/etapa-00.md`.

### Etapa 1 — Núcleo de simulação

**Objetivo:** criar do zero o núcleo numérico, com testes que provem precisão, conservação e determinismo.

**Depende de:** Etapa 0.

**Escopo**

- Criar em `Instrumenta.Core`, do zero: integrador RK4 (escalar e vetorial), atuador de 1ª ordem, modelo de tanque e conversão de função de transferência para espaço de estados.
- Bomba comandável desde o início (o protótipo forçava a bomba ligada a cada passo; não repetir). Nenhum controlador dentro da planta; um PID existe só nos testes, como referência.
- Relógio de simulação de passo fixo e gerador pseudoaleatório com semente, para ruído.
- Abstração de componente: estado, entradas, saídas e `Step(dt)`, com sinais nomeados.
- Função de hash do estado, para testes de determinismo.

**Fora do escopo:** JSON de cenário, rede.

**Validação**

- [x] RK4: dy/dt = −y em t = 1 s, com dt = 0,01 s, coincide com e⁻¹ com erro < 1e-8.
- [x] O atuador de 1ª ordem chega a 63,2% do degrau em t = τ (erro < 0,5%).
- [x] Tanque: a variação de volume iguala ∫(Qin − Qout)dt, com erro relativo < 1e-6 em 600 s.
- [x] Bomba desligada e saída aberta: o nível cai.
- [x] O nível nunca fica negativo nem passa da altura do tanque.
- [x] Duas execuções com as mesmas entradas e semente geram o mesmo hash de estado; outra semente muda só o ruído.
- [x] Funções de transferência de 1ª e 2ª ordem convertidas para espaço de estados: a resposta ao degrau coincide com a solução analítica (erro < 1e-6).

Evidências: `docs/validacao/etapa-01.md`.

### Etapa 2 — Prova de conceito HART serial com PACTware (com0com + Web Serial)

**Objetivo:** descobrir cedo se o PACTware configura um instrumento simulado no servidor pela serial, usando o DTM de modem HART numa porta COM virtual (com0com) ligada ao navegador pela Web Serial. No PC do usuário, só o driver gratuito com0com é instalado; nada do projeto. É o maior risco técnico, por isso vem antes do resto do HART.

**Depende de:** Etapa 0 (pode correr junto com a Etapa 1).

**Como funciona**

```text
PACTware (DTM de modem HART) ──► COM10 ═══ com0com ═══ COM11 ◄── Navegador (Web Serial)
                                                                      │ WebSocket (bytes crus)
                                                                      ▼
                                                         Servidor: instrumento HART simulado
```

O navegador só repassa bytes nos dois sentidos; quem monta os quadros e responde aos comandos HART é o servidor (D01 e D09).

**Escopo**

- Consultar o trabalho HART do protótipo só como referência; todo o código desta etapa é novo.
- Servidor mínimo em .NET, fora do produto (`tools/hart-poc`): escravo HART com os comandos 0, 1, 3, 13, 15, 34 e 35 para um transmissor com valor senoidal, e um endpoint WebSocket que recebe e devolve bytes crus. O servidor remonta os quadros a partir do fluxo de bytes (preâmbulos, delimitador, contagem de bytes, checksum), porque uma mensagem do WebSocket pode trazer um quadro pela metade ou mais de um.
- Página mínima de ponte (`tools/hart-poc/web`), em Chrome ou Edge: botão “Conectar porta serial”, abertura da COM11 em 1200 baud, 8 bits, paridade ímpar e 1 stop bit, repasse de bytes nos dois sentidos, contadores e log em hexadecimal. É ferramenta de teste fora do produto; as regras de idioma e de tokens de design valem só para o `web/`.
- A Web Serial exige contexto seguro: a página é servida em `localhost`. No teste com o servidor em outro PC, a página continua em `localhost` e só o WebSocket vai ao servidor remoto.
- Instalar e configurar o com0com no Windows 10/11 (versão assinada, compatível com Secure Boot), com o par renomeado para COM10 e COM11; testar com e sem a opção “emulate baud rate”.
- Testar com PACTware, o DTM de comunicação HART para modem serial que o acompanha e o DTM HART genérico de dispositivo.
- Registrar: revisão HART necessária, identificação aceita, se o DTM mexe em RTS/DTR ou exige CD/CTS, se espera eco, e o time-out e as retentativas configuráveis no DTM.
- Medir o tempo de resposta (do último byte do pedido ao primeiro byte da resposta, visto na COM10) com o servidor no mesmo PC e com o servidor em outro PC da rede.
- Rascunho do guia `docs/guias/com0com.md`: instalação, assinatura do driver, renomear as portas e opções recomendadas.

**Fora do escopo:** HART-IP (fica como extensão; ver o portão abaixo) e o configurador HART web (Etapa 18).

**Entregáveis:** `tools/hart-poc/`, `docs/guias/com0com.md` (rascunho) e `docs/validacao/etapa-02.md` com a decisão.

**Validação**

- [x] com0com instalado e funcionando no Windows do teste, com versão, assinatura e estado do Secure Boot registrados; par COM10/COM11 criado.
- [x] A página de ponte abre a COM11 pela Web Serial e repassa bytes nos dois sentidos (teste com um terminal serial na COM10 e o servidor ecoando os bytes).
- [x] O PACTware, com o DTM de modem HART na COM10, encontra o instrumento simulado (comando 0) e lê PV, corrente e faixa.
- [x] O PACTware escreve faixa e amortecimento, e a mudança aparece no log do servidor e na leitura seguinte.
- [x] Tempo de resposta medido com o servidor local e com o servidor em outro PC da rede, comparado ao time-out do DTM. *(Parte local medida em 14 e 15/11/2026: 15 a 52 ms. Com o servidor remoto, medida na Etapa 9A em 17/12/2026, pela internet, com o servidor na VM do Azure: mediana de 62,8 ms e máximo de 68 ms, contra cerca de 440 ms do DTM; não havia segundo computador na Etapa 2.)*
- [x] 30 minutos conectado sem queda nem erro de comunicação no PACTware.
- [x] Resultado do portão de decisão (A, B ou C) registrado na D09 do descritivo, com revisão HART e parâmetros da serial definidos. *(Registrado como A provisório em 15/11/2026: S1 a S6 e S8 atendidos. Confirmado como A definitivo em 17/12/2026, com o S7 medido pela internet na Etapa 9A.)*

Evidências: `docs/validacao/etapa-02.md`.

**Portão de decisão: caminho do PACTware (◆)**

Ao fim da etapa, os critérios medidos abaixo decidem o escopo das Etapas 17 e 18. O resultado, com data e evidências, vai para a decisão D09 do descritivo antes de seguir.

| Critério | Como medir |
| --- | --- |
| S1 Driver | O com0com instala e funciona no Windows 10/11 com Secure Boot ligado |
| S2 Ponte | Chrome e Edge abrem a COM virtual pela Web Serial em 1200 baud, 8 bits, paridade ímpar e 1 stop bit |
| S3 Descoberta | O PACTware encontra o instrumento simulado na busca de dispositivos |
| S4 Leitura | Lê PV, corrente e faixa |
| S5 Escrita | Escreve faixa e amortecimento, e o efeito aparece no simulador |
| S6 Custo | PACTware, DTMs usados e com0com são gratuitos |
| S7 Tempo | Resposta dentro do time-out do DTM com o servidor em outro PC da rede (e, se possível, por uma conexão de internet comum) |
| S8 Estabilidade | 30 minutos conectado sem queda |

| Resultado | Quando | O que fazemos |
| --- | --- | --- |
| A — Serial aprovado | S1 a S8 atendidos | Etapa 17 implementa a ponte serial no site como caminho do PACTware, com o guia completo. Etapa 18 (configurador web) segue como caminho sem instalação, com foco didático. O HART-IP fica como extensão. |
| B — Aprovado só com baixa latência | S1–S6 e S8 atendidos, mas S7 falha pela internet | Etapa 17 implementa a ponte serial, e o guia indica o uso na rede do laboratório e os ajustes de time-out e retentativas do DTM. A extensão HART-IP ganha prioridade para quem acessa de fora. |
| C — Reprovado | Algum entre S1 e S5 falha | Etapa 17 começa por uma prova HART-IP (servidor mínimo, cliente HART-IP da FieldComm e PACTware com DTM HART-IP) e só a implementa se ela passar; senão, sai do plano. Etapa 18 vira o caminho principal e completo. |

### Etapa 3 — Motor de cenários

**Objetivo:** montar plantas a partir do `scenario.json`, sem código específico por planta.

**Depende de:** Etapa 1.

**Escopo**

- Esquema JSON versionado: componentes, parâmetros, ligações e condições iniciais; validação com mensagens que apontam o campo com erro.
- Biblioteca de componentes: bomba, válvula (característica linear e igual-percentual), tanque e tubulão v1, transmissor (atraso, ruído, quantização), chaves de nível e pressão, válvula de alívio.
- Modelo de pressão v1, de 1ª ordem.
- Cenário `caldeira` v1 em JSON.
- Linha de comando `simrun cenario.json --entradas roteiro.csv --saida resultado.csv`.

**Validação**

- [x] O tanque descrito em JSON gera resultado idêntico, bit a bit, ao modelo codificado da Etapa 1 para o mesmo roteiro.
- [x] Um cenário de dois tanques em série é criado só com JSON, sem alterar código, e conserva massa (erro < 1e-6).
- [x] Dez casos de JSON inválido (tipo desconhecido, ligação para sinal inexistente, parâmetro fora da faixa…) geram erro claro com o caminho do campo.
- [x] Caldeira v1 com degraus coerentes: mais água sobe o nível; mais combustível sobe a pressão; mais vapor baixa a pressão (testes de sinal).
- [x] A válvula igual-percentual segue a curva teórica com erro < 1%.

Evidências: `docs/validacao/etapa-03.md`.

### Etapa 4 — Imagem de I/O, escalas e watchdog

**Objetivo:** a fronteira entre planta e CLP se comporta como cartões de I/O reais.

**Depende de:** Etapa 3.

**Escopo**

- Seção `io` do cenário: coils, entradas discretas, holding e input registers ligados a sinais, com escala.
- Imagem de I/O dimensionada pelo mapa, thread-safe, com cópia instantânea (snapshot).
- Formatos analógicos escolhidos por planta: 0–27648 (padrão, com sobrefaixa e valores negativos), 0–10000, 0–32767 e `float32` em unidades de engenharia, com ordem de palavras configurável.
- Transmissor: PV → mA (pela faixa LRV/URV) → contagens no formato da planta; correntes de falha NAMUR NE43.
- Valores forçados: uma entrada pode ser fixada manualmente, com indicação de “forçado”.
- Comandos copiados para a planta só no início do passo.
- Watchdog com heartbeat, tempo configurável e estado seguro definido no cenário.
- Mapa da caldeira conforme o descritivo, com endereços em base 0 e na notação clássica.

**Validação**

- [x] Conversões de ida e volta erram no máximo 1 contagem em toda a faixa, nos três formatos inteiros (teste por varredura).
- [x] No formato 0–27648, 3,6 mA vira −691 e 21 mA vira 29376; lido como `INT`, o valor se mantém.
- [x] `float32` correto nas duas ordens de palavra, com valores de referência fixos.
- [x] Trocar o formato com a planta rodando muda os valores no passo seguinte, sem reiniciar.
- [x] Um valor forçado ignora a planta até ser liberado.
- [x] Um comando escrito no meio de um passo só muda a planta no passo seguinte.
- [x] Com o watchdog ligado e sem mudança do heartbeat por 2 s: FV-101 vai a 100%, FV-102 a 0% e a entrada discreta 5 sobe; com o heartbeat de volta, os comandos voltam a valer.
- [x] A imagem de I/O da caldeira ocupa menos de 4 KB (contra cerca de 400 KB no protótipo).

Evidências: `docs/validacao/etapa-04.md`.

### Etapa 5 — Servidor de tempo real e instâncias

**Objetivo:** muitas plantas rodando em tempo real no servidor, cada uma isolada, com gravação e reprodução de ensaios.

**Depende de:** Etapa 4.

**Escopo**

- Laço de tempo real com `Stopwatch` e passo fixo de 10 ms; recuperação limitada após atraso; métricas de jitter, sobrecarga e deriva.
- Espera de alta resolução no Windows, sistema do servidor do laboratório (D10); o laço continua funcionando no Linux, onde roda o CI.
- Gerenciador de instâncias: criar, listar, encerrar e expirar por inatividade, com limite configurável. O modelo já prevê dono e participantes, usados a partir da Etapa 10.
- API REST: listar cenários, criar planta, consultar estado, encerrar.
- Gravação: comandos recebidos com o tempo simulado, mais medições amostradas, em CSV; reprodução a partir da gravação.
- Logs estruturados.
- CI: testes .NET também no Windows.

**Validação**

- [x] 30 plantas da caldeira por 10 minutos, no Windows: deriva entre tempo simulado e relógio < 0,1%; atraso do passo no percentil 99 < 5 ms; CPU total < 50% de um núcleo (números no relatório).
- [x] Reproduzir uma gravação gera CSV idêntico ao original (mesmo hash).
- [x] Uma planta sem cliente expira no tempo configurado e libera recursos (teste com tempo reduzido).
- [x] Testes de API com `WebApplicationFactory` cobrem criar, consultar e encerrar.
- [x] Encerrar o processo com plantas ativas (Ctrl+C ou parada do host, como na parada do serviço) não deixa threads penduradas.

Evidências: `docs/validacao/etapa-05.md`. O ensaio de carga foi medido no PC de desenvolvimento (Windows 11); repetir na VM Linux nos testes de carga das Etapas 9A e 9B (D10, alterada em 21/11/2026).

### Etapa 6 — Modbus TCP por planta com pareamento

**Objetivo:** qualquer mestre Modbus controla a planta do usuário, e só a dele.

**Depende de:** Etapa 5.

**Escopo**

- Criar o servidor Modbus, sobre uma biblioteca escolhida na etapa (NModbus ou FluentModbus), em `Instrumenta.Modbus`, ligado à imagem de I/O da planta.
- Portas na faixa configurada (padrão 15000–15999), liberadas ao fim da planta; Unit ID configurável.
- Pareamento por IP (por API nesta etapa; a tela vem na Etapa 7): conexão pendente, aceitar ou recusar, lista de IPs autorizados, recusa dos demais, retirada de autorização.
- Registro de autor (IP) e horário da última escrita em cada registrador, para o monitor da Etapa 8.
- Exceção Modbus 02 para endereço fora do mapa, sem derrubar a conexão.
- Guias em `docs/guias/`: TIA Portal (`MB_CLIENT`, S7-1200/1500 ou PLCSIM Advanced), CODESYS (Modbus TCP Master), OpenPLC e Python (`pymodbus`), cada um com um exemplo de malha de nível.

**Validação**

- [x] Teste de integração: um cliente Modbus escreve em FV-101 e a posição real começa a mudar em até 2 passos; a leitura de LT-101 é coerente com a planta.
- [x] 30 plantas com 30 clientes simultâneos escrevendo valores distintos: nenhuma planta recebe valor de outra.
- [x] Numa planta autorizada só para 127.0.0.1, uma conexão de 127.0.0.2 é recusada (o Windows aceita conexões com origem 127.0.0.2, conferido em 16/11/2026).
- [x] Leitura fora do mapa retorna a exceção 02 e a conexão continua válida.
- [x] Testado com pelo menos dois mestres reais diferentes (ex.: CODESYS e `pymodbus`), com capturas de tela registradas. *(`pymodbus` 3.16.2 e CODESYS V3.5 SP22.)*
- ~~Com CLP real ou PLCSIM Advanced disponível: o `MB_CLIENT` lê o nível e comanda a válvula. Se não houver, fica pendente para a Etapa 9.~~ *(Retirado em 17/11/2026, por decisão do autor: o `MB_CLIENT` é um cliente Modbus TCP padrão, e o servidor da planta já foi validado com dois mestres reais (critério anterior) e com a FluentModbus nos testes automáticos, incluindo a função 16 e o Unit ID diferente. O guia do TIA Portal fica sem teste.)*

Evidências: `docs/validacao/etapa-06.md`.

### Etapa 7 — WebSocket e IHM web

**Objetivo:** pelo navegador, o usuário abre uma planta, pareia o mestre, acompanha o processo e provoca distúrbios.

**Depende de:** Etapa 6.

**Escopo**

- Contrato em `Instrumenta.Contracts` e geração automática dos tipos TypeScript; mensagem inicial com a versão do protocolo.
- WebSocket: estado da planta a 20–30 Hz; eventos (pedido de pareamento, alarmes, watchdog); comandos (distúrbio em FV-103, reset, aceitar ou recusar pareamento). *(19/11/2026: “reset” é reiniciar a planta no estado inicial do cenário, com a mesma semente; o reinício sai da Etapa 8, que fica com pausar e retomar.)*
- IHM em React: escolha de cenário, dados de conexão (IP, porta, Unit ID), diálogo de pareamento, sinóptico 2D simples da caldeira com valores, tendências, alarmes, controle do distúrbio e exportação de CSV.
- Todos os textos vindos dos arquivos de idioma.
- Reconexão automática do WebSocket.

**Validação**

- [x] Playwright: abrir uma planta, ver os valores mudarem, mover o distúrbio e ver vazão de vapor e pressão responderem na tendência.
- [x] Playwright: um cliente Modbus de teste conecta, o diálogo de pareamento aparece, aceitar mostra “Mestre conectado” e recusar fecha a conexão.
- [x] Após uma queda do WebSocket, a IHM reconecta sozinha em menos de 5 s, sem perder a planta.
- [x] Um cliente com versão de protocolo diferente recebe mensagem clara de incompatibilidade.
- [x] O CSV baixado tem os mesmos dados da gravação do servidor.
- [x] Banda medida por cliente ≤ 100 kbit/s. *(33,3 kbit/s com o estado a 20 Hz.)*

Evidências: `docs/validacao/etapa-07.md`.

### Etapa 8 — Configurações da planta e monitor de comunicação

**Objetivo:** o usuário ajusta como a planta conversa com o mestre e enxerga cada registrador ao vivo.

**Depende de:** Etapa 7.

**Escopo**

- Painel de conexão: IP do servidor e portas (só leitura), Unit ID, formato analógico, ordem de palavras do `float32`, watchdog, mestres permitidos (um ou vários), bloco de diagnóstico ligado ou desligado.
- Monitor de registradores: tabela ao vivo de coils, entradas discretas, holding e input registers, com valor bruto, valor de engenharia, unidade, autor e horário da última escrita; endereços em base 0 ou na notação clássica.
- Log de comunicação: conexões, pareamentos, requisições por segundo, exceções Modbus, mudanças de configuração.
- Forçar e liberar entradas pela IHM.
- Exportar o mapa de I/O do cenário em CSV e PDF.
- Pausar e retomar a planta. *(O reinício foi feito na Etapa 7, em 19/11/2026.)*
- As configurações valem enquanto a planta existir; a persistência vem com as contas, na Etapa 10.

**Validação**

- [x] Mudar o formato analógico ou o Unit ID na tela altera o que o mestre lê no passo seguinte, sem reiniciar. *(O mestre lê o formato novo 1 passo depois da troca; pela tela, 17 ms depois de "Aplicar".)*
- [x] Uma escrita de um cliente de teste aparece no monitor em até 200 ms, com o IP de origem. *(Mediana de 91 ms e máximo de 93 ms em 20 escritas.)*
- [x] Um valor forçado aparece destacado na IHM e no monitor, e deixa de valer ao ser liberado.
- [x] O mapa de I/O exportado bate com o `scenario.json` (teste automático). *(CSV nos 4 formatos; PDF pela impressão do navegador, D45.)*
- [x] Pausar congela a planta e o monitor mostra “pausada”; retomar continua do mesmo estado (mesmo hash).
- [x] Toda mudança de configuração aparece no log.

Evidências: `docs/validacao/etapa-08.md`.

### Etapa 9 — Implantação (Marco 1: MVP)

*(Replanejada em 21/11/2026, com o servidor numa VM Linux no PC do laboratório e a etapa dividida em 9A e 9B. Replanejada de novo em 02/12/2026: a VM passa à Oracle Cloud, no plano gratuito (D10, alterada nesta data). A arquitetura não muda; muda onde a VM roda. A 9A leva o MVP ao ar nessa VM e passa a ser o Marco 1; a 9B, no PC do laboratório, fica opcional, para o caso de o servidor migrar para lá. Replanejada de novo em 16/12/2026: a conta de pessoa física no plano gratuito da Oracle não existe mais no Brasil, então a 9A usa uma VM do Azure for Students, que serve ao desenvolvimento, e a hospedagem permanente vira a 9C, feita com o projeto pronto ou quase, antes da abertura pública (D10, alterada nesta data).)*

Vale perguntar à TI já se a rede do laboratório deixa sair conexões para a faixa de portas de planta (15000–15999): com o servidor na nuvem, os mestres do laboratório chegam a ele pela internet.

#### Etapa 9A — Implantação na nuvem (Marco 1: MVP)

**Objetivo:** o MVP no ar numa VM Linux do Azure for Students, acessível pela internet com HTTPS válido, servindo ao desenvolvimento das Etapas 10 a 12, com roteiro que se repete sem surpresas noutra VM (a hospedagem permanente da 9C, outra nuvem, servidor da universidade ou PC do laboratório).

**Depende de:** Etapa 8. Do autor: assinatura do Azure for Students (ativada em 16/12/2026) e criação da VM no portal, que ficam com ele.

**Escopo**

- VM no tamanho gratuito por 12 meses B2ats v2 (x64, 2 vCPU e 1 GiB), na região Chile Central (Brazil South não está liberada para a assinatura; ver D10), com Ubuntu Server 24.04 LTS; nome de DNS gratuito do próprio Azure (`<nome>.chilecentral.cloudapp.azure.com`) ou DuckDNS.
- CI: testes .NET também em Linux ARM64 (a hospedagem permanente pode ser ARM64).
- Publicação do servidor com o web embutido (`dotnet publish` self-contained para `linux-x64`, a VM do Azure; `linux-arm64` continua publicável), instalado como serviço systemd com reinício automático; Caddy (repositório oficial) como proxy reverso, também como serviço, com HTTPS do Let's Encrypt no domínio do projeto.
- O servidor recebe o IP real do navegador pelos cabeçalhos encaminhados do Caddy (aceitos só do loopback), para o log e o monitor (D44).
- Logs persistidos com rotação (servidor e Caddy), com retenção curta.
- Portas em duas camadas, no grupo de segurança de rede do Azure e no firewall da VM: 443 e 15000–15999; todo o resto fechado. A faixa 16000–16999 só abre se o HART-IP for adotado (ver D09). SSH só a partir do IP do autor (regra do grupo de segurança de rede), nunca aberto à internet inteira.
- Ferramenta de teste de carga: cria plantas, autoriza e roda mestres Modbus simulados, lê as métricas do laço e registra CPU e RAM da VM.
- Roteiro em `docs/implantacao.md`: criar a VM, instalar, atualizar, voltar versão, recriar a VM do zero e migrar para outra VM (a hospedagem permanente da 9C, incluindo o PC do laboratório, na 9B).

**Validação**

- [x] O site abre por HTTPS, com certificado válido, de fora da rede da VM (ex.: PC do autor e celular pela rede móvel).
- [x] Os testes .NET passam em Linux ARM64 no CI, incluindo os de determinismo (mesmo hash).
- [x] Ensaio completo com um mestre real (ex.: CODESYS) pela internet contra a VM: pareamento, malha de nível fechada no mestre, distúrbio pela IHM e CSV exportado; o monitor mostra o IP público do mestre.
- [x] Após reiniciar a VM, o serviço volta sozinho em menos de 2 minutos.
- [x] Teste de carga com 30 plantas e 30 clientes Modbus simulados por 30 minutos, sem erros e dentro das metas de tempo real (deriva < 0,1%, atraso do passo no p99 < 5 ms), com CPU e RAM da VM registradas. Se a VM gratuita (1 GiB) não bastar, o resultado dela fica registrado e o teste é repetido num tamanho maior pago com o crédito, por poucas horas.
- [x] Teste de carga crescente (30, 60, 100, 200 plantas e mestres…) até uma meta de tempo real, CPU ou RAM quebrar; o limite medido e o gargalo ficam registrados em `docs/implantacao.md`.
- [x] Uma varredura de portas feita de fora mostra só as portas previstas.
- [x] Seguindo só `docs/implantacao.md`, a VM é recriada do zero e volta ao ar.
- [x] (Pendência da Etapa 2, critério S7) Com o servidor da prova HART (`tools/hart-poc`) na VM, atrás do Caddy na 443 (a Web Serial exige página segura), e a página de ponte no PC do autor, por uma conexão de internet comum: o tempo de resposta fica dentro do time-out do DTM e o PACTware lê e escreve; o resultado do portão é confirmado como A ou alterado para B na D09.
- [x] Marco 1 registrado na linha “Estado atual” do descritivo.

#### Etapa 9B — Implantação no PC do laboratório (opcional)

*(Opcional desde 02/12/2026: só é feita se o servidor migrar para o PC do laboratório. O roteiro serve também para um servidor da universidade. Desde 16/12/2026, é uma das candidatas à hospedagem permanente da 9C.)*

**Objetivo:** a mesma implantação da 9A numa VM Linux no Hyper-V do PC do laboratório, acessível pela rede da universidade e, se a TI liberar, pela internet.

**Depende de:** Etapa 9A, do PC do laboratório e da TI.

**Escopo**

- VM Hyper-V com o mesmo Ubuntu Server LTS da 9A, com núcleos e RAM reservados, início automático junto com o Windows e switch externo (IP próprio na rede do laboratório).
- Instalação pelo roteiro da 9A, com a publicação para `linux-x64`.
- Com a TI: DNS, certificado e IP público, ou acesso por VPN; liberação das portas só para a VM.
- Migração dos dados da VM da nuvem (banco, a partir da Etapa 10) e troca do domínio para o novo IP.
- Opcional: arquivos estáticos em CDN se a banda do laboratório limitar.
- Atualizar `docs/implantacao.md` com o que mudou na instalação real.

**Validação**

- [ ] O site abre por HTTPS, com certificado válido, a partir de outro PC da rede (e de fora, se liberado).
- [ ] Ensaio completo com um mestre real (ex.: CODESYS) num PC do laboratório, contra a VM do servidor.
- [ ] Após reiniciar o PC do laboratório, o serviço volta sozinho em menos de 2 minutos.
- [ ] Testes de carga da 9A (30 por 30 minutos e crescente) repetidos no PC do laboratório, dentro das metas.
- [ ] Uma varredura de portas feita de fora mostra só as portas previstas.

#### Etapa 9C — Hospedagem permanente

*(Criada em 16/12/2026, D10: o Azure for Students da 9A é temporário, e a abertura pública precisa de um servidor sem prazo para acabar. Adiada em 28/12/2026 para o fim do projeto, com a Etapa 13, enquanto a obtenção da hospedagem está em andamento, D102.)*

**Objetivo:** o servidor numa hospedagem permanente, que atenda à RNF07 (4 GB de RAM e 4 núcleos virtuais), antes da abertura pública.

**Depende de:** Etapa 9A; do orientador e da universidade (ou de quem fornecer a hospedagem). É uma das últimas etapas do projeto (D102), mas os pedidos que demoram (programas de créditos, TI da universidade) podem sair antes. Precisa estar concluída antes da Etapa 13.

**Escopo**

- Escolha da hospedagem com o orientador, entre as candidatas da D10 (em 16/12/2026: VM do CTIC da UFU; conta da Oracle Cloud em nome da UFU ou Oracle for Research Project Award; créditos de pesquisa da AWS ou do Google; PC do laboratório, Etapa 9B; VPS paga com verba de pesquisa; N2P da RNP, se já estiver disponível). Critérios: sem prazo para acabar (ou renovável sem depender do vínculo de estudante do autor), IP público com a porta 443 e a faixa de portas de planta abertas à internet, IP real dos mestres (D38), datacenter no Brasil ou com latência baixa, e a RNF07.
- Registro da escolha numa alteração da D10.
- Migração pelo roteiro da 9A: VM nova, instalação, banco (a partir da Etapa 10) com backup, troca do domínio para o novo IP.
- Fim da VM do Azure for Students depois da migração (ou mantida como homologação enquanto houver crédito).
- Atualizar `docs/implantacao.md` com o que mudou na instalação real.

**Validação**

- [ ] A hospedagem escolhida e o motivo estão registrados na D10, com o responsável pela conta ou pela máquina.
- [ ] O site abre por HTTPS, com certificado válido, de fora da rede da VM, no domínio definitivo.
- [ ] Ensaio completo com um mestre real (ex.: CODESYS) pela internet contra a VM nova; o monitor mostra o IP público do mestre.
- [ ] Após reiniciar a VM, o serviço volta sozinho em menos de 2 minutos.
- [ ] Testes de carga da 9A (30 por 30 minutos e crescente) repetidos na VM nova, dentro das metas.
- [ ] Uma varredura de portas feita de fora mostra só as portas previstas.
- [ ] Os dados (contas e plantas salvas, se já existirem) chegam à VM nova sem perda, conferidos por contagem e por uma planta salva reaberta.

## Trilha de design

A trilha de design define como o simulador se apresenta: menu, seleção de cenários, configurações, IHM, contas, turmas e painéis em 3D e VR. Ela começa depois da Etapa 7, quando já existe uma IHM funcional para observar, e termina antes da Etapa 10, para que as telas da Fase 2 já nasçam no design final.

### Etapa D1 — Prototipagem

*(Alterada em 25/11/2026, D51: o teste com usuários foi retirado do plano, por decisão do autor, com o protótipo aprovado pelo orientador. O roteiro, o termo de consentimento e o formulário do moderador ficam em `docs/design/teste/`, para o caso de o teste voltar.)*

**Objetivo:** definir, antes das telas finais, como o usuário navega e o que vê, com um protótipo navegável aprovado pelo orientador.

**Depende de:** Etapa 7 (pode correr junto com as Etapas 8 e 9).

**Escopo**

- Perfis e tarefas principais: visitante experimentando, aluno numa atividade, professor acompanhando a turma, profissional testando um programa de CLP.
- Mapa de telas e fluxos: página inicial, menu principal, seleção de cenários, criar e abrir planta, conexão e pareamento do mestre, IHM, configurações, monitor de registradores, configurador HART, login e minhas plantas, compartilhamento, turmas e painel do professor, painéis sobre a cena 3D e em VR, esboço do editor Ladder.
- Wireframes de baixa fidelidade e, depois, protótipo navegável de alta fidelidade das telas principais (ferramenta de design do Claude ou Figma).
- Identidade visual: nome e logotipo, paleta com temas claro e escuro, tipografia e ícones.
- Princípios de IHM industrial da ISA-101 (fundo neutro, cor só para alarmes e estados anormais) e acessibilidade WCAG 2.2 AA.
- ~~Teste de usabilidade com pelo menos 5 pessoas (alunos e um professor), com tarefas definidas e cronometradas.~~ *(Retirado em 25/11/2026, D51.)*

**Entregáveis:** protótipo navegável, mapa de telas e guia de identidade visual em `docs/design/`.

**Validação**

- [x] Todas as telas do mapa existem no protótipo e cobrem os fluxos do visitante, do aluno e do professor. *(Conferido por `tools/design/mapa-prototipo.mjs` e percorrido no navegador.)*
- ~~Nas tarefas principais (abrir uma planta, parear um mestre, mudar o formato analógico, compartilhar uma planta, professor injetar uma falha), pelo menos 4 de 5 participantes concluem sem ajuda.~~ *(Retirado em 25/11/2026, por decisão do autor, D51.)*
- ~~Os problemas encontrados no teste estão registrados e corrigidos no protótipo.~~ *(Retirado em 25/11/2026, por decisão do autor, D51. Os problemas achados na conferência e na revisão ISA-101 foram corrigidos; lista em `docs/validacao/etapa-d1.md`.)*
- [x] Paleta aprovada no verificador de contraste WCAG AA, nos temas claro e escuro. *(98 de 98 pares.)*
- [x] Telas de IHM revisadas contra os princípios da ISA-101. *(`docs/design/isa-101.md`; ressalvas aprovadas pelo orientador.)*
- [x] Protótipo aprovado pelo orientador. *(25/11/2026.)*

### Etapa D2 — Sistema de design aplicado

**Objetivo:** transformar o protótipo em componentes reutilizáveis no código e aplicá-los às telas existentes.

**Depende de:** Etapas D1 e 8. Termina antes da Etapa 10.

**Escopo**

- Tokens finais (cores, tipografia, espaçamentos, raios, sombras) em variáveis CSS, com temas claro e escuro.
- Biblioteca de componentes React (botões, campos, tabelas, diálogos, abas, indicadores de processo, faceplates de instrumentos, tendências e alarmes), documentada num catálogo (ex.: Storybook).
- Menu principal e seleção de cenários criados no design final.
- Telas das Etapas 7 e 8 (IHM, configurações, monitor) refeitas com os componentes.
- Estilos dos painéis 3D e VR (Babylon GUI) definidos a partir dos mesmos tokens; a aplicação vem nas Etapas 14 e 19.
- Testes de regressão visual (capturas comparadas) no CI.

**Validação**

- [x] Nenhuma cor, fonte ou espaçamento fora dos tokens (verificado no lint). *(`npm run lint` com ESLint e Stylelint; regras provadas por `tests/lint-rules.test.ts`; contraste 98 de 98.)*
- [x] O catálogo mostra todos os componentes nos dois temas. *(34 componentes em 14 seções; catálogo numa página própria do Vite em vez do Storybook, D52.)*
- [x] Menu, seleção de cenários e telas das Etapas 7 e 8 conferem com o protótipo (revisão lado a lado registrada). *(Confirmada pelo autor em 01/12/2026; revisão em `docs/validacao/etapa-d2.md`.)*
- [x] Teste automático de acessibilidade (ex.: axe) sem violações graves. *(29 testes, nenhuma violação de nenhum nível.)*
- [x] Testes de captura de tela estáveis no CI. *(Job "Telas" no contêiner do Playwright; duas comparações seguidas sem diferença depois de cada mudança visual, D53.)*
- [x] Todos os testes de ponta a ponta das Etapas 7 e 8 continuam passando. *(13 de 13, com o novo do histórico da sessão.)*

## Fase 2 — Plataforma aberta e colaboração

Ao fim da Fase 2, qualquer pessoa, de qualquer lugar, cria conta (ou entra como visitante), salva e compartilha plantas, e professores acompanham suas turmas, em português, inglês ou espanhol. É o Marco 2.

### Etapa N — Troca do nome para Instrumenta e do logotipo

*(Criada em 16/12/2026, D60. Logotipo incluído em 21/12/2026, D61.)*

**Objetivo:** o nome Instrumenta e o logotipo novo em todo o projeto, do site ao código, antes de existirem banco, contas e cookies.

**Depende de:** Etapa 9A concluída e integrada à `main` (a troca mexe em quase todos os arquivos, inclusive em `deploy/`). Precisa estar concluída antes da Etapa 10.

**Escopo**

- Interface e documentação: título do site, marca no cabeçalho, textos de idioma, documentação de uso (`docs/guias`, D58), README, descritivo, plano, CLAUDE.md e o complemento fixo junto do nome (D60); o nome ou o logo da UFU no rodapé.
- Código: solução, projetos e namespaces .NET (`IndustrialSim.*` → `Instrumenta.*`), arquivos de lock do NuGet, contrato gerado para o web, pacote npm, nomes de threads e títulos de esquema JSON.
- Chaves do navegador (`localStorage` e eventos com o prefixo `industrialsim`): novo prefixo, migrando as preferências gravadas com o antigo (tema, notação de endereço, abas).
- Implantação: nome do pacote, serviço systemd, usuário, pastas e arquivos de configuração da VM, CI; a VM da 9A reinstalada pelo roteiro com os nomes novos.
- Logotipo (D61): a partir de `docs/design/logo/propostas-nome/instrumenta-ciclo-simbolo.svg`, as versões clara, escura e monocromática do símbolo e do logo com o nome, e o favicon, em `docs/design/logo/` (no lugar do conceito B) e no web (componente do logo e ícones); cores pelos tokens `--color-text` e `--color-accent`, com o contraste conferido por `tools/design/contraste.mjs`; o catálogo da D2 e as capturas de referência atualizados.
- Repositório do GitHub renomeado para `instrumenta` (o GitHub redireciona o endereço antigo) e links atualizados.
- Exceções que ficam com o nome antigo: registros históricos (`docs/validacao/`, decisões antigas, datas de mudança), listados em `docs/validacao/etapa-n.md`.

**Validação**

- [x] `git grep -i industrialsim` só encontra as exceções listadas. *(Registros históricos, fontes da D1 e a compatibilidade da D62, listados em `docs/validacao/etapa-n.md`.)*
- [x] Build sem avisos, `dotnet test`, `npm test` e `npm run lint` passam; CI verde. *(509 testes .NET, 168 do web, 13 de ponta a ponta; CI 50820350644 com os 12 jobs verdes.)*
- [x] Uma gravação de ensaio feita antes da troca é reproduzida depois dela com o mesmo hash (`simrun reproduzir`). *(Mesmo SHA-256 no Windows e na VM Linux; teste automático no CI.)*
- [x] Preferências gravadas no navegador com o prefixo antigo continuam valendo (teste automático). *(`storageMigration.test.ts`: tema, notação e abas.)*
- [x] O site mostra Instrumenta e o logotipo da D61 no título, no cabeçalho, no favicon e na documentação, nos temas claro e escuro, e o endereço antigo do repositório redireciona para o novo. *(Capturas do site local e da VM; `Saulojo/industrialsim-web` responde 301 para `Saulojo/instrumenta`.)*
- [x] O símbolo continua legível como favicon em 16 px e no tema escuro (captura registrada na validação). *(`docs/validacao/etapa-n/favicon-16-32-px.png`, três fundos claros e três escuros.)*
- [x] A VM da 9A, reinstalada pelo roteiro, abre por HTTPS com os nomes novos. *(21/12/2026, mesmo domínio e mesmo certificado; instalação antiga removida.)*

### Etapa 10 — Contas e plantas salvas

**Objetivo:** pessoas criam conta, salvam plantas e voltam a elas de onde pararam; quem não quer conta usa como visitante.

**Depende de:** Etapa 9A, Etapa N (nome Instrumenta) e trilha de design (Etapa D2). Os critérios que exigem o servidor publicado (ex.: login social) usam a VM da Etapa 9A.

**Escopo**

- ASP.NET Core Identity com PostgreSQL (EF Core): cadastro por e-mail com verificação, política de senha, recuperação de senha; login social (Google, Microsoft, GitHub).
- Modo visitante: planta temporária, sem salvar nem compartilhar, até 60 minutos, com limite por IP.
- Planta salva: dono, cenário, configurações da Etapa 8, estado e histórico de ensaios. Ao abrir, vira instância; sem uso, hiberna sozinha gravando o estado (5 minutos sem página nem mestre, 30 com a página aberta e esquecida; D78); ao reabrir, continua de onde parou.
- Ao reabrir, o servidor tenta devolver a mesma porta Modbus (e a HART-IP, se adotado).
- Página “Minhas plantas”: criar, renomear, duplicar e excluir.
- Conta: editar perfil, exportar os próprios dados e excluir a conta.
- Migrações de banco versionadas e backup diário.

**Validação**

- [x] Cadastro, verificação de e-mail, login, logout e recuperação de senha passam em testes automatizados.
- [x] Login com pelo menos um provedor social funciona no servidor publicado (VM da Etapa 9A).
- [x] Uma planta salva hiberna e, ao reabrir, retoma o mesmo estado (hash igual ao gravado).
- [x] Reabrir uma planta devolve a mesma porta quando ela está livre.
- [x] Visitante não consegue salvar nem compartilhar, e a planta temporária expira no tempo definido.
- [x] Excluir a conta remove dados pessoais e plantas do usuário (teste).
- [x] Restaurar o backup num banco vazio recupera contas e plantas.

### Etapa 11 — Compartilhamento e operação colaborativa

*(Texto corrigido em 28/12/2026, antes de começar: os papéis dono, operador e observador saíram, pela D46, e o critério de "um mestre por vez" passou a dizer o que a D42 faz.)*

**Objetivo:** várias pessoas e vários mestres Modbus operam a mesma planta, com cada ação registrada com seu autor.

**Depende de:** Etapa 10.

**Escopo**

- Acesso sem papéis (D46), aplicado na API e na IHM: quem recebeu acesso faz tudo, menos excluir a planta e remover pessoas, que são só de quem a criou.
- Convite pelo e-mail de quem tem conta e por código de 1 uso ou de vários usos, com validade (24 h, 7 dias ou até revogar), digitado em Minhas plantas ou aberto como link; revogação do convite e do acesso.
- Presença: quem está na planta agora.
- Comandos simultâneos: vale a última escrita; log da planta com autor, ação e horário, exportável em CSV.
- Vários mestres Modbus autorizados na mesma planta (o padrão desde a Etapa 6); aviso quando dois mestres escrevem o mesmo registrador em menos de 1 s, exceto o heartbeat; opção “um mestre por vez” (D42).

**Fora do escopo:** ver sem comandar (observador), que só existe para o professor e vem na Etapa 12.

**Validação**

- [x] Teste com três navegadores (quem criou a planta, quem recebeu acesso e quem não tem acesso): direitos respeitados na API e na IHM; quem recebeu acesso opera tudo, mas recebe erro ao tentar excluir a planta ou remover alguém; quem não tem acesso não entra. *(Playwright com três navegadores e `SharingTests`, em cada rota da API e no WebSocket.)*
- [x] Convite expirado, revogado ou já usado não dá acesso. *(`SharingTests`, com o relógio adiantado e dois usos ao mesmo tempo do código de 1 uso.)*
- [x] Dois clientes Modbus autorizados escrevem: o monitor mostra o autor de cada escrita e o aviso de conflito aparece. *(Playwright, testes .NET e `pymodbus`.)*
- [x] No modo “um mestre por vez”, o segundo mestre não comanda a planta sem ser aceito; se for aceito, o primeiro é desconectado. *(Playwright e `CollaborationTests`.)*
- [x] O log lista todas as ações com autor e exporta em CSV. *(Um teste percorre todos os comandos do protocolo e as ações da API.)*
- [x] A presença atualiza em menos de 2 s quando alguém entra ou sai. *(Até 187 ms ao entrar e 81 ms ao sair; com a rede caída sem fechar a página, cerca de 17 s.)*

### Etapa 12 — Turmas e painel do professor

**Objetivo:** um professor cria uma turma e acompanha ao vivo as plantas dos alunos.

**Depende de:** Etapa 11.

**Escopo**

- Qualquer usuário cria uma turma e vira professor dela; alunos entram por código ou link.
- Atividades: o professor define cenário e configuração inicial (por exemplo, com uma falha), e cada aluno ou equipe recebe sua planta.
- Painel: grade com as plantas da turma (estado, mestre conectado, alarmes, principais variáveis), com filtro por aluno ou equipe.
- Ações do professor: abrir qualquer planta da turma como observador, injetar falhas e distúrbios em uma ou em todas, encerrar ou reiniciar a atividade, exportar os ensaios da turma.
- Plantas pessoais dos alunos, fora da turma, não aparecem para o professor.

**Validação**

- [x] Com 30 plantas numa turma (alunos simulados), o painel atualiza em até 2 s sem passar a meta de CPU. *(`simrun carga-turma`: na VM, até 1.010 ms e 35% de um núcleo com o servidor em uso; logo depois de subir, 54,6%.)*
- [x] Uma falha injetada em todas as plantas chega a todas em até 1 s. *(Até 161 ms na VM, lida por 30 mestres Modbus.)*
- [x] Alunos de outra turma e plantas pessoais não aparecem no painel. *(`ActivityPanelTests`, em cada rota e nos dois WebSockets.)*
- [x] A exportação gera um arquivo por planta, com o nome do aluno ou da equipe. *(`ActivityPanelTests` e o ensaio com 30 alunos.)*
- [x] Playwright: criar turma, aluno entrar, criar atividade, professor injetar falha e aluno ver o alarme. *(`web/e2e/classes.spec.ts`, com três navegadores e um mestre Modbus.)*

### Etapa 12B — Compactação dos ensaios gravados

*(Criada em 28/12/2026, a pedido do autor: medido na Etapa 12, cada planta grava uns 18 MB por hora, cerca de 1 GB por aula de 2 horas com 30 alunos.)*

**Objetivo:** os ensaios terminados ocupam menos disco, sem mudar nada para quem os baixa.

**Depende de:** Etapa 12.

**Escopo**

- Um ensaio terminado é compactado (gzip) em segundo plano, um por vez, para não disputar CPU quando uma turma inteira encerra. O que está sendo gravado continua em CSV comum.
- O CSV original só é apagado depois que o compactado está completo e conferido. Uma queda no meio não perde o ensaio: o servidor retoma ao subir.
- Baixar um ensaio, o ZIP da turma e o CSV do aluno com a atividade aberta descompactam na hora. "Ensaios gravados" continua mostrando o tamanho do CSV.
- Excluir a planta, a conta, a atividade ou a turma, e o limite de ensaios por planta, apagam também os compactados. O nome de um ensaio novo não repete o de um compactado.
- Os ensaios que já existem são compactados depois da atualização.
- Roteiro em `docs/implantacao.md` para voltar a uma versão anterior, que não abre os compactados.

**Fora do escopo:** mudar o formato da gravação; prazo de retenção dos ensaios.

**Validação**

- [x] O CSV baixado de um ensaio compactado é idêntico, byte a byte (SHA-256), ao original, e a reprodução gera a mesma cópia; o mesmo vale para cada arquivo do ZIP da turma.
- [x] Os ensaios de uma turma ocupam no máximo 40% do tamanho original (medido com `simrun carga-turma`).
- [x] Encerrar uma atividade com 30 plantas não atrasa as outras: atraso do passo p99 abaixo de 5 ms durante a compactação, medido na VM.
- [x] Depois de excluir uma conta, uma planta ou uma turma, nenhum arquivo de ensaio dela resta no disco, compactado ou não.
- [x] Servidor interrompido no meio da compactação: ao subir, nenhum ensaio se perdeu nem ficou em dobro.
- [x] Na VM, os ensaios de antes da atualização continuam baixando, e a volta à versão anterior foi ensaiada pelo roteiro.

### Etapa 13 — Abertura pública (Marco 2)

**Objetivo:** o site pronto para qualquer pessoa, em três idiomas, com limites que protegem o servidor.

**Depende de:** Etapas 12 e 12B, e Etapa 9C (o site precisa estar na hospedagem permanente antes de abrir ao público). Como a 9C ficou para o fim do projeto (D102), esta também; as Fases 3 e 4 não esperam por ela.

**Escopo**

- Idiomas pt-BR, en e es: detecção pelo navegador e seletor manual; traduções geradas com IA e revisadas; números e datas formatados pelo idioma; termos técnicos mantidos.
- Verificação no CI de que nenhuma chave de tradução está faltando.
- Limites: plantas em execução por conta e por IP, total de instâncias no servidor, fila com aviso quando lotar, requisições por IP, bloqueio temporário após abuso.
- Pareamento Modbus (acrescentado em 28/12/2026, a pedido do autor): continua uma porta por planta (D07), e o IP que insiste depois de recusado fica bloqueado por mais tempo a cada nova recusa, em vez de sempre 60 s (D38).
- Proteção contra robôs no cadastro.
- Termos de uso, política de privacidade (LGPD), página “sobre” e contato; aviso de que o Modbus (e o HART-IP, se adotado) não tem criptografia.
- Painel mínimo de administração: uso, plantas ativas e bloqueios.
- Monitoramento com alerta (ex.: e-mail quando a CPU passar de 80%).

**Validação**

- [ ] A interface inteira aparece em inglês e espanhol sem chaves faltando (CI) e com números formatados pelo idioma.
- [ ] Teste de carga com 100 usuários anônimos abrindo plantas: o servidor respeita os limites, mostra a fila e não cai.
- [ ] Varredura de segurança básica (ex.: OWASP ZAP) sem achados de severidade alta.
- [ ] Termos e política publicados e aceitos no cadastro.
- [ ] Uma pessoa de fora da universidade, em outra rede, cria conta e controla uma planta com o próprio mestre Modbus.
- [ ] Marco 2 registrado na linha “Estado atual” do descritivo.

## Fase 3 — Fidelidade e imersão

Ao fim da Fase 3, a caldeira tem modelo realista, aparece em 3D e em VR, mostra o processo por dentro com efeitos visuais (água, fervura, vapor, fluxo, vista em corte) e tem instrumentos configuráveis por HART. É o Marco 3.

### Etapa 14 — Planta em 3D e primeira pessoa

*(Replanejada em 28/12/2026, a pedido do autor: é a etapa central do projeto. Foi dividida em seis subetapas, e a água, o fluxo e a vista em corte, que eram da Etapa 20, vieram para cá.)*

**Objetivo:** quem abre a planta entra numa caldeira em 3D fiel a uma instalação real, anda por ela em primeira pessoa, vê o fluido correr, lê os instrumentos e abre as válvulas manuais. Tudo é guiado pelo estado real da planta.

**Depende de:** Etapas 7 e D2 (Etapa 9 desejável).

**Como fazer:** uma subetapa por chat, na ordem (“Vamos fazer a Etapa 14A”), cada uma com a sua branch, o seu pull request e as suas evidências (`docs/validacao/etapa-14a.md` etc.). O site só passa a abrir a planta em 3D para os usuários na 14F; até lá, o 3D fica atrás do botão 2D/3D.

```text
14A Base 3D: pipeline dos modelos, cena, câmera, tela cheia
 └► 14B Modelos fiéis: equipamentos, materiais, iluminação  (aprovação do autor)
     └► 14C Planta viva: animação, rótulos, instrumentos e telas de monitoração
         ├► 14D Válvulas manuais, com efeito na física
         └► 14E Água, vapor, fluxo e vista em corte
             └► 14F Avatares, desempenho, 3D como tela inicial e publicação
```

**O que o autor pediu e onde está**

| Pedido (28/12/2026) | Subetapa |
| --- | --- |
| A planta abre em 3D, e não no sinóptico 2D | 14A (modo 3D), 14F (vira o padrão) |
| Água e efeitos realistas, com transições suaves | 14E |
| Um botão para ver o fluido correndo | 14E |
| Aproveitar os modelos do projeto antigo e ver o que falta | 14A |
| Procurar modelos prontos (GrabCAD, TraceParts) e modelar o resto no Blender | 14B |
| Modelos fiéis aos da vida real | 14B |
| Telas de monitoração reais dentro da planta | 14C |
| Tela cheia | 14A |
| Informação fácil de ver (texto sobre o sensor) | 14C |
| Abrir e fechar as válvulas manuais na cena | 14D |
| Ideias que surgirem durante o desenvolvimento | Quadro “Ideias durante a etapa”, no fim desta seção |

**Decisões** (aprovadas pelo autor em 28/12/2026 e registradas no descritivo)

- **D103, 3D como tela inicial:** a aba Processo abre em 3D. O sinóptico 2D continua a um clique (e por atalho), a escolha fica guardada no navegador, e quem não tem WebGL cai no 2D com um aviso. Muda a nota I5 de `docs/design/isa-101.md` e a T20 do mapa de telas.
- **D104, movimento na cena:** amplia a D59. Na cena 3D, água, vapor, fluxo, chama e rotores se movem sem parar, sempre em proporção à variável do processo, e o sinaleiro de alarme gira. Os números, as barras e as tendências continuam sem animação. Com “reduzir movimento”, o fluxo vira setas paradas.
- **D105, a cena mostra o processo real:** água, manômetro e visor de nível seguem o valor real; o mostrador do transmissor segue a medição. Com um sensor em falha (D89), os dois discordam, como numa planta de verdade, e o aluno diagnostica comparando. O servidor manda esses valores numa lista própria, fora do mapa Modbus e da gravação.
- **D106, válvulas manuais:** HV-101 (água), HV-102 (vapor), HV-103 (purga do tubulão) e HV-104 (gás) entram no `scenario.json` como componentes da física, operados pela IHM ou pela cena. O mestre não as comanda nem as lê, e o mapa Modbus não muda.
- **D107, arquivos 3D:** Babylon.js (Apache-2.0), baixado só quando o 3D abre. Os decodificadores de malha e textura saem do próprio site, e não da CDN do Babylon (D48). O `.glb` fica no Git; os `.blend` de origem, no Git LFS. Colisão pelo próprio Babylon, sem motor de física.

**Fora do escopo:** VR (Etapa 19), swell e fervura pelo modelo realista (Etapas 15 e 20), simulação de fluido (CFD) e som.

#### Etapa 14A — Base 3D

**Objetivo:** andar por uma maquete da casa de caldeira, provando o caminho inteiro do Blender ao navegador. *(Alterado em 28/12/2026: o inventário mostrou que os modelos do protótipo são CAD de terceiros, sem licença conhecida; a maquete é própria, feita por script com as medidas do cenário, e a 14B põe os equipamentos fiéis sobre ela.)*

**Escopo**

- Baixar os modelos do protótipo ([`Assets/Models`](https://github.com/Saulojo/IC_Proccess_Simulation/tree/main/Assets/Models): tubulão, válvula borboleta, sensor de vazão, bomba, tubos e a planta final texturizada, de 114 MB no Git LFS) e fazer o inventário: triângulos, texturas, escala, origem e autoria. Decidir peça a peça: aproveitar, corrigir ou trocar.
- Lista do que falta, comparando o inventário com os equipamentos da 14B.
- Roteiro repetível do `.blend` ao `.glb`: objetos nomeados `TAG_parte`, em metros, com malha e texturas comprimidas. Orçamento da cena: até 42 MB e 850 mil triângulos (eram 20 MB e 300 mil até 28/12/2026; com menos, o autor viu as peças com aspecto de massinha; e 750 mil até 29/12/2026, antes do quadro elétrico refeito e da sala de controle), dos quais até 150 mil para a caldeira, a peça principal. A meta pode ser passada quando a peça ganha qualidade visível, desde que o 3D fique em 60 fps no notebook de referência *(autor, 28/12/2026)*; o Quest tem o próprio ajuste na Etapa 19.
- `model.glb` servido com o cenário, com cache longo e endereço que muda quando o arquivo muda.
- Cena Babylon.js: luz e reflexos por imagem (PBR), sombras, piso, tela de carregamento com progresso e mensagem de erro com nova tentativa. A aba oculta para de desenhar.
- Câmera em primeira pessoa: WASD, mouse com *pointer lock*, correr, gravidade, degraus e colisão. Também uma câmera orbital, para toque e para quem não usa o modo jogo, e uma lista “Ir para” com os equipamentos, que funciona só com o teclado.
- **Tela cheia** por botão e atalho, com os avisos da planta dentro dela: pareamento, alarmes, perda de conexão e fim do tempo do visitante.
- Botão 2D/3D na aba Processo, com a escolha guardada.

**Validação**

- [x] O roteiro gera o mesmo `model.glb` duas vezes a partir do mesmo `.blend`; um teste confere nomes, tamanho e triângulos.
- [x] Inventário registrado, com a autoria de cada modelo confirmada pelo autor.
- [x] Primeiro carregamento em até 10 s numa conexão de 50 Mbit/s; recarregamento em até 3 s (cache).
- [x] As páginas sem 3D não baixam o Babylon, e o 3D não faz nenhuma requisição a outro domínio (teste automático).
- [ ] Não é possível atravessar equipamentos nem cair do piso (teste automático com percursos fixos e roteiro manual registrado). *(29/12/2026: o teste automático passa; falta o autor registrar o roteiro manual.)*
- [x] Em tela cheia, um pedido de pareamento e um alarme aparecem e podem ser respondidos.
- [x] Sem WebGL, a planta abre em 2D com aviso; trocar entre 2D e 3D 20 vezes não acumula memória.

#### Etapa 14B — Modelos fiéis

**Objetivo:** uma casa de caldeira que um profissional reconheça como real.

*(Reforçada em 28/12/2026: o autor viu a maquete da 14A e a recusou como aparência. O painel parecia de brinquedo, a FV-102 não se reconhecia, os tubos pareciam de massinha, o manômetro não tinha escala nem ponteiro, e a sala não parecia industrial. Da maquete ficam só a disposição, as vistas e a colisão; tudo o que se vê é refeito.)*

**Método**

- **Primeiro o detalhe, depois a otimização** *(autor)*: cada peça é aprovada em render, com a qualidade máxima, antes de ser reduzida para o navegador.
- **Equipamento é modelo CAD real**, e não forma montada por script. Script só para o que é repetitivo e tem medida de norma: tubos, flanges, parafusos, estrutura e telhas.
- **Material com textura de foto** (PBR, licença CC0) mais desgaste, sujeira nos cantos e marcas de uso. Nada de cor lisa.
- **Luz calculada no Blender** e gravada em textura: dá realismo e custa pouco no navegador, inclusive em placa de vídeo antiga.
- **Tudo o que indica, funciona:** ponteiro de manômetro, visor de nível, mostrador e luz de painel são peças separadas, com escala legível, ligadas ao valor da planta na 14C. Nenhum mostrador em branco.
- **Qualidade gráfica** alta, média, baixa e automática, escolhida pelo usuário (veio da 14E): resolução, sombras, reflexos, detalhe das malhas e tamanho das texturas.

**Escopo**

- De onde vem cada peça, nesta ordem *(pedido do autor, 28/12/2026)*: 1) modelo do protótipo; 2) modelo pronto, procurado primeiro no GrabCAD e no TraceParts; 3) modelagem no Blender, pela conexão MCP.
- Modelo pronto só entra com origem conhecida e uso público não comercial permitido. O autor e o endereço de cada um ficam em `docs/modelos-3d.md`, no GitHub, e não aparecem no site *(decisão do autor, 28/12/2026)*. O CAD original não vai para o repositório, só a malha convertida. Se a licença não permitir ou não for clara, a peça serve só de referência de forma, e o modelo é feito no Blender.
- Arquivos CAD (STEP e afins) são convertidos em malha e simplificados antes de entrar, sem logotipo nem nome do fabricante.
- Ficha de cada equipamento com fotos, catálogos e normas de referência (só como referência, com a fonte citada) e as dimensões. Medidas coerentes com o cenário: tubulão de 1,2 m por 4 m, vazões de até 4 kg/s de água e 5 kg/s de vapor, tubos dimensionados pela velocidade usual de cada fluido.
- Equipamentos: caldeira aquatubular compacta com tubulão, fornalha e queimador; bomba P-101 com motor, acoplamento e base; FV-101 (borboleta, com atuador e posicionador), FV-102 e FV-103; PSV-101 com descarga; transmissores LT, PT, FT-101 e FT-102 com tomadas, manifold e mostrador; chaves de nível e pressostato; manômetro PI-101 e visor de nível LG-101; válvulas manuais HV-101 a HV-104, com volante; painel elétrico com IHM.
- Tubulação toda nova *(pedido do autor, 28/12/2026: a do protótipo não serve)*, com flanges, parafusos e juntas, parede com espessura e interior próprio, dividida em trechos nomeados para a água, o vapor e o gás da 14E.
- Instalação em volta: suportes, isolamento térmico e setas de fluxo; plataforma e escada até o tubulão; eletrocalhas e plaquetas com a tag.
- Galpão industrial em volta da caldeira *(pedido do autor, 28/12/2026)*: estrutura metálica com pórticos e tesouras, telhas e fechamento lateral, portão, janelas altas e ventilação, piso de concreto com bases, canaletas e faixas de segurança, iluminação industrial, extintores e sinalização, e o exterior visto pelas aberturas.
- Cores de tubulação pela norma brasileira (ABNT NBR 6493, a conferir na edição em vigor). Nenhuma marca real nos equipamentos.
- Interior modelado onde a vista em corte vai mostrar: tubulão, tubos, corpo e disco das válvulas, rotor da bomba.
- Texturas novas para todas as peças, em vez das do protótipo: materiais PBR com desgaste moderado e níveis de detalhe para as peças pesadas.

**Validação**

- [ ] Toda tag da tabela da caldeira do descritivo tem objeto na cena, e todo objeto animado existe com o nome previsto (teste automático).
- [ ] Todo modelo de terceiros está em `docs/modelos-3d.md`, com autor, endereço e licença.
- [ ] Todo instrumento que indica tem escala legível e a parte móvel separada; nenhuma superfície de equipamento com cor lisa.
- [ ] As quatro opções de qualidade gráfica mudam a cena sem recarregar a página, e a escolha fica guardada.
- [ ] Ficha de cada equipamento com fonte, dimensão de referência e dimensão do modelo; diferença de até 5% nas dimensões principais.
- [ ] Cena dentro do orçamento da 14A; o que passar da meta de triângulos está justificado e mantém 60 fps no notebook de referência.
- [ ] Capturas de cada equipamento e da vista geral, ao lado das referências, **aprovadas pelo autor** antes da 14C.

#### Etapa 14C — Planta viva, instrumentos e telas

**Objetivo:** a cena se move com a planta, e qualquer informação está à mão.

**Escopo**

- Bloco `visual` no `scenario.json`, no esquema e no validador: liga cada objeto ao seu sinal (posição → rotação do disco e da haste, bomba → rotação do rotor, pressão → ponteiro, nível → altura da água). Cenário novo sem código novo (D04).
- Lista de sinais reais do processo no WebSocket para a cena (D105), com nova versão do protocolo.
- Interpolação entre os estados recebidos, sem saltos, inclusive ao reiniciar, pausar e reconectar.
- **Rótulos sobre os instrumentos:** tag, valor e unidade, sempre voltados para a câmera, legíveis de longe e sem se sobrepor. Três modos: todos, só o apontado, nenhum. Alarme, falha e FORÇADO aparecem no rótulo com forma e texto, nunca só com a cor.
- Apontar destaca o equipamento; clicar (ou `E`) abre o detalhe que a IHM já tem.
- **Telas de monitoração reais:** mostrador dos transmissores com o valor ao vivo; manômetro com o ponteiro na pressão real e visor com o nível real; painel com uma IHM de campo ligada e lâmpadas de verdade (bomba ligada, falha, alarme), com sinóptico, tendências e alarmes. Clicar no painel aproxima a câmera e permite usar a tela.
- Sinaleiro de alarme na cena; faixa de alarmes, estado do mestre e distúrbios em painéis sobre a cena, com os componentes da D2.

**Validação**

- [ ] Nível visual e nível simulado diferem menos de 1% da altura (teste automático por um gancho de depuração).
- [ ] O ângulo do disco de FV-101 corresponde à posição real, com erro < 1°.
- [ ] Num degrau de comando, nenhum objeto salta entre dois quadros, e a cena acompanha o estado recebido com atraso de até 150 ms.
- [ ] Rótulo, mostrador, IHM de campo e sinóptico 2D mostram o mesmo valor no mesmo instante (teste automático).
- [ ] Com LT-101 travado por falha, o mostrador para, e o visor de nível segue o processo.
- [ ] Um cenário de teste com outro bloco `visual` anima outros objetos sem mudar código; bloco inválido é recusado com o caminho do campo.
- [ ] Da entrada da planta, o valor de qualquer instrumento é lido em até 2 ações (roteiro registrado).

#### Etapa 14D — Válvulas manuais

**Objetivo:** abrir e fechar as válvulas manuais com as próprias mãos, com efeito real na planta.

**Escopo**

- HV-101 (bloqueio da água), HV-102 (bloqueio do vapor) e HV-104 (bloqueio do gás), que começam abertas, e HV-103 (purga do tubulão), que começa fechada. A purga acrescenta uma saída de água ao balanço do tubulão, com a fonte da equação citada.
- Interação: apontar para o volante e girar com o mouse, com a roda ou por teclas; o volante e a haste acompanham a posição que vem do servidor. Pelo 2D e pelo teclado também se opera.
- Quem opera segue as regras de hoje: qualquer pessoa com acesso, menos o professor observando (D91). Cada manobra entra no log, com o autor.
- Plantas salvas e ensaios gravados antes das válvulas continuam funcionando.
- Guia da caldeira com as válvulas e ensaios sugeridos.

**Validação**

- [ ] Com as válvulas na posição inicial, as medições são idênticas, bit a bit, às de antes desta subetapa.
- [ ] Fechar HV-101 com a bomba ligada leva FT-101 a zero e o nível a cair; fechar HV-102 sobe a pressão até a PSV-101 abrir; abrir HV-103 baixa o nível; fechar HV-104 apaga o queimador.
- [ ] Balanço de massa com a purga aberta: resíduo relativo < 1e-9.
- [ ] Mapa Modbus sem nenhuma mudança (teste contra o mapa exportado antes).
- [ ] Uma planta salva e uma gravação feitas antes desta subetapa abrem e reproduzem com o mesmo resultado.
- [ ] Duas pessoas veem o mesmo volante girar; o servidor recusa a manobra do professor observador; o log mostra o autor.

#### Etapa 14E — Água, vapor, fluxo e vista em corte

**Objetivo:** ver o processo acontecer por dentro, com aparência realista.

**Escopo**

- **Botão “Ver o fluido”** (e atalho): as paredes ficam translúcidas e mostram a água e o vapor correndo por dentro, na planta inteira ou só no equipamento apontado. Um segundo modo corta o equipamento por um plano que se arrasta. A transição é gradual.
- **Fluxo nas tubulações:** velocidade proporcional à vazão, com sentido visível; água, vapor e gás se distinguem; tubo sem vazão fica parado e tubo vazio aparece vazio.
- **Água do tubulão:** superfície com ondas, reflexo e refração na altura do nível; agitação maior com mais vazão de entrada e mais calor; respingo e espuma onde a água entra.
- **Fervura e vapor:** bolhas proporcionais ao vapor gerado; vapor na saída de FV-103; jato forte quando a PSV-101 abre; purga pela HV-103.
- **Queimador:** chama proporcional ao combustível, vista pelo visor da fornalha.
- Os efeitos seguem os níveis de qualidade da 14B.
- Todos os efeitos são locais: só leem o estado recebido e nunca alteram a planta (D01).

**Validação**

- [ ] Na vista em corte, a superfície da água difere menos de 1% da altura do nível simulado (teste automático).
- [ ] Num roteiro (degrau de combustível, abertura de FV-103, abertura da PSV-101), bolhas, vapor e fluxo mudam visivelmente em até 0,5 s depois de a variável mudar, sem salto.
- [ ] Com vazão zero, não há animação de fluxo; com a bomba desligada, o rotor fica parado; com a planta pausada, tudo para.
- [ ] Com “reduzir movimento”, o sentido e a existência do fluxo continuam visíveis sem animação.
- [ ] Vídeo curto de cada efeito, ao lado de uma referência real, aprovado pelo autor.

#### Etapa 14F — Presença, desempenho e abertura em 3D

**Objetivo:** o 3D vira a tela inicial da planta, rápido e estável, no site publicado.

**Escopo**

- Outras pessoas da planta como avatares simples, com o nome; o professor aparece como observador. A posição passa pelo servidor só para ser repassada: não é gravada nem entra no estado da planta.
- A planta passa a abrir em 3D (D103), com uma ajuda curta dos controles na primeira vez.
- Desempenho medido no notebook de referência e ajustes; revisão de acessibilidade; guia “Andar pela planta em 3D” e imagens da documentação refeitas.
- Publicação na VM e medição do primeiro carregamento pela internet.

**Validação**

- [ ] Pelo menos 60 fps no notebook de referência (definido e registrado na 14A), com a IHM aberta, os rótulos e “Ver o fluido” ligados.
- [ ] Com duas pessoas na mesma planta, cada uma vê o avatar da outra se mover.
- [ ] Os avatares gastam no máximo 10 kbit/s por pessoa vista, e 30 plantas continuam abaixo de 50% de um núcleo (medido na VM).
- [ ] Teste de captura de tela no Playwright estável, em 3D e com a vista em corte.
- [ ] Os testes de ponta a ponta e de acessibilidade das etapas anteriores continuam passando, e tudo o que se opera na cena também se opera pelo teclado.
- [ ] Uma planta aberta no site publicado entra direto em 3D, dentro dos tempos de carregamento da 14A.
- [ ] Todos os pedidos do quadro do início desta etapa conferidos com o autor, um a um.

#### Ideias durante a etapa

Ideia nova entra aqui antes de virar código, com a subetapa que a recebe ou o motivo de ficar para depois. Se mudar o prazo ou o orçamento de desempenho, o autor decide antes.

| Data | Ideia | Destino |
| --- | --- | --- |
| 28/12/2026 | O mostrador do transmissor obedece à configuração, como na vida real: valor na unidade escolhida, % da faixa ou corrente do laço (mA), mudado inclusive pelo PACTware *(pedido do autor)*. | 14C: o modo do mostrador é um parâmetro do instrumento no servidor, igual para todos os que olham, e o mostrador o segue. A escrita pelo PACTware vem com a etapa do HART. A conferir lá: o DTM genérico "Generic H7" pode não ter tela para isso, porque nos transmissores reais essa opção costuma ficar no DTM do fabricante; a troca de unidade (comando 44) ele tem. |
| 28/12/2026 | A chama do visor da fornalha (`Q-101_chama`) se mexe e acompanha o queimador: apagada com FV-102 fechada, maior com mais gás. | 14E, com a água, o vapor e a chama. Até lá, a imagem é fixa. |
| 29/12/2026 | Galpão moderno, das fotos de referência do autor, no lugar do clássico: piso epóxi, painéis isolantes, teto treliçado e sala de controle em que se entra. O clássico fica guardado para uma volta (`tools/models/README.md`) *(decisão do autor)*. | Feito na 14B. |
| 29/12/2026 | As luzes do quadro que piscam na vida real (RUN, LINK e DADOS da remota) piscam na cena *(pedido do autor)*. | Feito na 14B, com ritmo próprio. Na 14C, LINK e DADOS passam a seguir a conexão do mestre Modbus. |
| 29/12/2026 | O telão e os monitores da sala de controle, e a IHM do quadro, mostram a planta ao vivo. | 14C, que já prevê telas de monitoração reais. Até lá, a imagem é fixa. |
| 29/12/2026 | Um amigo do autor procura modelos melhores, com a lista de `docs/modelos-3d-pesquisa.md`. | 14B, se algum compensar a troca. |

### Etapa 15 — Modelo realista da caldeira

**Objetivo:** trocar o modelo v1 pelo de Åström & Bell com IAPWS-IF97, validado, sem mudar o mapa de I/O.

**Depende de:** Etapa 4 (pode correr em paralelo com as Etapas 5 a 14).

**Escopo**

- Propriedades da água e do vapor pela IF97 (no mínimo as regiões 1, 2 e 4): comparar uma biblioteca existente (ex.: CoolProp, licença MIT) com implementação própria em C#; decidir e registrar.
- Componente tubulão de Åström & Bell, com quatro estados: volume total de água, pressão, título de vapor nos risers e volume de vapor sob o nível.
- Validar primeiro com os parâmetros do artigo; depois criar e documentar a parametrização de uma caldeira didática.
- Implementação de referência independente em Python, com integrador de passo variável (`tools/`).
- Faixas dos instrumentos e estado inicial em regime permanente.
- As válvulas manuais (14D) e os sinais que animam a cena (14C) continuam valendo com o modelo novo.

**Validação**

- [ ] IF97 reproduz os valores das tabelas de verificação da IAPWS em todos os dígitos publicados (erro relativo < 1e-8).
- [ ] Resíduos de massa e energia < 1e-6 (relativo) em 1 hora simulada.
- [ ] Partindo do regime permanente, sem perturbação, o estado varia menos de 0,01% em 10 minutos.
- [ ] Degrau de vapor: o nível sobe antes de cair (swell); degrau de água: shrink. Formas comparadas às figuras de Åström & Bell (2000).
- [ ] C# (RK4, 10 ms) contra Python (passo variável, tolerância 1e-10): erro máximo < 0,5% em nível e pressão nos ensaios de degrau.
- [ ] 30 plantas com o modelo v2 continuam abaixo de 50% de um núcleo.
- [ ] Um programa de mestre feito na Fase 1 continua funcionando sem mudar endereços.

### Etapa 16 — Núcleo HART e modelo de instrumento

**Objetivo:** instrumentos HART simulados completos, testados sem rede.

**Depende de:** Etapas 2 e 4.

**Escopo**

- Codificação e decodificação de quadros independente do transporte: preâmbulos, delimitadores curto e longo, endereço, contagem de bytes, status e checksum.
- Comandos da tabela do descritivo para transmissores, com as respostas de erro previstas (comando não implementado, parâmetro inválido etc.).
- Modelo de instrumento: PV, faixa, unidade, amortecimento, corrente, corrente fixa, trim, tag, mensagem, bit de configuração alterada e falhas.
- Efeitos na planta pela imagem de I/O: faixa → contagens; amortecimento → filtro; corrente fixa → valor forçado.
- Instrumentos declarados no `scenario.json`.
- Leitor de quadros a partir de um fluxo de bytes (para a ponte serial): acha o início pelos preâmbulos e delimitador, aceita quadros que chegam em pedaços e descarta lixo.

**Validação**

- [ ] Vetores de teste de quadros (gravados do PACTware na prova de conceito da Etapa 2) codificados e decodificados byte a byte.
- [ ] Checksum errado ou quadro truncado: nenhuma resposta e nenhuma exceção.
- [ ] Faixa de LT-101 alterada de 0–2 m para 0–1 m com nível em 0,5 m: no formato 0–27648, o valor no Modbus passa de 6912 para 13824.
- [ ] Amortecimento de 2 s: a resposta a degrau atinge 63,2% em 2 s (erro < 2%).
- [ ] Corrente fixa em 12 mA: o Modbus mostra 13824 até sair do modo.
- [ ] O bit de configuração alterada sobe após uma escrita e desce com o comando 38.

### Etapa 17 — HART serial e PACTware (conforme o portão da Etapa 2)

**Objetivo:** o PACTware configura os instrumentos de cada planta pela ponte serial do site (com0com + Web Serial), no escopo definido pelo resultado do portão de decisão da Etapa 2.

**Depende de:** Etapas 2 (resultado do portão), 7 (WebSocket), 11 (papéis) e 16.

**Escopo comum**

- Na aba “Instrumentos” da planta, botão “Conectar porta serial” (Chrome e Edge): a Web Serial abre a COM virtual e o navegador repassa os bytes pelo WebSocket da planta ao núcleo HART da Etapa 16, sem interpretar HART.
- Os quatro instrumentos respondem em multidrop, cada um no seu endereço de polling, para o PACTware encontrar todos pela mesma porta.
- Parâmetros da serial e da revisão HART definidos na Etapa 2.
- Permissões pelos papéis da Etapa 11: dono e operador conectam a porta serial; observador não.
- Aviso na tela quando o navegador não tem Web Serial, com link para o configurador web.
- Eventos HART visíveis na IHM e no log (ex.: “faixa de LT-101 alterada pelo PACTware”).
- Guia `docs/guias/pactware.md`, que inclui a instalação do com0com (a partir do rascunho da Etapa 2).

**Por resultado do portão**

- **A:** a ponte serial é o caminho do PACTware; o guia está completo; o HART-IP fica como extensão.
- **B:** mesma ponte; o guia explica o limite de latência e os ajustes do DTM; a extensão HART-IP entra na fila logo depois desta etapa.
- **C:** a etapa começa pela prova HART-IP descrita no portão e só a implementa (porta por planta e pareamento da Etapa 6) se ela passar; senão, sai do plano, conforme registrado na D09.

**Validação**

- [ ] (Resultados A ou B) O PACTware, pela ponte serial, encontra os quatro instrumentos, lê a PV e muda faixa e amortecimento; o efeito aparece no Modbus e na IHM.
- [ ] Com duas plantas abertas em PCs diferentes, cada PACTware só enxerga os instrumentos da própria planta.
- [ ] Fechar a aba ou desconectar a porta não afeta a planta nem o Modbus; o PACTware apenas perde a comunicação.
- [ ] Um observador não consegue conectar a porta serial.
- [ ] Teste automático da ponte: um fluxo de bytes gravado do PACTware, entregue em pedaços de tamanhos variados, gera as mesmas respostas.
- [ ] O escopo executado bate com o resultado registrado na D09.

### Etapa 18 — Configurador HART web

**Objetivo:** configurar os instrumentos pelo próprio site, sem instalar nada. É o caminho HART garantido, qualquer que seja o resultado da Etapa 2.

**Depende de:** Etapas 7 e 16.

**Escopo**

- Aba “Instrumentos”: lista, leitura de variáveis, edição de tag, faixa, unidade e amortecimento, corrente fixa (teste de malha), trim e falhas (professor).
- O configurador fala HART de verdade: o navegador envia comandos HART pelo WebSocket ao núcleo da Etapa 16, nunca altera a planta direto.
- Permissões pelos papéis da Etapa 11: dono e operador alteram; observador só lê.
- Modo didático: quadros enviados e recebidos em hexadecimal, com os campos decodificados.
- No resultado C do portão, cobre todos os comandos da tabela do descritivo.

**Validação**

- [ ] Todo parâmetro editável pelo PACTware na Etapa 17 (ou, no resultado C, toda a tabela de comandos) é editável no configurador, com o mesmo efeito.
- [ ] O modo didático mostra quadros idênticos aos vetores de teste da Etapa 16.
- [ ] Playwright: mudar a faixa de LT-101 altera o valor no Modbus como esperado.
- [ ] Teste de malha no formato 0–27648: corrente fixa em 4, 12 e 20 mA aparece no mestre como 0, 13824 e 27648.
- [ ] Um observador não consegue alterar nenhum parâmetro.

### Etapa 19 — Realidade virtual

**Objetivo:** a mesma planta em VR no navegador do Meta Quest, como opção do usuário.

**Depende de:** Etapa 14.

**Escopo**

- Botão “Entrar em VR” (WebXR pelo Babylon.js), exibido só quando há suporte.
- Locomoção por teleporte (padrão) e contínua (opcional), com vinheta de conforto.
- Interação: apontar para instrumentos e girar as válvulas manuais (14D); painel flutuante da IHM (Babylon GUI, com os tokens da Etapa D2); controle do distúrbio.
- Ajustes de desempenho para o Quest: níveis de detalhe, texturas e sombras.

**Validação**

- [ ] No Meta Quest disponível no laboratório: entra em VR e mantém pelo menos 72 fps por 10 minutos (medido).
- [ ] O teleporte funciona e não atravessa equipamentos.
- [ ] O painel em VR mostra os mesmos valores da IHM web, e mudar o distúrbio em VR afeta a planta.
- [ ] Sem headset, o site funciona como na Etapa 14, sem erros no console.
- [ ] Teste em desenvolvimento com emulador WebXR registrado.
- [ ] Orçamento de desempenho no Quest (fps, tempo de quadro, memória) medido e registrado, como base para a Etapa 20.

### Etapa 20 — Efeitos com o modelo realista e em VR (Marco 3)

*(Alterada em 28/12/2026: a água, o fluxo, a vista em corte, os rótulos e os níveis de qualidade passaram para a Etapa 14, a pedido do autor.)*

**Objetivo:** os efeitos da Etapa 14 passam a mostrar a física do modelo realista e funcionam no Quest.

**Depende de:** Etapas 14, 15 (fervura e swell vêm da física) e 19 (orçamento de desempenho no Quest).

**Escopo**

- **Swell e shrink:** a superfície sobe cheia de bolhas quando a pressão cai e desce quando ela sobe, com o volume de vapor sob o nível vindo do modelo da Etapa 15.
- **Fervura:** bolhas proporcionais ao calor transferido e ao título de vapor nos risers, na GPU quando houver WebGPU.
- **Vista em corte em VR:** alterna por um botão do controle.
- **Perfil de qualidade do Quest**, a partir do orçamento medido na Etapa 19.
- **Instrumento em falha** destacado na cena quando a falha é avisada (D89).
- Todos os efeitos são locais e cosméticos: só leem o estado recebido do servidor e nunca alteram a planta.

**Fora do escopo:** simulação de fluido real (CFD ou partículas físicas da água) e som.

**Validação**

- [ ] Num degrau de vapor, a vista em corte mostra o nível subindo antes de cair, coerente com a tendência na IHM.
- [ ] Com o modelo realista, a superfície da água na vista em corte difere menos de 1% da altura do nível simulado (teste automático).
- [ ] A vista em corte alterna pelo botão da IHM, pelo atalho de teclado e pelo controle de VR.
- [ ] Com os efeitos ligados: pelo menos 60 fps no notebook de referência na qualidade alta e pelo menos 72 fps no Quest no perfil Quest.
- [ ] Teste de captura de tela estável com a vista em corte ligada.
- [ ] Marco 3 registrado na linha “Estado atual” do descritivo.

## Fase 4 — CLP no navegador

Ao fim da Fase 4, o usuário programa a planta em Ladder ou FBD no próprio site, sem precisar de nenhum mestre externo. É o Marco 4. Esta fase só começa com as Fases 1 a 3 concluídas.

### Etapa 21 — Runtime de soft-PLC

**Objetivo:** executar programas Ladder e FBD no servidor, no mesmo laço da planta.

**Depende de:** Etapa 5 (e caldeira v2 da Etapa 15 para o teste de malha).

**Escopo**

- Representação intermediária de programas e leitura de um subconjunto de PLCopen XML (LD e FBD).
- Instruções: contatos NA e NF; bobinas normal, set e reset; TON, TOF, TP, CTU, CTD; comparações; MOVE; aritmética; `NORM_X`/`SCALE_X`; bloco PID didático.
- Ciclo de varredura (ler entradas, executar, escrever saídas) sincronizado com o passo da planta, a cada 10 ms ou múltiplo configurável.
- Tags mapeadas na imagem de I/O (`%I`, `%Q`, `%IW`, `%QW`). O soft-PLC aparece no monitor como um mestre (autor “soft-PLC”) e segue a regra de mestres da planta (um por vez ou vários).
- Carregar, iniciar, parar e consultar variáveis pela API.
- Decisão registrada: runtime próprio ou integração com o OpenPLC (licença GPL).

**Validação**

- [ ] Programas de teste em PLCopen XML (selo de partida, temporizador, contador, malha PI de nível) carregam e executam com os resultados esperados.
- [ ] Temporizadores IEC com erro de no máximo um ciclo de varredura.
- [ ] A malha PI de nível no soft-PLC estabiliza a caldeira v2 no setpoint.
- [ ] Mesmas entradas geram o mesmo resultado bit a bit (soft-PLC e planta determinísticos juntos).
- [ ] No modo “um mestre por vez”, o soft-PLC ativo bloqueia mestres externos, e vice-versa.
- [ ] Um arquivo exportado do CODESYS ou do OpenPLC Editor, dentro do subconjunto suportado, é importado.

### Etapa 22 — Editor Ladder

**Objetivo:** escrever, salvar e executar programas Ladder pelo navegador.

**Depende de:** Etapas 11 e 21.

**Escopo**

- Editor em grade (React e SVG): redes, contatos, bobinas, blocos (temporizadores, contadores, comparações, MOVE) e ramos paralelos.
- Tabela de tags com tipos e endereços; validação durante a edição.
- Salvar na conta e abrir em PLCopen XML; baixar o arquivo; compartilhar com os mesmos papéis das plantas; o professor pode distribuir um programa-base numa atividade.
- Modo online: enviar ao soft-PLC, rodar e parar, e ver os estados ao vivo (contatos energizados em destaque).
- Desfazer e refazer; copiar e colar.

**Validação**

- [ ] Os programas de teste da Etapa 21, recriados no editor, geram a mesma representação intermediária.
- [ ] Do envio ao estado ao vivo na tela: atraso menor que 2 s.
- [ ] Erros (bobina sem condição, tag inexistente) aparecem antes do envio.
- [ ] Playwright: montar um selo de partida da bomba e ver P-101 ligar na planta.
- [ ] Um arquivo salvo abre de novo sem perda.

### Etapa 23 — Editor FBD (Marco 4)

**Objetivo:** o mesmo da Etapa 22, em diagrama de blocos de função.

**Depende de:** Etapa 22 (reaproveita tags, modo online e persistência).

**Escopo**

- Editor de blocos e ligações: lógicos, aritméticos, comparação, temporizadores, `NORM_X`/`SCALE_X` e PID.
- Ordem de execução explícita e detecção de laços algébricos.
- PLCopen XML (FBD) e modo online com valores nas ligações.

**Validação**

- [ ] A malha PI de nível feita em FBD tem a mesma resposta da feita em Ladder.
- [ ] Um laço algébrico é detectado e explicado antes do envio.
- [ ] Os valores nas ligações atualizam a pelo menos 5 Hz.
- [ ] Teste Playwright de ponta a ponta com um programa FBD.
- [ ] Marco 4 registrado na linha “Estado atual” do descritivo.

## Extensões sob demanda

Estas entregas ficam fora da sequência principal. Quando uma for escolhida, ela vira uma etapa numerada aqui, com escopo e critérios de validação no mesmo formato.

| Extensão | Para que serve | Pré-requisito |
| --- | --- | --- |
| Segundo cenário 3D (ex.: tanques acoplados ou trocador de calor) | Provar, com 3D, que um cenário novo não exige código novo | Marco 3 |
| PWA e publicação na Meta Quest Store (Bubblewrap) | Instalar como aplicativo no PC e no Quest, a partir do próprio site | Marco 3 |
| Aplicativo desktop (Tauri) com servidor embutido | Uso sem internet e sem o servidor publicado, com IP e porta locais escolhidos pelo usuário | Marco 3 |
| HART-IP para o PACTware e outras ferramentas | Acesso pelo DTM HART-IP, sem COM virtual, e por ferramentas como o cliente da FieldComm; prioritária se o portão da Etapa 2 der resultado B | Etapa 17 |
| Driver S7 para o PLCSIM comum | Usuários de TIA Portal sem PLCSIM Advanced nem CLP real | Marco 1 |
| Som ambiente (bomba, vapor, queimador, buzina de alarme) | Imersão e ambientação | Etapa 20 |
| Posicionadores HART nas válvulas | Diagnóstico de válvula (curso, atrito) por HART | Etapa 17 |
| Novos idiomas | Adicionar um arquivo de idioma e revisar | Etapa 13 |
| Login pela conta da universidade (SSO) | Entrar com o usuário institucional, além do e-mail e login social | Etapa 10 |
