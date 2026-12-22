#!/usr/bin/env bash
# scripts/vigilante_enlace.sh — mira el enlace público (Tailscale) y dice, con «Qué hacer», cuándo hace falta una persona.
#
# Por qué (2026-12-21): el enlace se cayó dos veces en una tarde (el punto de acceso del celular dejaba a Tailscale sin
# su servidor de coordinación) y solo se supo porque la app del teléfono decía «Sin conexión». Edison: «no voy a adivinar;
# Qillqa me debe indicar qué hacer». Lo arregla solo el vigía de Tailscale (sistema/vigia-tailscale.sh, de root), si
# está instalado; este guion avisa cuando eso no basta, cuando falta el vigía o cuando el arreglo es de una persona.
#
# No toca nada: cada pasada (la corre scripts/vigilante.sh cada minuto) imprime una línea «título<TAB>texto» por aviso
# que toca dar, y vigilante.sh la manda (notificación en la laptop y push a los administradores). Un aviso por caída;
# si sigue, se repite cada hora; al volver, «El enlace volvió».
# Uso: scripts/vigilante_enlace.sh            una pasada (la llama vigilante.sh)
#      scripts/vigilante_enlace.sh --estado   qué ve ahora, sin anotar nada
set -uo pipefail

EST="${VIGILANTE_ESTADO_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/qillqa-vigilante}"
VIGIA="${VIGIA_DIR:-/var/lib/qillqa-vigia-tailscale}"
CONTROL="https://controlplane.tailscale.com/key?v=1"
REPETIR=3600
mkdir -p "$EST"
FALLOS="$EST/enlace-fallos"      # minutos seguidos con el enlace caído
AVISADO="$EST/enlace-avisado"    # «<clase> <epoch>» del último aviso de esta caída
SEGUIDOS="$EST/enlace-seguidos"  # epoch del último aviso de «se cae una y otra vez»

command -v tailscale >/dev/null 2>&1 || exit 0   # sin Tailscale no hay enlace público que vigilar

ver() {  # en-linea · sin-control · sin-respuesta · el BackendState si no es Running
  tailscale status --self --json 2>/dev/null | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    print("sin-respuesta"); sys.exit()
s = d.get("BackendState") or "?"
print(s if s != "Running" else ("en-linea" if (d.get("Self") or {}).get("Online") else "sin-control"))'
}

aviso() { printf '%s\t%s\n' "$1" "$2"; }
hay_vigia() { [[ -f "$VIGIA/estado" ]]; }
reinicios_hora() {  # reinicios del vigía en la última hora
  local desde=$(( $(date +%s) - 3600 ))
  awk -v d="$desde" '$1 >= d' "$VIGIA/reinicios" 2>/dev/null | wc -l
}

visto="$(ver)"
if [[ "${1:-}" == "--estado" ]]; then
  echo "enlace: $visto · minutos caído: $(cat "$FALLOS" 2>/dev/null || echo 0) · vigía: $(hay_vigia && cat "$VIGIA/estado" || echo 'sin instalar') · reinicios en la hora: $(reinicios_hora)"
  exit 0
fi

ahora="$(date +%s)"
if [[ "$visto" == "en-linea" ]]; then
  echo 0 > "$FALLOS"
  if [[ -f "$AVISADO" ]]; then
    rm -f "$AVISADO"
    aviso "El enlace de Qillqa volvió" "El equipo y la app del teléfono ya entran de nuevo. No hace falta hacer nada."
  fi
  r="$(reinicios_hora)"
  if (( r >= 3 )) && (( ahora - $(cat "$SEGUIDOS" 2>/dev/null || echo 0) >= REPETIR )); then
    echo "$ahora" > "$SEGUIDOS"
    aviso "El enlace se cae una y otra vez" "Tailscale se reinició solo $r veces en la última hora: la red de la laptop le corta la conexión. Qué hacer: conecte la laptop a otra red (el wifi de la casa o del despacho) en vez del punto de acceso del celular."
  fi
  exit 0
fi

n=$(( $(cat "$FALLOS" 2>/dev/null || echo 0) + 1 ))
echo "$n" > "$FALLOS"

# Qué pasa, desde cuándo se avisa y qué hacer. La internet se mira solo si Tailscale está en marcha pero sin coordinación.
case "$visto" in
  sin-control|sin-respuesta)
    if ! curl -sf -m 10 -o /dev/null "$CONTROL"; then
      clase=sin-internet; desde=5
      titulo="La laptop está sin internet"
      texto="Qillqa sigue funcionando en la laptop, pero nadie entra desde fuera ni desde la app. Qué hacer: revise el punto de acceso del celular o el wifi (señal y saldo). El enlace vuelve solo cuando vuelva la internet."
    elif hay_vigia; then
      clase=sin-control-vigia; desde=12
      titulo="El enlace de Qillqa no vuelve solo"
      texto="Tailscale se reinició solo y sigue sin conectar. Qué hacer: en una terminal, sudo systemctl restart tailscaled. Si a los cinco minutos sigue igual, reinicie la laptop."
    else
      clase=sin-control; desde=3
      titulo="El enlace de Qillqa se cayó"
      texto="Nadie entra desde fuera ni desde la app. Qué hacer: en una terminal, sudo systemctl restart tailscaled. Para que la próxima vez se arregle solo, en la carpeta de Qillqa: sudo sistema/instalar_vigia_tailscale.sh --aplicar"
    fi ;;
  *)  # Stopped (alguien lo apagó), NeedsLogin, NeedsMachineAuth…: el arreglo es entrar de nuevo
    clase="apagado-$visto"; desde=5
    titulo="El enlace de Qillqa está apagado"
    texto="Tailscale está en «$visto» y nadie entra desde fuera ni desde la app. Qué hacer: en la carpeta de Qillqa, corra ./instalar_enlace_fijo.sh (pide la contraseña de la laptop y, si hace falta, abre el navegador para entrar)." ;;
esac

(( n < desde )) && exit 0
previo="$(cat "$AVISADO" 2>/dev/null || true)"
if [[ "${previo%% *}" == "$clase" ]] && (( ahora - ${previo##* } < REPETIR )); then exit 0; fi
echo "$clase $ahora" > "$AVISADO"
aviso "$titulo" "$texto"
exit 0
