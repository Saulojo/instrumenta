#!/usr/bin/env bash
# Pacote de implantação do servidor (D10, Etapa 9A): build do web, servidor self-contained para um Linux
# (com o web em wwwroot e os cenários) e um .tar.gz com o SHA-256 ao lado. Roda no PC de desenvolvimento (Git
# Bash no Windows) e no CI. O pacote é instalado na VM por deploy/atualizar.sh.
#
# Uso: deploy/empacotar.sh [linux-x64|linux-arm64] [pasta de saída]
#   linux-x64: VM do Azure (Etapa 9A, padrão) e PC do laboratório (Etapa 9B); linux-arm64: VMs ARM (ex.: Oracle Ampere).
#   PULAR_WEB=1 reaproveita o build do web que já está em wwwroot.
set -euo pipefail

rid="${1:-linux-x64}"
out="${2:-artifacts}"
case "$rid" in
  linux-arm64 | linux-x64) ;;
  *)
    echo "Sistema inválido: '$rid' (use linux-arm64 ou linux-x64)." >&2
    exit 2
    ;;
esac

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
version="$(sed -n 's:.*<Version>\(.*\)</Version>.*:\1:p' "$root/server/Directory.Build.props")"
commit="$(git -C "$root" rev-parse --short=8 HEAD)"
if ! git -C "$root" diff --quiet HEAD -- server web scenarios; then
  # Pacote feito com alterações não commitadas: o nome avisa, para não ir à VM por engano.
  commit="$commit-local"
fi
name="instrumenta-$version-$commit-$rid"

if [ "${PULAR_WEB:-0}" != "1" ]; then
  echo "Build do web ..."
  (cd "$root/web" && npm ci --no-audit --no-fund && npm run build)
fi

stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT

echo "Publicação do servidor para $rid ..."
dotnet publish "$root/server/src/Instrumenta.Server" \
  --configuration Release \
  --runtime "$rid" \
  --self-contained \
  -p:RestoreLockedMode=true \
  --output "$stage/$name"

printf 'versao=%s\ncommit=%s\nsistema=%s\n' "$version" "$commit" "$rid" > "$stage/$name/VERSAO"

mkdir -p "$out"
out="$(cd "$out" && pwd)"
tar -C "$stage" -czf "$out/$name.tar.gz" "$name"
(cd "$out" && sha256sum "$name.tar.gz" > "$name.tar.gz.sha256")

echo "Pacote: $out/$name.tar.gz"
