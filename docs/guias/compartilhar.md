# Compartilhar uma planta

Com conta, você pode operar a mesma planta com outras pessoas, cada uma no seu computador. Todas veem os mesmos valores, e o que uma faz aparece na hora para as outras.

Quem recebe acesso faz tudo o que você faz: opera, aceita mestres, configura, força valores e convida mais gente. Só quem criou a planta pode excluí-la e remover pessoas. Cabem até 20 pessoas em cada planta.

## Convidar

Abra a planta e clique em **Compartilhar**, na barra de estado, ou use **Ações → Compartilhar…** em **Minhas plantas**.

![Diálogo Compartilhar, com dois códigos ativos e as pessoas com acesso](img/compartilhar.png "Compartilhar a planta")

**Por código**, bom para quem está ao lado:

1. Escolha se o código vale para **1 vez** ou **Várias vezes** e a **Validade**: 24 horas, 7 dias ou até alguém revogar.
2. Clique em **Gerar código**.
3. Passe o código, ou use **Copiar link** e mande o endereço.

**Por e-mail**, para quem já tem conta: digite o e-mail e clique em **Convidar**. A pessoa recebe um aviso e aceita em **Minhas plantas**, em até 7 dias. O simulador não diz se o e-mail tem conta; se o convite não chegar, confira o endereço ou mande um código.

## Entrar numa planta compartilhada

- **Com um código:** em **Minhas plantas**, digite-o em **Tem um código?** e clique em **Entrar**.
- **Com um link:** abra-o e clique em **Entrar na planta**. Se você não estiver na sua conta, a página pede para entrar e depois volta ao convite.
- **Com um convite por e-mail:** entre com a conta daquele e-mail e clique em **Aceitar**, em **Minhas plantas**.

A planta passa a aparecer em **Minhas plantas**, em **Compartilhadas comigo**. Para deixá-la, use **Ações → Sair da planta…**

## Operar juntos

- A barra de estado mostra quem está **Na planta** agora.
- Se duas pessoas mudarem a mesma coisa, vale a última mudança.
- A aba **Log** diz quem fez cada mudança e quando. Veja [Monitor e log](monitor-e-log.md).

### Dois mestres na mesma planta

A planta aceita vários mestres ao mesmo tempo. O melhor jeito é dividir as malhas: por exemplo, um cuida do nível (P-101 e FV-101) e o outro, da pressão (FV-102).

Se dois mestres escreverem no mesmo registrador com menos de 1 segundo entre um e outro, aparece o aviso **Mais de um mestre está escrevendo no mesmo registrador**, com o IP de cada um. O comando pode oscilar, porque vale a última escrita.

- O **heartbeat** não entra nesse aviso. Com o watchdog ligado, deixe só um dos mestres escrevê-lo: se os dois escreverem, a planta não percebe quando um deles para.
- Para trabalhar com um mestre de cada vez, escolha **Um por vez** em [Configurações da comunicação](configuracoes.md#mestres-permitidos).

## Tirar o acesso

- **De um convite:** no diálogo **Compartilhar**, a lixeira revoga o código e **Cancelar convite** desfaz o convite por e-mail. Quem já entrou continua com acesso.
- **De uma pessoa:** quem criou a planta clica em **Remover**. A pessoa perde o acesso na hora, mesmo com a planta aberta, e os códigos ativos da planta deixam de valer, para ela não voltar com um deles.

Se você excluir a planta ou a sua conta, ela some também para as outras pessoas. Quem quiser guardar uma versão própria pode usar **Duplicar…** antes: a cópia é de quem duplicou.
