#!/bin/sh
# Medição preliminar do protótipo Tauri (a oficial é de outro agente).
# Uso: scripts/medir-preliminar.sh <binario-do-app> <pdf>
# 3 partidas com SUMMA_NATIVO_MEDIR=1 (tempo até primeira_pagina_pdf,
# memória parado) e 1 partida com ROLAR=1 (memória depois da rolagem).
# O <binario-do-app> tem de ser o build de harness
# (`sh scripts/construir-prova-harness.sh`, meta-feature prova-harness):
# SUMMA_NATIVO_ROLAR=1 é costura de prova e é inerte no release normal.
# Memória: RSS do processo do app + descendentes + processos
# com.apple.WebKit.* NOVOS (pid ausente no retrato de antes da partida);
# os WebKit pré-existentes são de outros apps e ficam fora.
set -eu

BIN=${1:?uso: medir-preliminar.sh <binario> <pdf>}
PDF=${2:?uso: medir-preliminar.sh <binario> <pdf>}
TMP=$(mktemp -d)

# Isolamento obrigatório (incidente de 12/12): HOME/TMPDIR/pasta de
# dados temporários do módulo compartilhado, antes de lançar o porte.
SCRIPT_DIR=$(dirname "$0")
ISO_BASE=$(cd "$SCRIPT_DIR" && node --input-type=module -e "import {criarBaseIsolada} from './isolamento-captura.mjs'; process.stdout.write(criarBaseIsolada('medir-preliminar-sh').base)")
export HOME="$ISO_BASE/home" TMPDIR="$ISO_BASE/tmp" SUMMA_NATIVO_CASCA_DIR="$ISO_BASE/runtime"
case "$(basename "$PDF")" in
  *sintet*|*summa-nativo*) ;;
  *) echo "ERRO_ISOLAMENTO_MATERIA_REAL: PDF=$PDF; esperado PDF sintético (nome com 'sintet' ou 'summa-nativo')" >&2; exit 1 ;;
esac

webkit_pids() { ps -axo pid=,comm= | grep 'com.apple.WebKit' | awk '{print $1}'; }
rss_kb() { ps -o rss= -p "$1" 2>/dev/null | tr -d ' ' || echo 0; }

memoria_total() {
  # $1 = pid do app, $2 = arquivo com pids webkit de antes
  total=$(rss_kb "$1")
  for filho in $(pgrep -P "$1" 2>/dev/null || true); do
    total=$((total + $(rss_kb "$filho")))
  done
  for pid in $(webkit_pids); do
    if ! grep -qx "$pid" "$2"; then total=$((total + $(rss_kb "$pid"))); fi
  done
  echo "$total"
}

epoch_de() { # $1 arquivo de eventos, $2 nome do evento
  grep -o "\"evento\":\"$2\",\"epoch_ms\":[0-9]*" "$1" 2>/dev/null | tail -1 | sed 's/.*://'
}

esperar_evento() { # $1 arquivo, $2 evento, $3 segundos
  limite=$(( $(date +%s) + $3 ))
  while [ "$(date +%s)" -lt "$limite" ]; do
    if grep -q "\"$2\"" "$1" 2>/dev/null; then return 0; fi
    sleep 1
  done
  return 1
}

rodar_partida() {
  rotulo=$1 rolar=$2
  webkit_pids > "$TMP/antes-$rotulo.txt"
  spawn_ms=$(python3 -c 'import time; print(int(time.time() * 1000))')
  log="$TMP/eventos-$rotulo.jsonl"; : > "$log"
  if [ "$rolar" = 1 ]; then
    SUMMA_NATIVO_MEDIR=1 SUMMA_NATIVO_ROLAR=1 "$BIN" --pdf "$PDF" >"$log" 2>"$TMP/erro-$rotulo.log" &
  else
    SUMMA_NATIVO_MEDIR=1 "$BIN" --pdf "$PDF" >"$log" 2>"$TMP/erro-$rotulo.log" &
  fi
  pid=$!
  if ! esperar_evento "$log" primeira_pagina_pdf 60; then
    echo "$rotulo FALHA sem primeira_pagina_pdf"; cat "$TMP/erro-$rotulo.log" >&2; kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; return 1
  fi
  pintura=$(epoch_de "$log" primeira_pintura)
  pagina=$(epoch_de "$log" primeira_pagina_pdf)
  if [ "$rolar" = 1 ]; then
    sleep 2
    mem_parado=$(memoria_total "$pid" "$TMP/antes-$rotulo.txt")
    if ! esperar_evento "$log" rolagem_fim 300; then
      echo "$rotulo FALHA sem rolagem_fim"; kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; return 1
    fi
    fim=$(epoch_de "$log" rolagem_fim)
    mem_rolado=$(memoria_total "$pid" "$TMP/antes-$rotulo.txt")
    echo "$rotulo spawn_ate_pintura_ms=$((pintura - spawn_ms)) spawn_ate_primeira_pagina_ms=$((pagina - spawn_ms)) rolagem_ms=$((fim - pagina)) mem_parado_kb=$mem_parado mem_depois_rolagem_kb=$mem_rolado"
  else
    sleep 2
    mem_parado=$(memoria_total "$pid" "$TMP/antes-$rotulo.txt")
    echo "$rotulo spawn_ate_pintura_ms=$((pintura - spawn_ms)) spawn_ate_primeira_pagina_ms=$((pagina - spawn_ms)) pintura_ate_pagina_ms=$((pagina - pintura)) mem_parado_kb=$mem_parado"
  fi
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  sleep 2
}

for i in 1 2 3; do rodar_partida "partida$i" 0; done
rodar_partida "rolagem" 1
echo "artefatos em $TMP"
