#!/usr/bin/env bash
# Firewall da VM (D10, RNF06, Etapa 9A): da internet, só TCP 443 (site) e a faixa de portas de planta
# (Simulation:Modbus:PortRangeStart a PortRangeEnd no appsettings.json, padrão 15000–15999). Roda como root e pode
# ser repetido sem duplicar regras.
#
# Dois modos, escolhidos sozinhos:
#   oracle  imagens Ubuntu da Oracle Cloud: o iptables já vem com regras próprias, que terminam em REJECT e
#           liberam o SSH; as regras novas entram antes do REJECT e são salvas pelo netfilter-persistent. O SSH só é
#           alcançável pela rede interna porque as regras de rede da Oracle (security list) não o abrem à internet.
#   ufw     outras VMs Ubuntu (Azure, PC do laboratório, Etapa 9B): ufw com tudo fechado na entrada, menos 443, a
#           faixa de plantas e o SSH vindo de REDE_SSH (padrão: redes privadas 10.0.0.0/8). No Azure, use
#           REDE_SSH=any: quem restringe o SSH ao IP do autor é o grupo de segurança de rede (NSG), porque o IP de
#           casa muda e uma regra fixa aqui trancaria o autor para fora.
#
# HART-IP (16000–16999) só abre se for adotado (D09): defina PORTAS_HART_IP=1.
set -euo pipefail

PORTAS_PLANTA="${PORTAS_PLANTA:-15000:15999}"
REDE_SSH="${REDE_SSH:-10.0.0.0/8}"

if [ "$(id -u)" -ne 0 ]; then
  echo "Rode como root (sudo)." >&2
  exit 1
fi

portas=("443" "$PORTAS_PLANTA")
if [ "${PORTAS_HART_IP:-0}" = "1" ]; then
  portas+=("16000:16999")
fi

if iptables -S INPUT | grep -q -- '-j REJECT'; then
  echo "Modo oracle: regras antes do REJECT da imagem."
  for porta in "${portas[@]}"; do
    regra=(-p tcp -m state --state NEW -m tcp --dport "$porta" -j ACCEPT)
    if iptables -C INPUT "${regra[@]}" 2>/dev/null; then
      echo "  TCP $porta já liberada."
      continue
    fi

    # Posição do primeiro REJECT da cadeia INPUT: a regra nova entra logo antes dele.
    posicao="$(iptables -L INPUT -n --line-numbers | awk '$2 == "REJECT" { print $1; exit }')"
    iptables -I INPUT "$posicao" "${regra[@]}"
    echo "  TCP $porta liberada."
  done

  netfilter-persistent save
elif command -v ufw > /dev/null; then
  echo "Modo ufw."
  ufw default deny incoming
  ufw default allow outgoing
  ufw allow from "$REDE_SSH" to any port 22 proto tcp
  for porta in "${portas[@]}"; do
    ufw allow "$porta/tcp"
  done

  ufw --force enable
else
  echo "Nem o REJECT da imagem da Oracle nem o ufw foram encontrados; configure o firewall à mão." >&2
  exit 1
fi

echo
echo "Regras de entrada:"
iptables -S INPUT
