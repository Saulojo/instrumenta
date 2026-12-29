#!/usr/bin/env bash
# Barra commit ou pull request que ponha o Claude como autor ou coautor (descritivo, Convenções). Num pull request, confere
# os commits dele e a descrição; num push, os 100 últimos commits. Lê tudo pela API, sem baixar o histórico.
set -euo pipefail

padrao='co-authored-by:.*(claude|anthropic)|generated with.*claude|noreply@anthropic\.com'

if [ -n "${BASE:-}" ]; then
  commits="$(gh api --paginate "repos/$GITHUB_REPOSITORY/compare/$BASE...$HEAD" --jq '.commits[] | .sha[0:7] + " " + .commit.author.name + " <" + .commit.author.email + ">\n" + .commit.message')"
else
  commits="$(gh api "repos/$GITHUB_REPOSITORY/commits?sha=$HEAD&per_page=100" --jq '.[] | .sha[0:7] + " " + .commit.author.name + " <" + .commit.author.email + ">\n" + .commit.message')"
fi
test -n "$commits"

if printf '%s\n%s\n' "$commits" "${PR_BODY:-}" | grep -niE "$padrao"; then
  echo "::error::Há autoria do Claude num commit ou na descrição do pull request. Tire a linha (descritivo, Convenções)."
  exit 1
fi
echo "Nenhuma autoria de IA em $(printf '%s\n' "$commits" | grep -cE '^[0-9a-f]{7} ') commits."
