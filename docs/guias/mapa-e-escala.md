# Mapa Modbus e escala

Referência de como a planta expõe os sinais no Modbus TCP: as áreas, as duas notações de endereço, os formatos analógicos e o que acontece fora da faixa. Os sinais de cada cenário estão na página do cenário, como [Caldeira com tubulão](caldeira.md).

## Áreas e funções

| Área | Quem escreve | Conteúdo | Funções |
| --- | --- | --- | --- |
| Coils | o mestre | Comandos liga-desliga (bomba) | 1 (ler), 5 e 15 (escrever) |
| Entradas discretas | a planta | Estados e chaves | 2 |
| Holding registers | o mestre | Comandos analógicos (válvulas) e o heartbeat | 3 (ler), 6 e 16 (escrever) |
| Input registers | a planta | Medições, posições das válvulas e o bloco de diagnóstico | 4 |

Um pedido fora do mapa recebe a exceção 2 (endereço ilegal); a conexão continua valendo.

## Notação dos endereços

Há duas formas de escrever o mesmo endereço:

| Notação | Coil 0 | Entrada discreta 0 | Input register 0 | Holding register 0 | Usada por |
| --- | --- | --- | --- | --- | --- |
| Base 0 | 0 | 0 | 0 | 0 | CODESYS, OpenPLC, `pymodbus` |
| Clássica | 1 | 10001 | 30001 | 40001 | `MB_CLIENT` da Siemens, muitos SCADAs |

Na clássica, o primeiro dígito diz a área, e a contagem começa em 1. O monitor mostra as duas; o mapa de I/O também.

## Formatos analógicos

O formato vale para as medições (input registers) e para os comandos analógicos (holding registers). Muda em [Configurações da comunicação](configuracoes.md).

| Formato | 4 mA | 20 mA | Tipo no mestre |
| --- | --- | --- | --- |
| 0–27648 (Siemens), padrão | 0 | 27648 | `INT` |
| 0–10000 | 0 | 10000 | `INT` |
| 0–32767 | 0 | 32767 | `INT` |
| float32 | o valor em unidades de engenharia | | `REAL`, em 2 registradores |

Para converter contagens em valor de engenharia, com a faixa do instrumento (LRV a URV):

```text
valor     = LRV + contagens / fundo_de_escala × (URV − LRV)
contagens = (valor − LRV) / (URV − LRV) × fundo_de_escala
```

Exemplo no formato padrão: LT-101 (0 a 1,2 m) em 13824 contagens → 13824 / 27648 × 1,2 = 0,6 m. Para abrir a FV-101 em 50 %, escreva 13824 no holding register 0.

> [!IMPORTANT]
> Leia os registradores como inteiros **com sinal** (`INT`). Abaixo de 4 mA, o valor é negativo; lido sem sinal, ele aparece como um número perto de 65535.

### float32

No `float32`, cada sinal analógico ocupa 2 registradores seguidos, com o valor já em m, bar, kg/s ou %. Por padrão, a palavra alta vem primeiro (**Normal (big-endian)**). Se o seu mestre espera a outra ordem, escolha **Invertida (word swap)** na **Ordem das palavras do float32**. Como os endereços mudam, consulte o **Mapa de I/O** da planta no formato escolhido.

## Fora da faixa e falha de instrumento

A planta se comporta como um transmissor real de 4–20 mA:

- a medição satura em 3,8 mA (abaixo da faixa) e em 20,5 mA (acima);
- 3,6 mA ou menos e 21 mA ou mais indicam **falha do transmissor** (recomendação NAMUR NE43).

| Formato | Falha baixa (3,6 mA) | Falha alta (21 mA) |
| --- | --- | --- |
| 0–27648 | −691 | 29376 |
| 0–10000 | −250 | 10625 |
| 0–32767 | −819 | 32767 |

No `float32`, a falha aparece como um valor fora da faixa do instrumento. No 0–32767, o topo satura em 32767, o maior valor de um `INT`.

## Bloco de diagnóstico

Os input registers 100 a 109 (30101 a 30110) trazem nível, pressão, vazão de água, vazão de vapor e a carga FV-103 em `float32`, em unidades de engenharia, qualquer que seja o formato analógico. Ligue ou desligue em **Configurações** → **Bloco de diagnóstico**.
