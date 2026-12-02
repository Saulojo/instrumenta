# Conectar um mestre Modbus

Este guia vale para qualquer mestre Modbus TCP: CLP, soft-PLC, SCADA ou script. Ele mostra onde achar os dados da conexão, como autorizar o mestre e como conferir que a comunicação está funcionando. Para os passos de cada programa, veja depois [CODESYS](codesys.md), [OpenPLC](openplc.md), [TIA Portal](tia-portal.md) ou [Python](python.md).

## Anotar os dados da conexão

Assim que a planta abre, a faixa **Conecte seu mestre Modbus** mostra o que configurar no mestre, com botões para copiar:

![Faixa "Conecte seu mestre Modbus", com servidor, porta, Unit ID e formato](img/sem-mestre.png "Os dados da conexão aparecem assim que a planta abre")

| Campo | O que é |
| --- | --- |
| Servidor | Endereço IP do servidor do IndustrialSim Web. No mesmo computador do servidor, `127.0.0.1`. |
| Porta | A porta Modbus TCP desta planta, entre 15000 e 15999. Cada planta tem a sua. |
| Unit ID | O endereço de escravo a que a planta responde: 1, por padrão. |
| Formato analógico | Como as medições e os comandos analógicos viajam: 0–27648 (Siemens), por padrão. Veja [Mapa Modbus e escala](mapa-e-escala.md). |

Os mesmos dados ficam na aba **Conexão** (no **+** da barra de abas), junto com um resumo dos passos para cada mestre, os mestres autorizados e as conexões abertas.

![Aba Conexão: dados para o mestre, como conectar, mestres autorizados e conexões](img/conexao.png "Aba Conexão")

> [!TIP]
> O mestre e o servidor estão em redes diferentes? Confira se a rede libera a porta da planta entre os dois. Sem isso, nenhum pedido de conexão chega.

## Autorizar o mestre (pareamento)

A planta só atende mestres autorizados. Na primeira conexão de um IP, ela segura a conexão e **não responde** até alguém aceitar o pedido; o mestre vê isso como time-out.

1. Ligue o mestre, já com o servidor, a porta e o Unit ID da planta.
2. Na página da planta aparece o **Pedido de conexão Modbus**, com o IP do mestre, a porta e o prazo de 60 s. Se o IP for o do seu mestre, clique em **Aceitar**.

   ![Diálogo "Pedido de conexão Modbus"](img/pareamento.png "Aceite só se o IP for o do seu mestre")

3. A barra de estado passa a mostrar **Mestre conectado**, com o IP. As próximas conexões desse IP são atendidas na hora, sem pedido.

> [!WARNING]
> Num IP que você não conhece, clique em **Recusar**. A conexão é fechada, e o IP fica 60 s sem poder pedir de novo.

Se você fechar o diálogo sem responder, o pedido continua na barra de estado, com o botão **Responder**, até o prazo acabar. Sem resposta em 60 s, a conexão é fechada; um mestre com reconexão automática conecta de novo, e um pedido novo aparece.

## Conferir a comunicação

- A barra de estado mostra **Mestre conectado** e o IP. Se aparecer **Mestre com exceções Modbus**, o mestre está pedindo algo que a planta recusa: veja a aba **Log**.
- Na aba **Monitor**, cada registrador mostra o valor ao vivo e, na coluna **Última escrita**, quem escreveu por último e quando. Escreva um comando no mestre e veja a linha mudar.
- Na aba **Log**, filtre por **Exceções Modbus** para ver cada pedido recusado, com o motivo.

Veja [Monitor e log](monitor-e-log.md) e [Solução de problemas](problemas.md).

## Gerenciar os mestres autorizados

Na aba **Conexão**, em **Mestres autorizados**:

- **Retirar…** tira a autorização de um IP e fecha as conexões dele. Na próxima conexão, ele precisa de um pedido novo.
- O modo **Vários ao mesmo tempo** (padrão) deixa mais de um mestre conectado. No modo **Um por vez**, aceitar um mestre novo desconecta o anterior; o diálogo de pedido avisa antes. O modo muda em [Configurações da comunicação](configuracoes.md).

## Automatizar pela API

Scripts e testes automáticos podem criar a planta e responder ao pareamento pela API do servidor, sem a página. No PowerShell, com o servidor em `http://localhost:5080`:

```powershell
$api = "http://localhost:5080/api"
$p = Invoke-RestMethod -Method Post "$api/plants" -ContentType "application/json" -Body '{"scenarioId":"caldeira"}'
"Planta $($p.id), porta Modbus $($p.modbusPort)"

$m = Invoke-RestMethod "$api/plants/$($p.id)/modbus"
Invoke-RestMethod -Method Post "$api/plants/$($p.id)/modbus/pairing/$($m.pendingRequests[0].id)/accept"
```

| O quê | Pedido |
| --- | --- |
| Criar uma planta | `POST /api/plants` com `{"scenarioId":"caldeira"}` (opcionais: `format`, `unitId` e `record: true`, para gravar o ensaio) |
| Ver conexões, pedidos e autorizados | `GET /api/plants/{id}/modbus` |
| Aceitar ou recusar um pedido | `POST /api/plants/{id}/modbus/pairing/{pedido}/accept` ou `/refuse` |
| Autorizar um IP antes de ele conectar | `POST /api/plants/{id}/modbus/masters` com `{"address":"192.168.0.20"}` |
| Retirar a autorização | `DELETE /api/plants/{id}/modbus/masters/192.168.0.20` |
| Trocar o Unit ID | `PUT /api/plants/{id}/modbus/unit-id` com `{"unitId":255}` |
