# Contas e plantas salvas

O simulador funciona sem conta. Com uma, as suas plantas ficam salvas: elas hibernam quando ninguém as usa e voltam de onde pararam.

| | Visitante | Com conta |
| --- | --- | --- |
| Duração da planta | até 60 minutos | fica salva até você excluir |
| Plantas | 1 por navegador | até 20 salvas, 3 em execução ao mesmo tempo |
| Quem abre | só o navegador que a criou | a sua conta, em qualquer computador, e quem você convidar |
| Ensaios em CSV | só enquanto a planta existe | os 20 mais recentes de cada planta |

A planta de visitante não vira planta salva. Para guardar o trabalho, entre antes de abrir a planta.

## Criar a conta

1. Clique em **Entrar** e escolha **Criar conta**.
2. Preencha nome, e-mail e senha (pelo menos 10 caracteres). O nome assina as suas ações no log da planta.
3. Abra o link que chega por e-mail e clique em **Confirmar o e-mail**. Se ele não chegar em alguns minutos, olhe a caixa de spam ou peça outro link.

Se a página oferecer Google, Microsoft ou GitHub, dá para entrar por um deles, sem criar senha.

Num computador do laboratório, deixe **Continuar conectado neste computador** desmarcado e saia da conta no fim, pelo menu com o seu nome.

## Minhas plantas

A página **Minhas plantas** lista as plantas da conta, com a situação, o mestre conectado, a última atividade e quantas pessoas têm acesso. Em **Ações**:

- **Compartilhar…** convida outras pessoas para operar a planta com você. Veja [Compartilhar uma planta](compartilhar.md).
- **Renomear…** muda o nome.
- **Duplicar…** cria outra planta com o mesmo estado e as mesmas configurações. Serve para repetir um ensaio a partir do mesmo ponto.
- **Ensaios gravados…** lista os arquivos CSV da planta. Cada vez que ela abre ou reinicia, começa um ensaio novo.
- **Excluir…** apaga a planta e os ensaios dela. Não dá para desfazer.

## Hibernar e retomar

A planta salva hiberna sozinha quando ninguém a usa: o servidor guarda o estado e libera a porta Modbus. Ao abrir, ela continua do mesmo instante simulado, com os mesmos valores.

| Situação | O que acontece |
|---|---|
| Página fechada, sem mestre conectado | Hiberna em 5 minutos |
| Página aberta, sem mestre e sem nenhum comando | Hiberna em 30 minutos; a página oferece **Retomar** |
| Mestre conectado | Continua rodando, mesmo com a página fechada |

Uma conta tem até 3 plantas em execução ao mesmo tempo. As plantas das atividades de uma turma não contam nesse limite: veja [Turmas](turmas.md). A planta compartilhada conta no limite de quem a criou, mesmo que outra pessoa a abra. Ao abrir mais uma, a que está parada há mais tempo hiberna para dar lugar a ela. Se as três estiverem em uso, com página aberta ou mestre conectado, o simulador pede que você libere uma.

Ao retomar, confira duas coisas:

- **A porta.** A planta volta na mesma porta Modbus, se ela estiver livre. Se não estiver, a página avisa qual é a nova: mude-a no mestre.
- **O mestre.** Ele precisa ser aceito de novo, como na primeira vez. O endereço IP dos mestres não fica guardado. Veja [Conectar um mestre Modbus](modbus.md#autorizar-o-mestre-pareamento).

Se o servidor parar de repente, a planta volta da última cópia do estado, feita a cada minuto.

Se o cenário tiver mudado numa atualização do simulador, o estado guardado pode não servir mais. A página avisa, e a planta só recomeça do início se você pedir.

## A sua conta

No menu com o seu nome, em **Conta**, dá para mudar o nome e a senha, ligar outros modos de entrar e baixar os seus dados num arquivo JSON.

**Excluir a conta…** apaga na hora a conta, as plantas que você criou e os ensaios delas, também para as pessoas com quem você as compartilhou. Se você é professor, as suas turmas, com as plantas e os ensaios dos alunos, são apagadas junto. As cópias de segurança do servidor, que ainda têm a conta e as plantas, vencem em 7 dias.

Esqueceu a senha? Em **Entrar**, clique em **Esqueci a senha** e use o link que chega por e-mail.
