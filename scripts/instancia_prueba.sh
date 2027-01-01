#!/usr/bin/env bash
# Entorno verde (fase 10.1 de docs/plataforma/propuesta-repositorios.md): esta copia NO opera producción;
# su API se maneja con scripts/verde.sh. La marca .verde (local, sin versionar) lo indica.
for _v in "$(dirname "${BASH_SOURCE[0]}")/.verde" "$(dirname "${BASH_SOURCE[0]}")/../.verde"; do
  [[ -f "$_v" ]] && { echo "Entorno verde: este script opera producción; use scripts/verde.sh." >&2; exit 1; }
done
# scripts/instancia_prueba.sh — instancia AISLADA de Qillqa para verificar un cambio sin tocar producción.
#
# API en 127.0.0.1:8010 (y su servidor de edición simultánea en 8011) con el código y el marco de ESTA carpeta, contra la base `qillqa_prueba`
# (la misma PostgreSQL de Docker, otra base) y con documentos en una carpeta propia. Producción
# (puerto 8000, base del .env) no se toca. La cuenta de prueba es «prueba»; su clave y el secreto de
# sesión se generan la primera vez y viven FUERA del repo, en $ESTADO (permiso 700), nunca aquí.
#
# Uso:
#   scripts/instancia_prueba.sh             levanta la API de prueba (crea la base la primera vez)
#   scripts/instancia_prueba.sh --limpia    borra y recrea la base de prueba (y su clave)
#   scripts/instancia_prueba.sh --detener   detiene la API de prueba y su servidor de colaboración
# El estudio de Prensa de prueba (identidad-visual, 127.0.0.1:8098) usa un perfil PROPIO en
# $ESTADO/estudio: su banco y sus salidas son de prueba; del perfil real (IDENTIDAD_PERFIL del
# .env, si existe) solo se LEEN tipografías, logos y marcos.
# La web de prueba, sin compilar (compilar en esta carpeta PUBLICA la web de producción):
#   cd frontend && VITE_API_PROXY=http://127.0.0.1:8010 VITE_COLAB_PROXY=ws://127.0.0.1:8011 \
#     npm run dev -- --port 5198 --strictPort
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
ESTADO="${XDG_STATE_HOME:-$HOME/.local/state}/qillqa-prueba"
PUERTO=8010
PUERTO_COLAB=8011
PUERTO_ESTUDIO=8098

# El panel y la terminal comparten el candado. Los servidores hijos no lo heredan.
if [[ "${QILLQA_PRUEBA_CANDADO:-}" != "$ESTADO" ]]; then
  mkdir -p -m 700 "$ESTADO"
  exec flock --close --timeout 150 "$ESTADO/arranque.lock" env QILLQA_PRUEBA_CANDADO="$ESTADO" "$0" "$@"
fi

salud() {
  curl -fsS --max-time 2 "http://127.0.0.1:$1/api/health" 2>/dev/null |
    python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(d.get("api")!="ok" or d.get("base_de_datos")!="ok")' 2>/dev/null
}
colab_activo() { ss -Hltn "sport = :$PUERTO_COLAB" | grep -q .; }

web_prueba() {
  if ! curl -fsS --max-time 2 http://127.0.0.1:5198/@vite/client >/dev/null 2>&1; then
    (cd "$RAIZ/frontend" && VITE_API_PROXY=http://127.0.0.1:8010 VITE_COLAB_PROXY=ws://127.0.0.1:8011 \
      setsid nohup npm run dev -- --host 127.0.0.1 --port 5198 --strictPort > "$ESTADO/web.log" 2>&1 < /dev/null &)
  fi
  for intento in {1..45}; do
    if salud 5198; then return 0; fi
    sleep 1
  done
  echo "La web de prueba no respondió." >&2
  return 1
}

if [[ "${1:-}" == "--asegurar" ]] && salud "$PUERTO" && colab_activo; then
  web_prueba
  exit 0
fi

detener() {
  # [u]vicorn: el patrón no se encuentra a sí mismo; --port 8010: nunca la API de producción.
  local pids
  pids="$(pgrep -f "[u]vicorn app.main:app .*--port $PUERTO" || true)"
  # El de colaboración se reconoce por su puerto (8011: nunca el de producción).
  pids="$pids $(ss -ltnp 2>/dev/null | grep ":$PUERTO_COLAB " | grep -oP 'pid=\K[0-9]+' || true)"
  # El estudio de prueba, por su puerto (8098: nunca el de producción).
  pids="$pids $(ss -ltnp 2>/dev/null | grep ":$PUERTO_ESTUDIO " | grep -oP 'pid=\K[0-9]+' || true)"
  if [[ -n "${pids// /}" ]]; then kill $pids; sleep 1; fi
}

if [[ "${1:-}" == "--detener" ]]; then
  detener
  echo "API de prueba, edición simultánea y estudio detenidos."
  exit 0
fi

# El .env de producción, donde esté (ADR-15: la carpeta de operaciones), solo para leer la conexión y las rutas.
# shellcheck disable=SC1091
source "$RAIZ/entorno.sh"; qillqa_cargar_env || exit 1
psql_admin() { (cd "$RAIZ" && docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -q "$@"); }

mkdir -p "$ESTADO"
chmod 700 "$ESTADO"
if [[ "${1:-}" == "--limpia" ]]; then
  detener
  psql_admin -c "DROP DATABASE IF EXISTS qillqa_prueba" -c "CREATE DATABASE qillqa_prueba"
  rm -rf "$ESTADO/docs"
fi
if [[ ! -s "$ESTADO/clave_admin" || "${1:-}" == "--limpia" ]]; then
  if [[ "${1:-}" != "--limpia" ]]; then
    if [[ -n "$(psql_admin -tAc "SELECT 1 FROM pg_database WHERE datname='qillqa_prueba'")" ]]; then
      echo "Falta la clave de una base de prueba existente." >&2; exit 1
    fi
    psql_admin -c "CREATE DATABASE qillqa_prueba"
  fi
  (umask 077
   head -c 24 /dev/urandom | base64 | tr -d '/+=' > "$ESTADO/clave_admin"
   head -c 48 /dev/urandom | base64 | tr -d '\n' > "$ESTADO/jwt")
  echo "Base qillqa_prueba creada de cero."
fi
mkdir -p "$ESTADO/docs" "$ESTADO/representacion"   # los expedientes de la Semana de prueba (raíz de los ISR)

if [[ "${1:-}" != "--asegurar" ]]; then detener; fi
# Qué Qillqa es este: la web lo pregunta en /api/health y pinta su banda (2026-11-28, servicios/acerca.py).
export QILLQA_ENTORNO=prueba
export DATABASE_URL="postgresql+asyncpg://$POSTGRES_USER:$POSTGRES_PASSWORD@127.0.0.1:5432/qillqa_prueba"
# Las bases de los MÓDULOS, también de prueba (2026-10-22). Tras el corte, el .env de producción trae una variable
# por módulo (QILLQASQA_DATABASE_URL, MINKA_…, RIMAY_…, PUNKU_…, RENDICION_…, AWANA_…) que, cargada arriba, apuntaba
# la prueba a las bases REALES: un oficio numerado en la prueba tomó números de producción y avisó en su chat. Cada
# una pasa a qillqa_prueba_<módulo> (se crea si falta; --limpia la recrea) y, si alguna sigue fuera de «qillqa_prueba»,
# la prueba no arranca.
# Raphi (R6, 2026-10-27): Qillqa deriva su base de la documental (qillqa_prueba → qillqa_prueba_raphi); se declara aquí
# también para que el bucle la vigile como a las demás, aunque algún día el .env de producción la fije.
export RAPHI_DATABASE_URL="${RAPHI_DATABASE_URL:-postgresql+asyncpg://-/raphi}"
# Inteligencia Legislativa (Yachay Y1, 2026-10-27): igual que Raphi, qillqa_prueba_yachay.
export YACHAY_DATABASE_URL="${YACHAY_DATABASE_URL:-postgresql+asyncpg://-/yachay}"
for var in $(compgen -v | grep -E '^[A-Z_]+_DATABASE_URL$'); do
  modulo="$(printf %s "${var%_DATABASE_URL}" | tr '[:upper:]' '[:lower:]')"
  base="qillqa_prueba_$modulo"
  if [[ "${1:-}" == "--limpia" ]]; then
    psql_admin -c "DROP DATABASE IF EXISTS $base"
  fi
  if [[ -z "$(psql_admin -tAc "SELECT 1 FROM pg_database WHERE datname='$base'")" ]]; then
    psql_admin -c "CREATE DATABASE $base"
  fi
  export "$var=postgresql+asyncpg://$POSTGRES_USER:$POSTGRES_PASSWORD@127.0.0.1:5432/$base"
done
# Nada hacia afuera (2026-10-22): con la dirección y el token de OpenProject del .env, la sincronía de la prueba
# (cada 30 s, sin los enlaces de producción) creó paquetes duplicados en el OpenProject real y quitó responsables.
unset OPENPROJECT_URL OPENPROJECT_URL_PUBLICA OPENPROJECT_TOKEN
# Ni enlaces a producción (2026-11-12): los «Abrir en Qillqa» del asistente salen de QILLQA_URL_PUBLICA; con la del .env,
# un botón de la prueba abría la web real. Aquí apuntan a la web de prueba (5198), o a QILLQA_PRUEBA_URL_PUBLICA.
export QILLQA_URL_PUBLICA="${QILLQA_PRUEBA_URL_PUBLICA:-http://127.0.0.1:5198}"
# Tampoco a Telegram (2026-11-10): con el token y el grupo del .env, la prueba encendía el puente de Rimay y escribía
# en el grupo real del despacho (y competía con producción por las novedades del bot). Se quita TODA variable
# TELEGRAM_* (TELEGRAM_TOKEN, TELEGRAM_CHAT, TELEGRAM_USUARIO, TELEGRAM_CUENTAS y las que vengan): sin token, el
# puente queda apagado.
# El grupo de PRUEBA (2026-11-10, Edison: «seguir manteniendo el grupo de prueba sin molestar al grupo principal»):
# con su PROPIO bot. Si el .env trae TELEGRAM_PRUEBA_TOKEN y TELEGRAM_PRUEBA_CHAT, la prueba los usa como TELEGRAM_TOKEN y
# TELEGRAM_CHAT (con las mismas cuentas). Nunca el bot ni el grupo de producción: dos procesos con un mismo bot se
# quitan las novedades uno al otro, y el grupo del despacho no recibe nada de la prueba.
_tg_token="${TELEGRAM_TOKEN:-}"; _tg_chat="${TELEGRAM_CHAT:-}"
_tgp_token="${TELEGRAM_PRUEBA_TOKEN:-}"; _tgp_chat="${TELEGRAM_PRUEBA_CHAT:-}"
_tg_cuentas="${TELEGRAM_CUENTAS:-}"; _tg_usuario="${TELEGRAM_USUARIO:-}"
# La MINI APP de prueba (2026-12-09, docs/plataforma/propuesta-mini-app-telegram.md): una Mini App es de un BOT, no de
# un grupo, así que la de prueba se declara en el bot de prueba (@BotFather, /newapp) y su nombre corto va en
# TELEGRAM_PRUEBA_MINI_APP. La de producción (TELEGRAM_MINI_APP) NUNCA pasa a la prueba: sus enlaces abrirían la web
# real con la firma del otro bot. Su dirección pública es QILLQA_PRUEBA_URL_PUBLICA, que debe ser https.
# QUIÉN es quién en la prueba: las cuentas de TELEGRAM_CUENTAS son de producción y no existen en la base de prueba (el
# puente lo tolera, cae a la cuenta del grupo; una sesión no, necesita una persona). TELEGRAM_PRUEBA_CUENTAS vincula
# cuentas de Telegram con cuentas DE LA PRUEBA (`<id de Telegram>:prueba`); si falta, sigue el mapa de producción.
_tgp_mini_app="${TELEGRAM_PRUEBA_MINI_APP:-}"; _tgp_cuentas="${TELEGRAM_PRUEBA_CUENTAS:-}"
for var in $(compgen -v | grep -E '^TELEGRAM_' || true); do
  unset "$var"
done
if [[ -n "$_tgp_token" && -n "$_tgp_chat" ]]; then
  if [[ "$_tgp_token" == "$_tg_token" || "$_tgp_chat" == "$_tg_chat" ]]; then
    echo "Aviso: TELEGRAM_PRUEBA_* repite el bot o el grupo de producción; la prueba sigue SIN Telegram." >&2
  else
    export TELEGRAM_TOKEN="$_tgp_token" TELEGRAM_CHAT="$_tgp_chat" TELEGRAM_CUENTAS="${_tgp_cuentas:-$_tg_cuentas}" TELEGRAM_USUARIO="$_tg_usuario"
    echo "Telegram de prueba: el bot y el grupo de TELEGRAM_PRUEBA_* (nunca los de producción)."
    if [[ -n "$_tgp_mini_app" ]]; then
      export TELEGRAM_MINI_APP="$_tgp_mini_app"
      echo "Mini App de prueba: la del bot de prueba (TELEGRAM_PRUEBA_MINI_APP)."
      [[ "$QILLQA_URL_PUBLICA" == https://* ]] ||
        echo "Aviso: la Mini App pide una dirección https en QILLQA_PRUEBA_URL_PUBLICA; con $QILLQA_URL_PUBLICA Telegram no la abre." >&2
      [[ -n "$_tgp_cuentas" ]] ||
        echo "Aviso: sin TELEGRAM_PRUEBA_CUENTAS nadie entra a la Mini App de prueba: las cuentas de producción no existen en esta base." >&2
    fi
  fi
fi
unset _tg_token _tg_chat _tgp_token _tgp_chat _tg_cuentas _tg_usuario _tgp_mini_app _tgp_cuentas
for var in DATABASE_URL $(compgen -v | grep -E '_DATABASE_URL$'); do
  if [[ "${!var##*/}" != qillqa_prueba* ]]; then
    echo "Alto: $var no apunta a una base de prueba; la prueba no arranca para no tocar producción." >&2
    exit 1
  fi
done
export JWT_SECRET; JWT_SECRET="$(cat "$ESTADO/jwt")"
export ADMIN_USUARIO=prueba
export ADMIN_CLAVE; ADMIN_CLAVE="$(cat "$ESTADO/clave_admin")"
export MDD_DOCUMENTOS="$ESTADO/docs"
# El marco documental y el servidor de colab viven en Qillqasqa desde el 2026-10-22 (carpeta hermana o QILLQASQA_DIR).
QILLQASQA="$(cd "${QILLQASQA_DIR:-$RAIZ/../qillqasqa}" && pwd)"   # sin «..»: el compilador aislado solo ve rutas limpias
export MDD_RUTA="$QILLQASQA/marco_documental"
export FOTOTECA_DIR="$ESTADO/fototeca"
# La Mediateca de prueba (2026-10-19): carpeta propia; su base, qillqa_prueba_mediateca (la deriva la API).
MEDIATECA_REAL="${MEDIATECA_DIR:-}"
if [[ -z "$MEDIATECA_REAL" && -f "$RAIZ/../core/env.sh" ]]; then
  MEDIATECA_REAL="$(bash -c 'source "$1" >/dev/null 2>&1 && printf %s "${MEDIATECA_DIR:-}"' _ "$RAIZ/../core/env.sh" || true)"
fi
export MEDIATECA_DIR="$ESTADO/mediateca"
# El marco busca el sello, los logotipos y los retratos del despacho en <Mediateca>/marca/{logo,retrato}
# (marco_documental/scripts/lib/env.sh de Qillqasqa): sin una copia, ningún oficio con sello compila en la prueba.
# Se copian de la Mediateca real sin pisar lo que ya haya (2026-10-20, recorrido de la fase 0).
for cat in logo retrato; do
  if [[ -n "$MEDIATECA_REAL" && -d "$MEDIATECA_REAL/marca/$cat" ]]; then
    mkdir -p "$MEDIATECA_DIR/marca/$cat"
    cp -r --update=none "$MEDIATECA_REAL/marca/$cat/." "$MEDIATECA_DIR/marca/$cat/"
  fi
done
# Caché de páginas rasterizadas del visor rápido: el suyo, nunca el de producción (~/.cache/qillqa/imagenes).
export IMAGENES_CACHE_DIR="$ESTADO/cache-imagenes"
# Lo subido a Raphi y las salidas de sus trabajos: su carpeta de prueba, nunca la del escritorio ni la de producción.
export RAPHI_DIR="$ESTADO/raphi"
# Las cachés de Inteligencia Legislativa (texto de los informes, El Peruano): las suyas, nunca las de producción.
export YACHAY_DIR="$ESTADO/yachay"
# El audio de las reuniones (2026-12-21): sin esto iría a la carpeta real ($XDG_DATA_HOME/qillqa/reuniones).
export REUNIONES_DIR="$ESTADO/reuniones"
# La app de Android que se descarga (2026-12-21): la de la prueba, no la publicada.
export APP_ANDROID_DIR="$ESTADO/app-android"
# El Observatorio (2026-11-14): su carpeta propia. Antes la prueba usaba la de producción y escribía en ella
# `coyuntura.json` (con el formato de la rama en ensayo), sus gráficos y `ajustes.json`, el interruptor del envío al
# chat. Se copian los datos de producción (solo lectura) al arrancar; el interruptor y los avisos no: los de la prueba.
QHAWANA_PRODUCCION="${QHAWANA_DIR:-}"
export QHAWANA_DIR="$ESTADO/qhawana"
mkdir -p "$QHAWANA_DIR"
if [[ -n "$QHAWANA_PRODUCCION" && -d "$QHAWANA_PRODUCCION/datos" && "$QHAWANA_PRODUCCION" != "$QHAWANA_DIR" ]]; then
  rm -rf "$QHAWANA_DIR/datos" "$QHAWANA_DIR/coyuntura"
  cp -r "$QHAWANA_PRODUCCION/datos" "$QHAWANA_DIR/datos"
  [[ -d "$QHAWANA_PRODUCCION/coyuntura" ]] && cp -r "$QHAWANA_PRODUCCION/coyuntura" "$QHAWANA_DIR/coyuntura"
  [[ -f "$QHAWANA_PRODUCCION/estado.json" ]] && cp "$QHAWANA_PRODUCCION/estado.json" "$QHAWANA_DIR/estado.json"
fi

# El espacio personal (2026-11-18; qillqasqa/servicios/personal.py): un archivo personal DE PRUEBA y la cuenta «prueba» como
# su dueña. Sin esto la prueba heredaba del .env el archivo personal real (PERSONAL_DIR de core/env.sh) y su dueño, y una
# solicitud de ensayo se habría guardado entre los documentos personales de verdad.
export QILLQA_PERSONAL_DIR="$ESTADO/personal"
mkdir -p "$QILLQA_PERSONAL_DIR"
export QILLQA_DUENO_PERSONAL="${QILLQA_PRUEBA_DUENO_PERSONAL:-prueba}"

# Los editores de Prensa de prueba (en la API, editores E2–E5): perfil propio (banco y salidas en $ESTADO/estudio).
IV_DIR="${IDENTIDAD_VISUAL_DIR:-}"
if [[ -z "$IV_DIR" && -f "$RAIZ/../core/env.sh" ]]; then
  IV_DIR="$(bash -c 'source "$1" >/dev/null 2>&1 && printf %s "${IDENTIDAD_VISUAL_DIR:-}"' _ "$RAIZ/../core/env.sh" || true)"
fi
mkdir -p "$ESTADO/estudio/banco"
python3 - "$ESTADO/estudio" "${IDENTIDAD_PERFIL:-}" "$IV_DIR" <<'PY'
import json, os, sys
base, real, repo = sys.argv[1], sys.argv[2], sys.argv[3]
rutas = {k: os.path.join(base, k) for k in ("banco", "almacen", "proyectos_media")}
# Lo que exporta el estudio y su caché de trabajo, en la caché de la Mediateca de prueba, como en producción
# (2026-10-20): Qillqa registra cada pieza en la Mediateca y esta carpeta se limpia sola.
cache = os.path.join(os.path.dirname(base), "mediateca", "cache", "prensa")
rutas.update({"redes": os.path.join(cache, "salida", "redes"), "transmisiones": os.path.join(cache, "salida", "transmisiones"),
              "exports": os.path.join(cache, "trabajo")})
# Sin perfil real, los formatos y textos neutros del perfil de ejemplo del repo (solo lectura).
if repo and os.path.isfile(os.path.join(repo, "perfil.ejemplo", "marcos", "config.json")):
    rutas["plantillas_media"] = os.path.join(repo, "perfil.ejemplo", "marcos")
if real and os.path.isfile(real):
    leidas = json.load(open(real, encoding="utf-8")).get("rutas", {})
    rutas.update({k: leidas[k] for k in ("fuentes", "logos", "plantillas_media", "imgbank") if leidas.get(k)})
json.dump({"_": "perfil de PRUEBA del estudio (scripts/instancia_prueba.sh)", "rutas": rutas},
          open(os.path.join(base, "perfil.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
PY
export IDENTIDAD_PERFIL="$ESTADO/estudio/perfil.json"
# Su kit común (Unancha; o la identidad de producción con la misma forma) y dónde está cada página de los editores.
export UNANCHA_DIR="${UNANCHA_DIR:-$IV_DIR}"
export ESTUDIO_OTRAS_PAGINAS="${ESTUDIO_OTRAS_PAGINAS:-foto.html=/api/fotos/,media.html=/api/fotos/,video.html=/api/videos/,editor.html=/api/piezas/editor/}"

# La API mira la salud del colab de prueba (centro de control de Administración), nunca la del 8001.
export COLAB_PUERTO="$PUERTO_COLAB"

cd "$RAIZ"
if ! salud "$PUERTO"; then
  setsid nohup backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port "$PUERTO" --app-dir backend \
    > "$ESTADO/api.log" 2>&1 < /dev/null &
fi
if curl -fsS -m 3 --retry 20 --retry-delay 2 --retry-connrefused "http://127.0.0.1:$PUERTO/api/health" > /dev/null; then
  echo "API de prueba en http://127.0.0.1:$PUERTO — usuario «prueba», clave en $ESTADO/clave_admin"
  # Sin subshell: uno se quedaría de padre del servidor reteniendo la salida.
  if ! colab_activo; then
    QILLQA_API="http://127.0.0.1:$PUERTO" COLAB_PUERTO=$PUERTO_COLAB \
      setsid nohup node "$QILLQASQA/web/colab/servidor.ts" > "$ESTADO/colab.log" 2>&1 < /dev/null &
  fi
  echo "Edición simultánea de prueba en 127.0.0.1:$PUERTO_COLAB (registro en $ESTADO/colab.log)"
else
  echo "La API de prueba no respondió; vea $ESTADO/api.log" >&2
  exit 1
fi

if [[ "${1:-}" == "--asegurar" ]]; then
  for intento in {1..20}; do colab_activo && break; sleep 1; done
  colab_activo || { echo "La edición simultánea no respondió." >&2; exit 1; }
  web_prueba
fi
