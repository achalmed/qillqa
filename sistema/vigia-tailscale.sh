#!/usr/bin/env bash
# sistema/vigia-tailscale.sh — reinicia Tailscale cuando pierde su servidor de coordinación y el enlace público se cae.
#
# Por qué (2026-12-21): en el punto de acceso del celular, tailscaled dejó de recibir su mapa de red («map response
# long-poll timed out!» cada dos minutos). `tailscale status` decía «offline», el enlace público dejó de responder y la
# app del teléfono mostraba «Sin conexión» con la barra de la URL. Solo lo arreglaba `sudo systemctl restart tailscaled`,
# y Edison no tiene por qué adivinarlo. Reiniciar un servicio del sistema pide root: por eso este vigía corre como
# servicio del SISTEMA (no de usuario), desde una copia que es de root (/usr/local/sbin/qillqa-vigia-tailscale), nunca
# desde esta carpeta, que el usuario puede escribir. Lo instala `sistema/instalar_vigia_tailscale.sh`.
#
# Una pasada por minuto (qillqa-vigia-tailscale.timer):
#   · en línea: nada que hacer;
#   · sin coordinación y CON internet tres minutos seguidos: `systemctl restart tailscaled`, como mucho una vez cada
#     diez minutos (si no vuelve, el vigilante de Qillqa avisa a una persona);
#   · sin internet: no reinicia (no serviría); lo anota para que el vigilante diga «revise la red»;
#   · apagado a propósito (`tailscale down`) o pidiendo entrar de nuevo: no toca nada; eso lo decide una persona.
# Escribe su estado en $VIGIA_DIR (de fábrica /var/lib/qillqa-vigia-tailscale, legible por todos):
#   estado      «<estado> <desde (epoch)>», estado ∈ en-linea, sin-control, sin-internet, apagado:<BackendState>
#   reinicios   una línea por reinicio hecho (epoch); el vigilante cuenta los de la última hora
# Uso: qillqa-vigia-tailscale            una pasada (lo que hace el temporizador)
#      qillqa-vigia-tailscale --estado   qué ve ahora, sin tocar nada
# Salida: 0 siempre que la pasada termine; lo que hace va al diario (journalctl -u qillqa-vigia-tailscale).
set -uo pipefail

DIR="${VIGIA_DIR:-/var/lib/qillqa-vigia-tailscale}"
MINUTOS="${VIGIA_MINUTOS:-3}"         # minutos seguidos sin coordinación antes de reiniciar
PAUSA="${VIGIA_PAUSA:-600}"           # segundos entre un reinicio y el siguiente
CONTROL="https://controlplane.tailscale.com/key?v=1"
mkdir -p "$DIR"

# en-linea · sin-control · sin-respuesta (el demonio no contesta) · el BackendState si no es Running (Stopped, NeedsLogin…)
ver() {
  tailscale status --self --json 2>/dev/null | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    print("sin-respuesta"); sys.exit()
s = d.get("BackendState") or "?"
print(s if s != "Running" else ("en-linea" if (d.get("Self") or {}).get("Online") else "sin-control"))'
}

con_internet() { curl -sf -m 10 -o /dev/null "$CONTROL"; }

escribir() {  # $1 estado; conserva el «desde» si el estado no cambió
  local antes desde
  antes="$(cat "$DIR/estado" 2>/dev/null || true)"
  desde="$(date +%s)"
  [[ "${antes%% *}" == "$1" ]] && desde="${antes##* }"
  printf '%s %s\n' "$1" "$desde" > "$DIR/estado.tmp" && mv "$DIR/estado.tmp" "$DIR/estado"
}

visto="$(ver)"
if [[ "${1:-}" == "--estado" ]]; then
  echo "ve: $visto · anotado: $(cat "$DIR/estado" 2>/dev/null || echo nada) · minutos sin coordinación: $(cat "$DIR/fallos" 2>/dev/null || echo 0)"
  exit 0
fi

case "$visto" in
  en-linea)
    echo 0 > "$DIR/fallos"; escribir en-linea; exit 0 ;;
  sin-control|sin-respuesta) ;;
  *)
    echo 0 > "$DIR/fallos"; escribir "apagado:$visto"; exit 0 ;;
esac

if ! con_internet; then
  echo 0 > "$DIR/fallos"; escribir sin-internet
  echo "sin internet: no se reinicia Tailscale"
  exit 0
fi

n=$(( $(cat "$DIR/fallos" 2>/dev/null || echo 0) + 1 ))
echo "$n" > "$DIR/fallos"
escribir sin-control
echo "Tailscale sin coordinación con internet ($visto, minuto $n)"
(( n < MINUTOS )) && exit 0

ahora="$(date +%s)"
ultimo="$(tail -1 "$DIR/reinicios" 2>/dev/null || echo 0)"
if (( ahora - ultimo < PAUSA )); then
  echo "se reinició hace $(( (ahora - ultimo) / 60 )) min: se espera"
  exit 0
fi
echo "reinicio tailscaled ($n minutos sin coordinación)"
systemctl restart tailscaled
echo "$ahora" >> "$DIR/reinicios"
tail -200 "$DIR/reinicios" > "$DIR/reinicios.tmp" && mv "$DIR/reinicios.tmp" "$DIR/reinicios"
echo 0 > "$DIR/fallos"
exit 0
