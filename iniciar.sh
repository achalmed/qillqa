#!/usr/bin/env bash
# Entorno verde (fase 10.1 de docs/plataforma/propuesta-repositorios.md): esta copia NO opera producción;
# su API se maneja con scripts/verde.sh. La marca .verde (local, sin versionar) lo indica.
for _v in "$(dirname "${BASH_SOURCE[0]}")/.verde" "$(dirname "${BASH_SOURCE[0]}")/../.verde"; do
  [[ -f "$_v" ]] && { echo "Entorno verde: este script opera producción; use scripts/verde.sh." >&2; exit 1; }
done
# =====================================================================
#  iniciar.sh  --  Arranca Qillqa en "modo laptop" con UN comando.
# ---------------------------------------------------------------------
#  - Base de datos PostgreSQL (contenedor Docker)
#  - API (FastAPI, en el entorno Python local)
#  - Interfaz web (Vite), abierta a la red local para las secretarias
#
#  Uso:   ./iniciar.sh
#  Luego, en el navegador:  http://localhost:5173
#  Las secretarias (misma red WiFi):  http://<IP-de-esta-laptop>:5173
# =====================================================================
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"
# El Marco Documental es un repositorio propio (2026-09-15, M10 D1): su ruta y la del
# perfil del despacho vienen de .env (MDD_RUTA, MDD_PERFIL); no vive dentro de este repo.
# shellcheck disable=SC1091
source "$DIR/entorno.sh"; qillqa_cargar_env || exit 1          # ADR-15 (ola 9): el .env vive en la carpeta de operaciones
mkdir -p "$DIR/logs"
MDD="$(cd "${MDD_RUTA:?Defina MDD_RUTA en .env (ruta del marco documental)}" && pwd)"
[[ -f "$MDD/scripts/build.sh" ]] || { echo "MDD_RUTA no apunta a un marco documental: $MDD" >&2; exit 1; }
[[ -n "${MDD_PERFIL:-}" && -f "$MDD_PERFIL/perfil-despacho.tex" ]] || echo "   [aviso] MDD_PERFIL sin perfil-despacho.tex: los documentos saldrán con el perfil neutro" >&2

# --- Un solo arranque a la vez ---------------------------------------
# El arranque automatico reintenta cada 30 s y, en una laptop recien
# encendida, compilar la interfaz tarda MAS que eso. Sin este bloqueo cada
# reintento mataba al anterior a medio arrancar —apaga la API por su puerto
# y recompila desde cero— y el sistema no levantaba nunca: el reintento se
# saboteaba a si mismo. Paso el 2026-09-09: 10 intentos fallidos seguidos y
# el despacho sin sistema de 08:50 a 16:09, viendo «Failed to fetch» al
# entrar (la pantalla de login la servia el service worker desde cache, asi
# que el servidor muerto se veia igual que uno vivo). Ahora el segundo
# proceso ESPERA al primero en vez de competir con el.
exec 9>"$DIR/.iniciar.lock"
if ! flock -w 900 9; then
  echo "[aviso] Otro arranque lleva 15 minutos en curso; se continua igual."
fi
# Cada arranque guarda el registro anterior como <nombre>.log.1 (2026-10-25): antes se truncaba, y un
# reinicio (del vigilante o de una persona) borraba la causa de la caída justo cuando hacía falta leerla.
for _registro in api colab web web-build; do
  if [[ -s "$DIR/logs/$_registro.log" ]]; then mv -f "$DIR/logs/$_registro.log" "$DIR/logs/$_registro.log.1"; fi
done

# --- Node y npm en arranques NO interactivos -------------------------
# node/npm los instala nvm en ~/.nvm, y nvm solo entra al PATH desde
# .zshrc/.bashrc. El servicio del usuario (qillqa.service ->
# arranque_automatico.sh) arranca con el PATH minimo de systemd, sin nvm:
# el 2026-09-10 «npm run build» murio con «npm: orden no encontrada»
# —web-build.log tenia esa sola linea—, la web nunca subio al 5173 y el
# despacho quedo sin sistema aunque el enlace de Tailscale seguia
# publicado. A mano funcionaba, que es justo lo que despista: el PATH del
# terminal NO es el del arranque. Se resuelve aqui y no en qillqa.service
# para no congelar la version de node dentro del archivo del servicio.
if ! command -v npm >/dev/null 2>&1; then
  NODE_BIN=""
  # 1) la version que nvm tiene marcada como predeterminada
  if [[ -r "$HOME/.nvm/alias/default" ]]; then
    ALIAS_NODE="$(cat "$HOME/.nvm/alias/default")"
    # el alias puede decir «v24.18.0», «lts/*» o «node»: solo sirve
    # directo cuando nombra una version instalada.
    [[ -x "$HOME/.nvm/versions/node/$ALIAS_NODE/bin/npm" ]] &&
      NODE_BIN="$HOME/.nvm/versions/node/$ALIAS_NODE/bin"
    # «22» o «22.23» (lo que deja «nvm alias default 22»): la mas reciente
    # instalada de esa rama. Sin esto se caia al paso 2 y Qillqa arrancaba
    # con otro Node al encender la laptop (el 24, visto el 2026-12-27).
    if [[ -z "$NODE_BIN" && "$ALIAS_NODE" =~ ^v?[0-9]+(\.[0-9]+)?$ ]]; then
      NODE_BIN="$(ls -d "$HOME/.nvm/versions/node/v${ALIAS_NODE#v}".*/bin 2>/dev/null | sort -V | tail -1 || true)"
    fi
  fi
  # 2) si no, la mas reciente instalada
  if [[ -z "$NODE_BIN" ]]; then
    NODE_BIN="$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -V | tail -1 || true)"
  fi
  [[ -n "$NODE_BIN" ]] && export PATH="$NODE_BIN:$PATH"
fi
if ! command -v npm >/dev/null 2>&1; then
  echo "[error] No se encontro npm (Node). La interfaz web no se puede compilar."
  echo "        Instale Node con nvm o deje npm en el PATH, y vuelva a intentar."
  exit 1
fi

# --- La interfaz se compila AL MISMO TIEMPO que arrancan la base y la API (2026-11-10) ---------------
# Antes iba en serie y al final: se apagaba la web, se compilaba (tsc 86 s + vite 46 s) y se volvía a servir; cada
# publicación dejaba al despacho unos 2,5 minutos sin web y, si la compilación fallaba, sin ninguna (2026-10-29). Ahora:
#  - se compila en segundo plano desde aquí, mientras sigue sirviendo la web anterior: el build no vacía dist/ y escribe el
#    index.html y el service worker al final (vite.publicacion.ts), y `vite preview` lee los archivos en cada petición, así
#    que lo nuevo se sirve en cuanto termina, sin reiniciar el servidor de la web;
#  - si la interfaz no cambió desde la última compilación (su huella: frontend/, los módulos enlazados @qillqa/* y las
#    variables VITE_*), no se compila (QILLQA_COMPILAR=1 obliga);
#  - si la compilación falla, la web anterior sigue en pie y el arranque termina con error.
# tsc es incremental (frontend/tsconfig.json: su caché en node_modules/.cache): de 86 s a unos 10 s cuando ya pasó una vez.
huella_web() {
  # Ruta, tamaño y fecha de cada archivo que entra en la compilación, y las variables que Vite incrusta. Por fecha y no por
  # contenido: es instantánea, y un archivo tocado sin cambios solo cuesta una compilación de más.
  {
    env | grep -E '^VITE_' | sort || true
    ( cd "$DIR/frontend" && find src index.html vite.config.ts vite.*.ts package.json package-lock.json tsconfig.json \
        -type f -printf '%p %s %T@\n' 2>/dev/null || true )
    for _enlazado in "$DIR"/frontend/node_modules/@qillqa/*; do
      [[ -e "$_enlazado" ]] || continue
      find "$(readlink -f "$_enlazado")" \( -name node_modules -o -name dist -o -name .git \) -prune -o -type f -printf '%p %s %T@\n' 2>/dev/null || true
    done
  } | LC_ALL=C sort | sha256sum | cut -c1-64
}
HUELLA_WEB=""
WEB_COMPILA=""
if [[ "${QILLQA_DEV:-}" != "1" && -d frontend/node_modules ]]; then
  HUELLA_WEB="$(huella_web)"
  if [[ "${QILLQA_COMPILAR:-}" != "1" && -f frontend/dist/index.html && "$(cat frontend/dist/.huella-web 2>/dev/null || true)" == "$HUELLA_WEB" ]]; then
    echo "== La interfaz no cambió desde su última compilación: se sigue sirviendo la misma (QILLQA_COMPILAR=1 la recompila) =="
  else
    echo "== Compilando la interfaz en paralelo (logs/web-build.log); la web anterior sigue sirviendo =="
    ( cd frontend && npm run build > "$DIR/logs/web-build.log" 2>&1 ) 9>&- &
    WEB_COMPILA=$!
  fi
fi

# --- La configuracion (clave de la BD, etc.) ya está cargada por entorno.sh (QILLQA_ENV) -------------

echo "== 1/3  Base de datos (PostgreSQL en Docker) =="
docker compose up -d db
# Esperar a que la BD acepte conexiones
for i in $(seq 1 30); do
  if docker compose exec -T db pg_isready -U "${POSTGRES_USER:-qillqa}" -d "${POSTGRES_DB:-qillqa}" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo "== 2/3  API (FastAPI) =="
# Crear el entorno Python la primera vez, o RECREARLO si quedó roto.
# Un venv graba en sus lanzadores (backend/.venv/bin/uvicorn, pip, …) la ruta
# ABSOLUTA con la que se creó; si la carpeta del proyecto se mueve o cambia de
# nombre (pasó el 2026-09-06 y en la mudanza M10 D2 a ~/Documents/qillqa), esos lanzadores apuntan a
# un python que ya no existe y la API muere al instante con «not found» en
# api.log, dejando la web en modo «Sin servidor». Es un artefacto derivado de
# requirements.txt, así que se regenera sin pérdida.
if [[ -d backend/.venv ]] && ! backend/.venv/bin/uvicorn --version >/dev/null 2>&1; then
  echo "   el entorno Python quedó roto (ruta del proyecto cambiada): regenerando..."
  rm -rf backend/.venv
fi
# Los módulos de la plataforma que la API importa (`from minka`, `from punku`, …) viven en
# repositorios hermanos y van instalados EN EDITABLE: así un cambio en su repo entra sin
# reinstalar nada. Antes esta rama solo instalaba requirements.txt, de modo que un entorno
# regenerado arrancaba sin un solo módulo y la API moría en el primer import (2026-12-07).
MODULOS_PLATAFORMA=(tiqsi raphi ruray awana kuyuy minka punku qhawana qillqasqa rikchay
                    rimay tullpu wayra yachay yupay bookmarks promptlab)

if [[ ! -d backend/.venv ]]; then
  echo "   (primera vez) instalando dependencias de la API..."
  # /usr/bin/python3 y no `python3`: un venv graba la ruta ABSOLUTA del intérprete con que
  # se creó, así que el `python3` del PATH ataba el entorno a lo que hubiera delante. Con la
  # distribución Anaconda delante quedó anclado a su python3.13 y hubo que rehacerlo al
  # retirarla (2026-12-07). La normativa 5.6 manda el Python del sistema.
  /usr/bin/python3 -m venv backend/.venv
  _editables=()
  for _m in "${MODULOS_PLATAFORMA[@]}"; do
    [[ -d "$DIR/../$_m" ]] || { echo "   [error] falta el repositorio del módulo: $_m" >&2; exit 1; }
    _editables+=(-e "$DIR/../$_m")
  done
  backend/.venv/bin/pip install --quiet -r backend/requirements.txt "${_editables[@]}"
  # Aquí NO entra requirements-dev.txt: producción no necesita pytest. Así que tras una regeneración las pruebas no
  # corren hasta reinstalarlo (`backend/.venv/bin/pip install -r backend/requirements-dev.txt`); la receta completa
  # para desarrollar está en backend/README.md. Pasó el 2026-12-07: renombrar un .venv ya construido dispara esta
  # rama, porque los lanzadores (bin/uvicorn) llevan la ruta absoluta del venv con que se crearon en su shebang.
fi
export DATABASE_URL="postgresql+asyncpg://${POSTGRES_USER:-qillqa}:${POSTGRES_PASSWORD}@127.0.0.1:5432/${POSTGRES_DB:-qillqa}"
export MDD_RUTA="$MDD"
export MDD_PERFIL="${MDD_PERFIL:-}"
# Prensa: sus editores (Awana, Tullpu y Kuyuy; editores E2–E5, 2026-10-21) corren en la API. Su kit común (tokens,
# fuentes, logos, marcos) es UNANCHA_DIR o, si falta, la identidad visual (IDENTIDAD_VISUAL_DIR del .env o de
# core/env.sh), que tiene la misma forma; el perfil (IDENTIDAD_PERFIL) dice dónde están su banco y sus salidas.
if [[ -z "${IDENTIDAD_VISUAL_DIR:-}" && -f "$DIR/../core/env.sh" ]]; then
  IDENTIDAD_VISUAL_DIR="$(bash -c 'source "$1" >/dev/null 2>&1 && printf %s "${IDENTIDAD_VISUAL_DIR:-}"' _ "$DIR/../core/env.sh" || true)"
fi
export UNANCHA_DIR="${UNANCHA_DIR:-${IDENTIDAD_VISUAL_DIR:-}}"
# Dónde está cada página de los editores (los enlaces de una a otra).
export ESTUDIO_OTRAS_PAGINAS="${ESTUDIO_OTRAS_PAGINAS:-foto.html=/api/fotos/,media.html=/api/fotos/,video.html=/api/videos/,editor.html=/api/piezas/editor/}"
# El estudio aparte (8099) se retiró en E5: si quedó vivo de un arranque anterior, se apaga (solo si es el estudio).
ESTUDIO_PUERTO="${ESTUDIO_PUERTO:-8099}"
# Apagar una API anterior si sigue viva (por su puerto, sin auto-matarse).
API_PID="$(ss -ltnp 2>/dev/null | grep ':8000' | grep -oP 'pid=\K[0-9]+' | head -1 || true)"
# Si `ss` no muestra procesos (pasa en algunos entornos), por el proceso exacto: el uvicorn de esta API en el 8000
# (2026-10-24: la API trabada siguió viva, la nueva se quedó esperando en sus migraciones y el enlace no volvió).
[[ -z "${API_PID:-}" ]] && API_PID="$(pgrep -f "[u]vicorn app.main:app --host 127.0.0.1 --port 8000" | head -1 || true)"
if [[ -n "${API_PID:-}" ]]; then
  kill "$API_PID" 2>/dev/null || true
  # Una API trabada no termina con la señal normal (espera a sus peticiones): se espera y, si sigue, se fuerza.
  for _ in $(seq 1 15); do kill -0 "$API_PID" 2>/dev/null || break; sleep 1; done
  kill -0 "$API_PID" 2>/dev/null && kill -9 "$API_PID" 2>/dev/null || true
fi
# OJO con el «9>&-» de los tres lanzamientos en segundo plano: cierra el
# descriptor del candado (exec 9> de arriba) en el hijo. Sin eso, uvicorn y
# vite HEREDAN el fd y el flock sigue tomado mientras la API viva, aunque
# iniciar.sh haya terminado: el 2026-09-10 «lsof .iniciar.lock» mostraba a
# python3 reteniendolo y cada arranque posterior —el reintento del servicio
# y el ./iniciar.sh que llama instalar_enlace_fijo.sh— se quedaba 15 minutos
# parado en silencio. Un candado que el proceso que lo tomo ya no puede
# soltar no es exclusion mutua, es un bloqueo. En los lanzamientos de la web
# el «9>&-» va DOS veces —en el comando y en el parentesis— porque el subshell
# «( … & )» no muere enseguida: se queda de padre de npm, y con el fd abierto
# retenia el candado igual que uvicorn. Se comprueba con el sistema arriba:
# «lsof .iniciar.lock» no debe listar a nadie.
nohup backend/.venv/bin/uvicorn app.main:app \
  --host 127.0.0.1 --port 8000 --app-dir backend \
  > "$DIR/logs/api.log" 2>&1 9>&- &
# Esperar a que responda
for i in $(seq 1 30); do
  curl -s -m2 http://127.0.0.1:8000/api/health >/dev/null 2>&1 && break
  sleep 1
done

echo "== 3/3  Interfaz web (Vite) =="
if [[ ! -d frontend/node_modules ]]; then
  echo "   (primera vez) instalando dependencias de la web..."
  ( cd frontend && npm install )
fi
# Edición simultánea (fase 5): servidor Hocuspocus en 127.0.0.1:8001, detrás
# del proxy /colab de la web. Si no sube, la web lo nota y las partes se
# escriben por turnos (con candado): la API y la web no dependen de él.
COLAB_PID="$(ss -ltnp 2>/dev/null | grep ':8001 ' | grep -oP 'pid=\K[0-9]+' | head -1 || true)"
[[ -n "${COLAB_PID:-}" ]] && kill "$COLAB_PID" 2>/dev/null && sleep 1 || true
# Sus dependencias (@hocuspocus/server…) son las de Qillqasqa, no las de frontend/: sin ellas el servidor no sube y el
# vigilante lo vio como caída (2026-10-26, Qillqasqa sin node_modules). Se instalan del package-lock si faltan.
if [[ ! -d "${QILLQASQA_DIR:-$DIR/../qillqasqa}/node_modules/@hocuspocus/server" ]]; then
  echo "   instalando las dependencias de la edición simultánea (Qillqasqa)..."
  ( cd "${QILLQASQA_DIR:-$DIR/../qillqasqa}" && npm ci --no-audit --no-fund ) 9>&- \
    || echo "   [aviso] no se pudieron instalar; la edición simultánea no subirá (las partes irán por turnos)." >&2
fi
# Sin subshell ni cd: node resuelve node_modules desde la carpeta del archivo,
# y un «( … & )» se queda de padre del servidor reteniendo la salida.
# El servidor vive en Qillqasqa desde el 2026-10-22 (web/colab/), junto a la carpeta de Qillqa o en QILLQASQA_DIR.
QILLQA_API="http://127.0.0.1:8000" COLAB_PUERTO=8001 nohup node "${QILLQASQA_DIR:-$DIR/../qillqasqa}/web/colab/servidor.ts" \
  > "$DIR/logs/colab.log" 2>&1 < /dev/null 9>&- &
# El estudio aparte (retirado en E5): solo se apaga lo que en su puerto sea su servidor, nunca otra cosa.
EST_PID="$(ss -ltnp 2>/dev/null | grep ":$ESTUDIO_PUERTO " | grep -oP 'pid=\K[0-9]+' | head -1 || true)"
if [[ -n "${EST_PID:-}" ]] && tr '\0' ' ' < "/proc/$EST_PID/cmdline" 2>/dev/null | grep -q 'servidor/servidor.py'; then
  kill "$EST_PID" 2>/dev/null && sleep 1 || true
fi
[[ -n "${IDENTIDAD_PERFIL:-}" && -f "${IDENTIDAD_PERFIL:-}" ]] \
  || echo "   [aviso] Prensa sin editores: defina IDENTIDAD_PERFIL (perfil.json de identidad) en .env" >&2
WEB_PID="$(ss -ltnp 2>/dev/null | grep ':5173' | grep -oP 'pid=\K[0-9]+' | head -1 || true)"
# Se sirve el BUILD, no el servidor de desarrollo. Dos razones, las dos del
# despacho y no de comodidad: (1) el modo sin conexión necesita un service
# worker, que no convive con la recarga en caliente; (2) esa misma recarga en
# caliente refrescaba las pestañas de las secretarias en mitad de un documento.
# Con QILLQA_DEV=1 se levanta el servidor de desarrollo (para programar).
if [[ "${QILLQA_DEV:-}" == "1" ]]; then
  [[ -n "${WEB_PID:-}" ]] && kill "$WEB_PID" 2>/dev/null && sleep 1 || true
  echo "   (modo desarrollo: recarga en caliente, SIN modo sin conexión)"
  ( cd frontend && VITE_API_PROXY="http://127.0.0.1:8000" nohup npm run dev -- --host \
    > "$DIR/logs/web.log" 2>&1 9>&- & ) 9>&-
  sleep 3
else
  if [[ -n "$WEB_COMPILA" ]]; then
    echo "   esperando la compilación de la interfaz..."
    if wait "$WEB_COMPILA"; then
      printf '%s\n' "$HUELLA_WEB" > frontend/dist/.huella-web
    else
      echo "[error] No se pudo compilar la interfaz. Revise logs/web-build.log"
      [[ -n "${WEB_PID:-}" ]] && echo "        La web sigue sirviendo la versión anterior; la API ya es la nueva."
      exit 1
    fi
  fi
  # El servidor de la web se reinicia solo si no está, si es el de desarrollo o si su configuración cambió desde que
  # arrancó (vite.config.ts, vite.*.ts, package.json): para servir lo recién compilado no hace falta.
  WEB_REINICIAR=1
  if [[ -n "${WEB_PID:-}" ]] && tr '\0' ' ' < "/proc/$WEB_PID/cmdline" 2>/dev/null | grep -q 'vite.* preview'; then
    _inicio_web="$(stat -c %Y "/proc/$WEB_PID" 2>/dev/null || echo 0)"
    _config_web="$(stat -c %Y frontend/vite.config.ts frontend/vite.*.ts frontend/package.json 2>/dev/null | sort -n | tail -1)"
    (( ${_config_web:-0} <= _inicio_web )) && WEB_REINICIAR=""
  fi
  if [[ -n "$WEB_REINICIAR" ]]; then
    [[ -n "${WEB_PID:-}" ]] && kill "$WEB_PID" 2>/dev/null && sleep 1 || true
    ( cd frontend && VITE_API_PROXY="http://127.0.0.1:8000" nohup npm run preview -- --host \
      > "$DIR/logs/web.log" 2>&1 9>&- & ) 9>&-
    sleep 3
  else
    echo "   la web sigue en marcha y ya sirve lo nuevo (sin reiniciarla)"
  fi
fi

IP="$(hostname -I 2>/dev/null | tr ' ' '\n' | grep -E '^(192|10|172\.(1[6-9]|2[0-9]|3[01]))\.' | grep -v '^172.1[78]\.' | head -1 || true)"
echo ""
echo "======================================================================"
echo "  Qillqa EN MARCHA (arranque en ${SECONDS} s)"
echo "  En esta computadora:   http://localhost:5173"
[[ -n "$IP" ]] && echo "  En la misma red local: http://$IP:5173"
echo ""
# Enlace permanente (Tailscale Funnel): si ya está instalado, se muestra el
# enlace fijo del despacho; si no, se ofrece instalarlo de una vez.
ENLACE_FIJO="$(tailscale status --json 2>/dev/null | grep -oP '"DNSName"\s*:\s*"\K[^"]+' | head -1 || true)"
if [[ -n "${ENLACE_FIJO:-}" ]]; then
  echo "  Desde cualquier lugar (enlace PERMANENTE del despacho):"
  echo "      https://${ENLACE_FIJO%.}"
  echo "      (se republica solo; comprobarlo con ./enlace.sh --ver)"
else
  echo "  Para que las secretarias entren DESDE CUALQUIER LUGAR con un enlace"
  echo "  PERMANENTE (el mismo siempre, gratis), instálelo una sola vez:"
  echo "      ./instalar_enlace_fijo.sh"
fi
echo ""
echo "  Cuentas personales por persona; las claves se reparten desde"
echo "  Administración (la que entregas es temporal: la persona elige la suya)."
echo "  Registros: logs/api.log, logs/web.log, logs/colab.log y logs/estudio.log   |   Detener:  ./detener.sh"
echo "======================================================================"
