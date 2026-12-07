#!/usr/bin/env bash
# entorno.sh — qillqa: dónde vive el despliegue (la carpeta de operaciones del despacho) y su .env; lo cargan
# iniciar.sh, respaldar.sh y enlace.sh. Contrato ADR-15 (ola 9, 2026-10-10): QILLQA_OPERACIONES → por defecto
# $DESPACHO_DIR/operaciones/qillqa (QILLQA_OPERACIONES de core/env.sh); allí vive el .env (R7). Los respaldos, nunca en la
# laptop (decisión del autor, 2026-11-21): en $RESPALDOS_DIR/cliente/qillqa (el disco externo de core/env.sh) o ninguno;
# `qillqa_respaldo_externo` lo comprueba. `docker compose` suelto no ve el .env: antes, `source entorno.sh && qillqa_cargar_env`.
# Nunca enlaces simbólicos entre repos. Un despliegue fuera del espacio de trabajo (sin core/env.sh) pone su .env en la raíz del repo.
#
# Uso:  source entorno.sh && qillqa_cargar_env      (define y exporta QILLQA_RAIZ, QILLQA_OPERACIONES, QILLQA_ENV,
#                                                 QILLQA_RESPALDOS y las variables del .env)
#       ./entorno.sh --comprobar                   (rutas resueltas y si existen; no imprime valores del .env)
qillqa_entorno() {
  QILLQA_RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  # Dentro del espacio de trabajo manda core/env.sh (QILLQA_OPERACIONES, R7 de la auditoría del 2026-10-25): así el
  # servicio, el temporizador y una terminal resuelven la misma carpeta aunque alguien deje un .env en la raíz.
  if [[ -z "${QILLQA_OPERACIONES:-}" || -z "${RESPALDOS_DIR:-}" ]]; then
    local up="$QILLQA_RAIZ"
    while [[ "$up" != / && ! -f "$up/core/env.sh" ]]; do up="$(dirname "$up")"; done
    # shellcheck disable=SC1091
    [[ -f "$up/core/env.sh" ]] && source "$up/core/env.sh"
  fi
  if [[ -z "${QILLQA_OPERACIONES:-}" ]]; then
    if [[ -f "$QILLQA_RAIZ/.env" && ! -L "$QILLQA_RAIZ/.env" ]]; then
      QILLQA_OPERACIONES="$QILLQA_RAIZ"                       # despliegue local sin despacho
    elif [[ -n "${DESPACHO_DIR:-}" ]]; then
      # La carpeta del despacho conserva su nombre viejo hasta que el despacho la renombre (es suya).
      QILLQA_OPERACIONES="$DESPACHO_DIR/operaciones/qillqa"
      [[ -d "$QILLQA_OPERACIONES" || ! -d "$DESPACHO_DIR/operaciones/sgdp" ]] || QILLQA_OPERACIONES="$DESPACHO_DIR/operaciones/sgdp"
    fi
  fi
  QILLQA_ENV="${QILLQA_OPERACIONES:+$QILLQA_OPERACIONES/.env}"
  # QILLQA_RESPALDOS explícito manda; si no, el disco externo. Sin RESPALDOS_DIR queda vacío y no se respalda.
  QILLQA_RESPALDOS="${QILLQA_RESPALDOS:-${RESPALDOS_DIR:+$RESPALDOS_DIR/cliente/qillqa}}"
  export QILLQA_RAIZ QILLQA_OPERACIONES QILLQA_ENV QILLQA_RESPALDOS
  return 0
}

# 0 si la carpeta de respaldos (por omisión QILLQA_RESPALDOS) está en un disco que no es el de la laptop y está montado;
# 1 con el motivo. Sin el disco externo no se respalda en otro lugar: se detiene y avisa (2026-11-21).
qillqa_respaldo_externo() {
  local destino="${1:-${QILLQA_RESPALDOS:-}}" base
  if [[ -z "$destino" ]]; then
    echo "[error] Sin carpeta de respaldos: defina RESPALDOS_DIR (core/env.sh) o QILLQA_RESPALDOS." >&2; return 1
  fi
  if [[ -n "${ARCHDISK_DIR:-}" && "$destino" == "$ARCHDISK_DIR"/* ]] && ! mountpoint -q "$ARCHDISK_DIR"; then
    echo "[error] El disco de respaldos no está montado ($ARCHDISK_DIR): no se respalda, y nunca en la laptop." >&2; return 1
  fi
  base="$destino"; while [[ ! -e "$base" ]]; do base="$(dirname "$base")"; done
  if [[ "$(stat -c %d "$base")" == "$(stat -c %d /)" || "$(stat -c %d "$base")" == "$(stat -c %d "$HOME")" \
        || "$(stat -f -c %T "$base")" == tmpfs ]]; then
    echo "[error] $destino no está en el disco externo: los respaldos nunca van a la laptop." >&2; return 1
  fi
  return 0
}

qillqa_cargar_env() {   # exporta el .env del despliegue; 1 con mensaje si no existe
  qillqa_entorno
  if [[ -z "${QILLQA_ENV:-}" || ! -f "$QILLQA_ENV" ]]; then
    echo "[error] No encuentro el .env del despliegue (${QILLQA_ENV:-sin DESPACHO_DIR}): defina QILLQA_OPERACIONES o DESPACHO_DIR (core/env.sh)." >&2
    echo "        Despliegue local sin despacho: cp .env.example .env en la raíz del repo." >&2
    return 1
  fi
  set -a
  # shellcheck disable=SC1090
  source "$QILLQA_ENV"
  set +a
  return 0
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  case "${1:-}" in
    --comprobar)
      qillqa_entorno; fallos=0
      for v in QILLQA_RAIZ QILLQA_OPERACIONES QILLQA_ENV QILLQA_RESPALDOS; do
        ruta="${!v}"; estado="no existe"; [[ -n "$ruta" && -e "$ruta" ]] && estado="existe"; [[ -n "$ruta" && -L "$ruta" ]] && estado="$estado (enlace)"
        [[ "$estado" == "existe" ]] || fallos=$((fallos+1))
        printf '%-18s %s · %s\n' "$v" "${ruta/#$HOME/~}" "$estado"
      done
      exit $(( fallos ? 1 : 0 )) ;;
    *) echo "uso: source entorno.sh && qillqa_cargar_env | ./entorno.sh --comprobar" >&2; exit 2 ;;
  esac
fi
