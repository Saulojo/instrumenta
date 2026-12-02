# Primeiros passos

Em cerca de 10 minutos, você abre uma caldeira simulada, liga um mestre Modbus a ela e vê a malha de nível funcionando. Este tutorial usa um script Python pronto como mestre, porque ele roda em qualquer computador; depois, troque pelo seu CLP ou soft-PLC.

Você vai precisar de:

- um navegador atualizado;
- o [Python](https://www.python.org/downloads/) 3.10 ou mais novo, no computador que vai fazer o papel de mestre;
- acesso à rede do servidor do IndustrialSim Web (no laboratório, a rede local; no seu PC, o próprio computador).

## Abrir uma planta

1. No site, clique em **Cenários** na barra do alto.
2. No cartão **Caldeira com tubulão**, clique em **Abrir planta** e, no diálogo, em **Abrir planta** de novo.

   ![Diálogo "Abrir planta", com o formato analógico e o Unit ID](img/criar-planta.png "O formato analógico e o Unit ID podem ficar como estão")

3. A planta abre rodando. Repare na faixa **Conecte seu mestre Modbus**: ela mostra o **Servidor**, a **Porta** e o **Unit ID** que o mestre vai usar. Anote o servidor e a porta.

   ![Faixa "Conecte seu mestre Modbus", com servidor, porta, Unit ID e formato](img/sem-mestre.png "Os dados que o mestre precisa aparecem assim que a planta abre")

> [!NOTE]
> A planta não tem controle próprio: sem um mestre, as válvulas ficam paradas onde estão. É você quem fecha as malhas, no programa do mestre.

## Preparar o mestre

1. Instale a biblioteca Modbus do Python:

   ```bash
   pip install pymodbus
   ```

2. Baixe o exemplo [`level_loop.py`](../../tools/modbus-master/level_loop.py) (no GitHub, botão **Download raw file**). Ele lê o nível LT-101, calcula um controlador PI e comanda a válvula de água FV-101, como faria um CLP.

## Conectar e aceitar o pedido

1. Rode o script com o servidor e a porta que você anotou:

   ```bash
   python level_loop.py --host 192.168.0.10 --port 15003
   ```

   O script mostra `Aguardando o pareamento...`: a planta só atende mestres que você autorizou.

2. Volte à página da planta. Apareceu o **Pedido de conexão Modbus**, com o IP do computador do script. Confira o IP e clique em **Aceitar**.

   ![Diálogo "Pedido de conexão Modbus"](img/pareamento.png "Aceite só se o IP for o do seu mestre")

3. A barra de estado passa a mostrar **Mestre conectado**, e o script começa a imprimir, a cada segundo, o setpoint, o nível e a válvula.

## Ver a malha funcionando

1. No sinóptico da aba **Processo**, acompanhe o nível do tubulão (LT-101) e a posição da FV-101.
2. Em **Distúrbios**, arraste **FV-103 · Válvula de saída de vapor (carga)** de 50 % para 70 %. Mais vapor sai da caldeira, o nível cai, e o PI do script abre a FV-101 para repor a água.
3. Clique em **Abrir na aba Gráficos** para ver a resposta inteira: nível, comando e posição da FV-101 e as vazões, desde que a planta abriu.

![Aba Gráficos, com as malhas de nível e pressão](img/graficos.png "Na aba Gráficos, cada linha difere pela cor e pelo traço")

Pronto: você fechou uma malha de controle contra uma planta que roda no servidor.

## Próximos passos

- Ligue o seu mestre de verdade: [CODESYS](codesys.md), [OpenPLC](openplc.md), [TIA Portal](tia-portal.md) ou o seu próprio script em [Python](python.md).
- Entenda o que acontece por trás em [Como o simulador funciona](conceitos.md).
- Veja os sinais, as faixas e os alarmes da planta em [Caldeira com tubulão](caldeira.md).
