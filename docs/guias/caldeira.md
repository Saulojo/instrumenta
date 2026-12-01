# Caldeira com tubulão

Referência do cenário **Caldeira com tubulão**: o processo, os sinais com as faixas e os endereços, os alarmes e o watchdog. Use esta página ao escrever o programa do mestre.

## O processo

Uma bomba (P-101) manda água de alimentação para o tubulão (TB-101) pela válvula FV-101. O queimador, alimentado pela válvula de combustível FV-102, aquece a água e gera vapor, que sai do tubulão pela válvula FV-103 para o consumo. Se a pressão passar do limite, a válvula de alívio PSV-101 abre.

A planta começa em regime: 2 kg/s de vapor a 10 bar, nível a meia altura (0,6 m). Ela não tem controle próprio. As duas malhas ficam no seu mestre:

| Malha | Mede | Atua em | Objetivo |
| --- | --- | --- | --- |
| LIC-101 (nível) | LT-101 | FV-101 (água) | Manter o nível do tubulão, por exemplo em 0,6 m |
| PIC-101 (pressão) | PT-101 | FV-102 (combustível) | Manter a pressão do vapor, por exemplo em 10 bar |

A FV-103 é a carga: um distúrbio que você muda na aba **Processo**, em **Distúrbios**. Abrir a FV-103 tira mais vapor, o que derruba a pressão e o nível.

## O que o mestre escreve

| Sinal | Área e endereço (base 0 · clássico) | Faixa | Valor inicial |
| --- | --- | --- | --- |
| P-101: liga a bomba | Coil 0 · 1 | 0 ou 1 | 1 (ligada) |
| FV-101: comando da válvula de água | Holding register 0 · 40001 | 0–100 % | 82,28 % |
| FV-102: comando da válvula de combustível | Holding register 1 · 40002 | 0–100 % | 50 % |
| Heartbeat do mestre | Holding register 10 · 40011 | qualquer valor; basta mudar | — |

## O que o mestre lê

| Sinal | Área e endereço (base 0 · clássico) | Faixa (4–20 mA) |
| --- | --- | --- |
| P-101 em operação | Entrada discreta 0 · 10001 | 0 ou 1 |
| LSLL-101: nível muito baixo | Entrada discreta 1 · 10002 | liga abaixo de 0,30 m |
| LSHH-101: nível muito alto | Entrada discreta 2 · 10003 | liga acima de 0,90 m |
| PSH-101: pressão alta | Entrada discreta 3 · 10004 | liga acima de 12 bar |
| PSV-101: válvula de alívio aberta | Entrada discreta 4 · 10005 | abre a 13 bar e fecha a 12,5 bar |
| Watchdog disparado | Entrada discreta 5 · 10006 | 0 ou 1 |
| LT-101: nível do tubulão | Input register 0 · 30001 | 0–1,2 m |
| PT-101: pressão do vapor | Input register 1 · 30002 | 0–16 bar |
| FT-101: vazão de água | Input register 2 · 30003 | 0–4 kg/s |
| FT-102: vazão de vapor | Input register 3 · 30004 | 0–5 kg/s |
| FV-101: posição real | Input register 4 · 30005 | 0–100 % |
| FV-102: posição real | Input register 5 · 30006 | 0–100 % |
| Bloco de diagnóstico (opcional) | Input registers 100–109 · 30101–30110 | nível, pressão, vazões e FV-103 em `float32` |

Os endereços acima valem nos formatos de contagens (o padrão). No `float32`, cada sinal analógico ocupa 2 registradores, e os endereços mudam: confira no **Mapa de I/O** da planta. As escalas estão em [Mapa Modbus e escala](mapa-e-escala.md).

## Instrumentos

- Os transmissores têm amortecimento (0,5 s; 0,2 s no PT-101) e um pequeno ruído de medição, como os de campo.
- As válvulas não pulam: seguem o comando com uma constante de tempo de 2 s. Compare o comando com a posição real nos [Gráficos](graficos.md).
- As chaves de nível e pressão têm uma pequena histerese: desligam um pouco depois de voltar ao normal.

## Alarmes

| Alarme | Prioridade | Quando |
| --- | --- | --- |
| Watchdog disparado (estado seguro) | 1 (mais alta) | O heartbeat parou por mais que o tempo limite, com o watchdog ligado |
| LSLL-101 · Nível muito baixo | 2 | Nível abaixo de 0,30 m |
| LSHH-101 · Nível muito alto | 2 | Nível acima de 0,90 m |
| PSH-101 · Pressão alta | 2 | Pressão acima de 12 bar |
| PSV-101 · Válvula de alívio aberta | 3 | Pressão chegou a 13 bar |

Na faixa de alarmes, cada prioridade tem cor, forma e número: círculo com 1, triângulo com 2 e quadrado com 3.

## Watchdog

Com o watchdog ligado (em [Configurações da comunicação](configuracoes.md)), se o heartbeat ficar parado por mais que o tempo limite (2 s, por padrão), a planta vai ao estado seguro: a FV-101 abre totalmente e a FV-102 fecha, independentemente do que o mestre escrever, até o heartbeat voltar a mudar.
