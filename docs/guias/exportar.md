# Exportar dados

Você pode levar para fora da página o ensaio completo da planta, o log, o mapa de I/O e trechos dos gráficos. Tudo sai em formatos abertos: CSV para planilhas e scripts, PDF para imprimir.

![Menu Exportar, na barra de estado](img/exportar.png "Menu Exportar")

## Baixar o ensaio

Na barra de estado, **Exportar → Baixar ensaio (CSV)** baixa o registro da planta desde a criação (ou desde o último reinício):

- uma linha a cada mudança de comando e, no mínimo, a cada 100 ms de tempo simulado;
- o tempo simulado, o que o mestre escreveu (coils e holding registers, como chegaram), as configurações de comunicação, as entradas e as saídas da planta em unidades do SI e o estado do watchdog;
- a falha em vigor em cada transmissor (`LT-101_fault` e as outras colunas `_fault`), se o professor injetou alguma. As saídas são as do processo, sem o efeito da falha. O aluno só recebe essas colunas depois que a atividade encerra.

Numa atividade de turma com o bloco de diagnóstico desligado, o ensaio só pode ser baixado depois que ela encerra. Veja [Turmas](turmas.md).

O arquivo começa com um cabeçalho que diz o cenário e a amostragem. Ele registra exatamente o que aconteceu: reproduzido no servidor, gera o mesmo resultado.

## Baixar o log

**Exportar → Log da planta (CSV)**, ou **Baixar CSV** na aba **Log**, baixa os eventos da sessão, do mais antigo ao mais novo: horário (UTC), tipo do evento, autor e detalhes. O log recomeça vazio quando a planta hiberna. Veja [Monitor e log](monitor-e-log.md#log).

## Exportar o mapa de I/O

O mapa de I/O lista cada sinal da planta com a área, os endereços (base 0 e clássico), quem lê ou escreve, o tipo, o valor bruto em 4 e 20 mA, a faixa e a unidade, no formato analógico em uso.

- **Exportar → Mapa de I/O (CSV)** baixa a lista para uma planilha.
- **Exportar → Mapa de I/O (PDF)** abre uma página pronta para imprimir ou salvar em PDF, com o nome do cenário, o formato, o Unit ID e a porta. Use o botão **Imprimir ou salvar em PDF** e escolha "Salvar como PDF" no diálogo do navegador.

O mesmo mapa também abre pelo **+** da barra de abas → **Mapa de I/O**.

## Exportar um trecho dos gráficos

Na aba **Gráficos**, **Exportar trecho (CSV)** baixa só a janela de tempo mostrada e os sinais marcados, em unidades de engenharia. Veja [Gráficos](graficos.md).
