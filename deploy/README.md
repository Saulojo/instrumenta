# Implantação

Arquivos de implantação do servidor numa VM Linux (Ubuntu Server 24.04 LTS) (D10): pacote do servidor, instalação, atualização e volta de versão, serviço systemd, `Caddyfile` (HTTPS), retenção dos logs e firewall da VM. A VM principal fica na Oracle Cloud, no plano gratuito (ARM64, Etapa 9A); a mesma implantação serve a uma VM no Hyper-V do PC do laboratório (x64, Etapa 9B, opcional).

O roteiro completo, da criação da conta na Oracle ao ensaio de carga, está em [`docs/implantacao.md`](../docs/implantacao.md). Para rodar localmente, siga o README da raiz.
