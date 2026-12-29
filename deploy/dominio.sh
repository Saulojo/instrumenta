#!/usr/bin/env bash
# Define o domínio do site na VM (Etapa 10), como root: o certificado HTTPS (Caddy), os links dos e-mails e o retorno do
# login social. Os outros nomes informados (www, o endereço antigo) passam a levar ao domínio, com certificado próprio.
#
# Antes de rodar, o DNS de cada nome precisa apontar para o IP desta VM: sem isso, o certificado não sai.
# O login social também precisa do endereço novo no cadastro de cada serviço (docs/implantacao.md, 9.2).
#
# Uso: sudo deploy/dominio.sh <domínio> [nome que leva ao domínio]...
#   ex.: sudo deploy/dominio.sh instrumentalab.com www.instrumentalab.com
# Pode ser repetido. Vale a última lista: um nome que ficar de fora deixa de ser atendido.
set -euo pipefail

if [ "$#" -lt 1 ]; then
  echo "Uso: sudo $0 <domínio> [nome que leva ao domínio]..." >&2
  exit 2
fi

if [ "$(id -u)" -ne 0 ]; then
  echo "Rode como root (sudo)." >&2
  exit 1
fi

for nome in "$@"; do
  if ! [[ "$nome" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]]; then
    echo "Nome inválido: '$nome' (só o nome, em minúsculas, sem https:// nem barra)." >&2
    exit 2
  fi
done

dominio="$1"
shift
aqui="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ambiente=/etc/instrumenta/instrumenta.env

echo "== Caddy"
novo="$(mktemp)"
trap 'rm -f "$novo"' EXIT
sed "s/DOMINIO/$dominio/" "$aqui/caddy/Caddyfile" > "$novo"
for nome in "$@"; do
  printf '\n%s {\n\tredir https://%s{uri} permanent\n}\n' "$nome" "$dominio" >> "$novo"
done
# Só troca o arquivo em uso se o novo for válido.
caddy validate --config "$novo" --adapter caddyfile
install -m 644 "$novo" /etc/caddy/Caddyfile
systemctl enable caddy
# Recém-instalado, o Caddy às vezes recusa a recarga (visto no CI em 29/12/2026, uma vez sim, outra não, com o mesmo
# pacote). O arquivo já foi validado: mostra o motivo e reinicia. Se o reinício falhar, a instalação para aqui.
if ! systemctl reload-or-restart caddy; then
  journalctl -u caddy --no-pager -n 20
  systemctl restart caddy
fi

echo "== Endereço do site no servidor"
antes="$(sha256sum "$ambiente")"
if ! grep -q '^Accounts__ConnectionString=' "$ambiente"; then
  echo "Acrescentando as contas à configuração (VM instalada antes da Etapa 10)."
  printf '\n' >> "$ambiente"
  sed -n "/^# Contas e plantas salvas/,\$ s/DOMINIO/$dominio/; /^# Contas e plantas salvas/,\$ p" "$aqui/instrumenta.env.exemplo" >> "$ambiente"
fi
if grep -q '^Accounts__PublicUrl=' "$ambiente"; then
  sed -i "s|^Accounts__PublicUrl=.*|Accounts__PublicUrl=https://$dominio|" "$ambiente"
else
  printf '\nAccounts__PublicUrl=https://%s\n' "$dominio" >> "$ambiente"
fi
if [ "$antes" != "$(sha256sum "$ambiente")" ]; then
  systemctl try-restart instrumenta
fi

echo "Domínio: https://$dominio"
