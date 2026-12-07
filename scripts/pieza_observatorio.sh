#!/usr/bin/env bash
# Entorno verde (fase 10.1 de docs/plataforma/propuesta-repositorios.md): esta copia NO opera producción;
# su API se maneja con scripts/verde.sh. La marca .verde (local, sin versionar) lo indica.
for _v in "$(dirname "${BASH_SOURCE[0]}")/.verde" "$(dirname "${BASH_SOURCE[0]}")/../.verde"; do
  [[ -f "$_v" ]] && { echo "Entorno verde: este script opera producción; use scripts/verde.sh." >&2; exit 1; }
done
# scripts/pieza_observatorio.sh — publica una pieza del Observatorio (el GIF y sus gráficos, por separado) en el tema
# «Observatorio» del chat y en su grupo de Telegram (2026-11-23; datafw decisiones §8.21). Simula por omisión.
#
#   scripts/pieza_observatorio.sh <carpeta>                                        # simula: qué saldría; no publica
#   scripts/pieza_observatorio.sh <carpeta> --aplicar --con-archivos --reemplazar  # publica con archivos y retira lo anterior
#
# La pieza la arma Qhawana (python -m qhawana.piezas armar <carpeta>); Datafw Studio llama a este script desde
# Publicar › Piezas del Observatorio. Carga el .env y la misma conexión que iniciar.sh; Qillqa debe estar en marcha.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[[ $# -ge 1 ]] || { echo "Uso: $0 <carpeta de la pieza> [--aplicar] [--con-archivos] [--reemplazar]" >&2; exit 2; }
CARPETA="$(cd "$1" && pwd)"; shift
# shellcheck disable=SC1091
source "$DIR/entorno.sh"; qillqa_cargar_env || exit 1
export DATABASE_URL="postgresql+asyncpg://${POSTGRES_USER:-qillqa}:${POSTGRES_PASSWORD}@127.0.0.1:5432/${POSTGRES_DB:-qillqa}"
cd "$DIR/backend"
exec .venv/bin/python ../scripts/pieza_observatorio.py "$CARPETA" "$@"
