#!/usr/bin/env bash
# scripts/vigilante.sh — vigila que Qillqa responda y, si deja de hacerlo, lo reinicia solo y avisa al celular.
#
# Por qué (2026-10-24, incidente del candado de compilación): la API estuvo unos veinte minutos trabada y nadie lo supo
# hasta que el autor escribió. Lo corre cada minuto el temporizador `vigilante-qillqa.timer` (plantillas en sistema/):
#   · mira la API (/api/health, que también prueba la base), la web (5173) y la edición simultánea (8001);
#   · un fallo suelto no hace nada (un reinicio normal tarda); dos minutos seguidos sin servicio: cierra la API por su
#     PID (y la fuerza si no termina, como una trabada), relanza ./iniciar.sh y espera hasta cinco minutos; si lo único
#     que falta es la edición simultánea, relanza solo ese servidor y la API ni se toca;
#   · avisa al reiniciar, al volver o si no vuelve, siempre con «Qué hacer»: notificación en la laptop y push a los
#     administradores (scripts/vigilante_aviso.py). El push solo llega a quien encendió los avisos de Qillqa en su
#     teléfono (2026-12-21: «enviado a 0 dispositivos»); la notificación de la laptop llega aunque falte internet;
#   · mira también el enlace público (scripts/vigilante_enlace.sh): Tailscale caído, apagado o la laptop sin internet;
#   · nunca interviene mientras corre iniciar.sh (su candado), ni con el archivo `.vigilante-pausa` en la raíz (para
#     mantenimiento), ni más de una vez cada diez minutos (si no vuelve, avisa y espera a una persona).
# Uso: scripts/vigilante.sh            una pasada (lo que hace el temporizador)
#      scripts/vigilante.sh --estado   qué ve ahora, sin tocar nada
# Registro: logs/vigilante.log. Salida: 0 siempre que la pasada termine (el temporizador no se detiene por un fallo).
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$RAIZ"
ESTADO_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/qillqa-vigilante"
mkdir -p "$ESTADO_DIR" logs
FALLOS="$ESTADO_DIR/fallos"
ULTIMO="$ESTADO_DIR/ultimo-reinicio"
REGISTRO="logs/vigilante.log"
PATRON_API="[u]vicorn app.main:app --host 127.0.0.1 --port 8000"

anotar() { printf '%s  %s\n' "$(date '+%F %T')" "$*" >> "$REGISTRO"; }

sano() {
  # La API (con la base), la web y la edición simultánea. Devuelve el nombre de lo que falta, o nada.
  curl -sf -m 10 -o /dev/null http://127.0.0.1:8000/api/health || { echo "API"; return; }
  curl -sf -m 10 -o /dev/null http://127.0.0.1:5173/ || { echo "web"; return; }
  ss -ltn 2>/dev/null | grep -q '127.0.0.1:8001 ' || { echo "edición simultánea"; return; }
  echo ""
}

avisar() {  # $1 título, $2 texto. En la laptop y por push; el entorno del push, como lo arma iniciar.sh.
  anotar "aviso: $1"
  # La notificación de la laptop no depende de la API ni de internet: crítica para que se quede hasta que la cierren.
  notify-send -a Qillqa -i dialog-warning -u critical "$1" "$2" 2>/dev/null || true
  ( set +u
    # shellcheck disable=SC1091
    source ./entorno.sh && qillqa_cargar_env >/dev/null 2>&1
    export DATABASE_URL="postgresql+asyncpg://${POSTGRES_USER:-qillqa}:${POSTGRES_PASSWORD}@127.0.0.1:5432/${POSTGRES_DB:-qillqa}"
    cd backend && .venv/bin/python ../scripts/vigilante_aviso.py "$1" "$2" ) >> "$REGISTRO" 2>&1 || anotar "no se pudo enviar el aviso"
}

lanzar() {
  # Arranca "$@" en segundo plano y FUERA de esta pasada. El temporizador la corre como servicio oneshot y, al
  # terminar, systemd mata todo lo que quedó en su cgroup: setsid y nohup no sacan de él. Así murieron la API y la web
  # que iniciar.sh acababa de levantar (2026-10-26, 09:02): Qillqa entero apagado por un reinicio. Un scope propio
  # sobrevive a la pasada; sin systemd de usuario (pasada a mano desde una terminal) basta setsid.
  if systemd-run --user --quiet --scope true >/dev/null 2>&1; then
    setsid nohup systemd-run --user --quiet --collect --scope "$@" < /dev/null &
  else
    setsid nohup "$@" < /dev/null &
  fi
  disown || true
}

falta="$(sano)"
if [[ "${1:-}" == "--estado" ]]; then
  echo "falta: ${falta:-nada} · fallos seguidos: $(cat "$FALLOS" 2>/dev/null || echo 0) · último reinicio: $(cat "$ULTIMO" 2>/dev/null || echo nunca)"
  VIGILANTE_ESTADO_DIR="$ESTADO_DIR" timeout 30 scripts/vigilante_enlace.sh --estado || true
  exit 0
fi

# El enlace público, aparte: su caída no es de la API y no se arregla reiniciando Qillqa. Cada línea es un aviso.
while IFS=$'\t' read -r titulo texto; do
  [[ -n "$titulo" ]] && avisar "$titulo" "$texto"
done < <(VIGILANTE_ESTADO_DIR="$ESTADO_DIR" timeout 30 scripts/vigilante_enlace.sh 2>> "$REGISTRO" || true)

if [[ -z "$falta" ]]; then
  n="$(cat "$FALLOS" 2>/dev/null || echo 0)"
  if [[ "$n" -gt 0 ]]; then
    anotar "volvió a responder tras $n minuto(s) sin servicio"
    [[ "$n" -ge 2 ]] && avisar "Qillqa volvió" "Responde de nuevo tras $n minutos sin servicio."
  fi
  echo 0 > "$FALLOS"
  exit 0
fi

[[ -f .vigilante-pausa ]] && { anotar "sin $falta, pero en pausa (.vigilante-pausa)"; exit 0; }
# Un arranque en curso no es una caída: iniciar.sh tiene su candado mientras levanta todo.
if [[ -e .iniciar.lock ]] && ! flock -n .iniciar.lock true 2>/dev/null; then exit 0; fi

n=$(( $(cat "$FALLOS" 2>/dev/null || echo 0) + 1 ))
echo "$n" > "$FALLOS"
anotar "sin $falta (minuto $n)"
[[ "$n" -lt 2 ]] && exit 0

ahora="$(date +%s)"
antes="$(cat "$ULTIMO" 2>/dev/null || echo 0)"
if (( ahora - antes < 600 )); then
  # Ya se reinició hace menos de diez minutos y no volvió: no se insiste en bucle; se avisa una vez.
  if [[ "$n" -eq 2 || $(( n % 15 )) -eq 0 ]]; then
    avisar "Qillqa sigue sin responder" "Falta: $falta. Se reinició solo hace poco y no volvió. Qué hacer: reinicie la laptop (Qillqa arranca solo al encender). Si al volver sigue igual, pida ayuda con logs/vigilante.log."
  fi
  exit 0
fi

echo "$ahora" > "$ULTIMO"
if [[ "$falta" == "edición simultánea" ]]; then
  # La API y la web sirven sin ella (las partes se escriben por turnos): se relanza solo ese servidor, como lo lanza
  # iniciar.sh. Reiniciar todo por él cortaba Qillqa entero cada diez minutos mientras no subiera.
  anotar "relanzo solo la edición simultánea (sin ella durante $n minutos)"
  lanzar env QILLQA_API="http://127.0.0.1:8000" COLAB_PUERTO=8001 \
    node "${QILLQASQA_DIR:-$RAIZ/../qillqasqa}/web/colab/servidor.ts" > logs/colab.log 2>&1
  for _ in $(seq 1 6); do
    sleep 5
    [[ -z "$(sano)" ]] && { anotar "la edición simultánea volvió"; echo 0 > "$FALLOS"; exit 0; }
  done
  anotar "la edición simultánea no volvió (logs/colab.log)"
  avisar "Qillqa sin edición simultánea" "Qillqa responde, pero la edición simultánea no sube: las partes se escriben por turnos. Qué hacer: nada urgente; si sigue al terminar el día, reinicie la laptop (logs/colab.log)."
  exit 0
fi
anotar "reinicio automático (sin $falta durante $n minutos)"
avisar "Qillqa se está reiniciando" "Sin $falta durante $n minutos; se reinicia solo. No hace falta hacer nada: avisa al volver."
pid="$(pgrep -f "$PATRON_API" | head -1 || true)"
if [[ -n "$pid" ]]; then
  kill "$pid" 2>/dev/null || true
  for _ in $(seq 1 15); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
  kill -0 "$pid" 2>/dev/null && { kill -9 "$pid" 2>/dev/null || true; anotar "API $pid forzada (no terminaba)"; }
fi
lanzar ./iniciar.sh > logs/vigilante-iniciar.log 2>&1
for _ in $(seq 1 60); do
  sleep 5
  [[ -z "$(sano)" ]] && { anotar "volvió tras el reinicio"; echo 0 > "$FALLOS"; avisar "Qillqa volvió" "Se reinició solo y ya responde."; exit 0; }
done
anotar "no volvió en cinco minutos tras el reinicio"
avisar "Qillqa no volvió" "Se reinició solo pero no responde después de cinco minutos. Qué hacer: reinicie la laptop (Qillqa arranca solo al encender). Si al volver sigue igual, pida ayuda con logs/vigilante-iniciar.log."
exit 0
