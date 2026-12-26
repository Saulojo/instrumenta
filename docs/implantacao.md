# Implantação do servidor

Roteiro da Etapa 9A: o servidor numa VM Linux do Azure for Students, que serve ao desenvolvimento (D10). O mesmo roteiro serve para recriar a VM do zero e, com as diferenças da seção 7, para levar o servidor à hospedagem permanente (Etapa 9C), inclusive ao PC do laboratório (Etapa 9B).

> **Situação (16/12/2026):** Parte A pronta (scripts, CI e ensaio de carga). Roteiro passado da Oracle para o Azure for Students nesta data (a conta de pessoa física da Oracle não existe mais no Brasil). Os passos no Azure e na VM ainda não foram executados; o que mudar na execução (Parte B) é corrigido aqui.

## Visão geral

```text
Navegador ── HTTPS 443 ──► Caddy (certificado Let's Encrypt) ──► servidor .NET em 127.0.0.1:5080
Mestre Modbus ── TCP 15000–15999 ─────────────────────────────► servidor .NET (uma porta por planta)
Você (administração) ── SSH 22, aceito só do seu IP ──► VM
```

| Item | Escolha |
| --- | --- |
| Provedor | Microsoft Azure, assinatura Azure for Students do autor (US$ 100 de crédito por 12 meses; ativada em 16/12/2026, vale até 16/12/2027, renovável enquanto houver vínculo de estudante) |
| Região | Chile Central (Santiago). A assinatura só pode criar recursos em Canada Central, South Africa North, Belgium Central, Brazil South e Chile Central (política "Allowed resource deployment regions"), e em Brazil South nenhum tamanho de VM está liberado para ela; Chile Central é a mais próxima com o B2ats v2 liberado (conferido em 16/12/2026, ver 1.2). Latência medida da internet do autor, em Uberlândia, pelo [azurespeed](https://www.azurespeed.com/Azure/Latency) em 16/12/2026: 74 ms até Chile Central (25 ms até Brazil South, 130 ms até East US) |
| VM | `Standard_B2ats_v2` (x64, 2 vCPU com 20% de base, 1 GiB), gratuita por 12 meses (750 h por mês); disco do sistema SSD Premium de 64 GiB (P6) |
| Sistema | Ubuntu Server 24.04 LTS, o mesmo do CI (`ubuntu-24.04`) |
| Servidor | Pacote self-contained `linux-x64` (`deploy/empacotar.sh`), serviço systemd `instrumenta` |
| Domínio | Nome de DNS gratuito do Azure, `<nome>.chilecentral.cloudapp.azure.com` (ou DuckDNS) |
| HTTPS | Caddy (repositório oficial), certificado do Let's Encrypt pelo desafio TLS-ALPN na 443 |
| Portas abertas para a internet | TCP 443 e TCP 15000–15999 (RNF06) |
| Administração | SSH com chave, aceito só do seu IP pelo grupo de segurança de rede (NSG) |
| Memória | 2 GiB de troca criados pelo `instalar.sh` (a VM tem só 1 GiB) |
| Logs | journal do systemd, servidor e Caddy, com retenção de 14 dias (`deploy/journald`) |

Arquivos em `deploy/`:

| Arquivo | Para quê | Onde roda |
| --- | --- | --- |
| `empacotar.sh` | Gera o pacote `instrumenta-<versão>-<commit>-<sistema>.tar.gz` com o SHA-256 | PC de desenvolvimento ou CI (job "Pacote de implantação") |
| `instalar.sh` | Instalação inicial: memória de troca, dependências, Caddy, usuário, pastas, systemd, journald e firewall | VM, uma vez |
| `atualizar.sh` | Instala um pacote, reinicia e volta sozinho se o servidor não responder | VM, a cada versão |
| `voltar.sh` | Volta para a versão anterior | VM |
| `firewall.sh` | Abre só 443, a faixa de plantas e o SSH no firewall da VM | VM (chamado pelo `instalar.sh`) |
| `instrumenta.env.exemplo` | Configuração do serviço (vai para `/etc/instrumenta/instrumenta.env`) | VM |
| `systemd/`, `caddy/`, `journald/` | Serviço, `Caddyfile` e retenção dos logs | VM |

## 1. No Azure (o autor, uma vez)

Criar recursos na sua assinatura é com você. Os nomes abaixo são os do portal em português e podem variar um pouco.

### 1.1 Chave SSH

No seu PC (PowerShell), crie a pasta `.ssh` (se já existir, nada muda) e gere uma chave só para o servidor. Uma senha (passphrase) protege a chave se alguém copiar o arquivo; ela é pedida a cada conexão.

```powershell
New-Item -ItemType Directory -Force "$HOME\.ssh"
```

```powershell
ssh-keygen -t ed25519 -f "$HOME\.ssh\instrumenta"
```

```powershell
Get-Content "$HOME\.ssh\instrumenta.pub"
```

O conteúdo do `.pub` vai para o portal. A chave privada (`instrumenta`, sem `.pub`) nunca sai do seu PC, nem para mim.

### 1.2 Criar a VM

[portal.azure.com](https://portal.azure.com) → **Máquinas virtuais** → **Criar** → **Máquina virtual do Azure**.

**Básico**

1. **Assinatura**: *Azure for Students*. **Grupo de recursos**: **Criar novo** → `instrumenta-rg`.
2. **Nome da máquina virtual**: `instrumenta`. **Região**: **(South America) Chile Central**.
3. **Opções de disponibilidade**: *Nenhuma redundância de infraestrutura necessária*. **Tipo de segurança**: o padrão.
4. **Imagem**: *Ubuntu Server 24.04 LTS - x64 Gen2*. **Arquitetura da VM**: *x64*.
5. **Tamanho** → **Ver todos os tamanhos** → `Standard_B2ats_v2`. Ele deve aparecer como **qualificado para os serviços gratuitos**. Se não aparecer, me avise antes de escolher outro: a alternativa liberada para a assinatura é `Standard_B2pts_v2` (ARM, imagem *Ubuntu Server 24.04 LTS - Arm64*, pacote `linux-arm64`) em Canada Central, mais longe.
6. **Tipo de autenticação**: *Chave pública SSH*. **Nome de usuário**: `azureuser`. **Origem da chave pública SSH**: *Usar chave pública existente* → cole o conteúdo do `.pub`.
7. **Portas de entrada públicas**: *Nenhuma* (as regras entram em 1.3).

**Discos**

8. **Disco do SO**: *SSD Premium*, tamanho **64 GiB (P6)** (o gratuito cobre dois discos P6; o padrão de 30 GiB é P4, cobrado à parte). Marque **Excluir com a VM**.

**Rede**

9. Rede virtual e sub-rede: as novas que o portal sugere. **IP público**: novo, SKU *Standard* (estático). **Grupo de segurança de rede da NIC**: *Básico*.
10. **Não** marque "excluir IP público e NIC quando a VM for excluída": assim, se a VM for recriada (seção 6), o IP e o domínio continuam os mesmos.

**Gerenciamento**

11. **Desligamento automático**: desligado (o servidor fica no ar o tempo todo).

**Revisar + criar** → confira o resumo e o preço estimado → **Criar**. Na página da VM, anote o **Endereço IP público**.

Para conferir onde a assinatura pode criar cada tamanho (se a região deixar de funcionar ou a assinatura mudar), no Cloud Shell do portal (Bash, sem conta de armazenamento):

```bash
az policy assignment list --query "[].{nome:displayName, parametros:parameters}" --output json
az vm list-skus --size Standard_B2ats_v2 --output table
```

O primeiro mostra as regiões permitidas; o segundo, as regiões em que o tamanho está liberado (`Restrictions` igual a `None`, ou restrito só em algumas zonas). A região certa é a mais próxima que aparece nas duas listas.

### 1.3 Regras de rede (NSG)

VM → **Rede** → **Configurações de rede**. Se aparecer "Nenhuma regra de porta para exibir" com o botão **Adicionar grupo de segurança de rede**, a VM foi criada sem NSG (aconteceu na primeira criação, em 16/12/2026, mesmo com *Básico* marcado na aba **Rede**): clique nele, crie um novo com o nome `instrumenta-nsg` e salve; ele fica ligado ao adaptador de rede da VM. Sem NSG, o IP Standard bloqueia toda entrada.

Depois: **Criar regra de porta** → **Regra de porta de entrada**, três vezes:

| Nome | Origem | Portas de destino | Protocolo | Ação | Prioridade |
| --- | --- | --- | --- | --- | --- |
| `ssh-autor` | **Meu endereço IP** | `22` | TCP | Permitir | 300 |
| `https` | Qualquer | `443` | TCP | Permitir | 310 |
| `plantas-modbus` | Qualquer | `15000-15999` | TCP | Permitir | 320 |

Não crie regra de SSH com origem *Qualquer*. Se o IP da sua internet mudar (acontece em conexões residenciais), o SSH para de responder: edite a regra `ssh-autor` e escolha **Meu endereço IP** de novo.

### 1.4 Domínio

O certificado HTTPS precisa de um nome. O Azure dá um de graça:

1. Na VM, clique no **Endereço IP público** → **Configuração** → **Rótulo do nome DNS**: `instrumenta` (nome do projeto, D60; se estiver ocupado, outro nome) → **Salvar**.
2. O domínio fica `instrumenta.chilecentral.cloudapp.azure.com`. Confira no PowerShell (deve responder o IP da VM):

   ```powershell
   Resolve-DnsName instrumenta.chilecentral.cloudapp.azure.com
   ```

Alternativas: [DuckDNS](https://www.duckdns.org) (gratuito; crie um subdomínio e coloque nele o IP da VM) ou um `.com.br` no [registro.br](https://registro.br) (pago), com um registro A para o IP. Se o Let's Encrypt recusar o nome do Azure (por exemplo, por limite de certificados do domínio `cloudapp.azure.com`), use o DuckDNS.

### 1.5 Custos

A assinatura Azure for Students não tem cartão nem forma de pagamento: os gastos saem do crédito e, se ele acabar, a assinatura é desativada e a VM para, sem cobrança. Só passa a existir cobrança se a assinatura for convertida em pré-paga (*pay-as-you-go*) com um cartão, por isso:

1. **Nunca** aceite "Atualizar", "Upgrade" ou "Converter para pago" no portal, nem cadastre cartão. Confira em **Gerenciamento de Custos + Cobrança** → **Métodos de pagamento** que não há nenhum.
2. Crie um orçamento com alerta, para o crédito não acabar sem aviso (o orçamento só avisa, não desliga nada): **Assinaturas** → *Azure for Students* → **Orçamentos** (em **Gerenciamento de custos**) → **Adicionar**:
   - nome `instrumenta-mensal`; período **Mensal**; valor na moeda da conta, que para conta brasileira é o real: **R$ 49** (o crédito de US$ 100 aparece como uns R$ 587; dividido por 12 meses). Não use 8: em reais, só o IP público (uns R$ 20 por mês) já passaria do limite todo mês;
   - alertas: **Real** 50%, **Real** 100% e **Previsto** 100%, para o seu e-mail.
3. Depois de um ou dois dias com a VM ligada, abra **Gerenciamento de Custos** → **Análise de custo** (escopo: a assinatura) e confira o gasto por recurso. O esperado, conferido no primeiro dia (17/12/2026): VM e disco com custo zero (cota gratuita de 750 h por mês do B2ats v2 e dois discos P6 de 64 GB), e o IP público Standard cobrado à parte, cerca de US$ 0,005 por hora (uns US$ 3,60 por mês), descontados do crédito. A saída de dados gratuita é de 15 GB por mês; cada IHM aberta o tempo todo gasta uns 11 GB por mês (D40), e o que passar disso também sai do crédito. Um gasto diário maior que uns centavos indica recurso fora do gratuito (tamanho de VM, disco ou outro): me mostre a análise.
4. Renove a oferta antes de 16/12/2027.

### 1.6 Entrar na VM

```powershell
ssh -i "$HOME\.ssh\instrumenta" azureuser@<IP público>
```

### 1.7 O que me passar

IP público e domínio. A chave privada fica só com você; os comandos na VM você roda, ou roda comigo acompanhando pela saída.

## 2. Instalar na VM

Feito pela primeira vez em 17/12/2026 (VM `instrumenta`, Chile Central), com os comandos abaixo.

**No seu PC** (PowerShell, na pasta do repositório), gere o pacote do servidor, ou baixe-o do CI (**Actions** → a execução do commit a implantar → **Artifacts** → `pacote-linux-x64`, um `.zip` com o `.tar.gz` e o `.sha256`):

```powershell
bash deploy/empacotar.sh linux-x64
```

Copie para a VM a pasta `deploy/` e os dois arquivos do pacote (o `scp` do Windows não expande `*`, então os nomes vão inteiros). Copiar a pasta, em vez de clonar o repositório na VM, garante que os scripts são os da mesma versão do pacote, inclusive de uma branch que ainda não está no GitHub:

```powershell
scp -i "$HOME\.ssh\instrumenta" -r deploy azureuser@<IP público>:
```

```powershell
scp -i "$HOME\.ssh\instrumenta" artifacts\instrumenta-<versão>-<commit>-linux-x64.tar.gz artifacts\instrumenta-<versão>-<commit>-linux-x64.tar.gz.sha256 azureuser@<IP público>:
```

**Na VM**, um comando de cada vez. As variáveis do `apt-get` evitam as telas de pergunta do `needrestart`; o `chmod` devolve a permissão de execução, que a cópia a partir do Windows perde:

```bash
sudo NEEDRESTART_MODE=a DEBIAN_FRONTEND=noninteractive apt-get update && sudo NEEDRESTART_MODE=a DEBIAN_FRONTEND=noninteractive apt-get -y upgrade
chmod +x deploy/*.sh
sudo REDE_SSH=any deploy/instalar.sh <domínio> <IP público>
sudo deploy/atualizar.sh ~/instrumenta-<versão>-<commit>-linux-x64.tar.gz
```

`REDE_SSH=any` deixa o firewall da VM aceitar o SSH de qualquer origem, porque quem limita o SSH ao seu IP é o NSG (1.3); uma regra fixa na VM trancaria você para fora quando o seu IP mudasse.

O `instalar.sh` cria 2 GiB de memória de troca (a VM tem 1 GiB), instala as dependências do .NET e o Caddy, cria o usuário `instrumenta`, as pastas `/opt/instrumenta` (programa) e `/var/lib/instrumenta` (gravações), copia a configuração para `/etc/instrumenta/instrumenta.env`, instala o serviço, a retenção dos logs e o `Caddyfile` e abre o firewall da VM (`ufw`). O `atualizar.sh` termina com "Servidor no ar" e a versão; o certificado HTTPS sai sozinho em alguns segundos, na primeira conexão pela 443.

Conferências:

```bash
systemctl status instrumenta caddy
curl -s http://127.0.0.1:5080/api/health
journalctl -u instrumenta -f
journalctl -u caddy -n 50
```

De fora, abra `https://<domínio>` no navegador. O certificado sai na primeira visita ao domínio (alguns segundos); se falhar, veja `journalctl -u caddy`.

## 3. Atualizar e voltar

Atualizar e voltar **encerram as plantas em execução** (até a Etapa 10, elas só existem na memória). Faça fora do horário de aula.

```bash
# se deploy/ mudou, copie a pasta de novo do seu PC (seção 2) e rode chmod +x deploy/*.sh
sudo deploy/atualizar.sh ~/instrumenta-<nova>-linux-x64.tar.gz
sudo deploy/voltar.sh                   # volta para a versão anterior; rodar de novo desfaz
```

O `atualizar.sh` volta sozinho para a versão anterior se o servidor não responder em 60 s. Ficam guardadas as 3 versões mais novas, além da atual e da anterior.

## 4. Ensaio de carga

O `simrun carga-rede` roda no seu PC, pela internet, como os usuários: cria as plantas, abre um mestre Modbus por planta, aceita o pareamento pela API, roda a malha a cada 100 ms e, no fim, encerra as plantas e mostra deriva, atraso do passo, CPU e memória da VM e o tempo de resposta do Modbus.

As métricas do laço acumulam desde o início do serviço; por isso, reinicie antes de cada ensaio (`sudo systemctl restart instrumenta`).

30 plantas por 30 minutos (critério da 9A):

```powershell
dotnet run --project server/src/Instrumenta.SimRun -c Release -- carga-rede --servidor https://<domínio> --modbus <IP público> --plantas 30 --minutos 30 --relatorio carga-30.json
```

Carga crescente: em `/etc/instrumenta/instrumenta.env`, suba `Simulation__Instances__MaxInstances` para `1000`, reinicie o serviço e repita com 30, 60, 100, 200… plantas (5 a 10 minutos cada, reiniciando o serviço entre um e outro), até a primeira meta quebrar. Volte o limite para 40 no fim.

Limites medidos em 17/12/2026 na VM `instrumenta` (Azure B2ats v2: x64, 2 vCPU com 20% de base, 1 GiB de RAM e 2 GiB de troca), com os mestres no PC do autor, numa internet doméstica a 74 ms do Chile Central; cenário caldeira, um mestre por planta a cada 100 ms (3 requisições por varredura). Com 60 a 200 plantas, o serviço não foi reiniciado entre os degraus (o atraso inclui os degraus anteriores); antes dos degraus de 300 e 400, foi.

| Plantas | Duração | Erros Modbus | Deriva máx. | Atraso p99 | Atraso máx. | Ciclos descartados | CPU (de um núcleo) | Processo (máx.) | Memória da VM (máx.) |
|---|---|---|---|---|---|---|---|---|---|
| 30 | 30 min | 0 | 0,0005% | 1,06 ms | 35 ms | 0 | 11% | 176 MB | 354 de 887 MB |
| 60 | 10 min | 0 | 0,0015% | 1,10 ms | 40 ms | 0 | 18% | 259 MB | 446 de 887 MB |
| 100 | 10 min | 0 | 0,0016% | 1,11 ms | 86 ms | 0 | 25% | 303 MB | 498 de 887 MB |
| 200 | 10 min | 0 | 0,0084% | 1,19 ms | 114 ms | 2 | 36% | 402 MB | 596 de 887 MB |
| 300 | 10 min | 0 | 0,035% | 1,34 ms | 297 ms | 39 | 35% | 559 MB | 759 de 887 MB |
| **400** | 10 min | **4.331** (4.007 sem resposta, 324 de conexão) | **3,3%** | 1,60 ms | **19 s** | 4.177 | 44% | 570 MB | 786 de 887 MB |

**Gargalo: a memória.** Com 400 plantas, a VM ficou sem RAM livre, passou a usar a troca e o servidor parou por até 19 s; os mestres ficaram sem resposta e as plantas atrasaram (deriva de 3,3%). A CPU não chegou à metade de um núcleo em nenhum degrau. Com 300 plantas as metas ainda passam, mas já sobra pouca memória (759 de 887 MB) e aparecem paradas de até 0,3 s. **Limite seguro na VM de 1 GiB: uns 200 plantas com mestre**, com folga para as IHMs abertas, o Caddy e o histórico dos gráficos, que cresce com o tempo de sessão (D47: uns 230 kB por hora por planta, além dos últimos minutos a 20 Hz). Com 4 GB (RNF07), a mesma conta dá bem mais que isso; o número é medido de novo na hospedagem permanente (Etapa 9C).

O `carga-rede` pareia 16 mestres por vez e tenta cada conexão até 3 vezes: abrir centenas de conexões de uma vez, de uma rede doméstica, perde pacotes no roteador e o ensaio parava antes de começar (visto com 300 plantas).

## 5. Varredura de portas

De um computador fora da rede da VM, com o [Nmap](https://nmap.org/download) instalado:

```powershell
nmap -Pn -p- <IP público>
```

Só devem aparecer abertas a 443 e as portas de plantas em execução (cada planta abre a sua porta da faixa 15000–15999 quando é criada). A 22 aparece aberta só quando a varredura sai do IP liberado na regra `ssh-autor`; de outra rede (por exemplo, o roteador do celular), ela fica filtrada. As portas da faixa 15000–15999 sem planta aparecem como `closed` (liberadas no NSG e no firewall, mas sem ninguém escutando), e o resto como `filtered`. Resultado de 17/12/2026 em `docs/validacao/etapa-09a/varredura-portas.txt`.

## 6. Recriar a VM do zero

1. Exclua a VM antiga (**Excluir**, com o disco do SO). O IP público e o nome de DNS ficam, porque não foram marcados para exclusão (1.2, item 10).
2. Repita 1.2 escolhendo, em **Rede**, o IP público que ficou; refaça as regras de 1.3 se o grupo de segurança de rede foi excluído; siga a seção 2.
3. Se o IP público também foi excluído, o IP muda: refaça o domínio (1.4) e use o IP novo no `instalar.sh` (ou em `Simulation__Socket__PublicAddress`, no `instrumenta.env`).
4. A partir da Etapa 10: restaure o backup do banco (procedimento entra nesta seção na Etapa 10).

### 6.1 Reinstalar na mesma VM

Para refazer a instalação sem recriar a VM (por exemplo, depois de mudar nomes ou pastas em `deploy/`), mantendo o domínio e o certificado:

1. Pare o serviço (`sudo systemctl disable --now instrumenta`) e guarde as gravações de `/var/lib/instrumenta/recordings`, se quiser mantê-las.
2. Copie a pasta `deploy` e o pacote para a VM e rode `instalar.sh` e `atualizar.sh` como na seção 2. O `instalar.sh` mantém o `/etc/instrumenta/instrumenta.env` que já existir e reescreve o `/etc/caddy/Caddyfile` com o mesmo domínio.
3. O certificado continua valendo: o Caddy o guarda na pasta de dados dele (`/var/lib/caddy/.local/share/caddy`), que a instalação não apaga, e o renova sozinho. Confira com `journalctl -u caddy -n 50` (sem "obtaining certificate" novo) e abrindo o site.

## 7. Migrar para a hospedagem permanente (Etapa 9C)

A arquitetura é a mesma em qualquer VM Ubuntu Server 24.04; mudam a máquina, a rede e o pacote:

- Regras de rede do provedor (ou da TI) com as mesmas três regras de 1.3: 443 e 15000–15999 abertas, SSH só de quem administra.
- Pacote do sistema da VM: `linux-x64` ou `linux-arm64` (o `atualizar.sh` recusa pacote de outro sistema).
- `instalar.sh` igual. O `firewall.sh` escolhe sozinho: nas imagens Ubuntu da Oracle, regras antes do `REJECT` da imagem; nas outras, `ufw`, com SSH só da rede `REDE_SSH` (padrão `10.0.0.0/8`, para quem administra pela rede interna ou por VPN).
- A partir da Etapa 10: backup do banco na VM do Azure, restauração na nova, conferência por contagem e por uma planta salva reaberta.
- Troque o domínio para o novo IP (o nome `cloudapp.azure.com` não serve fora do Azure: use DuckDNS, um domínio próprio ou um subdomínio da universidade).

### 7.1 PC do laboratório (Etapa 9B)

- VM Ubuntu Server 24.04 no Hyper-V, com núcleos e RAM reservados, início automático junto com o Windows e switch externo (IP próprio na rede do laboratório).
- Pacote `linux-x64`.
- Com a TI: DNS, certificado ou IP público e liberação das portas 443 e 15000–15999 só para a VM.

## 8. O que perguntar à TI

Com o servidor na nuvem, nada precisa ser instalado na universidade. Só uma pergunta: **a rede do laboratório deixa sair conexões TCP para a internet nas portas 15000–15999?** Sem isso, os mestres do laboratório (CODESYS, PLCSIM, CLPs) não alcançam a planta. CLPs físicos também precisam de rota (gateway) para a internet.

## Referências

- Microsoft, [Azure for Students](https://azure.microsoft.com/en-us/free/students) e [Azure for Students program](https://learn.microsoft.com/en-us/azure/education-hub/azure-dev-tools-teaching/azure-students-program) (crédito, 12 meses, renovação, serviços gratuitos por 12 meses, entre eles 750 h por mês de B1s, B2pts v2 e B2ats v2).
- Microsoft, [Free services](https://azure.microsoft.com/en-us/pricing/free-services) (lista dos serviços gratuitos).
- Caddy, [Install](https://caddyserver.com/docs/install) e [Automatic HTTPS](https://caddyserver.com/docs/automatic-https).
- Oracle Developers, [Enabling network traffic to Ubuntu images in OCI](https://blogs.oracle.com/developers/post/enabling-network-traffic-to-ubuntu-images-in-oracle-cloud-infrastructure) (regras de iptables da imagem, para o modo `oracle` do `firewall.sh`).
