# Conectar um mestre Modbus à planta

Este guia vale para qualquer mestre (CLP, CODESYS, OpenPLC, SCADA, script). Os guias de cada ferramenta partem daqui:

- [Python (`pymodbus`)](python.md)
- [OpenPLC](openplc.md)
- [CODESYS](codesys.md)
- [TIA Portal (`MB_CLIENT`)](tia-portal.md)

## 1. Abrir a planta e anotar os dados da conexão

1. No site, abra **Cenários** e clique em **Abrir planta** no cartão da caldeira. Se já souber o formato analógico e o Unit ID que o seu mestre usa, escolha-os em **Comunicação com o mestre**; dá para mudar depois.

   ![Diálogo "Abrir planta", com o formato analógico e o Unit ID](img/criar-planta.png "Abrir planta: o formato e o Unit ID podem ser escolhidos já aqui")

2. A planta abre rodando, mas sem nenhum mestre: ela não tem controle próprio. A faixa **Conecte seu mestre Modbus** mostra o que configurar no mestre, com botões para copiar.

   ![Faixa "Conecte seu mestre Modbus", com servidor, porta, Unit ID e formato](img/sem-mestre.png "Os dados da conexão aparecem assim que a planta abre")

| Campo | Valor |
| --- | --- |
| Servidor (IP) | O do servidor do simulador. No PC de desenvolvimento, `127.0.0.1`. |
| Porta | A da planta, entre 15000 e 15999. Cada planta tem a sua. |
| Unit ID | 1 (padrão; muda em **Configurações**) |
| Protocolo | Modbus TCP padrão: funções 1, 2, 3, 4, 5, 6, 15 e 16 |

A aba **Conexão** (no **+** da barra de abas) traz os mesmos dados, um resumo deste guia para cada mestre, os mestres autorizados e as conexões abertas.

![Aba Conexão: dados para o mestre, como conectar, mestres autorizados e conexões](img/conexao.png "Aba Conexão")

## 2. Pareamento

A planta só atende mestres autorizados. A primeira conexão de um IP novo fica pendente: o servidor a mantém aberta, mas **não responde** às requisições até alguém aceitar o pedido. O mestre vê isso como time-out.

1. Ligue o mestre (ele vai dar time-out por enquanto).
2. Na página da planta aparece o pedido, com o IP do mestre, a porta e o prazo de 60 s. Clique em **Aceitar**.

   ![Diálogo "Pedido de conexão Modbus"](img/pareamento.png "Pedido de conexão: aceite só se o IP for o do seu mestre")

3. A partir daí o IP fica autorizado nessa planta; as próximas conexões dele são atendidas na hora, e a barra de estado mostra **Mestre conectado**.

> [!TIP]
> Fechou o diálogo sem responder? O pedido continua na barra de estado, com o botão **Responder**, até o prazo acabar. Sem resposta em 60 s, a conexão pendente é fechada; o mestre reconecta e um novo pedido aparece.

> [!WARNING]
> Aceite só o IP do seu mestre. Num IP desconhecido, clique em **Recusar**: a conexão é fechada e o IP fica 60 s sem poder pedir de novo.

Na aba **Conexão**, **Retirar…** tira a autorização de um IP e fecha as conexões dele.

### Pela API REST (scripts e testes automáticos)

Tudo isso também pode ser feito pela API, sem a página. No PowerShell, com o servidor em `http://localhost:5080`:

```powershell
$api = "http://localhost:5080/api"
$p = Invoke-RestMethod -Method Post "$api/plants" -ContentType "application/json" -Body '{"scenarioId":"caldeira"}'
"Planta $($p.id), porta Modbus $($p.modbusPort)"

$m = Invoke-RestMethod "$api/plants/$($p.id)/modbus"
$m.pendingRequests          # IP do mestre e prazo (60 s)
Invoke-RestMethod -Method Post "$api/plants/$($p.id)/modbus/pairing/$($m.pendingRequests[0].id)/accept"
```

| O quê | Como |
| --- | --- |
| Recusar um pedido | `POST $api/plants/{id}/modbus/pairing/{pedido}/refuse` |
| Autorizar um IP antes de ele conectar | `POST $api/plants/{id}/modbus/masters` com `{"address":"127.0.0.1"}` |
| Retirar a autorização | `DELETE $api/plants/{id}/modbus/masters/127.0.0.1`. As conexões desse IP são fechadas. |
| Trocar o Unit ID | `PUT $api/plants/{id}/modbus/unit-id` com `{"unitId":255}` |
| Ver conexões, autorizados e contadores | `GET $api/plants/{id}/modbus` |
| Ver quem escreveu cada registrador | `GET $api/plants/{id}/modbus/writes` |

## 3. Mapa da caldeira

Endereços em base 0 (CODESYS, OpenPLC, `pymodbus`) e na notação clássica (Siemens `MB_CLIENT` e muitos SCADAs).

| Área | Base 0 | Clássica | Sinal | Faixa (4–20 mA) |
| --- | --- | --- | --- | --- |
| Coil | 0 | 1 | P-101: liga a bomba | — |
| Entrada discreta | 0 | 10001 | P-101 em operação | — |
| Entrada discreta | 1 | 10002 | LSLL-101: nível muito baixo | — |
| Entrada discreta | 2 | 10003 | LSHH-101: nível muito alto | — |
| Entrada discreta | 3 | 10004 | PSH-101: pressão alta | — |
| Entrada discreta | 4 | 10005 | PSV-101 aberta | — |
| Entrada discreta | 5 | 10006 | Watchdog disparado | — |
| Holding register | 0 | 40001 | FV-101: comando da válvula de água | 0–100 % |
| Holding register | 1 | 40002 | FV-102: comando da válvula de combustível | 0–100 % |
| Holding register | 10 | 40011 | Heartbeat do mestre (basta mudar) | — |
| Input register | 0 | 30001 | LT-101: nível do tubulão | 0–1,2 m |
| Input register | 1 | 30002 | PT-101: pressão do vapor | 0–16 bar |
| Input register | 2 | 30003 | FT-101: vazão de água | 0–4 kg/s |
| Input register | 3 | 30004 | FT-102: vazão de vapor | 0–5 kg/s |
| Input register | 4 | 30005 | FV-101: posição real | 0–100 % |
| Input register | 5 | 30006 | FV-102: posição real | 0–100 % |
| Input register | 100–109 | 30101–30110 | Diagnóstico em `float32` (nível, pressão, vazões, FV-103) | engenharia |

O mapa completo da planta, no formato em uso, está no **+** → **Mapa de I/O** (para imprimir ou salvar em PDF) e no menu **Exportar** (CSV). A aba **Monitor** mostra cada registrador ao vivo, com o valor bruto, o de engenharia e quem escreveu por último.

![Aba Monitor: registradores ao vivo, com o valor bruto, o de engenharia e a última escrita](img/monitor.png "Aba Monitor")

## 4. Escala

No formato padrão (0–27648, igual ao cartão analógico Siemens), 4 mA = 0 e 20 mA = 27648. Leia os registradores como `INT` (com sinal): abaixo de 4 mA o valor é negativo.

```text
valor = LRV + contagens / 27648 × (URV − LRV)
contagens = (valor − LRV) / (URV − LRV) × 27648
```

Exemplo: LT-101 = 13824 contagens → 0 + 13824 / 27648 × 1,2 = 0,6 m. Para abrir FV-101 em 50 %, escreva 13824 no holding register 0.

O formato muda em **Configurações** → **Formato analógico**: 0–27648 (Siemens), 0–10000, 0–32767 ou `float32` em unidades de engenharia (2 registradores por sinal). A mudança vale no passo seguinte, sem reiniciar a planta, e vai para o log.

![Configurações: escolha do formato analógico, com o exemplo de cada um](img/configuracoes-formato.png "Formato analógico, em Configurações")

## 5. Erros comuns

| Sintoma | Causa provável |
| --- | --- |
| Time-out em toda requisição | Pareamento pendente: aceite o pedido. |
| Conexão fechada logo ao conectar | IP recusado há menos de 60 s, ou limite de conexões da planta (8). |
| Exceção 02 (endereço ilegal) | Endereço fora do mapa (ex.: input register 200). A conexão continua válida. |
| Exceção 0B | Unit ID diferente do configurado na planta. |
| Exceção 03 | Quantidade inválida (ex.: mais de 125 registradores numa leitura). |
| Válvula não se mexe | O mestre escreve num endereço errado, ou o watchdog disparou (entrada discreta 5). |

O Modbus TCP não tem senha nem criptografia: a proteção é o pareamento por IP.
