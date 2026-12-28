# Validação — Etapa 12: Turmas e painel do professor

> **Concluída em 28/12/2026**, com a confirmação do autor. Os cinco critérios foram verificados, o de desempenho também na VM; as decisões são a D87 a D97. Publicada em <https://instrumentalab.com> no mesmo dia.

- Branch: `etapa-12-turmas`
- Evidências: `docs/validacao/etapa-12/` e `docs/validacao/img/etapa-12-*.png`

## Ambiente

| Item | Versão |
| --- | --- |
| Local | Windows 11 Pro 10.0.26300, 24 processadores lógicos, .NET SDK 10.0.405, Node 26.13.0, PostgreSQL 16.16 (só os programas; cada rodada cria o seu servidor) |
| Dependências novas | Nenhuma, no servidor nem no site |

## Partes e commits

| Parte | Commit | O quê |
| --- | --- | --- |
| Decisões | `f8a0884` | D87 a D97 |
| A | `5800320` | Quatro falhas de instrumento e gravação no formato 4 |
| B | `e6de3ca` | Turmas, equipes, atividades e as plantas delas (migração `Classes`) |
| C | `023790a` | Observador, painel ao vivo, injeções, encerrar, reiniciar e exportar (WebSocket versão 7) |
| D | `ff4d9e1` | Telas T16 a T19, modo observador, guia "Turmas" |
| E | `55a3d09`, `a7d2d32` | `simrun carga-turma`, medidas no PC e na VM e esta validação |

## Critérios

| # | Critério | Como foi verificado | Resultado |
| --- | --- | --- | --- |
| 1 | Com 30 plantas, o painel atualiza em até 2 s sem passar a meta de CPU | `simrun carga-turma` contra o servidor de verdade: 30 contas, cada aluno com a planta, a página e um mestre Modbus ligados. Cada medida vai do aluno pausar ou retomar até o painel mostrar | Passa. No PC, máximo de 989 ms e CPU de 26,8% de um núcleo (meta: 50%). Na VM, máximo de 1.010 ms e CPU de 35,6% e 34,8% em duas rodadas; na primeira, com o servidor recém-iniciado, 54,6% (ver "Na VM") |
| 2 | Uma falha injetada em todas chega a todas em até 1 s | Mesmo ensaio, do pedido do professor até cada mestre ler −691 em LT-101, em 5 rodadas de 30 plantas | Passa: máximo de 124 ms no PC e de 161 ms na VM |
| 3 | Alunos de outra turma e plantas pessoais não aparecem | `ThePanel_ShowsOnlyThePlantsOfTheActivity`: dois professores, uma aluna nas duas turmas, outra turma do mesmo professor e uma planta pessoal aberta. `TheTeacher_ObservesARunningPlant_WithoutCommandingIt` confere cada rota e o WebSocket da planta | Passa |
| 4 | Um arquivo por planta, com o nome do aluno ou da equipe | `TheExport_HasOneFilePerPlant_NamedAfterTheGroup`: nomes repetidos, com caracteres inválidos e aluno que não abriu a planta; um CSV do ZIP é reproduzido e sai idêntico. No ensaio, 30 arquivos com os 30 nomes | Passa |
| 5 | Playwright: criar turma, aluno entrar, criar atividade, injetar falha e o aluno ver o alarme | `web/e2e/classes.spec.ts`, com três navegadores e um mestre Modbus: além do pedido, a aluna que ainda não tinha aberto a planta já encontra a falha, um distúrbio dispara o PSH-101, o professor observa sem comandar, exporta e encerra | Passa |

A injeção que espera pelas plantas fechadas, pedida pelo autor (D92), tem teste próprio: `InjectingInAll_AlsoReachesHibernatedAndUnopenedPlants_WhenTheyOpen`. Ele confere também que reabrir a planta não repete o que ela já recebeu, e que retirar de todas alcança as fechadas.

## Números

| Medida (`carga-turma-30-pc.json`) | Resultado |
| --- | --- |
| 30 alunos abrindo a planta ao mesmo tempo | 425 ms até a última |
| Mensagem do painel | 9,4 kB por segundo; intervalo máximo de 1.018 ms |
| Atraso do passo | p99 de 0,71 ms, máximo de 15,4 ms, nenhum ciclo descartado |
| Memória do processo | 211 MB |
| ZIP da turma | 30 arquivos, 2,7 MB, em 103 ms |
| Gravação do ensaio | **17,4 MB por hora por planta** |

| Suíte (PC, 28/12/2026) | Resultado |
| --- | --- |
| `dotnet test` | 694 de 694 |
| `npx vitest run` | 237 de 237 |
| `npm run lint` | sem erros |
| Telas com o axe | 65 de 65, 15 delas novas; sem comparar capturas, que é só no Linux do CI |
| `npm run e2e` | 21 de 21. Na rodada completa, um teste da Etapa 7 ainda esperava o formato 3 da gravação; corrigido, passou na repetição |

CI: [rodada 52353977908](https://github.com/Saulojo/instrumenta/actions/runs/52353977908) (commit `af8070f`), em Windows, Linux x64 e Linux ARM, com as telas comparadas às capturas de referência. As capturas (15 novas e 11 mudadas) saíram da [rodada 52351893620](https://github.com/Saulojo/instrumenta/actions/runs/52351893620) e foram conferidas antes de entrar.

### Na VM

Em 28/12/2026, na VM de produção (B2ats v2: 2 vCPU, 1 GiB), com o pacote do commit `af8070f`, num servidor e num banco temporários, só no loopback, sem planta aberta na produção. Os alunos simulados rodaram na própria VM. No fim, tudo o que era temporário foi apagado; a produção não reiniciou e ficou com as mesmas contas, plantas e ensaios.

| Alunos | Painel (máx.) | Injeção em todas (máx.) | CPU do servidor (de um núcleo) | Atraso do passo p99 | Mestres que caíram |
| --- | --- | --- | --- | --- | --- |
| 30, servidor recém-iniciado | 988 ms | 161 ms | **54,6%** | 1,51 ms | 0 |
| 30, aquecido (duas rodadas) | 1.010 e 991 ms | 68 e 71 ms | 35,6% e 34,8% | 1,22 e 1,20 ms | 0 |
| 60 | 995 ms | 69 ms | 49,1% | 1,64 ms | 0 |
| 100 | 977 ms | 70 ms | 63,0% | 1,79 ms | 0 |

- A primeira rodada passou da meta de CPU. A mesma carga, repetida no servidor já em uso, ficou em 35% nas duas vezes. A causa provável é o .NET compilando o código no primeiro minuto depois de subir.
- De onde vem a CPU, com 30 alunos (`parcelas-30-vm.log`): só as plantas, 5,9%; com os mestres, 30,4%; com o painel, 30,3%; com as páginas dos alunos, 35,0%. **O painel não pesa.** Os mestres do ensaio são mais rápidos que os da Etapa 9A: leem a cada 50 ms.
- Cada rodada durou cerca de 1 minuto. Uma aula inteira com 100 plantas não foi medida, e a VM tem CPU de base limitada (20% por vCPU, com créditos para picos).

Para repetir o ensaio, com um servidor local (na pasta `web`, depois de `npm run build`):

```powershell
$env:Accounts__Limits__AttemptsPerMinute = "2000"; $env:Accounts__Limits__MailRequestsPerHour = "2000"
$env:Simulation__Modbus__PortRangeStart = "17500"; $env:Simulation__Modbus__PortRangeEnd = "17599"
node e2e/server.mjs 5300 5301 "$env:TEMP\turma-correio"
```

```powershell
dotnet run -c Release --project server/src/Instrumenta.SimRun -- carga-turma --servidor http://127.0.0.1:5300 --correio "$env:TEMP\turma-correio"
```

## Achados

- **O ensaio ocupa mais disco do que o estimado no plano** (10 MB por hora). O heartbeat muda a cada varredura do mestre, e cada mudança é uma linha. Uma turma de 30 em 2 horas de aula grava cerca de 1 GB, num disco de 64 GB. No ZIP, o mesmo conteúdo fica com cerca de um terço do tamanho. A compactação virou a Etapa 12B do plano.
- **As primeiras rodadas com 100 alunos falharam por defeito do ensaio, e não do servidor.** Mestres e páginas simulados congelavam sem erro: o ensaio reservava 4 MB por página e passava do limite de memória dado a ele na VM. Corrigido, os 100 passaram; e uma parte do ensaio que pare agora o reprova na hora.
- **O painel não pode contar como espera o que a planta já recebeu.** A primeira versão contava, para uma planta hibernada, as injeções de antes de ela hibernar. A planta agora guarda no banco a última que recebeu (`InjectionCursor`), antes de a migração ser publicada.
- **O CSV do aluno entregava a falha escondida.** Com o diagnóstico ligado, ele pode baixar o ensaio com a atividade aberta, e a coluna `LT-101_fault` dizia tudo. Agora o arquivo dele sai no formato 3, sem as colunas, sem as linhas que só marcavam a mudança e sem a falha no estado inicial, e continua reproduzível (`TheStudentsCsv_DoesNotRevealAHiddenFault_UntilTheActivityCloses`). Encerrada a atividade, ele baixa o arquivo inteiro.
- **O bloco de diagnóstico e o CSV mostram o processo, e não o instrumento.** É o que os torna úteis e o que entregaria a falha numa avaliação; por isso a D90 os trava juntos.

## Diferenças em relação ao protótipo

- "Nova atividade" abre num diálogo, e não num painel lateral, e a mesma tela edita a atividade.
- Não há a aba "Ensaios" da turma: a exportação fica no painel e no menu de cada atividade.
- A tendência de cada cartão começa quando o professor abre o painel.

## Publicação na VM

Em 28/12/2026, com o pacote `instrumenta-0.1.0-eef246c7-linux-x64` (commit do merge do pull request), por `deploy/atualizar.sh`, sem nenhuma planta aberta:

| O quê | Resultado |
| --- | --- |
| Backup antes | `instrumenta-20261228T185440Z.dump`, na VM e no Azure |
| Migração `Classes` | Aplicada; 2 contas, 2 plantas e 5 ensaios antes e depois |
| Limite de plantas (D95) | De 40 para 100 em `/etc/instrumenta/instrumenta.env` |
| Pela internet | Planta de visitante com um mestre Modbus por 30 s: 564 requisições, 0 erros, atraso do passo p99 de 1,06 ms. O guia "Turmas" está na Documentação, e Turmas sem conta leva a Entrar |
| Registro do servidor | Nenhum aviso nem erro; nenhum reinício |

Turmas com contas reais não foram usadas na produção: o fluxo inteiro foi verificado no Playwright e no ensaio com o servidor temporário.

## Limites conhecidos

- O professor vê o nome de exibição que o aluno escolheu, e não o e-mail (D94).
- Com a deriva, a medição passa da faixa depois de muito tempo; o mestre a lê saturada em 20,5 mA, como num transmissor real.

## Decisões

D87 a D97, em `docs/descritivo.md`.
