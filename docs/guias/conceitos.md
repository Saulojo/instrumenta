# Como o simulador funciona

O Instrumenta simula uma planta de processo contínuo num servidor e a expõe como um escravo Modbus TCP. Qualquer mestre Modbus controla a planta: um CLP real, um soft-PLC, um SCADA ou um script. A página no navegador é a IHM: mostra a planta, os alarmes e os gráficos, mas não faz o controle.

## A planta

- **Roda no servidor.** O cálculo da física acontece no servidor, a cada 10 ms de tempo simulado, em tempo real. O navegador só recebe o estado (20 vezes por segundo) e o mostra.
- **Não tem controle próprio.** Válvulas e bomba só se mexem quando o mestre escreve nelas. Sem mestre, a planta continua rodando, mas ninguém corrige o nível nem a pressão.
- **Tem instrumentos como os de campo.** Os transmissores mandam a medição em 4–20 mA, com amortecimento e um pouco de ruído; o mestre lê a medição em contagens, como num cartão analógico (veja [Mapa Modbus e escala](mapa-e-escala.md)).
- **É repetível.** Dois ensaios com os mesmos comandos dão o mesmo resultado, inclusive o ruído das medições.

## O mestre e o pareamento

Cada planta tem a sua porta Modbus TCP (entre 15000 e 15999) e responde a um Unit ID (1, por padrão). Quando um IP novo conecta, a planta segura a conexão e pergunta a você se ele pode controlar a planta: é o **pareamento**. Até alguém aceitar, o mestre não recebe resposta. Depois de aceito, o IP fica autorizado naquela planta.

O Modbus TCP não tem senha nem criptografia; o pareamento é a proteção contra outra pessoa da rede comandar a sua planta. Veja [Conectar um mestre Modbus](modbus.md).

## A IHM

A página da planta segue a norma ISA-101 de IHMs de alto desempenho:

- o normal aparece em cinza; a cor fica para o que pede atenção (alarme, valor forçado);
- um alarme tem cor, forma e número da prioridade, nunca só a cor;
- nada pisca.

Só quem criou a planta a abre (a sua conta ou, sem conta, o navegador em que ela foi criada) e, na planta de uma conta, quem recebeu um convite; veja [Compartilhar uma planta](compartilhar.md). Você pode abri-la em mais de uma aba, e todas mostram o mesmo estado.

## Quanto tempo a planta dura

Com um mestre conectado, a planta continua rodando mesmo que você feche a página. Sem mestre:

- a planta de uma conta **hiberna** 5 minutos depois que você fecha a página: o estado fica guardado, e ela volta de onde parou quando você a abrir;
- a planta de visitante é encerrada 30 minutos depois, e o endereço deixa de funcionar. Ela também termina 60 minutos depois de criada, mesmo em uso.

Veja [Contas e plantas salvas](contas.md).

Algumas ações mudam o estado sem encerrar a planta:

| Ação | O que acontece |
| --- | --- |
| **Pausar** | O tempo simulado para. O mestre continua conectado e lendo os mesmos valores; o que ele escrever vale quando a planta for retomada. |
| **Reiniciar…** | A planta volta ao estado inicial do cenário. O mestre continua conectado e autorizado, e as configurações de comunicação ficam como estão. |

## Próximos passos

- [Primeiros passos](primeiros-passos.md), se ainda não fez.
- [A tela da planta](tela-da-planta.md), para conhecer cada parte da IHM.
