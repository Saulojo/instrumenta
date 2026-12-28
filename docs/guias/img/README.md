# Imagens dos guias

As imagens aparecem nos guias do repositório (GitHub) e na documentação do site (`/docs`). No Markdown, `![texto alternativo](img/arquivo.png "legenda")`: o texto alternativo descreve a imagem para quem não a vê; a legenda aparece embaixo dela no site.

## Telas do Instrumenta

Geradas pelos testes de telas, com os dados fixos (`web/ui-tests/docs-images.spec.ts`). Quando a tela mudar, refaça:

```powershell
cd web
npm.cmd run build
$env:DOCS_IMAGES = "1"; npm.cmd run ui -- docs-images; Remove-Item Env:DOCS_IMAGES
```

| Arquivo | Tela |
| --- | --- |
| `criar-planta.png` | Diálogo "Abrir planta" (T04), com a comunicação aberta |
| `sem-mestre.png` | Faixa "Conecte seu mestre Modbus" (E01) |
| `pareamento.png` | Pedido de conexão Modbus (T05b) |
| `conexao.png` | Aba Conexão (T05) |
| `configuracoes-formato.png` | Formato analógico, em Configurações (T08) |
| `monitor.png` | Aba Monitor (T09) |
| `compartilhar.png` | Diálogo Compartilhar (T15) |
| `painel-da-turma.png` | Painel do professor (T18) |

## Capturas dos mestres (a fazer, pelo autor)

Precisam dos programas instalados. Em 1280 px de largura (ou o recorte da janela que interessa), PNG, sem dados pessoais (usuário, caminho de pastas com nome). Depois de salvar o arquivo aqui, acrescente a linha do Markdown no guia, no lugar indicado.

| Arquivo | Guia, seção | Legenda sugerida |
| --- | --- | --- |
| `codesys-dispositivos.png` | `codesys.md`, 3 | Árvore de dispositivos: Ethernet → Modbus TCP Client → Modbus TCP Server |
| `codesys-servidor.png` | `codesys.md`, 3 | Modbus TCP Server: IP e porta da planta |
| `codesys-canais.png` | `codesys.md`, 4 | Os quatro canais do servidor Modbus |
| `codesys-mapeamento.png` | `codesys.md`, 5 | Mapeamento de E/S com as variáveis |
| `codesys-online.png` | `codesys.md`, 7 | PLC_PRG online, com `started` verdadeiro e o nível chegando |
| `tia-tcon.png` | `tia-portal.md` | Variável `TCON_IP_v4` com o IP e a porta da planta |
| `tia-mb-client.png` | `tia-portal.md` | Bloco `MB_CLIENT` com `MB_UNIT_ID` |
| `openplc-dispositivo.png` | `openplc.md` | Remote Device Modbus TCP no OpenPLC Editor |
| `openplc-mapeamento.png` | `openplc.md` | IO Tag Mapping com os registradores da planta |
