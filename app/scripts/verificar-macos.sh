#!/bin/sh
# Verifica .app e .dmg do build assinado. Uso:
#   scripts/verificar-macos.sh [dir-do-bundle]
# codesign --verify é o portão (exit != 0 se falhar); spctl e stapler são
# impressos como diagnóstico — sem notarização, spctl rejeita e o stapler
# não encontra ticket, e é exatamente isso que deve aparecer. Com
# assinatura ad-hoc ("-", runner de CI sem certificado) o bundler não
# assina o .dmg: nesse regime a verificação do .dmg é diagnóstico
# ("code object is not signed at all" é o esperado, medido no CI).
set -u

DIR_TAURI=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
ALVO_DIR="${CARGO_TARGET_DIR:-$HOME/Library/Caches/summa-nativo/target-tauri}"
BUNDLE_DIR="${1:-$ALVO_DIR/release/bundle}"

APP=$(find "$BUNDLE_DIR/macos" -maxdepth 1 -name '*.app' -type d 2>/dev/null | head -1)
DMG=$(find "$BUNDLE_DIR/dmg" -maxdepth 1 -name '*.dmg' -type f 2>/dev/null | head -1)
if [ -z "$APP" ] || [ -z "$DMG" ]; then
  echo "erro: bundle recebido '${BUNDLE_DIR}', esperados um .app em macos/ e um .dmg em dmg/" >&2
  exit 1
fi
echo "app: $APP"
echo "dmg: $DMG"
ls -lh "$DMG"

falhas=0
rodar() {
  rotulo=$1; shift
  echo "--- $rotulo: $*"
  "$@" 2>&1
  codigo=$?
  echo "--- $rotulo: exit=$codigo"
  return $codigo
}

rodar "codesign-verify-app" codesign --verify --deep --strict --verbose=2 "$APP" || falhas=$((falhas + 1))
if codesign -dvvv "$APP" 2>&1 | grep -q 'Signature=adhoc'; then
  echo "assinatura ad-hoc: .dmg sem assinatura e o comportamento esperado (diagnostico, nao falha)"
  rodar "codesign-verify-dmg" codesign --verify --verbose=2 "$DMG" || true
else
  rodar "codesign-verify-dmg" codesign --verify --verbose=2 "$DMG" || falhas=$((falhas + 1))
fi
# O macOS escolhe o desenho dos botões da janela pelo SDK do binário: abaixo
# do 26 eles saem no estilo antigo.
SDK=$(vtool -show-build "$(find "$APP/Contents/MacOS" -type f | head -1)" | awk '/sdk/{print $2; exit}')
echo "sdk recebido: ${SDK:-nenhum}; esperado: 26 ou mais novo"
[ "${SDK%%.*}" -ge 26 ] || falhas=$((falhas + 1))
rodar "codesign-dv-app" codesign -dvvv "$APP" || true
rodar "codesign-dv-dmg" codesign -dvvv "$DMG" || true
rodar "spctl-app" spctl -a -t exec --context context:primary-signature -vv "$APP" || true
rodar "spctl-dmg" spctl -a -t open --context context:primary-signature -vv "$DMG" || true
rodar "stapler-app" xcrun stapler validate "$APP" || true
rodar "stapler-dmg" xcrun stapler validate "$DMG" || true

echo "verificacoes codesign e sdk com falha: $falhas (spctl/stapler sao diagnostico)"
exit "$falhas"
