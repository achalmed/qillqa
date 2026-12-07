#!/usr/bin/env bash
# scripts/telegram.sh — el bot de Telegram del despacho (el puente es del chat, Rimay; 2026-11-09).
#
#   scripts/telegram.sh comprobar     # ¿está conectado? Sin mostrar el token
#
# Carga el .env del despliegue (entorno.sh: la carpeta de operaciones) y corre `python -m rimay.telegram comprobar`, que
# solo LEE del Bot API: si el token vale, si el bot lee todo el grupo (privacidad), si hay un webhook puesto, el grupo de
# TELEGRAM_CHAT y el papel del bot en él (o, sin TELEGRAM_CHAT, los grupos que le escribieron, para copiar su id) y los
# remitentes autorizados. Luego dice qué contó la API al arrancar (logs/api.log). Ni el token ni otro valor del .env se
# imprimen. Salida como la del doctor: 0 conectado · 1 conectado con avisos · 2 fallo · 3 apagado (sin token).
# El token lo pega una persona en el .env (es una credencial): docs/manual-de-uso.md §Bot de Telegram.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck disable=SC1091
source "$RAIZ/entorno.sh"

if [[ "${1:-}" != "comprobar" ]]; then
  echo "Uso: $0 comprobar" >&2
  exit 2
fi
# Para ensayar con otro .env: QILLQA_OPERACIONES=<carpeta con su .env>; con otro Python (una copia de trabajo sin
# backend/.venv): QILLQA_PYTHON=<ruta>.
qillqa_entorno
# Un .env que bash no puede leer rompe también iniciar.sh, y el error de bash REPITE la línea (con el token): se dice
# solo el número de línea, nunca su contenido (2026-11-09, un token pegado entre «< >»).
if [[ -f "${QILLQA_ENV:-}" ]] && ! bash -n "$QILLQA_ENV" 2>/dev/null; then
  linea="$(bash -n "$QILLQA_ENV" 2>&1 | grep -oE 'line [0-9]+' | head -n 1 | grep -oE '[0-9]+' || true)"
  echo "✗ El .env no se puede leer (línea ${linea:-?}): un valor con espacios o con < > ( ) & ; va entre comillas simples," >&2
  echo "  o sobra algo (p. ej. los «< >» de un ejemplo). Corregirlo antes de reiniciar: iniciar.sh tampoco arrancaría." >&2
  exit 2
fi
qillqa_cargar_env 2>/dev/null || { echo "✗ No se pudo cargar el .env (entorno.sh)." >&2; exit 2; }

PY="${QILLQA_PYTHON:-$RAIZ/backend/.venv/bin/python}"
[[ -x "$PY" ]] || { echo "❌ No encuentro $PY (docs/desarrollo.md)" >&2; exit 2; }

set +e
"$PY" -m rimay.telegram comprobar
codigo=$?
set -e

# Lo que dijo la API al arrancar: si lanzó el puente o por qué no (las líneas ya vienen sin el token).
REGISTRO="$RAIZ/logs/api.log"
if [[ $codigo -ne 3 && -f "$REGISTRO" ]]; then
  # Solo las líneas de ESTADO (activo, sin grupo, error de Telegram, de vuelta); un corte de red suelto no es el estado.
  ultima="$(grep -E "Puente de Telegram (activo|: hay TELEGRAM_TOKEN|: getUpdates respondió|: de vuelta)" "$REGISTRO" | tail -n 1 \
            | sed -E 's#bot[0-9]+:[A-Za-z0-9_-]+#bot<token>#g' || true)"
  if [[ -n "$ultima" ]]; then
    # «INFO:     qillqa.telegram: Puente…» → «Puente…»: sin el nivel ni el nombre del registrador.
    echo "La API, en su registro: $(sed -E 's/^[A-Z]+:[[:space:]]+[[:alnum:]_.]+:[[:space:]]+//' <<< "$ultima")"
  else
    echo "La API aún no lanzó el puente: lee el .env al arrancar (reiniciarla fuera de horario: README.md §Uso)."
  fi
  # Otros grupos donde está el bot (el puente los ignora y anota uno por uno): para pasar de un grupo de prueba al real,
  # se copia su id a TELEGRAM_CHAT y se reinicia la API.
  otros="$(grep -oE "mensaje del grupo «[^»]*» \(-?[0-9]+\), que no es TELEGRAM_CHAT" "$REGISTRO" \
           | sed -E 's/mensaje del grupo «([^»]*)» \((-?[0-9]+)\).*/  \2  \1/' | sort -u || true)"
  if [[ -n "$otros" ]]; then
    echo "Otros grupos donde está el bot (para cambiar de grupo, su id va en TELEGRAM_CHAT):"
    echo "$otros"
  fi
fi
exit $codigo
