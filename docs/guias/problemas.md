# Solução de problemas

Os problemas mais comuns ao ligar um mestre à planta, pelo sintoma. Para ver o que a planta recebeu, use as abas **Monitor** e **Log** (veja [Monitor e log](monitor-e-log.md)).

## O pedido de conexão não aparece

O mestre conecta, mas nenhum **Pedido de conexão Modbus** surge na página.

- Confira o **Servidor** e a **Porta** no mestre: precisam ser os da faixa **Conecte seu mestre Modbus** ou da aba **Conexão**. Cada planta tem a sua porta.
- Confira se a rede entre o mestre e o servidor libera a porta da planta (firewall do Windows, da rede do laboratório ou do roteador).
- Se você recusou esse IP há menos de 60 s, a conexão é fechada sem pedido novo. Espere e tente de novo.
- A planta aceita até 8 conexões de mestres autorizados ao mesmo tempo e, antes de você aceitar, até 2 de cada IP. Se o mestre abre uma conexão nova a cada tentativa sem fechar as antigas, o log mostra **limite de conexões**: reinicie o mestre.

## Toda requisição dá time-out

O pedido de conexão está esperando resposta: a planta segura a conexão sem responder até você clicar em **Aceitar**. Se o prazo de 60 s passar, a conexão é fechada; ative a reconexão automática no mestre (no CODESYS, **Reconexão automática**) para ele tentar de novo sozinho.

## O mestre recebe uma exceção

A barra de estado mostra **Mestre com exceções Modbus**, e o log (filtro **Exceções Modbus**) traz o código e o endereço pedido.

| Exceção | Significado | O que fazer |
| --- | --- | --- |
| 1 (função ilegal) | O mestre usou uma função Modbus que a planta não atende | Use as funções 1, 2, 3 e 4 para ler e 5, 6, 15 e 16 para escrever (veja [Mapa Modbus e escala](mapa-e-escala.md)) |
| 2 (endereço ilegal) | O endereço está fora do mapa | Confira o endereço e a notação (base 0 ou clássica) no [Mapa Modbus e escala](mapa-e-escala.md) e no **Mapa de I/O** da planta |
| 3 (valor ilegal) | A quantidade pedida é inválida, por exemplo mais de 125 registradores numa leitura | Divida a leitura em partes menores |
| 11 (0B) | O Unit ID do pedido é diferente do da planta | Iguale os dois: no mestre ou em **Configurações** → **Unit ID da planta**. O `MB_CLIENT` usa 255 por padrão |

## Os valores lidos não fazem sentido

- **Um valor perto de 65535 quando o nível está baixo:** o mestre está lendo o registrador sem sinal. Leia como `INT`.
- **Valores com escala errada:** o formato analógico da planta é diferente do que o programa espera. Veja o formato na aba **Conexão** e ajuste o programa, ou mude o formato em **Configurações**.
- **Números sem sentido no `float32`:** a ordem das palavras está trocada. Mude a **Ordem das palavras do float32** ou ajuste o mestre.
- **Uma medição parada, em magenta, com FORÇADO:** alguém forçou o valor. Libere em **Valores forçados** (aba **Processo**) ou no monitor.

## A válvula não se mexe

- No monitor, veja se o holding register da válvula muda quando o mestre escreve, e quem escreveu por último. Se o endereço estiver errado, o log mostra a exceção 2.
- A válvula segue o comando com uma constante de tempo de 2 s: compare o comando com a posição real nos [Gráficos](graficos.md).
- Se o alarme **Watchdog disparado (estado seguro)** estiver ativo, a planta ignora os comandos das válvulas: o mestre parou de mudar o heartbeat (holding register 10). Faça o programa incrementar o heartbeat a cada ciclo.
- Se a planta estiver **PAUSADA**, o que o mestre escreve só vale depois de **Retomar**.

## A página diz que a planta não existe mais

- Se a planta é da sua conta, entre: sem isso, a página não a mostra. Ela também não abre para outra pessoa que receba só o endereço: mande um convite (veja [Compartilhar uma planta](compartilhar.md)).
- A planta de visitante dura até 60 minutos, ou 30 minutos sem ninguém nem mestre conectado, e só abre no navegador em que foi criada. Abra outra em **Cenários**; a porta pode mudar, então confira no mestre.

Para as plantas durarem mais, veja [Contas e plantas salvas](contas.md).

## O mestre parou de conectar depois que a planta voltou

A planta salva pode ter voltado em outra porta Modbus, e o mestre precisa ser aceito de novo. Confira a porta no menu da planta e aceite o pedido quando ele aparecer.

## A página pede para recarregar

O site foi atualizado no servidor desde que você abriu a página. Clique em **Recarregar a página**: a planta continua rodando.
