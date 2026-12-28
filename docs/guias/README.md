# Documentação do Instrumenta

Estes arquivos são a documentação de uso do simulador. O site mostra as mesmas páginas em `/docs`, com navegação, busca e imagens; aqui no GitHub elas também podem ser lidas direto.

## Começar

- [Primeiros passos](primeiros-passos.md): abrir uma planta, ligar um mestre e ver a malha de nível funcionando.
- [Como o simulador funciona](conceitos.md): a planta no servidor, o mestre, o pareamento e a IHM.

## Conectar o mestre

- [Conectar um mestre Modbus](modbus.md): dados da conexão, pareamento e como conferir a comunicação.
- [CODESYS](codesys.md)
- [OpenPLC](openplc.md)
- [TIA Portal](tia-portal.md)
- [Python](python.md)

## Usar a planta

- [A tela da planta](tela-da-planta.md)
- [Contas e plantas salvas](contas.md)
- [Compartilhar uma planta](compartilhar.md)
- [Turmas](turmas.md)
- [Gráficos](graficos.md)
- [Monitor e log](monitor-e-log.md)
- [Configurações da comunicação](configuracoes.md)
- [Exportar dados](exportar.md)

## Referência

- [Caldeira com tubulão](caldeira.md)
- [Mapa Modbus e escala](mapa-e-escala.md)
- [Solução de problemas](problemas.md)

## Para quem desenvolve

- Os grupos e a ordem das páginas no site ficam em `web/src/ui/docs/content.ts`. O título de cada página (o `#` do arquivo) é o mesmo na navegação, nos cartões e nos links: ao mudar um título, mude também os links que o citam.
- Imagens: veja [`img/README.md`](img/README.md).
- [`com0com.md`](com0com.md) é uma nota técnica sobre portas COM virtuais para o HART (Fase 3) e não aparece no site.
