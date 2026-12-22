#!/usr/bin/env bash
# sistema/instalar_vigia_tailscale.sh — UNA SOLA VEZ, con sudo: deja que Tailscale se arregle solo cuando el enlace
# público pierde su coordinación (sistema/vigia-tailscale.sh). Simula por defecto (N 5.10).
#
#   sudo sistema/instalar_vigia_tailscale.sh            dice qué haría, sin tocar nada
#   sudo sistema/instalar_vigia_tailscale.sh --aplicar  lo instala y lo enciende
#   sudo sistema/instalar_vigia_tailscale.sh --quitar   lo apaga y lo borra
#
# Copia el vigía a /usr/local/sbin (de root: un servicio de root nunca corre un archivo que el usuario puede cambiar) y
# sus dos unidades a /etc/systemd/system. Volver a correrlo con --aplicar actualiza la copia.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN=/usr/local/sbin/qillqa-vigia-tailscale
UNIDADES=/etc/systemd/system
modo="${1:-simular}"

if [[ "$modo" != "simular" && $EUID -ne 0 ]]; then
  echo "Hace falta sudo: sudo $0 $modo" >&2; exit 1
fi
bash -n "$DIR/vigia-tailscale.sh"

case "$modo" in
  simular)
    echo "Simulación (nada cambia). Con --aplicar:"
    echo "  · copiaría $DIR/vigia-tailscale.sh → $BIN (root, 755)"
    echo "  · copiaría las unidades qillqa-vigia-tailscale.{service,timer} → $UNIDADES"
    echo "  · encendería qillqa-vigia-tailscale.timer (cada minuto)"
    echo "Lo que ve ahora:"; VIGIA_DIR="$(mktemp -d)" bash "$DIR/vigia-tailscale.sh" --estado ;;
  --aplicar)
    install -o root -g root -m 755 "$DIR/vigia-tailscale.sh" "$BIN"
    for u in service timer; do
      install -o root -g root -m 644 "$DIR/qillqa-vigia-tailscale.$u.ejemplo" "$UNIDADES/qillqa-vigia-tailscale.$u"
    done
    systemctl daemon-reload
    systemctl enable --now qillqa-vigia-tailscale.timer
    systemctl start qillqa-vigia-tailscale.service
    echo "Listo: el vigía corre cada minuto."
    echo "  Qué ve:     $BIN --estado"
    echo "  Qué hizo:   journalctl -u qillqa-vigia-tailscale -n 20" ;;
  --quitar)
    systemctl disable --now qillqa-vigia-tailscale.timer 2>/dev/null || true
    rm -f "$UNIDADES/qillqa-vigia-tailscale.service" "$UNIDADES/qillqa-vigia-tailscale.timer" "$BIN"
    systemctl daemon-reload
    echo "Quitado (su estado queda en /var/lib/qillqa-vigia-tailscale; se puede borrar)." ;;
  *) echo "Uso: sudo $0 [--aplicar|--quitar]" >&2; exit 2 ;;
esac
