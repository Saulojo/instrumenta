# Validação — Etapa 12B: Compactação dos ensaios gravados

> **Concluída em 28/12/2026**, com a confirmação do autor. Os seis critérios foram verificados; as decisões são a D98 a D101. Publicada em <https://instrumentalab.com> no mesmo dia.

- Branch: `etapa-12b-compactacao`
- Evidências: `docs/validacao/etapa-12b/`

## Ambiente

| Item | Versão |
| --- | --- |
| Local | Windows 11 Pro 10.0.26300, 24 processadores lógicos, .NET SDK 10.0.405, Node 26.13.0, PostgreSQL 16.16 |
| Dependências novas | Nenhuma: gzip e SHA-256 são do próprio .NET |

## Partes

| Parte | O quê |
| --- | --- |
| Decisões | D98 a D101 |
| A | `RecordingStore`: um só lugar para criar, abrir, medir, compactar e excluir ensaios |
| B | Baixar, listar, exportar e excluir, com o ensaio compactado ou não |
| C | `simrun carga-turma --gravacoes`: disco e atraso do passo só durante a compactação (`GET /api/simulation/lateness`) |
| D | `deploy/descompactar-ensaios.sh`, roteiro em `docs/implantacao.md` (3.1) e ensaio dele no CI |

## Critérios

| # | Critério | Como foi verificado | Resultado |
| --- | --- | --- | --- |
| 1 | O CSV baixado é idêntico ao original, e a reprodução gera a mesma cópia; o mesmo para cada arquivo do ZIP | `AfterTheUpdate_EveryDownloadIsTheSame_AndDeletingLeavesNothing`: baixa tudo de um servidor que ainda não compacta, sobe outro com o mesmo banco e as mesmas pastas, espera a compactação e baixa de novo: CSV do professor, CSV do aluno com a atividade aberta e ZIP. Compara byte a byte, com nome, tipo e tamanho, e reproduz cada CSV | Passa |
| 2 | Os ensaios de uma turma ocupam no máximo 40% | `simrun carga-turma`, com 30 alunos; o tamanho original vem do CSV descompactado no ZIP | Passa: 24,9% na VM, numa aula de 20 minutos (de 177,8 para 44,2 MB); 25,2% nas rodadas curtas, no PC e na VM |
| 3 | Encerrar uma atividade com 30 plantas não atrasa as outras: p99 abaixo de 5 ms, na VM | Mesmo ensaio: encerra a atividade com outras 30 plantas em uso, com página e mestre. Duas rodadas: uma aula de 20 minutos, e uma curta com 85 ensaios antigos, 1 GB, na mesma fila | Passa: p99 de 1,85 ms durante a compactação da aula (18 s; `vm-aula-20-min.log`) e de 1,31 ms com os antigos (123 s; `vm-ensaios-antigos.log`) |
| 4 | Depois de excluir conta, planta ou turma, não resta arquivo | `DeletingAccountsAndClasses_TakesThePlantsAndTheTrials` e `DeletingTheAccount_RemovesItsPlants_AndOnlyThem`, com e sem compactação; planta e turma no teste do critério 1; `DeletedInTheMiddleOfTheCompaction_LeavesNothing` e `DeletedAtAnyMoment_…` (300 exclusões em momentos sorteados) | Passa |
| 5 | Interrompido no meio, nenhum ensaio se perde nem fica em dobro | `etapa-12b/queda.py`: o servidor de verdade morto à força 20 vezes, 17 delas no meio de uma compactação, com 40 ensaios. `AfterACrash_NoTrialIsLostOrDoubled` cobre cada estado possível do disco | Passa (`queda-pc.log`) |
| 6 | Na VM, os ensaios antigos continuam baixando, e a volta foi ensaiada | Volta ensaiada pelo roteiro na produção, com os 21 ensaios que já estavam lá: hashes iguais nas quatro conferências (`vm-producao.log`; detalhes em "Publicação na VM"). O CI faz o mesmo roteiro, com download pela API, num servidor de teste. O autor baixou um ensaio antigo pelo site, com a própria conta, e confirmou que veio certo | Passa |

## Números

| Medida | PC | VM, aula de 20 minutos | VM, 1 GB de ensaios antigos |
| --- | --- | --- | --- |
| Compactados no período | 30 da atividade e 20 antigos, em 31 s | 30 da atividade, em 18 s | 30 da atividade e 85 antigos, em 123 s |
| Disco, os da atividade | 25,2% | 24,9% | 25,2% |
| Atraso do passo p99, antes e durante | 0,74 e 0,70 ms | 3,76 e 1,85 ms | 1,19 e 1,31 ms |
| Atraso máximo durante | 3,5 ms | 68,3 ms | 5,1 ms |
| Ciclos descartados; mestres que caíram | 0; 0 | 0; 0 | 0; 0 |
| CPU do servidor antes e durante | 33,6% e 30,5% de um núcleo | 62,0% e 55,6% | 76,0% e 48,0% |
| Memória do processo | 230 MB | 234 MB | 240 MB |

O "antes" são os 10 s logo depois de abrir as outras 30 plantas. Na aula, um passo isolado atrasou 68,3 ms no período em que a atividade encerrou; a causa não foi investigada, e o laço recuperou sem descartar ciclos.

Na VM, o servidor e o banco são temporários, só no loopback (`etapa-12b/medir-na-vm.sh`), sem planta aberta na produção.

A CPU com 30 alunos, meta da Etapa 12 (abaixo de 50% de um núcleo), ficou em 37,2% na aula de 20 minutos. Na rodada curta deu 68,9%, medidos nos primeiros 26 s de um servidor recém-iniciado, antes da compactação: o mesmo efeito visto na Etapa 12 (54,6% ao subir, 35% depois).

CI: [rodada 52371970716](https://github.com/Saulojo/instrumenta/actions/runs/52371970716) (commit `eb69b3b`, o do pacote publicado), verde em todos os jobs.

| Suíte (PC, 28/12/2026) | Resultado |
| --- | --- |
| Testes .NET | 716 de 716 |
| `npx vitest run` | 237 de 237 |
| `npm run lint` | sem erros |
| `npm run e2e` | 21 de 21 |

## Publicação na VM

Em 28/12/2026, com o pacote do CI (`instrumenta-0.1.0-e4a67715-linux-x64`, SHA-256 conferido) e sem planta aberta. Antes, os 21 ensaios da produção tiveram o SHA-256 anotado e foram copiados para outra pasta da VM.

| Passo | Resultado |
| --- | --- |
| `atualizar.sh`, da `f0c280f4` para a `eb69b3b1` | Cerca de 1 s fora do ar |
| Compactação, 2 minutos depois de subir | 21 ensaios em 8,5 s, de 122,0 para 23,3 MB (19,1%); 21 hashes iguais |
| `descompactar-ensaios.sh` e `voltar.sh`, para a `f0c280f4` | Cerca de 4 s do começo ao serviço no ar; 21 hashes iguais, com o tamanho, a data, o dono e a permissão de antes |
| `voltar.sh` de novo, para a `eb69b3b1` | No ar em cerca de 2 s |
| Segunda compactação | 21 hashes iguais; nenhum aviso ou erro no log; nenhum reinício inesperado |

Na versão anterior, a conferência foi dos arquivos no disco; nenhum ensaio foi baixado pelo site enquanto ela esteve no ar.

## Achados

- **Um CSV vazio não vira gzip.** O .NET não escreve nada no gzip de um arquivo de 0 byte, e a conferência o recusava a cada subida. Uma queda antes do cabeçalho deixa um arquivo assim; ele fica como está.
- **Excluir no instante da troca dos nomes gerava um aviso falso** ("continua em CSV"), visto no log do primeiro ensaio de carga. O ensaio era apagado, como devia. A troca inteira passou para dentro da trava das exclusões, com teste que falhava antes.
- **O primeiro ensaio de queda era fraco:** as 8 quedas caíam sempre no primeiro arquivo. Refeito com arquivos menores e 20 quedas, espalhadas pela fila.
- **Um teste lia o ensaio em andamento antes de o gravador escrever**, e falhou só no Linux do CI. Corrigido no teste.

## Limites conhecidos

- Um CSV de 4 GiB ou mais, cerca de 10 dias seguidos de gravação, não é compactado (D100).
- Uma compactação que falha (disco cheio, por exemplo) deixa o CSV e só é tentada de novo quando o servidor sobe.
- Durante a compactação, o ensaio ocupa por instantes o espaço das duas formas.

## Decisões

D98 a D101, em `docs/descritivo.md`.
