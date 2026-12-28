#!/usr/bin/env bash
# PostgreSQL das contas e plantas salvas (Etapa 10), como root, na mesma VM do servidor: pacote do Ubuntu, só pelo
# socket local, com o usuário e o banco "instrumenta". Não há senha: o PostgreSQL reconhece o usuário do sistema que
# roda o serviço (autenticação peer, padrão do Ubuntu). As tabelas são criadas pelo servidor, nas migrações.
#
# Chamado por deploy/instalar.sh; numa VM instalada antes da Etapa 10, rode uma vez. Pode ser repetido.
#
# Uso: sudo deploy/postgresql.sh
set -euo pipefail

aqui="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
versao=16

if [ "$(id -u)" -ne 0 ]; then
  echo "Rode como root (sudo)." >&2
  exit 1
fi

echo "== PostgreSQL $versao"
export DEBIAN_FRONTEND=noninteractive
apt-get install -y "postgresql-$versao" "postgresql-client-$versao"
systemctl enable postgresql
ajustes="/etc/postgresql/$versao/main/conf.d/instrumenta.conf"
if cmp -s "$aqui/postgresql/instrumenta.conf" "$ajustes"; then
  systemctl start "postgresql@$versao-main"
else
  install -m 644 "$aqui/postgresql/instrumenta.conf" "$ajustes"
  systemctl restart "postgresql@$versao-main"
fi

como_postgres() { (cd / && runuser -u postgres -- "$@"); }
if [ "$(como_postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname = 'instrumenta'")" != "1" ]; then
  como_postgres createuser instrumenta
fi
if [ "$(como_postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'instrumenta'")" != "1" ]; then
  como_postgres createdb --owner=instrumenta --encoding=UTF8 --template=template0 --locale=C.UTF-8 instrumenta
  como_postgres psql -qc "REVOKE CONNECT ON DATABASE instrumenta FROM PUBLIC"
fi

echo "== Pastas das chaves e do backup"
# As chaves protegem os cookies de sessão e os links dos e-mails; não entram no backup.
install -d -m 700 -o instrumenta -g instrumenta /var/lib/instrumenta/chaves
install -d -m 700 -o instrumenta -g instrumenta /var/backups/instrumenta

echo "== Backup diário"
install -m 755 "$aqui/backup.sh" /usr/local/bin/instrumenta-backup
if [ ! -f /etc/instrumenta/backup.env ]; then
  install -m 640 -g instrumenta "$aqui/backup.env.exemplo" /etc/instrumenta/backup.env
fi
install -m 644 "$aqui/systemd/instrumenta-backup.service" "$aqui/systemd/instrumenta-backup.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now instrumenta-backup.timer

echo "Banco pronto: $(runuser -u instrumenta -- psql -d instrumenta -tAc 'SELECT version()')"
