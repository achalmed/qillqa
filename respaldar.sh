#!/usr/bin/env bash
# Entorno verde (fase 10.1 de docs/plataforma/propuesta-repositorios.md): esta copia NO opera producción;
# su API se maneja con scripts/verde.sh. La marca .verde (local, sin versionar) lo indica.
for _v in "$(dirname "${BASH_SOURCE[0]}")/.verde" "$(dirname "${BASH_SOURCE[0]}")/../.verde"; do
  [[ -f "$_v" ]] && { echo "Entorno verde: este script opera producción; use scripts/verde.sh." >&2; exit 1; }
done
# =====================================================================
#  respaldar.sh  --  Copia de seguridad de Qillqa.
#  Guarda: (1) la base de datos (usuarios, numeración, historial,
#  versiones), (2) la base de la Mediateca y (3) la de cada módulo con base propia (su
#  *_DATABASE_URL o, en Yachay y Raphi, el nombre que se deduce), con sus sumas SHA-256. Los PDFs y .tex viven en el
#  archivo documental del despacho (documentos/, enlazado como
#  $MDD_RUTA/documentos): respáldelo aparte.
#
#  Uso:   ./respaldar.sh            -> crea $RESPALDOS_DIR/cliente/qillqa/AAAA-MM-DD_HHMM/ (QILLQA_RESPALDOS; entorno.sh)
#         Solo en el disco externo: si no está montado, se detiene con 1 y avisa; nunca en la laptop (2026-11-21).
#         ./respaldar.sh --simular  -> dice dónde escribiría y qué bases volcaría; no escribe nada (N 5.10)
# =====================================================================
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"
# shellcheck disable=SC1091
source "$DIR/entorno.sh"; qillqa_cargar_env || exit 1
# Sin nadie delante (el temporizador; 2026-11-23): el SSD se monta al iniciar la sesión, y un respaldo perdido que el
# temporizador lanza al encender la laptop llegaba antes (el 22/11 falló a las 12:15 y el SSD estaba a las 12:19). Se
# espera hasta RESPALDO_ESPERA_DISCO segundos (1200 por omisión; 0 = no esperar) antes de rendirse.
if [ ! -t 0 ] && [ "${1:-}" != "--simular" ]; then
  espera="${RESPALDO_ESPERA_DISCO:-1200}"
  while ! qillqa_respaldo_externo 2>/dev/null && [ "$espera" -gt 0 ]; do
    [ "${avisado:-}" ] || { echo "Esperando a que se monte el disco de respaldos (hasta ${RESPALDO_ESPERA_DISCO:-1200} s)..."; avisado=1; }
    sleep 30; espera=$((espera - 30))
  done
fi
qillqa_respaldo_externo || exit 1

# Los módulos con base propia, en un solo lugar: la simulación, el volcado, los pasos y el aviso leen esta lista. Yachay va
# al final por ser la mayor: si algo la corta, las demás ya están copiadas.
MODULOS_CON_BASE="RENDICION:rendicion MINKA:minka RIMAY:rimay PUNKU:punku AWANA:awana QILLQASQA:qillqasqa RAPHI:raphi YACHAY:yachay"

bases_que_hay() {
  docker compose exec -T db psql -U "${POSTGRES_USER:-qillqa}" -d "${POSTGRES_DB:-qillqa}" -Atc "SELECT datname FROM pg_database ORDER BY 1"
}

# La base de un módulo (MINKA:minka): la de su *_DATABASE_URL. Raphi y Yachay no la llevan en el .env: su nombre se deduce
# como en backend/app/config.py (url_raphi, url_yachay), y cuentan solo si la base existe. Vacío = vive en la documental.
base_de_modulo() {
  local var="${1%%:*}_DATABASE_URL" base
  if [ -n "${!var:-}" ]; then base="${!var##*/}"; echo "${base%%\?*}"; return 0; fi
  case "${1%%:*}" in RAPHI|YACHAY) ;; *) return 0 ;; esac
  base="${POSTGRES_DB:-qillqa}_${1##*:}"
  if grep -qx "$base" <<< "$BASES"; then echo "$base"; fi
}

# Una base <documental>_algo que nadie copia se dice en voz alta (Yachay estuvo fuera desde su nacimiento hasta el
# 2026-12-25 sin que nada lo avisara). Las de prueba no cuentan.
avisar_sin_copia() {
  local base par copiadas=" $MEDIATECA_DB "
  for par in $MODULOS_CON_BASE; do copiadas+="$(base_de_modulo "$par") "; done
  while read -r base; do
    case "$base" in "${POSTGRES_DB:-qillqa}"_prueba*) continue ;; "${POSTGRES_DB:-qillqa}"_*) ;; *) continue ;; esac
    [[ "$copiadas" == *" $base "* ]] || echo "[aviso] la base $base existe y no se respalda: agréguela a MODULOS_CON_BASE" >&2
  done <<< "$BASES"
}

# La Mediateca tiene su propia base en el mismo servidor (2026-10-19): personas, lugares, versiones y usos de cada foto.
# El nombre se resuelve como backend/app/config.py::url_mediateca.
if [ -n "${MEDIATECA_DATABASE_URL:-}" ]; then
  MEDIATECA_DB="${MEDIATECA_DATABASE_URL##*/}"; MEDIATECA_DB="${MEDIATECA_DB%%\?*}"
elif [ "${POSTGRES_DB:-qillqa}" = "qillqa" ]; then
  MEDIATECA_DB="mediateca"
else
  MEDIATECA_DB="${POSTGRES_DB}_mediateca"
fi

FECHA="$(date +%Y-%m-%d_%H%M)"
DEST="$QILLQA_RESPALDOS/$FECHA"
if [ "${1:-}" = "--simular" ]; then
  echo "Simulación: escribiría en $DEST/ (QILLQA_RESPALDOS)"
  docker compose exec -T db pg_isready -U "${POSTGRES_USER:-qillqa}" -d "${POSTGRES_DB:-qillqa}" >/dev/null \
    && echo "  la base responde" || { echo "  [error] la base no responde" >&2; exit 1; }
  BASES="$(bases_que_hay)"
  echo "  base documental: ${POSTGRES_DB:-qillqa}; Mediateca: $MEDIATECA_DB"
  for par in $MODULOS_CON_BASE; do
    base="$(base_de_modulo "$par")"; [ -z "$base" ] || echo "  base de ${par##*:}: $base"
  done
  avisar_sin_copia
  [ -d "$QILLQA_RESPALDOS" ] && [ -w "$QILLQA_RESPALDOS" ] && echo "  la carpeta existe y se puede escribir" \
    || { echo "  [error] $QILLQA_RESPALDOS no existe o no se puede escribir" >&2; exit 1; }
  echo "Nada se escribió."; exit 0
fi
BASES="$(bases_que_hay)"   # si la base no responde, se detiene aquí, antes de crear la carpeta
mkdir -p "$DEST"

echo "Respaldando la base de datos..."
docker compose exec -T db pg_dump -U "${POSTGRES_USER:-qillqa}" "${POSTGRES_DB:-qillqa}" \
  > "$DEST/base_de_datos.sql"

echo "Copia creada en: $DEST/base_de_datos.sql"

# Sus archivos van en el espejo de la carpeta de imágenes; sin esta base se pierde su organización.
if grep -qx "$MEDIATECA_DB" <<< "$BASES"; then
  echo "Respaldando la base de la Mediateca ($MEDIATECA_DB)..."
  docker compose exec -T db pg_dump -U "${POSTGRES_USER:-qillqa}" "$MEDIATECA_DB" \
    > "$DEST/base_de_datos_mediateca.sql"
  echo "Copia creada en: $DEST/base_de_datos_mediateca.sql"
else
  echo "Sin base de la Mediateca ($MEDIATECA_DB): nada que respaldar de ella."
fi

# Cada módulo con base propia, en su archivo. Sin base propia vive en la documental, que ya se respaldó arriba.
for par in $MODULOS_CON_BASE; do
  base="$(base_de_modulo "$par")"
  [ -n "$base" ] || continue
  echo "Respaldando la base de ${par##*:} ($base)..."
  docker compose exec -T db pg_dump -U "${POSTGRES_USER:-qillqa}" "$base" > "$DEST/base_de_datos_${par##*:}.sql"
done
avisar_sin_copia
( cd "$DEST" && sha256sum ./*.sql > SHA256SUMS )
echo "Sumas de comprobación: $DEST/SHA256SUMS"
echo ""
echo "IMPORTANTE: los documentos (PDF y .tex) están en"
echo "  ${MDD_RUTA:-<MDD_RUTA>}/documentos/  (archivo documental del despacho)"
echo "Respáldelos también (por ejemplo, copiándolos a un disco externo)."
echo ""
echo "Para RESTAURAR la base de datos:"
echo "  docker compose exec -T db psql -U ${POSTGRES_USER:-qillqa} ${POSTGRES_DB:-qillqa} < $DEST/base_de_datos.sql"
if [ -f "$DEST/base_de_datos_mediateca.sql" ]; then
  echo "y la de la Mediateca (si no existe, créela antes con createdb):"
  echo "  docker compose exec -T db createdb -U ${POSTGRES_USER:-qillqa} $MEDIATECA_DB"
  echo "  docker compose exec -T db psql -U ${POSTGRES_USER:-qillqa} $MEDIATECA_DB < $DEST/base_de_datos_mediateca.sql"
fi
for par in $MODULOS_CON_BASE; do
  [ -f "$DEST/base_de_datos_${par##*:}.sql" ] || continue
  base="$(base_de_modulo "$par")"
  echo "y la de ${par##*:}: createdb $base y psql $base < $DEST/base_de_datos_${par##*:}.sql (como la de la Mediateca)"
done
