# Turmas

Numa turma, o professor distribui plantas aos alunos, acompanha todas ao vivo e injeta falhas para ver como o programa de cada um reage. Qualquer pessoa com conta pode criar uma turma e vira o professor dela.

## Para o aluno

### Entrar na turma

Em **Turmas**, digite o código que o professor passou em **Tem um código?** e clique em **Entrar**. Se ele mandou um link, abra-o. O professor vê o seu nome de exibição e as plantas das atividades da turma, e nenhuma das suas outras plantas.

### Abrir a planta da atividade

Abra a turma e clique em **Abrir minha planta** ou, numa atividade por equipe, em **Abrir a planta da equipe**. Você a opera como qualquer outra: liga o mestre, configura, força valores e provoca distúrbios. Todos da equipe abrem a mesma planta.

A planta é da atividade, e por isso:

- não conta no limite das suas plantas;
- não pode ser excluída, renomeada, duplicada nem compartilhada;
- hiberna e volta de onde parou, como as outras, enquanto a atividade estiver aberta.

Ela aparece também em **Minhas plantas**, em **De turmas**.

### Se uma medição parecer errada

O professor pode injetar uma falha num instrumento sem avisar. A tela mostra o mesmo valor que o seu mestre lê, certo ou errado. Compare com o resto do processo: se o nível fica parado enquanto a água entra e o vapor não sai, desconfie do transmissor. As chaves de nível e de pressão (LSLL-101, LSHH-101 e PSH-101) são instrumentos à parte e continuam seguindo o processo.

## Para o professor

### Criar a turma

1. Em **Turmas**, clique em **Criar turma** e dê um nome a ela.
2. Passe aos alunos o **Código da turma**, ou use **Copiar link**.
3. Em **Alunos**, acompanhe quem entrou.

O código vale até você trocá-lo, em **Ações → Trocar o código…**. Quem já entrou continua na turma. Cabem até 60 alunos.

### Montar equipes

Só é preciso para atividades por equipe. Em **Alunos**, escolha quantos alunos por equipe e clique em **Formar equipes**: quem ainda não tem equipe é distribuído na ordem da lista. Para ajustar, mude a equipe de cada aluno na tabela.

A planta fica com a equipe. Um aluno que troca de equipe passa a ver a planta da nova.

### Criar uma atividade

Clique em **Nova atividade** e escolha:

| Campo | Para que serve |
| --- | --- |
| Disponível de, Até | Quando os alunos podem abrir as plantas. No fim, as que estão em execução param |
| Uma planta para | Cada aluno ou cada equipe |
| Formato analógico e watchdog | Como a planta começa. O aluno pode mudar depois |
| Bloco de diagnóstico | Registradores com os valores reais do processo. Desligado, o aluno não o religa e só baixa os ensaios quando a atividade encerrar. Use em avaliações |
| Falha inicial | Um instrumento que já começa com defeito, com ou sem aviso |

Depois que alguém abrir uma planta, só o nome e as datas podem mudar.

### Acompanhar ao vivo

**Acompanhar ao vivo** abre o painel, com um cartão por aluno ou equipe: mestre conectado, alarmes, falhas e as principais medições. O que está anormal aparece primeiro, e os filtros mostram só o que interessa.

![Painel do professor com as plantas de uma turma, as anormais primeiro](img/painel-da-turma.png "Painel da turma")

**Observar** abre a planta do aluno. Você vê tudo o que ele vê, sem comandar, e o seu nome aparece para ele como quem observa. Só dá para observar plantas em execução.

### Injetar falhas e distúrbios

Clique em **Injetar…**, num cartão, ou em **Injetar em todas…**.

| Falha | O que o mestre lê |
| --- | --- |
| Sensor aberto | 3,6 mA, abaixo da faixa (−691 no formato 0–27648) |
| Falha de eletrônica | 21 mA, acima da faixa (29376 no formato 0–27648) |
| Deriva | Um valor que se afasta do real 1% da faixa por minuto |
| Travamento do valor | O último valor, parado |

- **Avisar o aluno com um alarme** mostra a falha na tela dele. Desligado, só você a vê.
- A **duração** conta em tempo simulado, que para quando a planta é pausada.
- **Distúrbio no processo** muda uma entrada da planta, como a abertura de FV-103. O aluno vê a mudança e pode desfazê-la.

**Em todas** inclui as plantas fechadas: a falha espera e entra quando o aluno abrir a dele. O cartão mostra quantas injeções estão esperando.

Reiniciar a planta não tira uma falha. Só você tira, em **Remover falha** ou **Remover todas as falhas**.

### Reiniciar, encerrar e exportar

- **Ações → Reiniciar a atividade…** leva todas as plantas ao estado inicial, inclusive as fechadas.
- **Ações → Encerrar a atividade…** para as plantas agora. Para reabrir, edite a atividade e mude o fim.
- **Exportar ensaios** baixa um ZIP com um arquivo CSV por planta, com o nome do aluno ou da equipe. O arquivo é o último ensaio de cada uma; a outra opção leva todos, numerados. Veja o que há neles em [Exportar dados](exportar.md).

Excluir a atividade ou a turma apaga as plantas e os ensaios dos alunos. Exporte antes.
