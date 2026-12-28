#!/usr/bin/env bash
# Mede a compactação na VM (Etapa 12B, critérios 2 e 3) sem tocar na produção: servidor, banco e gravações próprios, numa
# pasta temporária, só no loopback e em outras portas. Não precisa de sudo. No fim, apaga tudo, menos os resultados.
#
# Uso: medir-na-vm.sh <nome> <segundos de aula> <MiB de ensaios antigos> [porta]
# Na pasta do script: servidor/ e simrun/ (dotnet publish, linux-x64) e exemplo.csv (um ensaio, repetido até o tamanho).
set -euo pipefail

aqui="$(cd "$(dirname "$0")" && pwd)"
nome="$1"
aula="$2"
antigos="$3"
porta="${4:-5300}"
pg=/usr/lib/postgresql/16/bin
pasta="$(mktemp -d "$HOME/etapa12b-$nome.XXXX")"
resultados="$aqui/resultados"
mkdir -p "$resultados" "$pasta/gravacoes"

if ! curl -sf http://127.0.0.1:5080/api/simulation/metrics | grep -q '"plantCount":0,'; then
  echo "Há plantas abertas na produção; tente mais tarde." >&2
  exit 1
fi

servidor=""
fim() {
  [ -z "$servidor" ] || { kill "$servidor" 2>/dev/null || true; wait "$servidor" 2>/dev/null || true; }
  "$pg/pg_ctl" stop -m immediate -D "$pasta/pg" > /dev/null 2>&1 || true
  cp "$pasta/servidor.log" "$resultados/$nome-servidor.log" 2>/dev/null || true
  rm -rf "$pasta"
}
trap fim EXIT

tamanho="$(stat -c %s "$aqui/exemplo.csv")"
for ((n = 0; n * tamanho < antigos * 1048576; n++)); do
  cp "$aqui/exemplo.csv" "$pasta/gravacoes/$(tr -d - < /proc/sys/kernel/random/uuid).csv"
done
sync

"$pg/initdb" -D "$pasta/pg" -U postgres --auth=trust --encoding=UTF8 --locale=C > /dev/null
"$pg/pg_ctl" start -w -D "$pasta/pg" -l "$pasta/pg.log" \
  -o "-p $((porta + 1)) -c listen_addresses=127.0.0.1 -c unix_socket_directories= -c shared_buffers=32MB" > /dev/null

export Accounts__ConnectionString="Host=127.0.0.1;Port=$((porta + 1));Username=postgres;Database=instrumenta;Maximum Pool Size=20"
export Accounts__PublicUrl="http://127.0.0.1:$porta" Accounts__KeysDirectory="$pasta/chaves" Accounts__Mail__PickupDirectory="$pasta/correio"
export Accounts__Limits__AttemptsPerMinute=2000 Accounts__Limits__MailRequestsPerHour=2000
export Simulation__Modbus__BindAddress=127.0.0.1 Simulation__Modbus__PortRangeStart=17500 Simulation__Modbus__PortRangeEnd=17599
export Simulation__Instances__RecordingDirectory="$pasta/gravacoes"
# Os antigos entram na fila depois que a aula termina e as outras plantas estão abertas; sem eles, não há o que esperar.
espera=$((antigos > 0 ? aula + 75 : 30))
Simulation__Instances__RecordingCompaction__StartDelay="$(date -u -d "@$espera" +%H:%M:%S)"
export Simulation__Instances__RecordingCompaction__StartDelay
mkdir -p "$pasta/correio"
(cd "$aqui/servidor" && exec ./Instrumenta.Server --urls "http://127.0.0.1:$porta") > "$pasta/servidor.log" 2>&1 &
servidor=$!
for _ in $(seq 1 60); do
  curl -sf "http://127.0.0.1:$porta/api/account/session" | grep -q '"enabled"' && break
  sleep 1
done

"$aqui/simrun/simrun" carga-turma --servidor "http://127.0.0.1:$porta" --correio "$pasta/correio" --segundos "$aula" \
  --gravacoes "$pasta/gravacoes" --relatorio "$resultados/$nome.json" > "$resultados/$nome.log" 2>&1 || echo "simrun: código $?" >> "$resultados/$nome.log"
echo "Compactados: $(grep -c '"EventId":1302' "$pasta/servidor.log"); avisos de compactação: $(grep -cE '"EventId":130[4-8]' "$pasta/servidor.log" || true)" >> "$resultados/$nome.log"
echo "terminou" >> "$resultados/$nome.log"
