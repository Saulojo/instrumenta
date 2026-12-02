# TIA Portal

Este guia liga um CLP Siemens S7-1200 ou S7-1500, programado no TIA Portal, à caldeira, com a instrução `MB_CLIENT` como mestre Modbus TCP. No fim, o CLP lê as medições, comanda as válvulas e fecha a malha de nível com o `PID_Compact`.

Antes, abra uma planta e anote o servidor, a porta e o Unit ID, como em [Conectar um mestre Modbus](modbus.md).

> [!NOTE]
> Os passos seguem a ajuda do TIA Portal e ainda não foram conferidos com um CLP S7 ligado ao simulador. Os nomes dos parâmetros podem mudar entre versões da instrução `MB_CLIENT`: confira na ajuda da sua versão.

## Escolher o CLP

- **S7-1200 ou S7-1500 real**, ligado à rede do servidor.
- **PLCSIM Advanced** (S7-1500): faz Modbus TCP com a rede pelo adaptador virtual.
- O **PLCSIM** comum não faz Modbus TCP com a rede. Sem o PLCSIM Advanced, use [CODESYS](codesys.md), [OpenPLC](openplc.md) ou [Python](python.md).

## Configurar a conexão

Crie um DB global com uma variável do tipo `TCON_IP_v4` para cada `MB_CLIENT` (cada uma é uma conexão TCP):

| Campo | Valor |
| --- | --- |
| `InterfaceId` | HW identifier da interface PROFINET (por exemplo, 64) |
| `ID` | Único por conexão: 1, 2, 3… |
| `ConnectionType` | `16#0B` (TCP) |
| `ActiveEstablished` | `TRUE` |
| `RemoteAddress.ADDR` | IP do servidor, byte a byte |
| `RemotePort` | Porta da planta |
| `LocalPort` | 0 |

## Acertar o Unit ID

O `MB_CLIENT` usa o Unit ID 255 por padrão (variável estática `MB_UNIT_ID` do DB de instância, nas versões que a têm), e a planta responde ao Unit ID 1. Escolha uma das opções:

- ponha `MB_UNIT_ID := 1` no DB de instância de cada `MB_CLIENT`; ou
- mude o **Unit ID da planta** para 255, na aba **Configurações** da planta (veja [Configurações da comunicação](configuracoes.md)).

Com o Unit ID errado, a planta responde com a exceção 11 (0B), e o `STATUS` do bloco mostra o erro.

## Chamar o MB_CLIENT

O `MB_CLIENT` usa a notação clássica: o endereço escolhe a área e a função.

| Instância | `MB_MODE` | `MB_DATA_ADDR` | `MB_DATA_LEN` | Função | `MB_DATA_PTR` |
| --- | --- | --- | --- | --- | --- |
| Leitura | 0 | 30001 | 6 | 04 (input registers) | `Array[0..5] of Int` |
| Comandos | 1 | 40001 | 2 | 16 (holding registers) | `Array[0..1] of Int` |
| Heartbeat | 1 | 40011 | 1 | 16 | `Int` |

Use uma instância, com o seu `ID` de conexão, por linha. Dispare `REQ` a cada 100 ms, ou quando `DONE` ou `ERROR` da chamada anterior subir.

## Escalar as medições

As medições chegam como `INT` de 0 a 27648, como num cartão analógico. Use `NORM_X` e `SCALE_X`:

```iecst
"Nivel_m" := SCALE_X(MIN := 0.0, VALUE := NORM_X(MIN := 0, VALUE := "Leitura"[0], MAX := 27648), MAX := 1.2);
"Comandos"[0] := REAL_TO_INT(NORM_X(MIN := 0.0, VALUE := "SaidaPI_pct", MAX := 100.0) * 27648.0);
```

As faixas de cada sinal estão em [Caldeira com tubulão](caldeira.md).

## Fechar a malha de nível

1. Use o `PID_Compact` com PV = `"Nivel_m"`, setpoint 0,6 m e a saída em % (`Output`) para `"Comandos"[0]`. Como ponto de partida de sintonia: ganho 20 e tempo integral 250 s, em % da faixa.
2. Incremente o heartbeat a cada ciclo da chamada de escrita. Com o watchdog ligado (em [Configurações da comunicação](configuracoes.md)), se o heartbeat parar por mais que o tempo limite, a planta vai ao estado seguro.
3. Baixe o programa e, na página da planta, aceite o **Pedido de conexão Modbus** do IP do CLP.

Se algo não funcionar, veja [Solução de problemas](problemas.md).
