# Monitor e log

O **Monitor** mostra cada registrador Modbus da planta ao vivo, como o mestre o vê. O **Log** conta o que aconteceu na comunicação: conexões, pedidos, exceções e mudanças de configuração. Os dois ajudam a achar por que o mestre não lê ou não escreve o que deveria.

Abra os dois pelo **+** da barra de abas.

## Monitor

![Aba Monitor: registradores ao vivo, com o valor bruto, o de engenharia e a última escrita](img/monitor.png "Aba Monitor")

O monitor atualiza 10 vezes por segundo. Cada área (coils, entradas discretas, holding registers e input registers) diz se o mestre lê ou escreve nela. Em cada linha:

| Coluna | O que mostra |
| --- | --- |
| Endereço | Em **Base 0** (como no CODESYS, OpenPLC e `pymodbus`) ou na notação **Clássica** (como no `MB_CLIENT` e em muitos SCADAs). A escolha fica lembrada neste navegador. |
| Sinal | O nome do sinal na planta |
| Bruto | O valor que trafega no Modbus: o bit, o inteiro com sinal ou, no formato `float32`, as duas palavras em hexadecimal |
| Engenharia | O mesmo valor na unidade do sinal |
| Última escrita | Quem escreveu por último (o IP do mestre) e quando |

- **Buscar tag ou sinal** filtra as linhas.
- **Destacar escritas recentes** marca por alguns segundos as linhas que o mestre acabou de escrever.
- O menu **⋮** de cada linha tem **Forçar valor…** e **Liberar** (nas entradas que o mestre lê), **Abrir detalhe** (nos transmissores) e **Ver no gráfico**.

Com a planta pausada, o monitor mostra a marca **Planta pausada**: as medições param, e o que o mestre escrever só vale quando a planta for retomada.

## Log

![Aba Log, com o filtro de exceções Modbus](img/log.png "Aba Log")

O log guarda os últimos 500 eventos da planta, os novos no topo. Cada linha tem o horário, o evento e, quando houver, o autor (o IP de quem fez a mudança). Eventos repetidos aparecem uma vez só, com a contagem (por exemplo, ×4).

Filtre por tipo:

| Filtro | Eventos |
| --- | --- |
| **Conexões** | Mestre conectado, conexão fechada, limite de conexões |
| **Pareamento** | Pedidos, aceites, recusas, prazos vencidos, autorizações retiradas |
| **Exceções Modbus** | Pedidos que a planta recusou, com o código e o motivo; marcados com EXCEÇÃO |
| **Configuração** | Cada mudança de configuração, com o valor antigo e o novo |
| **Planta** | Valores forçados e liberados, pausa, retomada e reinício |

Os códigos de exceção mais comuns e o que fazer com cada um estão em [Solução de problemas](problemas.md).
