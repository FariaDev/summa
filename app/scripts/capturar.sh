#!/bin/sh
# Capturas do protótipo: sobe o app por estado (tema + env de captura),
# espera o estado montar e captura só a janela. Uso:
#   scripts/capturar.sh <binario> <pdf> <diretorio-capturas>
# O <binario> tem de ser o build de harness (`sh scripts/construir-prova-harness.sh`):
# SUMMA_NATIVO_TEMA/IR_IMPRESSA/BUSCAR/CAPTURA_ABA são costuras de prova,
# inertes no release normal.
# Estados: leitor, leitor-700, busca, chat, geogebra × claro/escuro.
# A janela é localizada por CGWindowList (scripts/janela.swift) pelo pid —
# o AppleScript/System Events está bloqueado por TCC nesta máquina.
set -eu

BIN=${1:?uso: capturar.sh <binario> <pdf> <dir>}
PDF=${2:?uso: capturar.sh <binario> <pdf> <dir>}
DIR=${3:?uso: capturar.sh <binario> <pdf> <dir>}
SCRIPT_DIR=$(dirname "$0")
mkdir -p "$DIR"

# Isolamento obrigatório (incidente de 12/12): HOME/TMPDIR/pasta de
# dados temporários do módulo compartilhado, antes de lançar o porte.
ISO_BASE=$(cd "$SCRIPT_DIR" && node --input-type=module -e "import {criarBaseIsolada} from './isolamento-captura.mjs'; process.stdout.write(criarBaseIsolada('capturar-sh').base)")
export HOME="$ISO_BASE/home" TMPDIR="$ISO_BASE/tmp" SUMMA_NATIVO_CASCA_DIR="$ISO_BASE/runtime"
case "$(basename "$PDF")" in
  *sintet*|*summa-nativo*) ;;
  *) echo "ERRO_ISOLAMENTO_MATERIA_REAL: PDF=$PDF; esperado PDF sintético (nome com 'sintet' ou 'summa-nativo')" >&2; exit 1 ;;
esac

# $1 = pid do app, $2 = destino png
capturar_janela_pid() {
  linha=$(swift "$SCRIPT_DIR/janela.swift" "$1" 2>/dev/null | head -1)
  if [ -z "$linha" ]; then
    echo "capturar: janela do pid $1 não achada" >&2
    return 1
  fi
  wid=$(echo "$linha" | cut -d' ' -f1)
  ret=$(echo "$linha" | cut -d' ' -f2)
  screencapture -x -o -l "$wid" "$2" 2>/dev/null || screencapture -x -o -R "$ret" "$2"
}

capturar_estado() {
  tema=$1 nome=$2; shift 2
  env SUMMA_NATIVO_TEMA="$tema" "$@" "$BIN" --pdf "$PDF" >"/tmp/captura-$nome-$tema.out" 2>"/tmp/captura-$nome-$tema.err" &
  pid=$!
  # chat/geogebra/busca precisam de tempo de streaming, applet e varredura.
  case "$nome" in
    chat) sleep 8 ;;
    geogebra) sleep 25 ;;
    busca) sleep 20 ;;
    *) sleep 8 ;;
  esac
  capturar_janela_pid "$pid" "$DIR/$nome-$tema.png"
  echo "ok $DIR/$nome-$tema.png"
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  sleep 2
}

for tema in claro escuro; do
  capturar_estado "$tema" leitor env
  capturar_estado "$tema" leitor-700 env SUMMA_NATIVO_IR_IMPRESSA=700
  capturar_estado "$tema" busca env SUMMA_NATIVO_BUSCAR=quaterniao
  capturar_estado "$tema" chat env
  capturar_estado "$tema" geogebra env SUMMA_NATIVO_CAPTURA_ABA=geogebra
done
