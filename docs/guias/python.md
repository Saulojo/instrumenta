# Python

Com a biblioteca `pymodbus`, um script Python vira um mestre Modbus TCP. É o jeito mais rápido de testar a planta, de registrar um ensaio ou de experimentar uma estratégia de controle antes de levá-la ao CLP.

Antes, abra uma planta e anote o servidor, a porta e o Unit ID, como em [Conectar um mestre Modbus](modbus.md).

> [!NOTE]
> Conferido com o Python 3.15 e o `pymodbus` 3.16.2, no Windows 11. Precisa do `pymodbus` 3.10 ou mais novo.

## Instalar

```bash
pip install pymodbus
```

## Rodar o exemplo pronto

O exemplo [`level_loop.py`](../../tools/modbus-master/level_loop.py) fecha a malha de nível da caldeira: lê o nível LT-101, calcula um PI e comanda a válvula de água FV-101, mantém a bomba ligada e o heartbeat em dia.

```bash
python level_loop.py --host 192.168.0.10 --port 15003
```

Na primeira vez, o script mostra `Aguardando o pareamento...`: aceite o **Pedido de conexão Modbus** na página da planta. Depois disso, ele imprime, a cada segundo, o setpoint, o nível e o comando e a posição da FV-101.

| Opção | Padrão | Para quê |
| --- | --- | --- |
| `--host` | `127.0.0.1` | IP do servidor |
| `--port` | — | Porta da planta |
| `--unit` | 1 | Unit ID |
| `--setpoint` | 0,6 | Setpoint de nível, em metros |
| `--kp`, `--ti` | 20, 250 s | Sintonia do PI (% de válvula por % de nível; tempo integral) |
| `--step-at`, `--step-to` | — | Degrau de setpoint: quando (s) e para quanto (m) |
| `--duration` | 0 | Duração do ensaio, em segundos (0: até Ctrl+C) |
| `--csv` | — | Arquivo para registrar o ensaio |

Por exemplo, um ensaio de 5 minutos com degrau de setpoint de 0,6 para 0,55 m aos 20 s, registrado em CSV:

```bash
python level_loop.py --port 15003 --step-at 20 --step-to 0.55 --duration 300 --csv ensaio.csv
```

## Escrever o seu próprio mestre

O básico de um mestre para a caldeira, no formato padrão (0–27648):

```python
from pymodbus.client import ModbusTcpClient

client = ModbusTcpClient("192.168.0.10", port=15003, timeout=1, retries=0)
client.connect()
batida = 0

client.write_coil(0, True, device_id=1)                    # P-101: liga a bomba
contagens = client.read_input_registers(0, count=1, device_id=1).registers[0]
if contagens >= 0x8000:                                      # abaixo de 4 mA, o valor é negativo
    contagens -= 0x10000
nivel_m = contagens / 27648 * 1.2                            # LT-101: faixa de 0 a 1,2 m

client.write_register(0, 13824, device_id=1)                 # FV-101 em 50 %

batida = (batida + 1) % 65536                                # heartbeat: basta mudar a cada ciclo
client.write_register(10, batida, device_id=1)
```

- No `pymodbus` 3.10 ou mais novo, o Unit ID se chama `device_id`; antes, `slave`.
- O valor lido vem sem sinal (0 a 65535). Converta para inteiro com sinal, como acima.
- Os endereços, as faixas e a escala de cada sinal estão em [Caldeira com tubulão](caldeira.md) e em [Mapa Modbus e escala](mapa-e-escala.md).
