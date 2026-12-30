#!/bin/sh
# Wrapper fino do ponto único de build com harness (§3.3): o `.app` local
# da captura/prova do popover usa `prova-harness` + `SUMMA_SHIM_PROVA=1`
# via construir-prova-harness.sh; o release normal (CI/instaladores)
# continua sem nenhuma feature de prova. Nome preservado porque os
# fluxos de captura já o referenciam.
set -eu

DIR_SCRIPTS=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
exec "$DIR_SCRIPTS/construir-prova-harness.sh" "$@"
