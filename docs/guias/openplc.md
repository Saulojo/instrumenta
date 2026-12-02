# OpenPLC

Este guia usa o OpenPLC como mestre Modbus TCP da caldeira, com o mesmo controle de nível dos outros exemplos: lê o nível LT-101, calcula um PI e comanda a válvula de água FV-101, além de manter a bomba ligada e o heartbeat em dia. O projeto pronto está em [`tools/openplc/caldeira-lic101`](../../tools/openplc/caldeira-lic101).

Antes, abra uma planta e anote o servidor, a porta e o Unit ID, como em [Conectar um mestre Modbus](modbus.md).

> [!IMPORTANT]
> Para conversar com a planta, o programa precisa rodar no **OpenPLC Runtime v4** (Linux; no Windows, por WSL ou Docker). O **Simulator** embutido no OpenPLC Editor roda o programa, mas não abre conexões de rede, então o mestre nunca chega à planta.

> [!NOTE]
> O projeto foi montado e compilado no OpenPLC Editor 4.3.5, mas ainda não foi conferido com o Runtime conectado ao simulador. Se algo estiver diferente na sua versão, consulte a documentação do OpenPLC.

## Configurar a planta como dispositivo remoto

1. No **OpenPLC Editor**, abra o projeto (**Open** → pasta `caldeira-lic101`).
2. No projeto pronto, o dispositivo remoto `caldeira` já existe. Num projeto novo, clique no **+** no alto da árvore do projeto → **Remote Device** → **Protocol: Modbus**, dê o nome `caldeira` e clique em **Create**.
3. No transporte **TCP/IP**, preencha o **IP Address** do servidor, a **Port** da planta, o **Slave ID** (o Unit ID, 1 por padrão) e **Timeout** 1000 ms.
4. Em **IO Tag Mapping**, crie os grupos, todos com **Cycle Time** 100 ms e **Error Handling: Keep last value**:

   | Name | Function Code | Offset | Length | Endereço IEC gerado |
   | --- | --- | --- | --- | --- |
   | `medicoes` | 4 – Read Input Registers | 0 | 6 | `%IW0`–`%IW5` |
   | `fv101` | 6 – Write Single Register | 0 | 1 | `%QW0` |
   | `heartbeat` | 6 – Write Single Register | 10 | 1 | `%QW1` |
   | `bomba` | 5 – Write Single Coil | 0 | 1 | `%QX0.0` |

O OpenPLC usa o endereço em base 0 (Offset).

## Conferir o programa

O Editor não cria variáveis a partir dos grupos do dispositivo remoto. Por isso, o programa `main` (ST) declara as variáveis nos endereços que o Editor atribuiu: `LT101 AT %IW0 : INT`, `FV101_POS AT %IW4`, `FV101_CMD AT %QW0`, `HEARTBEAT AT %QW1` e `P101_RUN AT %QX0.0 : BOOL`. Se você criar os grupos em outra ordem, confira os endereços na coluna **Address** e ajuste as declarações.

O PI é o mesmo dos outros exemplos (Kp 20, Ti 250 s, em % da faixa), com a tarefa a 100 ms.

## Rodar e aceitar o pedido

1. Em **Device**, escolha **OpenPLC Runtime v4** e o endereço do runtime.
2. Envie o programa e inicie o runtime.
3. Na página da planta, aceite o **Pedido de conexão Modbus** do IP do runtime.

Acompanhe o nível e a válvula na aba **Gráficos**. Se algo não funcionar, veja [Solução de problemas](problemas.md).
