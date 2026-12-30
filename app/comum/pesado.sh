#!/bin/sh
# Trava única para comando pesado (cargo build --release, medição, empacotamento).
# O Mac é compartilhado com a thread da Summa: um pesado por vez, com nice,
# e só começa com a carga de 1 min abaixo de 7.
# Uso: comum/pesado.sh <comando> [args...]
# Rode em segundo plano com log: nohup comum/pesado.sh cargo build --release > log 2>&1 &
set -eu
TRAVA="${HOME}/Library/Caches/summa-nativo/pesado.trava"
mkdir -p "$(dirname "$TRAVA")"

carga() { sysctl -n vm.loadavg | awk '{print int($2)}'; }

while :; do
  if [ "$(carga)" -lt 7 ] && mkdir "$TRAVA" 2>/dev/null; then
    echo "$$ $*" > "$TRAVA/dono"
    break
  fi
  # Trava órfã: o dono morreu sem soltar.
  if [ -f "$TRAVA/dono" ] && ! kill -0 "$(cut -d' ' -f1 "$TRAVA/dono")" 2>/dev/null; then
    rm -rf "$TRAVA"
    continue
  fi
  sleep 15
done
trap 'rm -rf "$TRAVA"' EXIT INT TERM
nice -n 10 "$@"
