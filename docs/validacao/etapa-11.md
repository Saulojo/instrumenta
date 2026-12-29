# Validação — Etapa 11: Compartilhamento e operação colaborativa

> **Concluída em 28/12/2026**, com a confirmação do autor. Os seis critérios foram verificados; as decisões viraram D79 a D86 no descritivo. Publicada em <https://instrumentalab.com> no mesmo dia.

- Branch: `etapa-11-compartilhamento`
- Evidências: `docs/validacao/etapa-11/` e `docs/validacao/img/etapa-11-*.png`

O texto do plano ainda pedia papéis (dono, operador, observador), que a D46 tinha retirado, e dizia que "um mestre por vez" recusa o segundo mestre, o que não é o que a D42 faz. Os dois pontos foram corrigidos em `docs/plano.md` antes do código, com a aprovação do autor.

## Ambiente

| Item | Versão |
| --- | --- |
| Local | Windows 11 Pro 10.0.26300, .NET SDK 10.0.405 (runtime 10.0.16), Node 26.13.0, PostgreSQL 16.16 (só os programas; cada rodada cria o seu servidor), Python 3.15.2 com `pymodbus` 3.16.2 |
| Ferramenta nova | `dotnet-ef` 10.0.16 (MIT), local, em `dotnet-tools.json`. Nenhuma dependência nova no servidor nem no site |

## Partes e commits

| Parte | Commit | O quê |
| --- | --- | --- |
| Plano | `97b1b6c` | Escopo e critérios corrigidos; decisões D79 a D85 |
| A | `849d33e` | Tabelas `plant_members` e `plant_invites`, convites por código e por e-mail, revogação na hora |
| B | `22e7e30` | Presença, conflito entre mestres, log com o autor de todas as ações e CSV (WebSocket versão 6) |
| C | `3265452` | Telas T15, T14 e `/join`, avisos, guia "Compartilhar uma planta" |
| Conexões | `2c457e2` | Vagas separadas para mestres e para quem espera (D86); ponta a ponta em lotes no CI |

## Critérios

| # | Critério | Como foi verificado | Resultado |
| --- | --- | --- | --- |
| 1 | Três navegadores: quem criou, quem recebeu acesso e quem não tem | `collaboration.spec.ts` "critérios 1, 2 e 6": a convidada muda o distúrbio, pausa e renomeia; excluir a planta e remover pessoas dão 403; quem não tem acesso recebe 404 e a página não abre. `SharingTests` repete em cada rota da API e no WebSocket. Quem é removido cai na hora, com a planta rodando ou pausada | Passa |
| 2 | Convite expirado, revogado ou usado não dá acesso | `SharingTests`, com o relógio adiantado: 24 h, 7 dias, revogado, usado, código errado e convite por e-mail; duas pessoas usando o mesmo código de 1 uso ao mesmo tempo, em três rodadas: sempre só uma entra. No navegador, o usado e o revogado | Passa |
| 3 | Dois mestres: autor de cada escrita e aviso de conflito | `collaboration.spec.ts` "critérios 3 e 4" (IPs 127.0.0.1 e 127.0.0.2), `CollaborationTests`, `WriteConflictTests` e um mestre independente, `dois_mestres.py`: malhas divididas com heartbeat dos dois, 0 avisos; os dois em FV-101, 1 aviso com os dois IPs | Passa |
| 4 | "Um por vez": o segundo não comanda sem ser aceito; aceito, o primeiro cai | Mesmo teste: o segundo fica sem resposta, FV-101 continua em 20000 e o primeiro segue atendido; depois do aceite, o primeiro é desconectado. Sem resposta em 60 s, o pedido é recusado (`CollaborationTests`) | Passa |
| 5 | O log lista todas as ações com autor e exporta em CSV | `EveryAction_IsLoggedWithItsAuthor_AndExported` percorre todos os comandos do protocolo e as ações da API; um comando novo sem registro faz o teste falhar. No navegador, as linhas do CSV são as mesmas da tela | Passa |
| 6 | A presença atualiza em menos de 2 s | Navegador, 5 rodadas (`criterio-6-presenca-ms.json`): entrar, 181 a 187 ms (inclui abrir a página); sair, 28 a 81 ms | Passa |

**O que o critério 6 não cobre:** se a rede cai e a página não se despede, o servidor só percebe quando o ping fica sem resposta. Medido com `conexao_morta.py`: 16,3 s e 17,5 s.

## Números

| Suíte (PC, 28/12/2026) | Resultado |
| --- | --- |
| `dotnet test` | 658 de 658 |
| `npx vitest run` | 222 de 222 |
| `npm run lint` | sem erros |
| `npm run e2e` | 20 de 20 |
| Telas com o axe | todas passam, com 6 capturas novas; a comparação com as de referência roda no CI |

CI: [rodada 52336510579](https://github.com/Saulojo/instrumenta/actions/runs/52336510579) (commit `2c457e2`, com a correção das conexões), 13 de 13 verificações, em Windows, Linux x64 e Linux ARM, com as telas comparadas às capturas de referência. A escrita no monitor voltou a 65 ms de mediana e 119 ms no máximo. As capturas (6 novas e 16 mudadas) saíram da [rodada 52333252142](https://github.com/Saulojo/instrumenta/actions/runs/52333252142) e foram conferidas antes de entrar.

## Achados

- **Configurações apagava o que a pessoa ainda não tinha aplicado.** Quando chegava uma configuração nova do servidor, a tela descartava o rascunho inteiro. Existia desde a Etapa D2 e apareceu como uma falha intermitente no ponta a ponta; com várias pessoas na planta, a mudança de uma apagaria o que a outra digita. Agora ficam os campos mexidos, e só eles vão ao servidor.
- **Distúrbios não entravam no log.** Agora entram, e arrastar o controle vira uma linha só.
- **Nomes escritos por usuários.** No e-mail de convite, um nome que pareça um endereço não aparece, para o site não mandar links de terceiros. No CSV, um nome que comece com `=` não vira fórmula na planilha.
- **Um IP não aceito ocupava as 8 conexões da planta.** A partir de uma pergunta do autor, comprovado com 8 conexões de 127.0.0.9: o mestre já autorizado deixava de ser atendido, porque o limite da D38 contava também as conexões à espera do pareamento. Existia desde a Etapa 6. Corrigido pela D86: a espera tem vagas próprias, 8 por planta e 2 por IP. Repetido com `vagas_da_planta.py` e 50 conexões: 2 em espera, e o mestre atendido em 8 de 8 conexões.
- **Ponta a ponta sobrecarregado no CI.** O arquivo novo levou a 5 servidores ao mesmo tempo numa máquina de 4 processadores, e a escrita no monitor (limite de 200 ms, Etapa 8) mediu 402 ms. As medianas confirmam a disputa: 60 e 72 ms na Etapa 10, com 4 servidores; 97 e 126 ms com 5. O limite ficou como estava, e o `run.mjs` agora roda até 3/4 dos processadores ao mesmo tempo.

## Publicação na VM

Em 28/12/2026, com o pacote `instrumenta-0.1.0-54dc1e8c-linux-x64` (commit do merge do pull request, runtime 10.0.16), por `deploy/atualizar.sh`:

| O quê | Resultado |
| --- | --- |
| Backup antes | `instrumenta-20261228T164600Z.dump`, na VM e no Azure, com todas as tabelas |
| Migração `Sharing` | Aplicada; 2 contas, 1 planta e 3 ensaios antes e depois. Ela roda depois que o servidor já responde: a primeira consulta, logo após a atualização, ainda não via as tabelas novas |
| Vagas de conexão (D86) | `vagas_da_planta.py` na própria VM: 2 em espera, mestre atendido em 8 de 8 |
| Pela internet | Planta de visitante, pausa, log e CSV; o link de convite sem conta leva a Entrar, sem o código no endereço |
| Convite por e-mail, com envio real | Testado pelo autor: a mensagem chegou, e o convite foi aceito (1 acesso concedido no banco) |
| Registro do servidor | Nenhum erro; os 50 avisos são das conexões recusadas do teste acima |

## Limites conhecidos

- O log e a presença são só da sessão: somem quando a planta hiberna (D83).
- O modo "um mestre por vez" é por IP: dois mestres atrás do mesmo IP contam como um. O aviso de conflito, que é por conexão, os percebe.

## Decisões

D79 a D86, em `docs/descritivo.md`. Nos textos, a pedido do autor (28/12/2026): "Entrar numa planta compartilhada", sem a palavra "colega", e o aviso de porta trocada não diz mais que a anterior estava em uso.
