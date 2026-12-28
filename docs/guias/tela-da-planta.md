# A tela da planta

A página de uma planta é a IHM: mostra o processo, os alarmes e o estado da comunicação, e deixa você provocar distúrbios, forçar medições, pausar e reiniciar. Este guia apresenta cada parte.

![Tela da planta: abas, barra de estado, alarmes, sinóptico e tendências](img/processo.png "A aba Processo, com um mestre conectado, dois alarmes ativos e uma medição forçada")

## Abas

A barra do alto funciona como a de um navegador:

- **⌂** sai da planta para a página inicial, ou para **Minhas plantas** se você entrou na conta. Sair não desliga a planta (veja [Como o simulador funciona](conceitos.md)).
- O **nome da planta** abre o menu da planta: abrir outra planta, a documentação e o tema (automático, claro ou escuro). Na planta salva, também renomear; veja [Contas e plantas salvas](contas.md).
- **Processo** fica sempre aberta. As outras ferramentas abrem em abas próprias, que você fecha no **×** e reordena arrastando (ou pelo teclado, com Alt+Shift+← e Alt+Shift+→).
- O **+** abre **Abrir em nova aba**: as ferramentas (Gráficos, Conexão, Configurações, Monitor, Log e Mapa de I/O) e os instrumentos da planta. Digite parte do nome para filtrar.

![Menu "Abrir em nova aba"](img/nova-aba.png "O + da barra de abas")

As abas abertas ficam lembradas neste navegador, para cada planta, e cada aba tem o seu endereço: o botão Voltar do navegador volta para a aba anterior.

## Barra de estado

Logo abaixo das abas, a barra de estado aparece em qualquer aba:

![Barra de abas e barra de estado](img/barra-de-estado.png "Barra de abas e barra de estado")

| Parte | O que mostra |
| --- | --- |
| Mestre | **Nenhum mestre conectado**, **Pedido de conexão de…** (com **Responder**), **Mestre conectado** e o IP, ou **Mestre com exceções Modbus** |
| Situação | **Rodando** ou **PAUSADA** |
| Tempo simulado | Segundos de processo desde o início (ou o último reinício) |
| Visitante | Quanto falta para a planta de visitante terminar |
| Na planta | Quem mais está com a planta aberta agora |
| Alarmes | **Sem alarmes** ou **Alarmes ativos**, com o símbolo da prioridade mais alta |
| **Pausar** / **Retomar** | Para e solta o tempo simulado; o mestre continua conectado |
| **Reiniciar…** | Volta a planta ao estado inicial, depois de confirmar |
| **Exportar** | Ensaio e log em CSV, mapa de I/O em CSV e PDF (veja [Exportar dados](exportar.md)) |
| **Compartilhar** | Na planta salva, convida outras pessoas (veja [Compartilhar uma planta](compartilhar.md)) |

Se a conexão da página com o servidor cair, um aviso diz desde quando os valores estão parados; a página reconecta sozinha, e a planta continua rodando no servidor.

## Processo

A aba **Processo** reúne o que a operação precisa ver de uma vez:

- **Alarmes**, no topo: cada alarme ativo, da prioridade mais alta para a mais baixa, com o símbolo da prioridade (círculo 1, triângulo 2, quadrado 3), a palavra ALARME e desde quando. Os alarmes e as prioridades da caldeira estão em [Caldeira com tubulão](caldeira.md).
- **Sinóptico**: o desenho do processo com as medições, as posições das válvulas e as chaves de nível e pressão. As variáveis controladas (nível e pressão) têm uma barra que mostra onde o valor está na faixa do instrumento.
- **Distúrbios**: controles para mudar o processo por fora do mestre. Na caldeira, a abertura da válvula de saída de vapor FV-103, que é a carga.
- **Valores forçados**: as medições que você forçou, com **Liberar**.
- **Tendências**: as medições dos últimos 2 minutos, em % da faixa. **Abrir na aba Gráficos** leva aos gráficos completos (veja [Gráficos](graficos.md)).

## Detalhe de um instrumento

Clique numa medição do sinóptico (LT-101, PT-101, FT-101 ou FT-102) para abrir o detalhe do instrumento, ao lado:

![Detalhe do instrumento LT-101, com o valor forçado](img/detalhe-instrumento.png "Detalhe do instrumento")

- o valor, a barra da faixa, a % da faixa e o endereço do sinal no Modbus;
- **Forçar valor**: digite um valor e clique em **Forçar**. O mestre passa a ler esse valor no lugar da medição, até você clicar em **Liberar**;
- **Ver no monitor** e **Gráfico** levam às abas correspondentes.

Feche o detalhe no **×** ou com a tecla Esc.

> [!WARNING]
> Um valor forçado engana o mestre de propósito, para testar o programa (por exemplo, simular um nível alto). Só a leitura muda: o processo continua igual, e o detalhe mostra a medição real em **Medição da planta**. Enquanto estiver forçado, ele aparece em magenta, com a marca FORÇADO, no sinóptico, no detalhe, no painel **Valores forçados** e no monitor. Lembre-se de liberar.

## Pausar e reiniciar

- **Pausar** congela a planta: o tempo simulado para, e as medições ficam como estão. O mestre continua conectado e lendo os mesmos valores; o que ele escrever só vale quando você clicar em **Retomar**. Os distúrbios continuam funcionando.
- **Reiniciar…** volta a planta ao estado inicial do cenário, depois de confirmar. O mestre continua conectado e autorizado, as configurações de comunicação ficam, e os gráficos recomeçam do zero.
