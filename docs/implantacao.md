# Implantação do servidor

Roteiro da Etapa 9A: o servidor numa VM Linux da Oracle Cloud, no plano gratuito (D10). O mesmo roteiro serve para recriar a VM do zero e, com as diferenças da seção 7, para levá-la ao PC do laboratório (Etapa 9B).

> **Situação (02/12/2026):** Parte A pronta (scripts, CI e ensaio de carga). Os passos na Oracle e na VM ainda não foram executados; o que mudar na execução (Parte B) é corrigido aqui.

## Visão geral

```text
Navegador ── HTTPS 443 ──► Caddy (certificado Let's Encrypt) ──► servidor .NET em 127.0.0.1:5080
Mestre Modbus ── TCP 15000–15999 ─────────────────────────────► servidor .NET (uma porta por planta)
Você (administração) ── túnel do Bastion da Oracle ──► SSH 22 da VM (fechado para a internet)
```

| Item | Escolha |
| --- | --- |
| Provedor | Oracle Cloud Infrastructure, plano Always Free, conta Pay As You Go com alerta de orçamento |
| Região | Brazil Southeast (Vinhedo, `sa-vinhedo-1`) ou Brazil East (São Paulo, `sa-saopaulo-1`) |
| VM | `VM.Standard.A1.Flex` (ARM64), 2 OCPU, 12 GB, disco de 50 GB |
| Sistema | Ubuntu Server 24.04 LTS, o mesmo do CI em ARM64 (`ubuntu-24.04-arm`) |
| Servidor | Pacote self-contained `linux-arm64` (`deploy/empacotar.sh`), serviço systemd `industrialsim` |
| HTTPS | Caddy (repositório oficial), certificado do Let's Encrypt pelo desafio TLS-ALPN na 443 |
| Portas abertas para a internet | TCP 443 e TCP 15000–15999 (RNF06) |
| Administração | SSH só pela rede interna, através do serviço Bastion da Oracle (gratuito) |
| Logs | journal do systemd, servidor e Caddy, com retenção de 14 dias (`deploy/journald`) |

Arquivos em `deploy/`:

| Arquivo | Para quê | Onde roda |
| --- | --- | --- |
| `empacotar.sh` | Gera o pacote `industrialsim-<versão>-<commit>-<sistema>.tar.gz` com o SHA-256 | PC de desenvolvimento ou CI (job "Pacote de implantação") |
| `instalar.sh` | Instalação inicial: dependências, Caddy, usuário, pastas, systemd, journald e firewall | VM, uma vez |
| `atualizar.sh` | Instala um pacote, reinicia e volta sozinho se o servidor não responder | VM, a cada versão |
| `voltar.sh` | Volta para a versão anterior | VM |
| `firewall.sh` | Abre só 443 e a faixa de plantas no firewall da VM | VM (chamado pelo `instalar.sh`) |
| `industrialsim.env.exemplo` | Configuração do serviço (vai para `/etc/industrialsim/industrialsim.env`) | VM |
| `systemd/`, `caddy/`, `journald/` | Serviço, `Caddyfile` e retenção dos logs | VM |

## 1. Na Oracle Cloud (o autor, uma vez)

Criar a conta, informar o cartão e aceitar os termos é com você. Os nomes dos menus abaixo são os do console em inglês e podem variar um pouco.

### 1.1 Criar a conta

1. Abra [signup.cloud.oracle.com](https://signup.cloud.oracle.com/) (ou [oracle.com/cloud/free](https://www.oracle.com/cloud/free/) → **Start for free**).
2. País **Brazil**, seu nome e um e-mail que você vai manter depois de formado (a conta e o servidor ficam presos a ele).
3. **Home Region**: escolha **Brazil Southeast (Vinhedo)** ou **Brazil East (Sao Paulo)**. **Ela não muda depois**, e as VMs gratuitas só podem ser criadas nela. Há relatos de falta de VMs ARM em São Paulo; Vinhedo fica na mesma região do estado, com latência parecida.
4. Conta de **pessoa física** (tipo *Individual*, não *Company*/*Corporate*): o dado fiscal é o **CPF**, no formato `xxxxxxxxx-xx`. O CNPJ só é pedido para conta de empresa.
5. Cartão de crédito para verificação. Pode aparecer uma cobrança temporária de verificação, que é estornada. A Oracle não aceita cartão pré-pago, virtual nem débito com senha; débito que funciona como crédito é aceito.
6. Ative a verificação em duas etapas quando o console pedir.

### 1.2 Pay As You Go e alerta de orçamento

Contas só gratuitas podem ter a VM recolhida por ociosidade (95% do tempo abaixo de 20% de CPU, rede e memória em 7 dias), e o nosso servidor fica quase sempre ocioso. Pelos relatos, contas Pay As You Go não são recolhidas; os recursos Always Free continuam gratuitos nelas.

1. Menu ☰ → **Billing & Cost Management** → **Upgrade and Manage Payment** → **Upgrade to Pay As You Go**.
2. Menu ☰ → **Billing & Cost Management** → **Budgets** → **Create Budget**:
   - escopo: o compartimento raiz (o nome da sua conta);
   - valor mensal: **1** (na moeda da conta);
   - regra de alerta: gasto **real** acima de **100%** do orçamento, para o seu e-mail.
3. Ao criar qualquer recurso, confira a marca **Always Free-eligible**. Se ela não aparecer, não crie.

### 1.3 Rede (VCN)

1. Menu ☰ → **Networking** → **Virtual Cloud Networks** → **Start VCN Wizard** → **Create VCN with Internet Connectivity**.
2. Nome `industrialsim-vcn`; mantenha os blocos padrão (VCN `10.0.0.0/16`, sub-rede pública `10.0.0.0/24`).
3. Abra a VCN → **Security Lists** → **Default Security List for industrialsim-vcn** → **Ingress Rules**:
   - **remova** a regra de origem `0.0.0.0/0`, TCP, porta 22;
   - **adicione** origem `0.0.0.0/0`, TCP, porta de destino `443`;
   - **adicione** origem `0.0.0.0/0`, TCP, portas de destino `15000-15999`;
   - **adicione** origem `10.0.0.0/16`, TCP, porta de destino `22` (o túnel do Bastion chega por dentro da VCN);
   - mantenha as regras de ICMP que já existem.

### 1.4 VM

Menu ☰ → **Compute** → **Instances** → **Create instance**:

1. Nome `industrialsim`.
2. **Image and shape** → **Change shape** → **Ampere** → `VM.Standard.A1.Flex` → **2 OCPUs** e **12 GB** de memória.
3. **Change image** → **Canonical Ubuntu** → **24.04** (a versão para ARM aparece depois de escolher a forma Ampere).
4. **Networking**: `industrialsim-vcn`, sub-rede pública, **Automatically assign public IPv4 address** ligado.
5. **Add SSH keys**: gere uma chave no seu PC (PowerShell) e cole o conteúdo do `.pub`:

   ```powershell
   ssh-keygen -t ed25519 -f "$HOME\.ssh\industrialsim"
   ```

   ```powershell
   Get-Content "$HOME\.ssh\industrialsim.pub"
   ```

   A chave privada (`industrialsim`, sem `.pub`) nunca sai do seu PC, nem para mim.
6. **Boot volume**: o padrão (cerca de 50 GB) basta; o gratuito vai até 200 GB no total.
7. **Create**. Se der **Out of host capacity**, é falta temporária de VMs ARM na região: tente de novo mais tarde (às vezes leva horas ou dias).
8. Na página da VM, anote o **Public IPv4 address** e o **Private IPv4 address**.

O IP público fica com a VM enquanto ela existir (parar e ligar não muda). Se a VM for recriada, o IP muda: atualize o domínio (1.5) e o `Simulation__Socket__PublicAddress` (seção 2).

### 1.5 Domínio

O certificado HTTPS precisa de um nome. Opção gratuita: [DuckDNS](https://www.duckdns.org).

1. Entre com GitHub ou Google, crie um subdomínio (ex.: `industrialsim`) e coloque o **IP público** da VM em **current ip** → **update ip**.
2. Confira no PowerShell (deve responder o IP da VM):

   ```powershell
   Resolve-DnsName industrialsim.duckdns.org
   ```

Alternativa paga: um `.com.br` no [registro.br](https://registro.br), com um registro A para o IP da VM.

### 1.6 Bastion (acesso de administração)

1. Menu ☰ → **Identity & Security** → **Bastion** → **Create bastion**: rede `industrialsim-vcn`, sub-rede pública, **CIDR block allowlist** `0.0.0.0/0` (a sessão ainda exige a sua chave SSH) ou só o seu IP.
2. A cada acesso: abra o bastion → **Create session** → **SSH port forwarding session** → IP privado da VM, porta `22` → cole a mesma chave pública → **Create session**.
3. No menu ⋮ da sessão → **Copy SSH command**. No PowerShell, troque `<privateKey>` por `$HOME\.ssh\industrialsim` e `<localPort>` por `2222`, rode e deixe a janela aberta (é o túnel).
4. Em outro PowerShell:

   ```powershell
   ssh -i "$HOME\.ssh\industrialsim" -p 2222 ubuntu@localhost
   ```

A sessão expira depois de algumas horas; é só criar outra.

### 1.7 O que me passar

Região, IP público, IP privado e domínio. A chave privada fica só com você; os comandos na VM você roda, ou roda comigo acompanhando pela saída.

## 2. Instalar na VM

Dentro da VM (pelo túnel do Bastion):

```bash
sudo apt-get update && sudo apt-get -y upgrade
git clone https://github.com/Saulojo/industrialsim-web.git
sudo industrialsim-web/deploy/instalar.sh industrialsim.duckdns.org <IP público>
```

O `instalar.sh` instala as dependências do .NET e o Caddy, cria o usuário `industrialsim`, as pastas `/opt/industrialsim` (programa) e `/var/lib/industrialsim` (gravações), copia a configuração para `/etc/industrialsim/industrialsim.env`, instala o serviço, a retenção dos logs e o `Caddyfile` e abre o firewall da VM.

Pacote do servidor:

1. No GitHub, **Actions** → a execução do CI do commit a implantar → **Artifacts** → `pacote-linux-arm64`. Baixe e descompacte o `.zip` no seu PC: dentro estão o `.tar.gz` e o `.sha256`. (Ou gere no seu PC: `bash deploy/empacotar.sh linux-arm64`.)
2. Com o túnel aberto, copie os dois arquivos para a VM:

   ```powershell
   scp -i "$HOME\.ssh\industrialsim" -P 2222 industrialsim-*-linux-arm64.tar.gz* ubuntu@localhost:
   ```

3. Na VM:

   ```bash
   sudo industrialsim-web/deploy/atualizar.sh ~/industrialsim-<versão>-<commit>-linux-arm64.tar.gz
   ```

Conferências:

```bash
systemctl status industrialsim caddy
curl -s http://127.0.0.1:5080/api/health
journalctl -u industrialsim -f
journalctl -u caddy -n 50
```

De fora, abra `https://<domínio>` no navegador. O certificado sai na primeira visita ao domínio (alguns segundos); se falhar, veja `journalctl -u caddy`.

## 3. Atualizar e voltar

Atualizar e voltar **encerram as plantas em execução** (até a Etapa 10, elas só existem na memória). Faça fora do horário de aula.

```bash
cd industrialsim-web && git pull        # só se deploy/ mudou
sudo deploy/atualizar.sh ~/industrialsim-<nova>-linux-arm64.tar.gz
sudo deploy/voltar.sh                   # volta para a versão anterior; rodar de novo desfaz
```

O `atualizar.sh` volta sozinho para a versão anterior se o servidor não responder em 60 s. Ficam guardadas as 3 versões mais novas, além da atual e da anterior.

## 4. Ensaio de carga

O `simrun carga-rede` roda no seu PC, pela internet, como os usuários: cria as plantas, abre um mestre Modbus por planta, aceita o pareamento pela API, roda a malha a cada 100 ms e, no fim, encerra as plantas e mostra deriva, atraso do passo, CPU e memória da VM e o tempo de resposta do Modbus.

As métricas do laço acumulam desde o início do serviço; por isso, reinicie antes de cada ensaio (`sudo systemctl restart industrialsim`).

30 plantas por 30 minutos (critério da 9A):

```powershell
dotnet run --project server/src/IndustrialSim.SimRun -c Release -- carga-rede --servidor https://industrialsim.duckdns.org --modbus <IP público> --plantas 30 --minutos 30 --relatorio carga-30.json
```

Carga crescente: em `/etc/industrialsim/industrialsim.env`, suba `Simulation__Instances__MaxInstances` para `250`, reinicie o serviço e repita com 30, 60, 100, 200… plantas (5 a 10 minutos cada, reiniciando o serviço entre um e outro), até a primeira meta quebrar. Volte o limite para 40 no fim.

Limites medidos: *(preencher na Parte B: plantas, CPU, memória, atraso p99, gargalo.)*

## 5. Varredura de portas

De um computador fora da VCN, com o [Nmap](https://nmap.org/download) instalado:

```powershell
nmap -Pn -p- <IP público>
```

Só devem aparecer abertas a 443 e as portas de plantas em execução (cada planta abre a sua porta da faixa 15000–15999 quando é criada).

## 6. Recriar a VM do zero

1. Termine a VM antiga (**Terminate**, com o boot volume) ou crie a nova ao lado, se couber no limite gratuito.
2. Repita 1.4, atualize o domínio (1.5) com o IP novo e siga a seção 2.
3. A partir da Etapa 10: restaure o backup do banco (procedimento entra nesta seção na Etapa 10).

## 7. Migrar para o PC do laboratório (Etapa 9B, opcional)

A arquitetura é a mesma; mudam só a máquina e a rede:

- VM Ubuntu Server 24.04 no Hyper-V, com núcleos e RAM reservados, início automático junto com o Windows e switch externo (IP próprio na rede do laboratório).
- Pacote `linux-x64` (`bash deploy/empacotar.sh linux-x64` ou artefato `pacote-linux-x64`).
- `instalar.sh` igual; o `firewall.sh` usa o `ufw` (sem as regras da imagem da Oracle), com SSH só da rede `REDE_SSH`.
- Com a TI: DNS, certificado ou IP público e liberação das portas 443 e 15000–15999 só para a VM.
- Troque o registro do domínio para o novo IP.

## 8. O que perguntar à TI

Com o servidor na nuvem, nada precisa ser instalado na universidade. Só uma pergunta: **a rede do laboratório deixa sair conexões TCP para a internet nas portas 15000–15999?** Sem isso, os mestres do laboratório (CODESYS, PLCSIM, CLPs) não alcançam a planta. CLPs físicos também precisam de rota (gateway) para a internet.

## Referências

- Oracle, [Always Free Resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm) (limites, recolhimento de VMs ociosas, falta de capacidade).
- Oracle, [Managing Regions](https://docs.oracle.com/iaas/Content/Identity/regions/managingregions.htm) (região de origem fixa).
- Oracle, [Bastion](https://www.oracle.com/security/cloud-security/bastion/) e [Bastion FAQ](https://oracle.com/security/cloud-security/bastion/faq) (gratuito, sessões de encaminhamento de porta).
- Oracle Developers, [Enabling network traffic to Ubuntu images in OCI](https://blogs.oracle.com/developers/post/enabling-network-traffic-to-ubuntu-images-in-oracle-cloud-infrastructure) (regras de iptables da imagem).
- Caddy, [Install](https://caddyserver.com/docs/install) e [Automatic HTTPS](https://caddyserver.com/docs/automatic-https).
