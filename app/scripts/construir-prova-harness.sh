#!/bin/sh
# Ponto único do `.app` local macOS com harness ponta-a-ponta: fixa a
# meta-feature e o shim de prova, mantém só o bundle .app como default e
# delega assinatura/trava/disco ao build release comum. Quem precisa de
# outra combinação chama build-macos-assinado.sh com a lista explícita.
set -eu

DIR_SCRIPTS=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
export SUMMA_TAURI_FEATURES=prova-harness
export SUMMA_SHIM_PROVA=1
export SUMMA_MAC_BUNDLES="${SUMMA_MAC_BUNDLES:-app}"
exec "$DIR_SCRIPTS/build-macos-assinado.sh" "$@"
