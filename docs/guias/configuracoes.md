# Configurações da comunicação

A aba **Configurações** muda como a planta conversa com o mestre: o formato dos valores analógicos, o Unit ID, o watchdog, os mestres permitidos e o bloco de diagnóstico. As mudanças valem no passo seguinte da simulação, sem reiniciar a planta, e ficam registradas no log.

Abra pelo **+** da barra de abas.

## Mudar e aplicar

1. Mude o que precisar. A barra no pé da página lista cada alteração ainda não aplicada, com o valor de antes e o novo.

   ![Barra de alterações não aplicadas](img/configuracoes-pendentes.png "As alterações só valem depois de Aplicar")

2. Clique em **Aplicar**. Um aviso confirma o que passou a valer, e o log registra a mudança com o seu nome (ou, sem conta, com o seu IP). Para voltar ao que estava, clique em **Desfazer**.

Se outra pessoa mudar as configurações da mesma planta, a tela mostra os valores novos na hora.

## Formato analógico

Como o mestre lê as medições e escreve os comandos analógicos. Escolha o formato do cartão ou do controlador que você usa:

![Formato analógico em Configurações, com o exemplo de cada formato](img/configuracoes-formato.png "Formato analógico")

| Formato | 4 mA | 20 mA | Quando usar |
| --- | --- | --- | --- |
| **0–27648 (Siemens)** (padrão) | 0 | 27648 | Cartões analógicos Siemens; `NORM_X` e `SCALE_X` |
| **0–10000** | 0 | 10000 | Mestres que trabalham em décimos de porcento |
| **0–32767** | 0 | 32767 | Escala cheia de um `INT` |
| **float32 em unidades de engenharia** | — | — | O valor já em m, bar, kg/s ou %, em 2 registradores por sinal |

No `float32`, escolha também a **Ordem das palavras do float32**: **Normal (big-endian)**, com a palavra alta primeiro, ou **Invertida (word swap)**. Detalhes da escala em [Mapa Modbus e escala](mapa-e-escala.md).

> [!IMPORTANT]
> Mudar o formato muda os endereços no `float32` (cada sinal passa a ocupar 2 registradores) e o significado dos números. Ajuste o programa do mestre ao mesmo tempo, ou ele vai ler valores errados.

## Unit ID

O endereço de escravo a que a planta responde, de 1 a 255; o padrão é 1. Pedidos com outro Unit ID recebem a exceção 11. O `MB_CLIENT` da Siemens usa 255 por padrão: mude aqui ou no mestre (veja [TIA Portal](tia-portal.md)).

## Watchdog

Com **Ligado**, a planta exige que o mestre mude o **heartbeat** (holding register 10) pelo menos uma vez a cada **Tempo limite** (2 s, por padrão). Se o heartbeat ficar parado, a planta vai ao estado seguro, como faria um CLP de segurança:

- FV-101 (água) abre totalmente;
- FV-102 (combustível) fecha;
- o alarme **Watchdog disparado (estado seguro)** aparece, com prioridade 1, e a entrada discreta 5 fica ligada.

Use o watchdog para testar o que acontece quando o mestre para.

## Mestres permitidos

- **Vários ao mesmo tempo** (padrão): mais de um mestre pode ficar conectado e escrevendo. Se dois escreverem no mesmo registrador, a página avisa; veja [Compartilhar uma planta](compartilhar.md#dois-mestres-na-mesma-planta).
- **Um por vez**: aceitar um mestre novo desconecta o anterior. O pedido de conexão avisa qual mestre vai sair. A regra vale por endereço IP: dois mestres atrás do mesmo IP (por exemplo, na mesma rede do laboratório) contam como um.

## Bloco de diagnóstico

Com **Publicar**, os input registers 100 a 109 trazem nível, pressão, vazões e a carga FV-103 já em unidades de engenharia (`float32`), qualquer que seja o formato analógico. Ajuda a conferir a escala do seu programa. Desligue em avaliações, quando o aluno precisa escalar as medições sozinho.
