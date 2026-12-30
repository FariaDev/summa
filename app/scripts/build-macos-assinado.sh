#!/bin/sh
# Build release macOS ASSINADO (.app + .dmg por padrão; SUMMA_MAC_BUNDLES=app|dmg|app,dmg) pela trava de build pesado.
#
# Identidade de assinatura (ordem):
#   1. $APPLE_SIGNING_IDENTITY, se definida;
#   2. "Learning Canvas Code Signing", se existir no keychain local
#      (conferido com `security find-identity -v -p codesigning`);
#   3. "-" (assinatura ad-hoc), quando nenhuma identidade real existe
#      (ex.: runner de CI público sem certificado importado).
# A identidade resolvida vai por `--config` E exportada na
# APPLE_SIGNING_IDENTITY, então este script é o mesmo no Mac local
# e no CI. O export importa: o CI injeta secret ausente como string
# vazia, o bundler lê essa env com prioridade sobre o `--config` e
# o codesign morre ("item could not be found in the keychain",
# medido nos runs 48702111766/48703050556 e reproduzido local). O
# tauri.macos.conf.json não carrega signingIdentity: fonte única aqui.
#
# Notarização: o bundler do Tauri notariza quando APPLE_ID, APPLE_PASSWORD
# (app-specific password) e APPLE_TEAM_ID estão presentes no ambiente.
# Sem os três, este script assina e imprime exatamente o que falta — não
# inventa credencial nem chama o serviço de notarização.
set -eu

DIR_TAURI=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
cd "$DIR_TAURI"

export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HOME/Library/Caches/summa-nativo/target-tauri}"

if [ "${SUMMA_INSTALLADOR_RELEASE:-}" = "1" ] && [ -n "${SUMMA_TAURI_FEATURES:-}" ]; then
  echo "erro: instalador release recebeu SUMMA_TAURI_FEATURES; esperado vazio" >&2
  exit 1
fi
if [ "${SUMMA_INSTALLADOR_RELEASE:-}" = "1" ] && [ "${SUMMA_SHIM_PROVA:-0}" = "1" ]; then
  echo "erro: instalador release recebeu SUMMA_SHIM_PROVA=1; esperado 0/ausente" >&2
  exit 1
fi

features_normalizadas=$(printf '%s' "${SUMMA_TAURI_FEATURES:-}" | tr -d '[:space:]')
case ",$features_normalizadas," in
  *,prova-harness,*)
    if [ -z "${SUMMA_SHIM_PROVA+x}" ]; then
      export SUMMA_SHIM_PROVA=1
    elif [ "${SUMMA_SHIM_PROVA}" != "1" ]; then
      echo "erro: SUMMA_TAURI_FEATURES com prova-harness recebeu SUMMA_SHIM_PROVA=${SUMMA_SHIM_PROVA}; esperado 1/ausente (build misto não)" >&2
      exit 1
    fi
    ;;
esac

bundles_raw="${SUMMA_MAC_BUNDLES-app,dmg}"
case "$bundles_raw" in
  app)
    bundles_args="app"
    ;;
  dmg)
    bundles_args="dmg"
    ;;
  app,dmg)
    bundles_args="app dmg"
    ;;
  *)
    echo "erro: SUMMA_MAC_BUNDLES recebido '${bundles_raw}', esperado 'app', 'dmg' ou 'app,dmg'" >&2
    exit 1
    ;;
esac

# Disco: parar abaixo de 25 GB decimais livres (piso do Duet, 13/12:
# 24.414.063 KiB; o valor antigo 26.214.400 era 25 GiB, acima do piso).
livre_kib=$(df -k / | awk 'NR==2 {print $4}')
minimo_kib="${SUMMA_MAC_MINIMO_KIB:-24414063}"
if [ "$livre_kib" -lt "$minimo_kib" ]; then
  echo "erro: disco com ${livre_kib} KiB livres em /, esperado >= ${minimo_kib} KiB (25 GB)" >&2
  exit 1
fi
echo "disco: ${livre_kib} KiB livres (>= ${minimo_kib}); carga: $(uptime)"

identidades=$(security find-identity -v -p codesigning 2>&1 || true)
identidade="${APPLE_SIGNING_IDENTITY:-}"
if [ -z "$identidade" ] && printf '%s' "$identidades" | grep -q 'Learning Canvas Code Signing'; then
  identidade="Learning Canvas Code Signing"
fi
if [ -z "$identidade" ]; then
  identidade="-"
fi
case "$identidade" in
  *'"'*|*'\'*)
    echo "erro: identidade recebida '${identidade}', esperada sem aspas nem barra invertida" >&2
    exit 1 ;;
esac
if [ "$identidade" != "-" ] && ! printf '%s' "$identidades" | grep -qF "$identidade"; then
  echo "erro: identidade recebida '${identidade}', esperada uma de: $identidades" >&2
  exit 1
fi
echo "assinatura: APPLE_SIGNING_IDENTITY=${identidade}"
export APPLE_SIGNING_IDENTITY="$identidade"

faltando=""
for var in APPLE_ID APPLE_PASSWORD APPLE_TEAM_ID; do
  eval "valor=\${$var:-}"
  if [ -z "$valor" ]; then
    faltando="${faltando} ${var}"
    # CI injeta secret ausente como string vazia; sem unset, o bundler
    # trataria "" como credencial presente e tentaria notarizar.
    unset "$var" 2>/dev/null || true
  fi
done
if [ -n "$faltando" ]; then
  echo "notarizacao: NAO executada; faltam no ambiente:${faltando}"
  echo "  (conta Apple ID + app-specific password + Team ID; ver RESULTADO-INSTALADORES.md)"
else
  echo "notarizacao: APPLE_ID/APPLE_PASSWORD/APPLE_TEAM_ID presentes; o bundler submete e faz staple"
fi

if [ ! -x node_modules/.bin/tauri ]; then
  echo "erro: node_modules/.bin/tauri ausente, esperado apos 'npm ci' nesta pasta" >&2
  exit 1
fi

override=$(printf '{"bundle":{"macOS":{"signingIdentity":"%s"}}}' "$identidade")
extra_features=""
if [ -n "${SUMMA_TAURI_FEATURES:-}" ]; then extra_features="--features $SUMMA_TAURI_FEATURES"; fi
# Instalador com atualizador (chave pública real no overlay): os scripts do CI
# pedem por esta env, separada de SUMMA_TAURI_FEATURES, que o release recusa.
if [ "${SUMMA_ATUALIZADOR:-0}" = "1" ]; then
  extra_features="--features atualizador --config src-tauri/tauri.updater.conf.json"
fi
./comum/pesado.sh ./node_modules/.bin/tauri build $extra_features --config "$override" --bundles $bundles_args

echo "artefatos:"
case "$bundles_raw" in
  app)
    ls -ld "$CARGO_TARGET_DIR/release/bundle/macos/"*.app
    ;;
  dmg)
    ls -ld "$CARGO_TARGET_DIR/release/bundle/dmg/"*.dmg
    ;;
  app,dmg)
    ls -ld "$CARGO_TARGET_DIR/release/bundle/macos/"*.app \
           "$CARGO_TARGET_DIR/release/bundle/dmg/"*.dmg
    ;;
esac
