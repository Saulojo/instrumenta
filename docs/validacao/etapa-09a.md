# Validação — Etapa 9A: Implantação na nuvem (Marco 1: MVP)

- Branch: `etapa-09a-azure` (a `etapa-09a-implantacao` remota é uma tentativa anterior, de 24/11/2026, do plano com o PC do laboratório; ficou como referência)
- Data: 16 e 17/12/2026
- Site: <https://instrumenta.chilecentral.cloudapp.azure.com>
- Evidências: `docs/validacao/etapa-09a/`

## Ambiente

| Item | Versão |
| --- | --- |
| VM | Azure for Students, `instrumenta` (grupo `instrumenta-rg`), Chile Central, Standard B2ats v2 (x64, 2 vCPU com 20% de base, 1 GiB), disco SSD Premium P6 de 64 GiB, IP público Standard 68.211.151.183 |
| Sistema da VM | Ubuntu Server 24.04.5 LTS, kernel 7.0.0-1020-azure; 2 GiB de troca criados pelo `instalar.sh` |
| Proxy | Caddy 2.11.9 (repositório oficial), certificado Let's Encrypt (emissor YE1), desafio TLS-ALPN na 443 |
| Servidor | `industrialsim-0.1.0-b8826f50-linux-x64`, .NET 10 self-contained, serviço systemd |
| Local | Windows 11 Pro 10.0.26300, .NET SDK 10.0.404, Node 26.13.0, CODESYS V3.5 SP22 Patch 4, PACTware com o Generic H7, com0com 2.2.2.0, Nmap 7.80 |
| CI | GitHub Actions: .NET em `windows-latest`, `ubuntu-latest` e `ubuntu-24.04-arm`; web; ponta a ponta; pacotes `linux-x64` e `linux-arm64` com ShellCheck |

Nenhuma dependência nova no servidor nem no web. Na VM: Caddy (Apache 2.0), pelo repositório oficial.

## O que foi criado

| Onde | O quê |
| --- | --- |
| `IndustrialSim.Server/ProxyHeaders.cs` | IP real do navegador pelos cabeçalhos encaminhados do Caddy, aceitos só do loopback. |
| `IndustrialSim.Server/HostMetrics.cs`, `GET /api/simulation/host` | Sistema, arquitetura, núcleos, tempo de processo, CPU e memória do processo e da VM, para o ensaio de carga. |
| `IndustrialSim.SimRun/ModbusTcpMaster.cs`, `NetworkLoadCommand.cs` | `simrun carga-rede`: cria plantas pela API, pareia um mestre Modbus por planta (16 por vez, até 3 tentativas de conexão), roda a malha a cada 100 ms pela internet e avalia deriva, atraso do passo, erros, CPU e memória. |
| `deploy/` | `instalar.sh` (troca, pacotes, Caddy, usuário, pastas, systemd, journald, firewall), `atualizar.sh` e `voltar.sh` (versões lado a lado, com teste de saúde), `empacotar.sh`, `firewall.sh` (ufw ou iptables da Oracle), unidade systemd endurecida, `Caddyfile` e retenção do journald. |
| `.github/workflows/ci.yml` | Testes .NET também em Linux ARM64; pacotes `linux-x64` e `linux-arm64` com ShellCheck dos scripts. |
| `docs/implantacao.md` | Roteiro do Azure: chave SSH, criar a VM, NSG, domínio, custos e orçamento, instalar, atualizar e voltar, ensaio de carga com os limites medidos, varredura de portas, recriar a VM e migrar para a hospedagem permanente (9C). |
| `docs/descritivo.md`, `docs/plano.md` | D10 revista (Azure no desenvolvimento, hospedagem permanente na Etapa 9C), D60 (nome Instrumenta e Etapa N), D09 (portão HART em A definitivo). |

## Critérios

| # | Critério | Como foi verificado | Resultado |
| --- | --- | --- | --- |
| 1 | HTTPS válido de fora da rede da VM | `curl` do PC (HTTP 200 em 0,35 s; certificado Let's Encrypt para o domínio, válido até 17/03/2027); navegador do PC ("A conexão é segura"); celular na rede 5G, com o Wi-Fi desligado (`https-celular-5g-*.jpg`) | Atendido |
| 2 | Testes .NET em Linux ARM64 no CI, com os de determinismo | Execução 50101561985 do CI: job `ubuntu-24.04-arm` com 506 testes, 505 aprovados e 1 pulado (teste de precisão do laço só para Windows); determinismo (`StateHasherTests` e cenários) entre os aprovados; os 12 jobs verdes | Atendido |
| 3 | Ensaio com mestre real pela internet | CODESYS no PC, mestre em 68.211.151.183:15000; pedido de conexão e monitor com o IP público 177.157.231.140; PI de nível fechado no CODESYS; distúrbio FV-103 de 50% para 85% pela IHM; CSV exportado (`codesys-*`) | Atendido |
| 4 | Volta sozinha em menos de 2 min após reiniciar a VM | `sudo reboot` às 14:03:45 UTC; vigia a cada 2 s (`reinicio-vigia.log`); boot às 14:03:47, servidor às 14:03:56, primeira resposta completa às 14:04:00; `industrialsim` e `caddy` enabled e active | Atendido: no máximo 17 s fora do ar |
| 5 | 30 plantas e 30 mestres por 30 min | `simrun carga-rede` do PC pela internet (`carga-30-plantas-30-min.*`) | Atendido: 916.364 requisições, 0 erros, deriva 0,0005%, atraso p99 1,06 ms, CPU 11% de um núcleo, VM em 354 de 887 MB |
| 6 | Carga crescente até quebrar; limite e gargalo no roteiro | Degraus de 10 min com 60, 100, 200, 300 e 400 plantas (`carga-crescente-*`); tabela na seção 4 de `docs/implantacao.md` | Atendido: quebra com 400 plantas por memória; limite seguro de uns 200 |
| 7 | Varredura de portas de fora mostra só as previstas | `nmap -Pn -p- -T4` da internet doméstica e do roteador do celular (`varredura-portas.txt`) | Atendido |
| 8 | VM recriada do zero seguindo só o roteiro | Criação da VM em 16 e 17/12/2026 seguindo `docs/implantacao.md`; cada divergência do portal foi corrigida no roteiro (ver abaixo) | Atendido |
| 9 | S7 do HART pela internet | Servidor da prova HART na VM, só no loopback, atrás do Caddy em `/hart-poc/`; página de ponte servida por HTTPS; `hart-serial measure` na COM10; PACTware leu e escreveu (`hart-*`) | Atendido: mediana 62,8 ms, máx. 68 ms contra ~440 ms do DTM; D09 em A definitivo |
| 10 | Marco 1 na linha "Estado atual" | `docs/descritivo.md` | Atendido |

## Detalhes

### 1. HTTPS

```text
$ curl -sS -w "\nHTTP %{http_code} em %{time_total}s\n" https://instrumenta.chilecentral.cloudapp.azure.com/api/health
{"version":"0.1.0+b8826f5010b7c9c96cc0ad2e1df1d4676cfca407","serverTimeUtc":"2026-12-17T13:29:31.3958125+00:00"}
HTTP 200 em 0.354747s
subject=CN=instrumenta.chilecentral.cloudapp.azure.com
issuer=C=US, O=Let's Encrypt, CN=YE1
notBefore=Dec 17 12:29:43 2026 GMT
notAfter=Mar 17 12:29:42 2027 GMT
```

### 3. CODESYS pela internet

- Pedido de pareamento às 13:34:10, aceito às 13:34:21; "Mestre conectado · 177.157.231.140"; 0 exceções Modbus.
- CSV de 120 s a 20 Hz (2.400 amostras): degrau da FV-103 em t = 559,3 s; vazão de vapor de 2,00 para 2,12 kg/s; nível antes 0,6001 m e depois, em médias de 1 s, entre 0,5995 e 0,6005 m; FV-101 de 85,0% para 80,4%; nenhum alarme.
- A pressão caiu de 10,0 para 6,6 bar: o programa do guia só fecha a malha de nível, e a FV-102 (combustível) ficou fixa em 50%.

### 5 e 6. Carga

| Plantas | Duração | Erros | Deriva máx. | Atraso p99 / máx. | Ciclos descartados | CPU (de um núcleo) | Processo | Memória da VM |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 30 | 30 min | 0 | 0,0005% | 1,06 / 35 ms | 0 | 11% | 176 MB | 354 de 887 MB |
| 60 | 10 min | 0 | 0,0015% | 1,10 / 40 ms | 0 | 18% | 259 MB | 446 MB |
| 100 | 10 min | 0 | 0,0016% | 1,11 / 86 ms | 0 | 25% | 303 MB | 498 MB |
| 200 | 10 min | 0 | 0,0084% | 1,19 / 114 ms | 2 | 36% | 402 MB | 596 MB |
| 300 | 10 min | 0 | 0,035% | 1,34 / 297 ms | 39 | 35% | 559 MB | 759 MB |
| 400 | 10 min | 4.331 | 3,3% | 1,60 ms / 19 s | 4.177 | 44% | 570 MB | 786 MB |

- Mestres no PC do autor, numa internet doméstica a 74 ms do Chile Central; resposta Modbus de 58 a 59 ms no p50 em todos os degraus.
- Primeira tentativa do ensaio de 30 plantas: 35 erros de conexão, todos no mesmo instante (por volta de 11h06), durante a instalação do Npcap no PC dos mestres; repetido depois do reinício da VM, sem erros (`carga-30-plantas-30-min-1a-tentativa.*`).
- O degrau de 300 plantas parou na primeira vez antes de começar: as 300 conexões abertas de uma vez perdiam pacotes no roteador doméstico. O `carga-rede` passou a parear 16 por vez, com até 3 tentativas.
- Durante a carga crescente, `MaxInstances` foi a 1000; no fim, voltou a 40.

### 7. Varredura de portas

| De onde | Abertas | Fechadas (`closed`) | Filtradas |
| --- | --- | --- | --- |
| Internet doméstica (IP da regra `ssh-autor`) | 22 e 443 | 1000 (15000–15999, sem planta) | 64.533 |
| Roteador do celular | 443 | 1000 (15000–15999, sem planta) | 64.534 |

### 8. Divergências do portal corrigidas no roteiro

| Divergência | Correção em `docs/implantacao.md` |
| --- | --- |
| Brazil South sem tamanho liberado para a assinatura (`NotAvailableForSubscription`) | Chile Central, com `az policy assignment list` e `az vm list-skus` para conferir |
| VM criada sem NSG, com "Básico" marcado na aba Rede | Seção 1.3: adicionar o `instrumenta-nsg` pela tela de rede da VM |
| Pasta `.ssh` inexistente no Windows | `New-Item` antes do `ssh-keygen` |
| Branch fora do GitHub para o `git clone` | Cópia da pasta `deploy/` por `scp`, junto com o pacote |
| Perguntas do `needrestart`; scripts sem permissão de execução depois da cópia | `apt-get` com `NEEDRESTART_MODE=a` e `DEBIAN_FRONTEND=noninteractive`; `chmod +x` |
| Orçamento na moeda da conta (real) | R$ 49 por mês |

### 9. HART (S7)

```text
> dotnet run --project src/HartPoc.SerialTool -c Release -- measure --port COM10 --count 100 --command 3
Comando 3: 100 respostas válidas em 100 pedidos de 14 bytes.
Até o primeiro byte da resposta: mín. 59,3 ms, mediana 62,0 ms, p95 65,8 ms, máx. 67,1 ms
Até o quadro completo da resposta: mín. 59,6 ms, mediana 62,8 ms, p95 67,0 ms, máx. 68,0 ms
```

- PACTware: identificação (Smar LD301, HART 7), tag, PV, faixa e limites lidos; amortecimento gravado de 0 para 2 s (comando 34; `dampingS: 2` no servidor) e relido como 2,000 s.
- Ao gravar, o Generic H7 tentou gravar também a corrente do circuito, que na DD dele não tem comando de escrita, e mostrou uma mensagem de erro; o pedido não chegou ao instrumento.
- No fim, `hart-vm.sh desligar` parou o servidor da prova e devolveu o `Caddyfile` original.

## Custos (primeiro dia)

- VM e disco com custo zero (cota gratuita de 750 h por mês do B2ats v2 e dois discos P6).
- IP público Standard cobrado à parte: R$ 0,19 nas primeiras horas, uns R$ 20 por mês, do crédito de cerca de R$ 587.
- Orçamento `industrialsim-mensal` de R$ 49 por mês, com alertas de 50% e 100% do real e de 100% do previsto.

## Observações

- Pendências para as próximas etapas: troca do nome no código (Etapa N), hospedagem permanente (Etapa 9C) e limites por pessoa e fila de espera antes da abertura pública (Etapa 13).
- O site está acessível a quem tiver o endereço, sem divulgação até a Etapa 13.
