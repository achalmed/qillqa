#!/usr/bin/env bash
# Entorno verde (fase 10.1 de docs/plataforma/propuesta-repositorios.md): esta copia NO opera producción;
# su API se maneja con scripts/verde.sh. La marca .verde (local, sin versionar) lo indica.
for _v in "$(dirname "${BASH_SOURCE[0]}")/.verde" "$(dirname "${BASH_SOURCE[0]}")/../.verde"; do
  [[ -f "$_v" ]] && { echo "Entorno verde: este script opera producción; use scripts/verde.sh." >&2; exit 1; }
done
# scripts/aviso.sh — publica o retira el aviso a todos de PRODUCCIÓN desde la terminal (2026-10-05).
#
# Sale en el centro de la pantalla de cada persona con un solo botón (componentes/AnuncioCentral.tsx).
# Uso:
#   scripts/aviso.sh "Llegó una actualización: recargue la página." --accion recargar
#   scripts/aviso.sh "Mañana no habrá sistema de 8 a 9." --accion entendido
#   scripts/aviso.sh "Hoy la reunión de equipo es a las 4." --chat     # además, en el chat («General») y su grupo
#   scripts/aviso.sh --retirar
# Sin --chat el aviso NO va al chat ni a Telegram (2026-11-10): un despliegue no escribe en los temas. Con --chat y
# --accion recargar, salen en «Qillqa · Novedades» solo las novedades del CHANGELOG que aún no se anunciaron.
# Carga el .env y la misma conexión que iniciar.sh (PostgreSQL de Docker en 127.0.0.1).
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# El .env del despliegue, donde esté (la raíz del repo o la carpeta de operaciones): el mismo que carga iniciar.sh.
# shellcheck disable=SC1091
source "$DIR/entorno.sh"; qillqa_cargar_env || exit 1
export DATABASE_URL="postgresql+asyncpg://${POSTGRES_USER:-qillqa}:${POSTGRES_PASSWORD}@127.0.0.1:5432/${POSTGRES_DB:-qillqa}"
cd "$DIR/backend"
exec .venv/bin/python -m app.anuncio "$@"
