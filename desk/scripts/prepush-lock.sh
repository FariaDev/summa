#!/bin/sh
# Trava de máquina do pre-push: serializa o portão entre worktrees do mesmo
# repositório. Várias cópias fazendo push ao mesmo tempo rodavam typecheck +
# verify:bend em paralelo, e o Mac chegou a carga 21.
#
# A trava é uma pasta criada com mkdir atômico dentro do git-common-dir (o
# mesmo para todas as worktrees), com o PID do dono dentro. Quem espera
# anuncia uma vez "aguardando trava do pre-push (dono: <pid>)". Dono morto
# (kill -0 falha) tem a trava retomada por um mv atômico para uma pasta de
# lixo: só o primeiro a mover leva a pasta; os outros veem o sumiço e tentam
# o mkdir de novo. O trap solta a trava no fim, no erro e no sinal; o comando
# roda com nice para ceder CPU a quem já está no meio do portão.
#
# Uso: prepush-lock.sh <comando...>
# Limite conhecido: se o sistema reutilizar o PID de um dono que morreu sem
# soltar a trava, os outros esperam um processo que não é o pre-push; a
# saída é apagar a pasta da trava ou usar git push --no-verify.
# Testes trocam o caminho comum com PREPUSH_LOCK_DIR=<pasta> e o intervalo
# de espera com PREPUSH_LOCK_POLL=<segundos>.
set -u

if [ $# -eq 0 ]; then
  echo "pre-push: prepush-lock.sh precisa de um comando (uso: prepush-lock.sh <comando...>)" >&2
  exit 2
fi

pasta_comum=${PREPUSH_LOCK_DIR:-}
if [ -z "$pasta_comum" ]; then
  pasta_comum=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || {
    echo "pre-push: git rev-parse --git-common-dir falhou; trava indisponível (git push --no-verify pula o portão)" >&2
    exit 1
  }
fi
trava="$pasta_comum/pre-push.lock.d"
arquivo_pid="$trava/pid"
intervalo=${PREPUSH_LOCK_POLL:-1}

# Apaga a trava só se o pid gravado ainda é o nosso: outra sessão pode ter
# retomado a pasta depois de uma retomada errada, e apagar a trava alheia
# liberaria dois portões ao mesmo tempo.
solta_tua() {
  dono=$(cat "$arquivo_pid" 2>/dev/null || true)
  if [ "$dono" = "$$" ]; then
    rm -rf "$trava"
  fi
}
trap solta_tua EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# $1 = pid numérico. Vivo se kill -0 aceita; o /proc cobre o Linux onde o
# kill de um shell mínimo pode não enxergar o processo.
dono_vivo() {
  kill -0 "$1" 2>/dev/null || [ -d "/proc/$1" ]
}

# Retoma a trava do pid morto $1. Relê o pidfile antes e depois do mv: se
# outro waiter já retomou e um terceiro adquiriu uma trava nova, o conteúdo
# roubado não é o pid morto, e a pasta volta ao lugar quando ele está livre.
rouba_trava_morta() {
  relido=$(cat "$arquivo_pid" 2>/dev/null || true)
  if [ "$relido" != "$1" ]; then
    return 1
  fi
  lixo="$trava.morta.$$"
  rm -rf "$lixo" 2>/dev/null
  if ! mv "$trava" "$lixo" 2>/dev/null; then
    return 1
  fi
  roubado=$(cat "$lixo/pid" 2>/dev/null || true)
  if [ "$roubado" = "$1" ]; then
    rm -rf "$lixo"
    return 0
  fi
  if [ ! -e "$trava" ]; then
    mv "$lixo" "$trava" 2>/dev/null || rm -rf "$lixo"
  else
    rm -rf "$lixo"
  fi
  return 1
}

anunciado=''
sem_dono=0
while :; do
  if mkdir "$trava" 2>/dev/null; then
    printf '%s\n' "$$" > "$arquivo_pid"
    break
  fi
  dono=$(cat "$arquivo_pid" 2>/dev/null || true)
  case "$dono" in
    ''|*[!0-9]*)
      # Dono entre o mkdir e a gravação do pid, ou pidfile ilegível: espera
      # curta; persistindo vazio por 5 intervalos, move a pasta como morta.
      sem_dono=$((sem_dono + 1))
      if [ "$sem_dono" -ge 5 ]; then
        lixo="$trava.morta.$$"
        rm -rf "$lixo" 2>/dev/null
        if mv "$trava" "$lixo" 2>/dev/null; then
          rm -rf "$lixo"
          anunciado=''
        fi
        sem_dono=0
      fi
      ;;
    *)
      sem_dono=0
      if dono_vivo "$dono"; then
        if [ -z "$anunciado" ]; then
          echo "pre-push: aguardando trava do pre-push (dono: $dono)" >&2
          anunciado=1
        fi
      elif rouba_trava_morta "$dono"; then
        anunciado=''
      fi
      ;;
  esac
  sleep "$intervalo"
done

if command -v nice >/dev/null 2>&1; then
  nice "$@"
else
  "$@"
fi
codigo=$?
exit "$codigo"
