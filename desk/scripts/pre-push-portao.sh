#!/bin/sh
# Corpo do portão de pre-push (chamado por .githooks/pre-push sob a trava de
# desk/scripts/prepush-lock.sh): antes do portão estrito (toolchain fixada,
# artefatos reproduzíveis e provas com o mesmo bend) vêm os passos de
# segundos — sintaxe, tipos e lint dos arquivos do push (#86) —, para o erro
# bobo aparecer aqui e não no CI. Sem exec no fim: quem chama fica vivo para
# soltar a trava com o trap dele.
#
# Uso: pre-push-portao.sh <raiz-do-repositório>
set -e
root=${1:?pre-push-portao.sh: falta a raiz do repositório (uso: pre-push-portao.sh <raiz>)}
if [ -d "$root/desk/node_modules" ]; then
  cd "$root/desk"
  npm run -s check
  npm run -s typecheck
  node scripts/lint-changed.mjs
else
  echo "pre-push: desk/node_modules não existe; pulando sintaxe, tipos e lint (rode npm ci em desk/)" >&2
fi
cd "$root"
node core/verify.mjs
