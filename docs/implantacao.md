# Implantação do servidor

Roteiro da Etapa 9A: o servidor numa VM Linux do Azure for Students, que serve ao desenvolvimento (D10). O mesmo roteiro serve para recriar a VM do zero e, com as diferenças da seção 7, para levar o servidor à hospedagem permanente (Etapa 9C), inclusive ao PC do laboratório (Etapa 9B).

> **Situação (16/12/2026):** Parte A pronta (scripts, CI e ensaio de carga). Roteiro passado da Oracle para o Azure for Students nesta data (a conta de pessoa física da Oracle não existe mais no Brasil). Os passos no Azure e na VM ainda não foram executados; o que mudar na execução (Parte B) é corrigido aqui.

## Visão geral

```text
Navegador ── HTTPS 443 ──► Caddy (certificado Let's Encrypt) ──► servidor .NET em 127.0.0.1:5080
Mestre Modbus ── TCP 15000–15999 ─────────────────────────────► servidor .NET (uma porta por planta)
                                                                servidor .NET ──► PostgreSQL (socket local, sem porta)
Você (administração) ── SSH 22, aceito só do seu IP ──► VM
```

| Item | Escolha |
| --- | --- |
| Provedor | Microsoft Azure, assinatura Azure for Students do autor (US$ 100 de crédito por 12 meses; ativada em 16/12/2026, vale até 16/12/2027, renovável enquanto houver vínculo de estudante) |
| Região | Chile Central (Santiago). A assinatura só pode criar recursos em Canada Central, South Africa North, Belgium Central, Brazil South e Chile Central (política "Allowed resource deployment regions"), e em Brazil South nenhum tamanho de VM está liberado para ela; Chile Central é a mais próxima com o B2ats v2 liberado (conferido em 16/12/2026, ver 1.2). Latência medida da internet do autor, em Uberlândia, pelo [azurespeed](https://www.azurespeed.com/Azure/Latency) em 16/12/2026: 74 ms até Chile Central (25 ms até Brazil South, 130 ms até East US) |
| VM | `Standard_B2ats_v2` (x64, 2 vCPU com 20% de base, 1 GiB), gratuita por 12 meses (750 h por mês); disco do sistema SSD Premium de 64 GiB (P6) |
| Sistema | Ubuntu Server 24.04 LTS, o mesmo do CI (`ubuntu-24.04`) |
| Servidor | Pacote self-contained `linux-x64` (`deploy/empacotar.sh`), serviço systemd `instrumenta` |
| Domínio | `instrumentalab.com`, do autor, na Porkbun (seção 1.4). O nome gratuito do Azure, `instrumenta.chilecentral.cloudapp.azure.com`, leva a ele |
| HTTPS | Caddy (repositório oficial), certificado do Let's Encrypt pelo desafio TLS-ALPN na 443 |
| Banco | PostgreSQL 16 do Ubuntu na mesma VM (contas e plantas salvas, Etapa 10): só pelo socket local, sem porta de rede e sem senha (autenticação *peer*), ajustado para 1 GiB (`deploy/postgresql/`) |
| Backup | Todo dia às 4h de Brasília, na VM e no Azure Blob Storage, por até 7 dias (seção 9.3) |
| Portas abertas para a internet | TCP 443 e TCP 15000–15999 (RNF06) |
| Administração | SSH com chave, aceito só do seu IP pelo grupo de segurança de rede (NSG) |
| Memória | 2 GiB de troca criados pelo `instalar.sh` (a VM tem só 1 GiB) |
| Logs | journal do systemd, servidor e Caddy, com retenção de 14 dias (`deploy/journald`) |

Arquivos em `deploy/`:

| Arquivo | Para quê | Onde roda |
| --- | --- | --- |
| `empacotar.sh` | Gera o pacote `instrumenta-<versão>-<commit>-<sistema>.tar.gz` com o SHA-256 | PC de desenvolvimento ou CI (job "Pacote de implantação") |
| `instalar.sh` | Instalação inicial: memória de troca, dependências, Caddy, usuário, pastas, systemd, journald e firewall | VM, uma vez |
| `postgresql.sh` | Banco, pastas das chaves e do backup, backup diário | VM (chamado pelo `instalar.sh`; à mão numa VM anterior à Etapa 10) |
| `backup.sh` | Cópia do banco, na VM e no Azure | VM, todo dia pelo `instrumenta-backup.timer` |
| `restaurar.sh` | Restaura uma cópia do banco | VM |
| `atualizar.sh` | Copia o banco, instala um pacote, reinicia e volta sozinho se o servidor não responder | VM, a cada versão |
| `voltar.sh` | Volta para a versão anterior | VM |
| `descompactar-ensaios.sh` | Devolve os ensaios compactados a CSV, antes de voltar a uma versão anterior à Etapa 12B | VM |
| `firewall.sh` | Abre só 443, a faixa de plantas e o SSH no firewall da VM | VM (chamado pelo `instalar.sh`) |
| `instrumenta.env.exemplo` | Configuração do serviço (vai para `/etc/instrumenta/instrumenta.env`) | VM |
| `backup.env.exemplo` | Destino do backup (vai para `/etc/instrumenta/backup.env`) | VM |
| `systemd/`, `caddy/`, `journald/`, `postgresql/` | Serviço e backup, `Caddyfile`, retenção dos logs e ajustes do banco | VM |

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

O certificado HTTPS precisa de um nome. O site usa o domínio próprio `instrumentalab.com`; o nome gratuito do Azure continua valendo e leva a ele.

**Nome do Azure.** Na VM, clique no **Endereço IP público** → **Configuração** → **Rótulo do nome DNS**: `instrumenta` (nome do projeto, D60; se estiver ocupado, outro nome) → **Salvar**. Ele fica `instrumenta.chilecentral.cloudapp.azure.com`.

**Domínio próprio.** No Azure não muda nada: o domínio é que aponta para o IP da VM, que é fixo (IP público *Standard*).

1. Compre `instrumentalab.com` na [Porkbun](https://porkbun.com). Deixe ligadas a privacidade (WHOIS) e a renovação automática e ative a verificação em duas etapas na conta.
2. Em **Domain Management** → **DNS** do domínio, apague os registros de estacionamento que vierem prontos (ALIAS ou CNAME para um endereço da própria Porkbun, no domínio e em `*`). Não mexa nos registros NS.
3. Acrescente dois registros:

   | Type | Host | Answer |
   | --- | --- | --- |
   | A | (vazio) | `<IP público da VM>` |
   | A | `www` | `<IP público da VM>` |

4. Espere os dois nomes responderem o IP da VM, e só ele (minutos, às vezes algumas horas), antes de rodar qualquer script na VM. Sem isso, o certificado não sai:

   ```powershell
   Resolve-DnsName instrumentalab.com -Type A -Server 1.1.1.1
   ```

   ```powershell
   Resolve-DnsName www.instrumentalab.com -Type A -Server 1.1.1.1
   ```

Na VM, quem usa o domínio é o `instalar.sh` (seções 2 e 9.1). Para trocar só o domínio depois, rode `sudo deploy/dominio.sh <domínio> [nomes que levam a ele]`: ele muda o certificado e os links dos e-mails. O login social (9.2) e o remetente dos e-mails (`Accounts__Mail__From`) são trocados à parte.

Se um dia o IP da VM mudar, troque os dois registros A e o `Simulation__Socket__PublicAddress` no `instrumenta.env`.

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

**No seu PC** (PowerShell, na pasta do repositório), gere o pacote do servidor, ou baixe-o do CI (**Actions** → a execução do commit a implantar → **Artifacts** → `pacote-linux-x64`, um `.zip` com o `.tar.gz` e o `.sha256`; só de uma execução inteira verde, porque o pacote sai mesmo que um teste falhe):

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
sudo REDE_SSH=any deploy/instalar.sh instrumentalab.com <IP público> www.instrumentalab.com instrumenta.chilecentral.cloudapp.azure.com
sudo deploy/atualizar.sh ~/instrumenta-<versão>-<commit>-linux-x64.tar.gz
```

Os nomes depois do IP levam ao domínio principal; cada um precisa apontar para a VM (1.4).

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

Atualizar e voltar **encerram as plantas de visitantes**; as salvas hibernam e voltam de onde pararam quando alguém as abre. Os mestres são desconectados e precisam ser aceitos de novo. Faça fora do horário de aula.

```bash
# se deploy/ mudou, copie a pasta de novo do seu PC (seção 2) e rode chmod +x deploy/*.sh
sudo deploy/atualizar.sh ~/instrumenta-<nova>-linux-x64.tar.gz
sudo deploy/voltar.sh                   # volta para a versão anterior; rodar de novo desfaz
```

O `atualizar.sh` volta sozinho para a versão anterior se o servidor não responder em 60 s. Ficam guardadas as 3 versões mais novas, além da atual e da anterior.

O `atualizar.sh` copia o banco antes de trocar a versão, porque a nova pode mudar as tabelas ao subir. O `voltar.sh` não desfaz essa mudança: se a versão anterior não funcionar com as tabelas novas, restaure a cópia feita na atualização (seção 9.4), sabendo que se perde o que mudou desde então.

### 3.1 Voltar a uma versão anterior à Etapa 12B

Desde a Etapa 12B, os ensaios terminados ficam compactados (`.csv.gz`, D98). As versões anteriores só abrem CSV: os compactados apareceriam com tamanho zero e não baixariam, e o nome deles poderia ser reaproveitado por um ensaio novo. Antes de voltar, descompacte:

```bash
ls /opt/instrumenta/versoes; readlink /opt/instrumenta/anterior      # para qual versão a volta vai
sudo deploy/descompactar-ensaios.sh && sudo deploy/voltar.sh
```

O `descompactar-ensaios.sh` para o serviço, confere se há espaço no disco, devolve cada ensaio a CSV e deixa o serviço parado; o `voltar.sh` o liga na versão anterior. Se algo falhar, ele liga de novo a versão atual, e nada se perde: ela lê os ensaios nas duas formas. Um ensaio de 1 hora com um mestre ligado tem uns 18 MB em CSV.

Confira depois: `ls /var/lib/instrumenta/recordings` só mostra `.csv`, e um ensaio antigo baixa em **Ensaios gravados**. Ao subir de novo a versão nova, os ensaios voltam a ser compactados 2 minutos depois (D99).

Se o `atualizar.sh` voltar sozinho por falha ao subir, não é preciso fazer nada: nos primeiros 2 minutos nenhum ensaio é compactado.

Se alguém voltou sem descompactar, suba de novo a versão nova: os compactados continuam no disco. Se a versão antiga tiver gravado um ensaio com o nome de um compactado, os dois ficam, e o servidor registra o aviso 1306 com os caminhos (D101).

## 4. Ensaio de carga

O `simrun carga-rede` roda no seu PC, pela internet, como os usuários: cria as plantas, abre um mestre Modbus por planta, aceita o pareamento pela API, roda a malha a cada 100 ms e, no fim, encerra as plantas e mostra deriva, atraso do passo, CPU e memória da VM e o tempo de resposta do Modbus.

As métricas do laço acumulam desde o início do serviço; por isso, reinicie antes de cada ensaio (`sudo systemctl restart instrumenta`).

30 plantas por 30 minutos (critério da 9A):

```powershell
dotnet run --project server/src/Instrumenta.SimRun -c Release -- carga-rede --servidor https://<domínio> --modbus <IP público> --plantas 30 --minutos 30 --relatorio carga-30.json
```

Cada planta do ensaio é de um visitante novo, e um endereço IP pode ter até 30. Carga crescente: em `/etc/instrumenta/instrumenta.env`, suba `Simulation__Instances__MaxInstances` para `1000` e acrescente `Plants__VisitorPlantsPerAddress=1000`, reinicie o serviço e repita com 30, 60, 100, 200… plantas (5 a 10 minutos cada, reiniciando o serviço entre um e outro), até a primeira meta quebrar. No fim, volte o limite para 100 e tire a linha acrescentada.

Limites medidos em 17/12/2026 na VM `instrumenta` (Azure B2ats v2: x64, 2 vCPU com 20% de base, 1 GiB de RAM e 2 GiB de troca), com os mestres no PC do autor, numa internet doméstica a 74 ms do Chile Central; cenário caldeira, um mestre por planta a cada 100 ms (3 requisições por varredura). Com 60 a 200 plantas, o serviço não foi reiniciado entre os degraus (o atraso inclui os degraus anteriores); antes dos degraus de 300 e 400, foi.

| Plantas | Duração | Erros Modbus | Deriva máx. | Atraso p99 | Atraso máx. | Ciclos descartados | CPU (de um núcleo) | Processo (máx.) | Memória da VM (máx.) |
|---|---|---|---|---|---|---|---|---|---|
| 30 | 30 min | 0 | 0,0005% | 1,06 ms | 35 ms | 0 | 11% | 176 MB | 354 de 887 MB |
| 60 | 10 min | 0 | 0,0015% | 1,10 ms | 40 ms | 0 | 18% | 259 MB | 446 de 887 MB |
| 100 | 10 min | 0 | 0,0016% | 1,11 ms | 86 ms | 0 | 25% | 303 MB | 498 de 887 MB |
| 200 | 10 min | 0 | 0,0084% | 1,19 ms | 114 ms | 2 | 36% | 402 MB | 596 de 887 MB |
| 300 | 10 min | 0 | 0,035% | 1,34 ms | 297 ms | 39 | 35% | 559 MB | 759 de 887 MB |
| **400** | 10 min | **4.331** (4.007 sem resposta, 324 de conexão) | **3,3%** | 1,60 ms | **19 s** | 4.177 | 44% | 570 MB | 786 de 887 MB |

Com páginas abertas, mestres a cada 50 ms, ensaios gravados e o painel da turma, o custo por planta é maior. Medido em 28/12/2026 com `simrun carga-turma`, dentro da própria VM, com um servidor e um banco temporários (`docs/validacao/etapa-12.md`): 35% de um núcleo com 30 alunos, 49% com 60 e 63% com 100, sem erros. Por isso o limite é de 100 plantas (`Simulation__Instances__MaxInstances`), e não mais 40.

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
4. Restaure a cópia mais nova do banco (seção 9.4) e refaça a configuração das contas e do backup (9.2 e 9.3): os segredos não ficam em cópia nenhuma. As pessoas entram de novo, porque as chaves de sessão também não são copiadas. Os ensaios antigos se perdem com a VM.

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
- Aponte os registros A de `instrumentalab.com` para o novo IP (1.4). O nome `cloudapp.azure.com` não serve fora do Azure: tire-o da lista do `instalar.sh`.

### 7.1 PC do laboratório (Etapa 9B)

- VM Ubuntu Server 24.04 no Hyper-V, com núcleos e RAM reservados, início automático junto com o Windows e switch externo (IP próprio na rede do laboratório).
- Pacote `linux-x64`.
- Com a TI: DNS, certificado ou IP público e liberação das portas 443 e 15000–15999 só para a VM.

## 8. O que perguntar à TI

Com o servidor na nuvem, nada precisa ser instalado na universidade. Só uma pergunta: **a rede do laboratório deixa sair conexões TCP para a internet nas portas 15000–15999?** Sem isso, os mestres do laboratório (CODESYS, PLCSIM, CLPs) não alcançam a planta. CLPs físicos também precisam de rota (gateway) para a internet.

## 9. Contas, plantas salvas e backup (Etapa 10)

### 9.1 Numa VM instalada antes da Etapa 10

Faça antes o domínio (1.4). Copie a pasta `deploy` e o pacote novo para a VM (seção 2) e rode de novo a instalação, um comando de cada vez. Ela acrescenta o PostgreSQL, o backup, o domínio e o bloco das contas no `/etc/instrumenta/instrumenta.env`, sem mexer no resto dele:

```bash
chmod +x deploy/*.sh
sudo REDE_SSH=any deploy/instalar.sh instrumentalab.com <IP público> www.instrumentalab.com instrumenta.chilecentral.cloudapp.azure.com
sudo deploy/atualizar.sh ~/instrumenta-<versão>-<commit>-linux-x64.tar.gz
```

Confira:

```bash
curl -s https://instrumentalab.com/api/account/session                    # "accounts":"enabled"
curl -sI https://www.instrumentalab.com | grep -i location                 # https://instrumentalab.com/
sudo ss -ltnp | grep 5432                                                  # nada: o banco não tem porta de rede
free -m
```

Se o certificado não sair, veja o motivo com `journalctl -u caddy -n 50`; quase sempre é o DNS (1.4). O Caddy tenta de novo sozinho.

### 9.2 E-mail e login social (o autor)

As senhas e os segredos vão só no `/etc/instrumenta/instrumenta.env`, digitados por você na VM (`sudo nano /etc/instrumenta/instrumenta.env`; Ctrl+O e Enter gravam, Ctrl+X sai). Depois de mudar o arquivo, reinicie: `sudo systemctl restart instrumenta`.

**E-mail** (confirmar a conta e trocar a senha), pelo plano gratuito do [Resend](https://resend.com): 100 e-mails por dia e 3.000 por mês. Os registros da conta do Resend ficam nos EUA. Nomes do painel, que podem variar:

1. Crie a conta. Não cadastre cartão.
2. Em **Domains** → **Add Domain**, digite `instrumentalab.com` e escolha a região São Paulo (`sa-east-1`). Não ligue o rastreamento de cliques nem o de aberturas: ele troca o endereço do botão, que leva o código da conta, e parece golpe para o Outlook.
3. Crie na Porkbun (1.4) os registros que ele mostra, copiando os valores. Os do domínio já existentes ficam como estão:

   | Type | Host | Answer |
   | --- | --- | --- |
   | TXT | `resend._domainkey` | o valor que começa com `p=` |
   | CNAME | `rsend` | o valor que começa com `rsend-` |
   | CNAME | `send` | o valor que começa com `send.` |

   Os nomes são os de 28/12/2026; se a página mostrar outros, siga a página. Deixe **Enable receiving** desligado: ele pede um MX no domínio.

4. Crie o DMARC, se ainda não houver: TXT, *Host* `_dmarc`, valor `v=DMARC1; p=none;`.
5. No Resend, peça a verificação do domínio. Costuma levar até 15 minutos.
6. Em **API Keys** → **Create API Key**, escolha **Sending access** e só o domínio `instrumentalab.com`. A chave aparece uma vez.
7. Na VM, preencha as três primeiras linhas; a do remetente já vem pronta:

   ```bash
   Accounts__Mail__Host=smtp.resend.com
   Accounts__Mail__UserName=resend
   Accounts__Mail__Password=<chave do Resend>
   Accounts__Mail__From="Instrumenta <nao-responda@instrumentalab.com>"
   ```

8. Reinicie, crie uma conta no site e confira três coisas: o e-mail chegou, não caiu no spam e o botão leva a `https://instrumentalab.com/` (pare o mouse em cima dele para ver). Se nada chegar, `journalctl -u instrumenta -n 50` mostra a recusa.

**GitHub.** Em **Settings** → **Developer settings** → **OAuth apps** → **New OAuth App**:

| Campo | Valor |
| --- | --- |
| Application name | `Instrumenta` |
| Homepage URL | `https://instrumentalab.com` |
| Authorization callback URL | `https://instrumentalab.com/api/account/external/github/callback` |
| Enable Device Flow | desmarcado |

Registre, gere um *client secret* e preencha `Accounts__GitHub__ClientId` e `Accounts__GitHub__ClientSecret` na VM.

Google e Microsoft funcionam do mesmo jeito (`Accounts__Google__…`, `Accounts__Microsoft__…`, retorno em `/api/account/external/google/callback` e `/api/account/external/microsoft/callback`). O botão de cada serviço só aparece no site quando os dois campos estão preenchidos.

### 9.3 Backup fora da VM (o autor)

Sem esta parte, o backup diário já existe em `/var/backups/instrumenta`, mas some se a VM for perdida. Nomes do portal, que podem variar:

1. **Contas de armazenamento** → **Criar**: grupo `instrumenta-rg`, região Chile Central (ou outra permitida pela assinatura), desempenho *Standard*, redundância **LRS**. Em **Avançado**, deixe desligado o acesso anônimo aos blobs. Em **Proteção de dados**, desmarque a exclusão reversível de blobs e de contêineres: ela guardaria as cópias além dos 7 dias.
2. Na conta: **Contêineres** → **Adicionar**, nome `copias`, acesso **Privado**.
3. **Gerenciamento do ciclo de vida** → **Adicionar regra**: blobs de blocos base; se foram **criados** há mais de **6** dias, **Excluir o blob**. O Azure confere uma vez por dia, então nenhuma cópia passa muito dos 7 dias.
4. No contêiner: **Tokens de acesso compartilhado** → permissão só **Criar** (desmarque Leitura), só HTTPS, validade até o fim da assinatura (16/12/2027) → **Gerar**. Copie a **URL de SAS de Blob**.
5. Na VM, `sudo nano /etc/instrumenta/backup.env` e cole a URL em `BACKUP_AZURE_URL=`. Ela é um segredo.
6. Faça uma cópia na hora e confira a mensagem "Cópia enviada ao Azure" e o arquivo no contêiner:

   ```bash
   sudo systemctl start instrumenta-backup
   journalctl -u instrumenta-backup -n 10
   ```

A assinatura só deixa criar arquivos novos: quem tomar a VM não lê, troca nem apaga as cópias que estão no Azure.

**Custo.** O preço de referência da Microsoft é de uns US$ 0,02 por GB por mês (*Hot*, LRS), e as cópias de uma semana devem somar bem menos que 1 GB. Confira o valor no resumo antes de criar a conta e, alguns dias depois, na análise de custo (1.5).

**Se uma cópia falhar**, o serviço aparece em `systemctl --failed`. Olhe uma vez por semana.

### 9.4 Restaurar

Baixe a cópia no portal (contêiner → arquivo → **Baixar**), leve-a à VM com o `scp` da seção 2 e rode:

```bash
sudo deploy/restaurar.sh ~/instrumenta-<data>.dump
```

Num banco que já tem contas, o script para e pede `SUBSTITUIR=1`; com ele, o banco atual vira antes uma cópia em `/var/backups/instrumenta`. No fim, o script mostra quantas contas e plantas voltaram. Entre no site e abra uma planta salva para conferir.

Quem excluiu a conta depois da cópia volta a existir no banco: numa restauração de verdade, exclua de novo essas contas.

## Referências

- Microsoft, [Azure for Students](https://azure.microsoft.com/en-us/free/students) e [Azure for Students program](https://learn.microsoft.com/en-us/azure/education-hub/azure-dev-tools-teaching/azure-students-program) (crédito, 12 meses, renovação, serviços gratuitos por 12 meses, entre eles 750 h por mês de B1s, B2pts v2 e B2ats v2).
- Microsoft, [Free services](https://azure.microsoft.com/en-us/pricing/free-services) (lista dos serviços gratuitos).
- Caddy, [Install](https://caddyserver.com/docs/install) e [Automatic HTTPS](https://caddyserver.com/docs/automatic-https).
- Oracle Developers, [Enabling network traffic to Ubuntu images in OCI](https://blogs.oracle.com/developers/post/enabling-network-traffic-to-ubuntu-images-in-oracle-cloud-infrastructure) (regras de iptables da imagem, para o modo `oracle` do `firewall.sh`).
- Porkbun, [How to add DNS records](https://kb.porkbun.com/article/231-how-to-add-dns-records-on-porkbun).
- Resend, [Send emails with SMTP](https://resend.com/docs/send-with-smtp), [Porkbun](https://resend.com/docs/knowledge-base/porkbun), [Open and click tracking](https://resend.com/docs/dashboard/domains/tracking) e [preços](https://resend.com/pricing).
- GitHub, [Creating an OAuth app](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app).
- PostgreSQL, [pg_dump](https://www.postgresql.org/docs/16/app-pgdump.html), [pg_restore](https://www.postgresql.org/docs/16/app-pgrestore.html) e [Peer Authentication](https://www.postgresql.org/docs/16/auth-peer.html).
- Microsoft, [Put Blob](https://learn.microsoft.com/en-us/rest/api/storageservices/put-blob) e [Create a service SAS](https://learn.microsoft.com/en-us/rest/api/storageservices/create-service-sas) (criar um blob novo pede só a permissão *Create*), e [Estimate the cost of using Azure Blob Storage](https://learn.microsoft.com/en-us/azure/storage/blobs/blob-storage-estimate-costs).
