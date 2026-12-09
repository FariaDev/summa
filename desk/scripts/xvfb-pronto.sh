#!/bin/sh
# Xvfb explícito com espera de prontidão (padrão da #738): o xvfb-run não
# espera o servidor aceitar conexão, e testes que abrem Electron em paralelo
# caíam no meio da suíte com "Missing X server or $DISPLAY" mesmo com o
# servidor vivo antes e depois (runs 48269083667 e 48237109095, 2026-12-09).
# Este wrapper sobe o Xvfb num display fixo, espera o socket aceitar conexão
# (até 30 s; no erro imprime o log do servidor), exporta DISPLAY e
# XAUTHORITY, roda o comando e propaga o código de saída dele. O trap mata o
# servidor e apaga a autoridade no fim, no erro e no sinal.
#
# Uso: xvfb-pronto.sh <comando...>
# Env: XVFB_NUMERO_DISPLAY (default 99), XVFB_TELA (default 1280x1024x24) —
# o teste do wrapper usa outro display para não disputar o do job.
set -u

if [ $# -eq 0 ]; then
  echo "xvfb-pronto: precisa de um comando (uso: xvfb-pronto.sh <comando...>)" >&2
  exit 2
fi
for ferramenta in Xvfb xauth mcookie python3; do
  if ! command -v "$ferramenta" >/dev/null 2>&1; then
    echo "xvfb-pronto: $ferramenta não encontrado no PATH (instale o pacote xvfb: sudo apt-get install -y xvfb)" >&2
    exit 1
  fi
done

numero=${XVFB_NUMERO_DISPLAY:-99}
display=":$numero"
soquete="/tmp/.X11-unix/X$numero"
rm -f "/tmp/.X${numero}-lock" "$soquete"
autorizacao=$(mktemp)
xauth -f "$autorizacao" add "$display" . "$(mcookie)"
Xvfb "$display" -screen 0 "${XVFB_TELA:-1280x1024x24}" -nolisten tcp -auth "$autorizacao" >/tmp/xvfb.log 2>&1 &
pid_servidor=$!
trap 'kill "$pid_servidor" 2>/dev/null || true; rm -f "$autorizacao"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

pronto=''
tentativas=0
while [ "$tentativas" -lt 150 ]; do
  kill -0 "$pid_servidor" 2>/dev/null || break
  if [ -S "$soquete" ] && python3 -c 'import socket, sys; s = socket.socket(socket.AF_UNIX); s.settimeout(1); s.connect(sys.argv[1])' "$soquete" 2>/dev/null; then
    pronto=1
    break
  fi
  tentativas=$((tentativas + 1))
  sleep 0.2
done
if [ -z "$pronto" ]; then
  echo "xvfb-pronto: Xvfb $display não ficou pronto dentro de 30 s:" >&2
  cat /tmp/xvfb.log >&2 || true
  ls -la /tmp/.X11-unix/ >&2 || true
  exit 1
fi

export DISPLAY="$display" XAUTHORITY="$autorizacao"
"$@"
codigo=$?
exit "$codigo"
