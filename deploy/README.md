# Implantação

Arquivos de implantação do servidor numa VM Linux (Ubuntu Server 24.04 LTS) (D10): pacote do servidor, instalação, atualização e volta de versão, serviço systemd, PostgreSQL com backup diário e restauração, `Caddyfile` (HTTPS), retenção dos logs e firewall da VM. Durante o desenvolvimento, a VM fica no Azure for Students (x64, Etapa 9A); a mesma implantação serve à hospedagem permanente (Etapa 9C), x64 ou ARM64, inclusive a uma VM no Hyper-V do PC do laboratório (Etapa 9B, opcional).

O roteiro completo, da criação da VM no Azure ao ensaio de carga, está em [`docs/implantacao.md`](../docs/implantacao.md). Para rodar localmente, siga o README da raiz.
