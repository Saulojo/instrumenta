# Validação — Etapa 10: Contas e plantas salvas

> **Concluída em 28/12/2026**, com a confirmação do autor. Os sete critérios foram verificados, com a etapa publicada em <https://instrumentalab.com>; as decisões viraram D64 a D78 no descritivo.

- Branch: `etapa-10-contas`
- Evidências: `docs/validacao/etapa-10/` e `docs/validacao/img/etapa-10-*.png`

## Ambiente

| Item | Versão |
| --- | --- |
| Local | Windows 11 Pro 10.0.26300, .NET SDK 10.0.405 (runtime 10.0.16), PostgreSQL 16.16 (só os programas: cada rodada de testes cria o seu servidor numa pasta temporária) |
| Dependências novas | `Microsoft.AspNetCore.Identity.EntityFrameworkCore` 10.0.16 (MIT), `Npgsql.EntityFrameworkCore.PostgreSQL` (PostgreSQL License), MailKit 5.2.0 (MIT) |

## Partes e commits

| Parte | Commit | O quê |
| --- | --- | --- |
| A | `ec1ced7`, `b61b7e0` | Ponto de retomada da planta e da imagem de I/O, idêntico bit a bit; retomar com o mesmo id e porta preferida; gravação em formato 3 |
| B | `c242921` | Contas com Identity e PostgreSQL, e-mail, login social, exportação e exclusão |
| C | `1acce18` | Plantas salvas que hibernam e retomam, visitante com prazo e limite, acesso só do dono |
| D | `da8947d` | Telas T13, T14, E08 e conta; guia de contas; testes de ponta a ponta |
| E | `b90eb3c` e seguintes | PostgreSQL na VM, backup diário, restauração, ensaio da implantação no CI, roteiro |

## Critérios

| # | Critério | Como foi verificado | Resultado |
| --- | --- | --- | --- |
| 1 | Cadastro, verificação, login, logout e recuperação em testes automatizados | `AccountApiTests` (API, com PostgreSQL) e `accounts.spec.ts` "critério 1" (navegador, com o link lido do e-mail gravado em arquivo); captura `criterio-1-entrou` | Passa no PC e no CI |
| 2 | Login com pelo menos um provedor social na VM publicada | Fluxo OAuth testado com um provedor falso (`ExternalLoginTests`). Na VM, em 28/12/2026: o autor entrou com o GitHub em instrumentalab.com, na conta que já tinha com o mesmo e-mail, e a planta salva apareceu; o registro do servidor mostra a entrada às 14:39:17 UTC | Passa no PC, no CI e na VM |
| 3 | A planta hiberna e retoma o mesmo estado (hash igual ao gravado) | `SavedPlantTests` (hash da planta, da linha no banco e da planta reaberta); `ResumeTests` (a continuação é idêntica, bit a bit, à de uma planta que nunca parou, com o ruído); `accounts.spec.ts` (mesmos valores na tela); `criterio-3-retomada.json` | Passa no PC e no CI |
| 4 | Volta à mesma porta Modbus quando livre | `SavedPlantTests`: porta livre (mesma) e ocupada (outra, com aviso); `accounts.spec.ts`: porta 15500 antes e depois | Passa no PC e no CI |
| 5 | Visitante não salva nem compartilha, e a planta expira | `VisitorTests` (relógio adiantado, limites, recusa da API) e `accounts.spec.ts` "critério 5" (outro navegador não abre a planta) | Passa no PC e no CI |
| 6 | Excluir a conta remove dados pessoais e plantas | `SavedPlantTests` (nenhuma linha no banco, nenhum arquivo de ensaio) e `accounts.spec.ts` "critério 6" | Passa no PC e no CI |
| 7 | Restaurar o backup num banco vazio recupera contas e plantas | `BackupTests`: `pg_dump` e `pg_restore` com as opções dos scripts; mesmas contagens, login com a mesma senha, planta reaberta com o mesmo hash. Os scripts da VM: job "Implantação" do CI (`.github/scripts/implantacao.py`) Na VM, em 28/12/2026: `instrumenta-20261228T144031Z.dump` restaurado no banco vazio `ensaio_restauracao`; todas as tabelas iguais às do banco em uso (1 conta, 1 login social, 1 planta, 3 ensaios) | Passa no PC, no CI (scripts da VM num Ubuntu 24.04) e na VM |

## Números

| Suíte (PC, 28/12/2026) | Resultado |
| --- | --- |
| `dotnet test` | 606 de 606 |
| `npx vitest run` | 205 de 205 |
| `npm run lint` | sem erros |
| `npm run e2e` | 17 de 17 |
| Telas com o axe (`screens.spec.ts`) | 37 de 37; a comparação com as capturas de referência só roda no CI |

CI: [rodada 52318993286](https://github.com/Saulojo/instrumenta/actions/runs/52318993286) (commit `2f49da2`, a versão publicada na VM em 28/12/2026), 13 de 13 verificações.

Antes, a [rodada 52021518962](https://github.com/Saulojo/instrumenta/actions/runs/52021518962) (commit `bc4ca8f`), 13 de 13 verificações, em Windows, Linux x64 e Linux ARM. O job "Implantação" instala o PostgreSQL com os scripts da VM, faz o backup, envia a cópia a um armazenamento de teste, restaura e confere: o endereço antigo leva ao novo, a conta entra com a mesma senha, o estado da planta é igual e a porta Modbus também.

## Achados

- **Página presa em "contas fora do ar".** Se o banco ainda não respondia quando a página abria, ela só se recuperava ao ser recarregada. Agora consulta de novo a cada 10 s. Visto no teste de ponta a ponta.
- **Menu cortado em Minhas plantas.** A caixa de rolagem da tabela escondia as últimas ações. Visto na captura; o teste da tela agora exige o menu inteiro à vista.
- **Teste web intermitente.** Era o primeiro teste das regras do ESLint: carregar os plugins passa dos 5 s de prazo com a máquina ocupada (12 falhas em 12 com quatro suítes ao mesmo tempo). Prazo de 60 s; depois, 3 de 3 sob carga.
- **Portas disputadas entre testes.** No CI do Windows, um teste de contas pegava a porta que outro acabara de liberar; cada servidor de teste tem agora a sua faixa.
- **Erro depois de reiniciar o banco.** Quando o PostgreSQL reiniciava, as conexões guardadas morriam e o próximo pedido respondia "contas fora do ar", enquanto a sessão de quem não entrou ainda dizia que estava tudo bem. Visto no ensaio da implantação no CI. O servidor agora repete o que falhou por conexão, a sessão confere o banco de verdade, e o `postgresql.sh` só reinicia o banco se os ajustes mudaram. Dois testes novos, que falhavam antes da correção.
- **Porta recusada logo depois de fechada.** Uma vez, no CI em Linux ARM, a planta reabriu 94 ms depois de hibernar e o sistema ainda dava a porta como ocupada, então ela voltou em outra. Não descobri o que segurava a porta: nenhum outro servidor de teste a usou, e a falha não se repetiu no PC. A reabertura agora insiste na porta anterior por até 1 s (`Simulation:Modbus:PreferredPortWait`).
- **Dois backups no mesmo segundo.** Tinham o mesmo nome: o segundo gravava por cima do primeiro e o Azure o recusava. Numa restauração logo depois de uma cópia, o arquivo a restaurar seria trocado pelo banco atual. O CI pegou em 28/12/2026; agora o backup espera o segundo seguinte (3 seguidos dão 3 arquivos; antes, 1).
- **E-mail de conta no lixo eletrônico (Outlook).** SPF, DKIM e DMARC passam. O Brevo troca o endereço do botão por um dele (`sendibt3.com`), para contar cliques, e põe uma imagem oculta para contar aberturas; o texto diz instrumentalab.com e o botão leva a outro domínio, como num golpe. É a causa mais provável. No plano gratuito não achei como desligar. Em 28/12/2026 o envio passou para o Resend, com o rastreamento desligado; só mudaram a configuração da VM e o DNS. Depois da troca, o e-mail de senha nova chegou à caixa de entrada do Outlook (onde o autor já tinha marcado o remetente como confiável) e o de confirmação, à do Gmail, num endereço que nunca tinha recebido nada do site.
- **Ponta a ponta em paralelo.** `npm run e2e` roda cada arquivo com o seu servidor e o seu banco: 1 min 8 s para os 17 testes.

## Limites conhecidos

- A hibernação automática foi testada com o relógio dos testes; a espera de 5 minutos ainda não foi vista na VM.
- Os CSV dos ensaios não entram no backup: se a VM for perdida, eles se perdem.
- O pacote para a VM precisa sair com o runtime 10.0.16 ou mais novo: o 10.0.15 (SDK 10.0.404) tem a CVE-2026-136581 (passkeys, que o projeto não usa).

## Decisões (D64 a D78 do descritivo, na mesma ordem)

1. Uma planta é só do dono; abrir a mesma planta em duas contas volta na Etapa 11.
2. Visitante: 1 planta por navegador e 30 por IP, por até 60 minutos; ela não vira planta salva ao criar a conta.
3. Os IPs dos mestres autorizados não são salvos; ao reabrir, o pareamento é pedido de novo.
4. Sem banco configurado, o servidor funciona só com visitantes.
5. E-mail por SMTP com MailKit, pelo plano gratuito do Resend (100 e-mails por dia, 3.000 por mês), sem rastreamento e com envio por São Paulo; os dados da conta do Resend ficam nos EUA. Remetente `nao-responda@instrumentalab.com`. Escolhido pelo autor em 28/12/2026 no lugar do Brevo.
6. Backup diário na VM e no Azure Blob Storage, por até 7 dias, com uma chave que só cria arquivos; ensaios e chaves de sessão ficam de fora.
7. Licença do Npgsql (PostgreSQL License, permissiva) aceita.
8. Limites por conta: 20 plantas salvas, 3 em execução e 20 ensaios por planta; cópia do estado a cada 1 minuto.
9. Protocolo do WebSocket versão 5.
10. PostgreSQL na própria VM, só pelo socket local e sem senha (autenticação *peer*).
11. Domínio próprio `instrumentalab.com`, escolhido pelo autor em 26/12/2026; `www` e o nome do Azure levam a ele.
12. Muda a D60: a UFU e a FEELT são citadas na página Sobre (`/about`, T27), e não no rodapé, a pedido do autor em 28/12/2026. No rodapé ficam a documentação, a Sobre e o código-fonte; a versão curta fica no fim da Sobre.
13. E-mails em texto e HTML, com botão e o endereço por extenso, sem imagens, com as cores dos tokens (28/12/2026).
14. Amplia a D59: na página Sobre, fora das telas de processo, há entradas suaves ao rolar e um sinal que percorre a malha (tokens `duration-reveal`, 600 ms, e `duration-travel`, 1200 ms). Toca uma volta e para, tem botão de pausar, e nada se mexe com "reduzir movimento". É ilustração, sem calcular a planta (D01).
15. Muda a D14 e os 30 minutos da seção de instâncias: a planta salva hiberna sozinha, sem botão, em 5 minutos sem página nem mestre, e em 30 minutos com a página aberta, sem mestre e sem comando. Com mestre conectado, não hiberna. No limite de 3 em execução, abrir outra hiberna a que está parada há mais tempo; só recusa se todas estão em uso. A de visitante continua com 30 minutos sem ninguém e 60 no total (aprovado pelo autor em 28/12/2026).
