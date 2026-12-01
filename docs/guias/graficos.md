# Gráficos

A aba **Gráficos** mostra a planta desde o início da sessão: as medições, os comandos do mestre, as posições das válvulas, os distúrbios e os sinais discretos. Use-a para analisar uma resposta, comparar o comando com a posição de uma válvula ou exportar um trecho para a planilha.

Abra pelo **+** da barra de abas, por **Abrir na aba Gráficos** (em **Processo**), por **Gráfico** (no detalhe de um instrumento) ou por **Ver no gráfico** (no menu de uma linha do monitor).

![Aba Gráficos, com as malhas de nível e pressão](img/graficos.png "Aba Gráficos")

## Ler os gráficos

- **Malha de nível**: o nível LT-101, o comando e a posição da FV-101 e as vazões de água (FT-101) e de vapor (FT-102).
- **Malha de pressão**: a pressão PT-101, o comando e a posição da FV-102 (combustível) e a carga FV-103.
- **Discretos**: uma faixa por sinal liga-desliga (bomba, chaves de nível e pressão, válvula de alívio), escura enquanto o sinal está ligado.

As linhas estão em % da faixa de cada sinal, para caberem no mesmo eixo. Elas diferem pela cor e pelo traço (contínuo, tracejado, pontilhado…), então dá para ler também em impressão preto e branco. A legenda mostra o valor de cada sinal na unidade dele (m, bar, kg/s, %).

## Escolher a janela de tempo

Em **Janela**, escolha **2 min**, **10 min**, **30 min** ou **Toda a sessão**. A sessão começa quando a planta abre, ou no último reinício.

Quem abre a planta depois, em outro computador, vê o mesmo histórico desde o início: ele fica no servidor. Os últimos 2 minutos ficam com todos os pontos; o que vem antes é guardado a um ponto por segundo.

## Ler um instante

Passe o ponteiro sobre um gráfico: o instante aparece no alto (t = … s) e a legenda passa a mostrar os valores daquele instante, em todos os gráficos.

Pelo teclado, tecle Tab até um gráfico e use ← e → para andar no tempo, Home e End para ir ao começo e ao fim da janela, e Esc para voltar aos valores atuais.

## Congelar

**Congelar** para a janela no instante atual, para você analisar sem o gráfico andar. A planta continua rodando, e o histórico continua sendo guardado; clique de novo em **Congelar** para voltar ao tempo real.

## Escolher os sinais

Na coluna **Sinais**, marque ou desmarque cada sinal, por grupo: medições, posições das válvulas, comandos do mestre, distúrbios e discretos.

## Exportar um trecho

**Exportar trecho (CSV)** baixa os pontos da janela mostrada, só dos sinais marcados, com o tempo simulado na primeira coluna e cada sinal na sua unidade. O arquivo usa vírgula entre as colunas e ponto decimal, o formato que planilhas e scripts leem direto. Para o ensaio completo, com tudo o que o mestre escreveu, veja [Exportar dados](exportar.md).
