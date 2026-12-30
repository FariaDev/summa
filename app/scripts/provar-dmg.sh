#!/bin/sh
# Prova o .dmg de ponta a ponta: monta o .dmg, copia o .app para uma pasta
# temporária NOVA, lança o binário dessa cópia e exige o evento
# primeira_pintura do contrato (SUMMA_NATIVO_MEDIR=1) no stdout.
# O app que roda é o da cópia vinda do .dmg, nunca o da pasta de build.
# Uso: scripts/provar-dmg.sh [caminho-do-dmg]
set -eu

DIR_TAURI=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
ALVO_DIR="${CARGO_TARGET_DIR:-$HOME/Library/Caches/summa-nativo/target-tauri}"
DMG="${1:-$(find "$ALVO_DIR/release/bundle/dmg" -maxdepth 1 -name '*.dmg' -type f 2>/dev/null | head -1)}"
if [ -z "$DMG" ] || [ ! -f "$DMG" ]; then
  echo "erro: dmg recebido '${DMG}', esperado caminho de um .dmg existente" >&2
  exit 1
fi

WORK=$(mktemp -d /tmp/summa-dmg-prova.XXXXXX)
PID_APP=""
montado=""
encerrar() {
  if [ -n "$PID_APP" ]; then
    kill "$PID_APP" 2>/dev/null || true
    wait "$PID_APP" 2>/dev/null || true
  fi
  if [ -n "$montado" ]; then
    hdiutil detach "$montado" >/dev/null 2>&1 || true
  fi
  rm -rf "$WORK"
  if [ -n "${ISO_BASE:-}" ]; then rm -rf "$ISO_BASE"; fi
}
trap encerrar EXIT INT TERM

mkdir -p "$WORK/mnt" "$WORK/copia"
hdiutil attach -nobrowse -readonly -mountpoint "$WORK/mnt" "$DMG" >/dev/null
montado="$WORK/mnt"
APP_ORIGEM=$(find "$WORK/mnt" -maxdepth 1 -name '*.app' -type d | head -1)
if [ -z "$APP_ORIGEM" ]; then
  echo "erro: nenhum .app dentro do dmg '${DMG}'" >&2
  exit 1
fi
cp -R "$APP_ORIGEM" "$WORK/copia/"
APP_COPIA=$(find "$WORK/copia" -maxdepth 1 -name '*.app' -type d | head -1)
hdiutil detach "$montado" >/dev/null
montado=""
echo "dmg: $DMG"
echo "app copiado do dmg: $APP_COPIA"

EXECUTAVEL=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' \
  "$APP_COPIA/Contents/Info.plist")
BINARIO="$APP_COPIA/Contents/MacOS/$EXECUTAVEL"
echo "binario lancado: $BINARIO"

PDF=/tmp/summa-nativo-1000.pdf
if [ ! -f "$PDF" ]; then
  python3 -I "$DIR_TAURI/./comum/gerar_pdf.py" "$PDF"
fi

# Isolamento obrigatório (incidente de 12/12): HOME/TMPDIR/pasta de
# dados temporários do módulo compartilhado, antes de lançar o porte
# (depois do ALVO_DIR acima, que precisa do HOME real para achar o dmg).
ISO_BASE=$(cd "$DIR_TAURI/scripts" && node --input-type=module -e "import {criarBaseIsolada} from './isolamento-captura.mjs'; process.stdout.write(criarBaseIsolada('provar-dmg-sh').base)")
export HOME="$ISO_BASE/home" TMPDIR="$ISO_BASE/tmp" SUMMA_NATIVO_CASCA_DIR="$ISO_BASE/runtime"
case "$(basename "$PDF")" in
  *sintet*|*summa-nativo*) ;;
  *) echo "ERRO_ISOLAMENTO_MATERIA_REAL: PDF=$PDF; esperado PDF sintético (nome com 'sintet' ou 'summa-nativo')" >&2; exit 1 ;;
esac

SUMMA_NATIVO_MEDIR=1 "$BINARIO" --pdf "$PDF" >"$WORK/stdout.log" 2>"$WORK/stderr.log" &
PID_APP=$!
achou=""
tentativa=0
while [ "$tentativa" -lt 20 ]; do
  if grep -q '"primeira_pintura"' "$WORK/stdout.log" 2>/dev/null; then
    achou=1
    break
  fi
  if ! kill -0 "$PID_APP" 2>/dev/null; then
    break
  fi
  sleep 2
  tentativa=$((tentativa + 1))
done

echo "--- stdout do binario copiado"
cat "$WORK/stdout.log"
echo "--- stderr do binario copiado"
cat "$WORK/stderr.log"
if [ -z "$achou" ]; then
  echo "erro: evento primeira_pintura nao apareceu em ~40 s (esperado linha JSON no stdout)" >&2
  exit 1
fi
echo "prova ok: primeira_pintura emitido pelo binario copiado do dmg"
