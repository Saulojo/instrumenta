# Validação — Etapa N: Troca do nome para Instrumenta e do logotipo

- Branch: `etapa-n-instrumenta` (criada da `main` depois do merge da 9A, PR #13)
- Data: 21/12/2026
- Site: <https://instrumenta.chilecentral.cloudapp.azure.com>
- Repositório: <https://github.com/Saulojo/instrumenta> (antes `Saulojo/industrialsim-web`)
- Evidências: `docs/validacao/etapa-n/`
- O plano chama este arquivo de `etapa-N.md`; o nome em minúsculas segue o da branch e o da pasta de evidências.

## Ambiente

| Item | Versão |
| --- | --- |
| Local | Windows 11 Pro 10.0.26300, .NET SDK 10.0.404, Node 26.13.0, Python 3.15.2 (só nas ferramentas de autor: `level_loop.py` e `tools/design/logo.py` com fontTools e uharfbuzz) |
| VM | A da 9A: Azure for Students, `instrumenta` (grupo `instrumenta-rg`), Ubuntu Server 24.04 LTS, Caddy 2.11.9, IP 68.211.151.183 |
| Servidor na VM | `instrumenta-0.1.0-f3592b40-linux-x64` (antes `industrialsim-0.1.0-b8826f50-linux-x64`) |
| CI | GitHub Actions, 12 jobs (.NET em Windows, Ubuntu e ARM64; web; design; telas; ponta a ponta; integração; prova HART; pacotes `linux-x64` e `linux-arm64` com ShellCheck) |

Nenhuma dependência nova no servidor nem no web. A fonte do nome no logotipo (IBM Plex Sans SemiBold, OFL) já era a dos tokens; o nome foi convertido em curvas, e os arquivos não carregam a fonte.

## Partes e commits

| Parte | Commit | O quê |
| --- | --- | --- |
| — | `6990cce` | D61 e o escopo do logotipo na Etapa N (feito antes desta sessão). |
| Referência | `d73e1b4` | Gravação de ensaio feita com o servidor antes da troca (`gravacao-antes-da-troca.csv`). |
| A | `5aaa571` | Logotipo D61: símbolo e logo com o nome nas versões clara, escura e monocromática, favicon; `tools/design/logo.py` (gera os SVG), `logo-prancha.mjs` (prancha do favicon) e `logo.test.mjs`; componente `Logo` no web; catálogo da D2; contraste. |
| B | `34fe3e3` | Código: `IndustrialSim.*` → `Instrumenta.*` (solução, projetos, namespaces, locks, threads, esquema), pacote npm, chaves do navegador com migração, formato da gravação com o nome antigo aceito na reprodução. |
| C | `0629e20` | Documentação, guias, README, CLAUDE.md, implantação (`deploy/`, roteiro), CI. |
| C | `e86073c` | Rodapé do site com a UFU (D60). |
| C | `0c21417`, `8c2f2ae`, `f3592b4` | Capturas de referência refeitas no CI (`[atualizar capturas]`); estilos do logotipo no próprio componente (o catálogo não carrega o CSS do site). |
| D | `f7812a8` | `atualizar.sh`: na primeira instalação, não cria `anterior` apontando para `atual` (visto na reinstalação). |
| D | — | VM reinstalada pelo roteiro com os nomes novos, mesmo domínio e mesmo certificado. Repositório renomeado no GitHub. |

## Critérios

| # | Critério | Como foi verificado | Resultado |
| --- | --- | --- | --- |
| 1 | `git grep -i industrialsim` só encontra as exceções listadas | `git grep -i -c industrialsim`; cada ocorrência conferida contra a lista abaixo | Atendido |
| 2 | Build sem avisos; `dotnet test`, `npm test` e `npm run lint` passam; CI verde | `dotnet build -c Release -warnaserror` (0 avisos, 0 erros); `dotnet test` 509 de 509; `npm test` 168; `npm run lint` limpo; `npm run e2e` 13; `npm run ui` 29 aprovados e 5 pulados (comparação de telas só no contêiner Linux do CI); CI 50814983903 e 50820350644 com os 12 jobs verdes | Atendido |
| 3 | Gravação feita antes da troca reproduzida depois com o mesmo hash | `simrun reproduzir` antes e depois da troca, no Windows, e depois na VM (Linux): SHA-256 `E788…8057` nos três; teste automático `TheRecordingMadeBeforeTheRename_IsReproducedWithTheSameHash` | Atendido |
| 4 | Preferências gravadas com o prefixo antigo continuam valendo (teste automático) | `web/src/storageMigration.test.ts`, 5 testes: tema, notação e abas migram; chave nova existente prevalece; outras chaves intactas; idempotente; armazenamento bloqueado | Atendido |
| 5 | Site com Instrumenta e o logotipo D61 no título, cabeçalho, favicon e documentação, claro e escuro; endereço antigo do repositório redireciona | Playwright no site local e no da VM (`site-local/`, `vm/`, `capturas.json`); `curl` e `git ls-remote` no endereço antigo | Atendido |
| 6 | Símbolo legível como favicon em 16 px e no tema escuro (captura) | `tools/design/logo-prancha.mjs`: favicon em 16 e 32 px sobre três fundos claros e três escuros, ampliado 8× (`favicon-16-32-px.png`) | Atendido |
| 7 | VM da 9A reinstalada pelo roteiro abre por HTTPS com os nomes novos | `instalar.sh` e `atualizar.sh` da seção 2 do roteiro (`vm/migrar.log`); `curl`, `openssl`, `systemctl`; planta gravada e controlada por Modbus pela internet | Atendido |

## Detalhes

### 1. Exceções do `git grep -i industrialsim`

| Onde | Por quê |
| --- | --- |
| `docs/validacao/**` | Registros históricos das etapas anteriores e as evidências desta (gravação antes da troca, log da migração da VM). |
| `docs/descritivo.md`: D34, D48, D60 | Decisões antigas com o nome da época: o formato `industrialsim-recording/1` (D34), o nome da D48 trocado pela D60 e o texto da própria D60. |
| `docs/plano.md`: Etapa N (3 linhas) | O escopo e o critério desta etapa citam o nome antigo. |
| `docs/design/fontes/**` | Fontes do Claude Design da Etapa D1 (identidade, protótipo, wireframes), guardadas como foram exportadas. |
| `docs/design/logo/conceitos/*.svg` | Conceitos A, B e C da D1, histórico do logotipo. |
| `docs/design/logo/propostas-nome/instrumenta-ciclo-simbolo.svg` | Desenho de origem da D61 (comentário), mantido como veio do quadro. |
| `PlantRecorder.cs` (`LegacyFormatName`), `RecordingTests.cs`, `ReplayCommandTests.cs` | Compatibilidade: gravações feitas antes da troca continuam reproduzíveis com o cabeçalho original. |
| `web/src/storageMigration.ts` | Compatibilidade: o prefixo antigo das chaves do navegador, para migrar as preferências. |

Os binários do CODESYS em `tools/codesys/` não têm o nome antigo.

Fora do repositório e fora do escopo, ficam com o nome antigo a pasta local do clone (`C:\Projetos\industrialsim-web`) e o arquivo da chave SSH do autor (`~/.ssh/industrialsim`); o roteiro já sugere `instrumenta` para chaves novas.

### 2. Testes e CI

```text
$ dotnet restore server/Instrumenta.sln --locked-mode   → ok
$ dotnet build server/Instrumenta.sln -c Release -warnaserror
    0 Aviso(s)
    0 Erro(s)
$ dotnet test server/Instrumenta.sln -c Release   → 509 aprovados, 0 com falha
$ npm test          → 168 aprovados (inclui storageMigration.test.ts e site.test.tsx)
$ npm run lint      → ESLint, stylelint e Prettier sem erros
$ npm run build; npm run build:catalog   → ok
$ npm run e2e       → 13 aprovados
$ npm run ui        → 29 aprovados, 5 pulados (axe sem violações)
$ node --test tools/design/   → 30 de 30 (inclui logo.test.mjs)
$ node tools/design/contraste.mjs   → 98 pares conferidos, 98 passam
```

CI: execução 50814983903 (commit `f3592b4`, com as capturas de referência novas) e 50820350644 (commit `f7812a8`, com a correção do `atualizar.sh` passando no ShellCheck), os 12 jobs verdes. As capturas de referência foram geradas no contêiner do CI pela execução 50813944395 e conferidas uma a uma (22 atualizadas e `catalogo-logo.png` nova).

### 3. Gravação de antes da troca

A gravação foi feita no commit `6990cce`, antes de qualquer troca: caldeira com gravação ligada, mestre `tools/modbus-master/level_loop.py` em 127.0.0.1 (setpoint 0,6 m, degrau para 0,7 m aos 30 s, 75 s). O arquivo tem o cabeçalho `#format=industrialsim-recording/1`, 8200 passos e 1577 linhas.

| Reprodução | Saída | SHA-256 da gravação e da cópia |
| --- | --- | --- |
| `simrun` antigo, Windows | `reproduzir-antes.txt` | `E78822056A4DA45D55F5B3BD845D18E8B5BA5F7CC2E6D7DD6534709E20178057`, idênticos |
| `simrun` novo, Windows | `reproduzir-depois.txt` | o mesmo, idênticos |
| `simrun` novo, VM Linux x64 | `vm/reproduzir-na-vm.txt` | o mesmo, idênticos |

O formato novo é `instrumenta-recording/1`. A reprodução aceita os dois e escreve a cópia com o cabeçalho da gravação original, por isso o hash não muda. Um formato desconhecido é recusado (`AnUnknownFormat_IsRejected`). O teste `TheRecordingMadeBeforeTheRename_IsReproducedWithTheSameHash` reproduz o arquivo desta pasta no CI, em Windows, Linux x64 e ARM64.

### 4. Preferências do navegador

As chaves passaram de `industrialsim:theme`, `industrialsim.addressNotation` e `industrialsim:tabs:<id>` para o prefixo `instrumenta`. `migrateLegacyStorage()` roda em `main.tsx` antes de aplicar o tema. Ela copia cada chave antiga para a nova se a nova ainda não existir, apaga a antiga e ignora armazenamento bloqueado. Os eventos internos passaram a `instrumenta:theme` e `instrumenta:navigate`.

### 5. Site, logotipo e repositório

Capturas com Playwright, 1280×800, `colorScheme` claro e escuro, no build local (`site-local/`) e no site da VM (`vm/`):

| Página | Título | Marca | Favicon | Rodapé |
| --- | --- | --- | --- | --- |
| `/` e `/docs`, claro e escuro | Instrumenta · simulador de plantas industriais | Instrumenta (com o símbolo D61) | `/favicon.svg`, o da D61 | Projeto de iniciação científica da Universidade Federal de Uberlândia (UFU) |

A documentação (`/docs`) tem o título "Documentação do Instrumenta". O catálogo da D2 ganhou a seção "Logotipo" (`web/ui-tests/__screenshots__/…/catalogo-logo.png`).

Arquivos do logotipo em `docs/design/logo/`, gerados por `tools/design/logo.py`:

| Arquivo | Uso | Cores |
| --- | --- | --- |
| `simbolo.svg`, `logo.svg` | tema claro | `text` #1A1D21, `accent` #1C5A91 |
| `simbolo-escuro.svg`, `logo-escuro.svg` | tema escuro | `text` #E7EAED, `accent` #8CC2F2 |
| `simbolo-mono.svg`, `logo-mono.svg` | uma cor (impressão, carimbo) | `text` #1A1D21 |
| `favicon.svg` (= `web/public/favicon.svg`) | ícone do navegador, 16 e 32 px | segue `prefers-color-scheme` |

Contraste dos pares usados pelo logotipo (`docs/design/contraste.md`): no tema claro, `text` 14,15:1 sobre `bg` e 16,91:1 sobre `surface`, e `accent` 6,01:1 sobre `bg` e 7,19:1 sobre `surface`; no escuro, `text` 15,17:1 e 13,57:1, e `accent` 9,69:1 e 8,67:1. Todos passam com folga sobre o 3:1 de elemento gráfico (WCAG 1.4.11).

O `logo.test.mjs` confere:

- que cada SVG usa só as cores dos tokens do seu tema;
- que o favicon do web é igual ao de `docs/design/logo/`;
- que nenhum arquivo tem `<text>` (o nome está em curvas);
- que todos têm `<title>Instrumenta</title>`.

Repositório renomeado com `gh repo rename instrumenta`; descrição: "Instrumenta — simulador de plantas industriais no navegador, controlado por qualquer mestre Modbus TCP, com instrumentos HART. Ensino e pesquisa (UFU)."

```text
https://github.com/Saulojo/industrialsim-web -> 301 https://github.com/Saulojo/instrumenta
https://github.com/Saulojo/industrialsim-web/blob/main/README.md -> 301 https://github.com/Saulojo/instrumenta/blob/main/README.md
API repos/Saulojo/industrialsim-web -> 301 https://api.github.com/repositories/1454287756
$ git ls-remote https://github.com/Saulojo/industrialsim-web.git refs/heads/main
72997a7398fad734e14037e98b9f62b457f14a96	refs/heads/main      (igual ao do endereço novo)
```

### 6. Favicon em 16 px

![Favicon em 16 e 32 px, temas claro e escuro](etapa-n/favicon-16-32-px.png)

Para caber em 16 px, o favicon reforça o símbolo:

- arco de raio 24 com traço 7 (no símbolo: raio 22, traço 5);
- seta maior;
- tubulão de 32×22 com traço 5;
- nível de água em `accent`.

Fundos claros: #FFFFFF, #DEE1E6 e #E9EBED (abas do Chrome e do Edge e o `bg`). Fundos escuros: #35363A, #202124 e #121518. Nos seis, a malha, a seta e o tubulão com água continuam distinguíveis em 16 px.

### 7. VM reinstalada

Antes, só leitura:

- serviço `industrialsim` ativo, em `/opt/industrialsim`, com 11 gravações em `/var/lib/industrialsim/recordings`;
- certificado do Caddy com série `052C3A095690B7823AFE173A9AEBD34DBCDD`, válido até 17/03/2027.

Migração (`vm/migrar.log`), na ordem da seção 6.1 do roteiro:

1. `systemctl disable --now industrialsim`.
2. `sudo REDE_SSH=any deploy/instalar.sh instrumenta.chilecentral.cloudapp.azure.com 68.211.151.183`, que criou o usuário `instrumenta`, as pastas, o `instrumenta.env`, a unidade e o journald, e regravou o mesmo `Caddyfile`.
3. Conferência da configuração nova contra a antiga: "iguais, fora os nomes".
4. Cópia das 11 gravações para `/var/lib/instrumenta/recordings`, com dono `instrumenta`.
5. `deploy/atualizar.sh instrumenta-0.1.0-f3592b40-linux-x64.tar.gz`: "Servidor no ar".

```text
$ systemctl is-enabled industrialsim instrumenta     → disabled / enabled
$ systemctl is-active instrumenta caddy              → active / active
● instrumenta.service - Instrumenta (site, WebSocket e Modbus TCP)
     CGroup: /system.slice/instrumenta.service └─ /opt/instrumenta/atual/Instrumenta.Server
$ curl https://instrumenta.chilecentral.cloudapp.azure.com/api/health
{"version":"0.1.0+f3592b40a2c9f5338dd4a3f1062c35bb468d3e17", …}
$ openssl s_client … | openssl x509 -noout -serial -issuer -enddate
serial=052C3A095690B7823AFE173A9AEBD34DBCDD
issuer=C=US, O=Let's Encrypt, CN=YE1
notAfter=Mar 17 12:29:42 2027 GMT
```

O certificado é o mesmo: série igual, e o `journalctl -u caddy` não tem emissão nova, só a manutenção de rotina da renovação.

Ensaio pela internet com o servidor novo:

- planta `caldeira` criada pela API com gravação ligada, porta 15000;
- mestre `level_loop.py` do PC autorizado pela API e rodando 30 s com o nível em 0,600 m;
- contadores: 551 requisições, 0 exceções;
- a gravação ficou em `/var/lib/instrumenta/recordings/`, com dono `instrumenta` e cabeçalho `#format=instrumenta-recording/1` (`vm/gravacao-na-vm.csv`);
- reproduzida na própria VM, saiu idêntica (`99BB…01B0`).

Problema achado e corrigido (`f7812a8`):

- **Sintoma:** na primeira instalação em `/opt/instrumenta`, o `atualizar.sh` criou `anterior -> /opt/instrumenta/atual`.
- **Causa:** o `readlink -f` do GNU devolve o caminho mesmo quando `atual` ainda não existe.
- **Risco:** se o servidor novo não respondesse, a volta automática "voltaria" para a própria versão.
- **Correção:** com `readlink -e`, só há `anterior` quando existe uma versão anterior de fato.
- **Teste:** na VM, simulando instalação nova, atualização e o mesmo pacote de novo, com `-f` e com `-e`.
- **Na VM:** o link errado foi removido e o script corrigido copiado.

Limpeza da instalação antiga, com a confirmação do autor (`vm/limpar.sh`, `vm/limpar.log`). O script só remove se o `instrumenta` estiver ativo e as 11 gravações conferirem byte a byte na pasta nova. Depois:

- foram removidos `/opt/industrialsim`, `/etc/industrialsim` e `/var/lib/industrialsim`;
- foram removidos o usuário `industrialsim`, a unidade `industrialsim.service` e `/etc/systemd/journald.conf.d/industrialsim.conf`;
- foram removidos o pacote antigo e a cópia antiga de `deploy/` em `~azureuser`;
- `/etc/sysctl.d/90-industrialsim.conf` foi renomeado para `90-instrumenta.conf` (o `instalar.sh` não o recria quando a troca já está ativa);
- `find / -xdev -iname "*industrialsim*"` não acha nada;
- `instrumenta` e `caddy` continuam ativos, e o `/api/health` responde.

O script da migração está em `vm/migrar.sh`.

A prova HART em `~azureuser/hart-poc` não roda como serviço e não mudou.

## Achado fora do escopo: reprodução entre Windows e Linux

A gravação feita na VM (Linux) foi reproduzida no Windows:

- só 1 valor de 807 linhas difere: FT-102 no passo 1038, 1,9926093709607502 contra …504, um ULP;
- por causa dele, o hash difere (`vm/reproduzir-no-windows.txt`);
- no sentido contrário, a gravação feita no Windows foi reproduzida idêntica no Linux.

A validação da Etapa 1 já deixou registrado que "Igualdade bit a bit entre Windows e Linux não foi testada". A causa provável são as funções de `Math` que dependem da biblioteca matemática do sistema (`Exp`, `Log`, `Pow`, por exemplo na válvula de igual porcentagem). Não tem relação com a troca do nome. O RNF02 vale em cada plataforma, como os testes de hash mostram no CI. A igualdade entre plataformas fica como pendência para uma etapa própria.

## Decisão nova (D62)

Registrada no descritivo com a confirmação do autor; o texto abaixo é o resumo.

> **D62** (21/12/2026, Etapa N) Compatibilidade com o nome antigo:
>
> - Gravações novas usam o formato `instrumenta-recording/1`. A reprodução aceita também `industrialsim-recording/1` e mantém o cabeçalho original na cópia, com o mesmo hash.
> - As chaves do navegador com o prefixo `industrialsim` são copiadas uma vez para o prefixo `instrumenta` ao abrir o site, sem sobrescrever as novas, e depois apagadas.
> - Essas duas compatibilidades, e os testes delas, são exceções permanentes ao `git grep`.
>
> **Por quê:** gravações e preferências feitas antes da troca continuam valendo (critérios da Etapa N).
>
> **Alternativa descartada:** recusar os arquivos antigos ou perder as preferências.

A D34 ganhou a nota "formato renomeado na Etapa N, pela D62". Critérios marcados em `docs/plano.md` e linha "Estado atual" do descritivo atualizada em 21/12/2026.
