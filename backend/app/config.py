"""Configuracion central de Qillqa.

Todos los valores ajustables se leen de variables de entorno (definidas
en docker-compose.yml / .env). Ningun modulo debe leer os.environ
directamente: siempre a traves de `config`.
"""

from pydantic_settings import BaseSettings


class Configuracion(BaseSettings):
    """Valores de entorno con defaults seguros para desarrollo."""

    database_url: str = "postgresql+asyncpg://qillqa:qillqa@db:5432/qillqa"
    nombre_sistema: str = "Qillqa"

    # Autenticacion
    jwt_secret: str = "cambiar-en-produccion"
    # Claves de las mesas de partes (servicios/boveda.py, 2026-10-08): clave Fernet propia. Si
    # falta, se deriva de jwt_secret; cambiar jwt_secret sin definir esta deja ilegibles las claves.
    # Se llamó SGDP_BOVEDA_CLAVE hasta el corte (2026-10-22): cambió de nombre, NUNCA de valor (con otro, las claves
    # guardadas de las mesas de partes quedan ilegibles).
    qillqa_boveda_clave: str = ""
    horas_sesion: int = 12
    # La MINI APP de Telegram (2026-12-09, decisiones §Qillqa se abre dentro de Telegram): una sesión que nace en el
    # WebView de Telegram dura menos que la de la web, porque ese WebView es menos defendible (el celular puede estar
    # prestado; la sesión de Telegram puede estar abierta en una computadora compartida). Y su `initData` vale un
    # minuto: se canjea al abrir, así que no necesita más, y uno copiado de un registro deja de servir. Las dos se
    # pueden ajustar sin tocar código si la prueba en la calle dice que son incómodas.
    qillqa_telegram_horas_sesion: int = 2
    qillqa_telegram_segundos_initdata: int = 60
    # Entrar con la HUELLA (llaves de acceso WebAuthn, 2026-12-21; servicios/llaves_acceso.py). El dominio de la web pública,
    # sin «https://» ni puerto; vacío, el botón no aparece. Cambiarlo deja sin valor las llaves ya creadas. Los orígenes,
    # separados por comas; vacío, `https://<dominio>`.
    qillqa_llaves_rp_id: str = ""
    qillqa_llaves_origenes: str = ""
    # El esquema de la API (`/docs`, `/redoc`, `/openapi.json`) se sirve solo con DOCUMENTACION_API=1 (auditoría AD-04,
    # 2026-11-14): por el enlace público describía cada ruta y cada campo a quien lo pidiera. Para la instancia de prueba.
    documentacion_api: bool = False
    # Cuenta administradora inicial: la siembra la crea si no existe (ADMIN_USUARIO / ADMIN_CLAVE en
    # .env; sin clave, la clave inicial es el propio usuario y se obliga a cambiarla). DOC7 2026-09-20.
    admin_usuario: str = "admin"
    admin_clave: str = ""
    # Quién ve la página «Generador de prompts» (2026-11-16, Edison: «esta sección debe ser visible solo para mí; en todos
    # los demás lugares los prompts siguen sin ninguna restricción»): el `nombre_usuario` de QILLQA_GENERADOR_PROMPTS_PARA
    # o, si falta, el dueño de los trabajos personales de Yachay. Sin ninguno de los dos, nadie la ve (cerrado por defecto).
    qillqa_generador_prompts_para: str = ""
    yachay_dueno_trabajos_personales: str = ""

    # Motor documental: ruta del Marco Documental (framework LaTeX).
    # TODOS los documentos —a mano o por la web— viven en
    # <mdd_ruta>/documentos/oficios; la plataforma no copia nada. En modo
    # laptop apunta al host; en modo Docker, a /framework (montado R/W).
    mdd_ruta: str = "/framework"
    # Archivo documental del DESPACHO (M10 D2, 2026-09-15): los expedientes ya no
    # viven dentro del framework sino en la raíz de la entidad (documentos/). Si
    # esta variable no se define, se usa <mdd_ruta>/documentos (compatibilidad).
    mdd_documentos: str = ""
    # Perfil del DESPACHO (carpeta con perfil-despacho.tex): de él salen el titular, su cargo y el
    # lugar que la ficha de un proyecto llena sola (2026-10-01). Sin él, se escriben a mano.
    mdd_perfil: str = ""
    tiempo_max_compilacion: int = 180  # segundos

    # Identidad institucional de la entidad (panel admin en Fase 4)
    periodo: str = "2026-2027"
    # Siglas y nombres del titular y de la bancada: del .env (SIGLAS, SIGLAS_BANCADA, NOMBRE_BANCADA); aquí solo
    # valores neutros (P317, ola 9/10: nada de un despacho concreto en el código).
    siglas: str = "DESPACHO-CD/CRP"
    siglas_bancada: str = "BANCADA-CR"
    nombre_bancada: str = "Bancada"
    # Temas propios del chat (2026-10-18): el nombre con que el despacho los llama (`servicios/chat.py::temas_propios`).
    nombre_grupo_parlamentario: str = "Grupo parlamentario"
    nombre_programa_radio: str = "Programa de radio"
    lugar: str = "Lima"
    # Ubigeo por defecto del Directorio (2026-10-27, servicios/ubigeo.py): el distrito que proponen los selectores de lugar y
    # el departamento que gana cuando un nombre escrito se repite en varios («San Juan Bautista»). UBIGEO_DEFECTO en el .env.
    ubigeo_defecto: str = "050101"
    # El departamento de la entidad (DEPARTAMENTO_DESPACHO del .env, el mismo que nombra el tema de la región en el chat;
    # 2026-11-09): el lugar con que abre Contactos (2026-11-14). Vacío: el departamento de UBIGEO_DEFECTO.
    departamento_despacho: str = ""

    # Directorio de marcadores institucionales (proyecto aparte) del que se
    # SIEMBRA el directorio institucional de Qillqa. Se lee al importar.
    # SIN default absoluto (M10 D2): la ruta la da BOOKMARKS_RUTA en .env.
    bookmarks_ruta: str = ""
    # Puente con el grupo de Telegram durante la transición al chat propio (2026-10-12; servicios/telegram.py).
    # Vacío = apagado. `telegram_usuario`: cuenta de Qillqa a cuyo nombre el bot registra (si no, el primer administrador).
    telegram_token: str = ""
    telegram_chat: str = ""
    telegram_usuario: str = ""

    # Informes de semana de representación (ISR, 2026-10-01): carpeta con un
    # expediente por semana (AAAA-MM_SR-NN_slug/). Si falta, la hermana
    # `representacion/` del archivo documental (convención de la entidad).
    isr_raiz: str = ""
    # Intérprete con el que se lanza el generador del informe (jinja2, matplotlib y Pillow;
    # la API no los instala). Por defecto, el `python3` del PATH, el mismo de generar.sh.
    isr_python: str = "python3"

    # Fototeca (2026-10-06): originales de las fotografías de la entidad y sus derivados
    # (miniaturas, vistas, exportaciones). Si falta, la hermana `fototeca/` del archivo
    # documental, como `representacion/`.
    fototeca_dir: str = ""
    # Mediateca central (2026-10-19; docs/plataforma/mediateca-central.md): carpeta propia, fuera de los
    # repos (por omisión <PICTURES_DIR>/mediateca; core/env.sh la declara), y base propia en el mismo
    # PostgreSQL. Sin MEDIATECA_DATABASE_URL, la de DATABASE_URL con otra base: `mediateca` si la
    # documental se llama `qillqa`, o `<base>_mediateca` (la instancia de prueba: `qillqa_prueba_mediateca`).
    mediateca_dir: str = ""
    pictures_dir: str = ""
    mediateca_database_url: str = ""
    # Detección local de caras de la Mediateca (2026-10-19, opcional; servicios/caras.py): la propone OpenCV y una
    # persona la confirma. Si la API no trae `cv2`, se lanza el detector con este intérprete (como `isr_python`).
    # CARAS_MODELO: un YuNet (.onnx) o una cascada de Haar (.xml); vacío = la cascada frontal de OpenCV.
    caras_python: str = "python3"
    caras_modelo: str = ""
    # Rendiciones de cuentas (2026-10-18, Edison: «fuera de la carpeta de la Semana, en una carpeta propia
    # de la entidad»): los PDF y Excel que genera el sistema y las fotos y PDF de los comprobantes, por año y
    # comisión (`docs/arquitectura.md` §32). Si falta, la hermana `rendiciones/` del archivo documental.
    rendiciones_dir: str = ""
    # Caché en disco de las páginas rasterizadas del visor rápido (2026-10-19; servicios/imagen.py):
    # IMAGENES_CACHE_DIR o, si falta, $XDG_CACHE_HOME/qillqa/imagenes (~/.cache/qillqa/imagenes). Es una
    # copia desechable: borrar la carpeta solo cuesta volver a rasterizar. Vacío en IMAGENES_CACHE_MB
    # (0) lo apaga. Nunca dentro de la carpeta de un documento ni del archivo documental.
    imagenes_cache_dir: str = ""
    imagenes_cache_mb: int = 200
    imagenes_cache_dias: int = 30
    xdg_cache_home: str = ""
    # El archivo con cada sigla de la entidad y su significado, que la sincronización del diccionario escribe y el
    # marco documental carga por TEXINPUTS (2026-11-30). Vacío: <XDG_DATA_HOME>/qillqa/diccionario/.
    siglas_tex: str = ""

    # Biblioteca Calibre (2026-10-06): metadata.db que se lee en SOLO LECTURA para buscar obras y
    # citarlas (servicios/biblioteca.py). Si falta, la del workspace (CALIBRE_DB de core/env.py);
    # si tampoco está, la búsqueda en la biblioteca queda apagada.
    calibre_db: str = ""
    # Zotero (2026-10-06, roles corregidos por Edison): AUTORIDAD de metadatos, referencias y citas
    # (servicios/zotero.py). Primero su API local (Zotero 7 abierto, «Permitir que otras aplicaciones
    # de este equipo se comuniquen con Zotero»; Better BibTeX para las claves); si está cerrado, una
    # COPIA de zotero.sqlite en solo lectura. `zotero_dir` vacío: ZOTERO_DIR de core/env.py.
    zotero_url: str = "http://127.0.0.1:23119"
    zotero_dir: str = ""
    zotero_estilo: str = "apa"          # estilo CSL instalado en Zotero (formatea Zotero, no Qillqa)
    zotero_idioma: str = "es-ES"        # locale CSL: «y», «s. f.», «Ed.»
    # Nombre de la entidad que muestra la web (VITE_NOMBRE_DESPACHO del .env, el mismo del login): la
    # mesa de partes virtual lo pone en el cargo si Administración no fijó otro (2026-10-12).
    vite_nombre_despacho: str = ""
    # Zona horaria con que se leen las fechas del EXIF (vienen sin zona) y se agrupan por día.
    zona_horaria: str = "America/Lima"

    # Prensa: sus editores (Awana, Tullpu, Kuyuy) son módulos con su configuración (ruray.comun, en su repositorio; el
    # perfil, IDENTIDAD_PERFIL, y el kit, UNANCHA_DIR, les llegan por el entorno). El estudio aparte se retiró en E5.

    # OpenProject (planificación de la entidad, suite `openproject/`; 2026-10-02). Sin URL o sin
    # token la integración queda APAGADA y Qillqa funciona igual. El token es el de una cuenta
    # ADMINISTRADORA de OpenProject (Mi cuenta → Tokens de acceso → API): los flujos sembrados
    # solo dejan avanzar paso a paso y el reflejo necesita poner el estado que tenga Qillqa.
    openproject_url: str = ""
    openproject_token: str = ""
    # Dirección con la que el EQUIPO abre OpenProject (enlaces «Ver en OpenProject»); si falta,
    # la de arriba. La API puede ir por localhost y la gente por el nombre de la LAN.
    openproject_url_publica: str = ""
    # Dirección de Qillqa para los enlaces «Abrir en Qillqa» que se escriben en OpenProject.
    qillqa_url_publica: str = ""
    # Avisos push (Web Push, 2026-10-13; servicios/push.py). Sin estas, el sistema genera su par
    # VAPID la primera vez y lo guarda cifrado en `ajustes`; definirlas fija el par (p. ej., al
    # mudar la base). VAPID_CONTACTO: un correo o la dirección https de Qillqa para el servicio de push.
    vapid_publica: str = ""
    vapid_privada: str = ""
    vapid_contacto: str = ""
    # Cada cuántos segundos se revisan cambios en uno y otro lado.
    openproject_intervalo: int = 30
    # Proyectos de OpenProject (identificadores del modelo sembrado por `openproject/`).
    openproject_proyecto_documentos: str = "documentos"
    openproject_proyecto_recibidos: str = "correspondencia"
    openproject_proyecto_legislativo: str = "legislativo"


config = Configuracion()


def ve_generador_prompts(nombre_usuario: str | None) -> bool:
    """¿Esta cuenta ve la página «Generador de prompts»? Solo su dueño (ver `qillqa_generador_prompts_para`)."""
    dueno = (config.qillqa_generador_prompts_para or config.yachay_dueno_trabajos_personales).strip().lower()
    return bool(dueno) and (nombre_usuario or "").strip().lower() == dueno

# Los secretos de fábrica (el de arriba y el de `.env.example`): con uno de ellos cualquiera firma una sesión de
# administrador y descifra la bóveda derivada. La API se niega a arrancar con ellos (auditoría AD-05, 2026-11-14).
SECRETOS_DE_FABRICA = frozenset({"", "cambiar-en-produccion", "cambia-esto"})


def secreto_de_fabrica() -> bool:
    """Si JWT_SECRET falta o es uno de los de fábrica (`SECRETOS_DE_FABRICA`)."""
    return config.jwt_secret.strip() in SECRETOS_DE_FABRICA


def raiz_informes_sr() -> "Path":
    """Carpeta de los ISR: ISR_RAIZ o, si falta, <archivo documental>/../representacion."""
    from pathlib import Path
    return Path(config.isr_raiz) if config.isr_raiz else raiz_documentos().parent / "representacion"


def raiz_fototeca() -> "Path":
    """Carpeta de la Mediateca (2026-10-19): MEDIATECA_DIR; si falta, <PICTURES_DIR>/mediateca o
    ~/Pictures/mediateca. FOTOTECA_DIR (la carpeta de antes, con originales por SHA-256) solo la usa
    el migrador de 2026-10-19 (retirado; etiqueta antes-retiro-mediateca-2026-10-27)."""
    from pathlib import Path
    if config.mediateca_dir:
        return Path(config.mediateca_dir).expanduser()
    return (Path(config.pictures_dir).expanduser() if config.pictures_dir else Path.home() / "Pictures") / "mediateca"


def raiz_fototeca_anterior() -> "Path":
    """La carpeta de la Fototeca de antes de la Mediateca central: FOTOTECA_DIR o <archivo documental>/../fototeca."""
    from pathlib import Path
    return Path(config.fototeca_dir) if config.fototeca_dir else raiz_documentos().parent / "fototeca"


def url_mediateca() -> str:
    """La URL de la base de la Mediateca (ver `mediateca_database_url`)."""
    if config.mediateca_database_url:
        return config.mediateca_database_url
    base, _, nombre = config.database_url.rpartition("/")
    nombre, signo, parametros = nombre.partition("?")
    nueva = "mediateca" if nombre == "qillqa" else f"{nombre}_mediateca"
    return f"{base}/{nueva}{signo}{parametros}"


def url_raphi() -> str:
    """La base de Raphi (R6, 2026-10-27): la documental con «_raphi» (qillqa → qillqa_raphi; la de prueba,
    qillqa_prueba_raphi). RAPHI_DATABASE_URL en el .env la reemplaza. Raphi la crea al arrancar si falta."""
    base, _, nombre = config.database_url.rpartition("/")
    nombre, signo, parametros = nombre.partition("?")
    return f"{base}/{nombre}_raphi{signo}{parametros}"


def raiz_raphi() -> "Path":
    """Lo subido a Raphi y las salidas de sus trabajos (se purgan a las 24 h): $XDG_CACHE_HOME/qillqa/raphi (por
    omisión ~/.cache/qillqa/raphi), nunca la carpeta del escritorio de Raphi. RAPHI_DIR en el .env la reemplaza."""
    from pathlib import Path
    base = Path(config.xdg_cache_home) if config.xdg_cache_home else Path.home() / ".cache"
    return base / "qillqa" / "raphi"


def url_yachay() -> str:
    """La base de Inteligencia Legislativa (Yachay Y1, 2026-10-27): la documental con «_yachay» (qillqa → qillqa_yachay;
    la de prueba, qillqa_prueba_yachay). YACHAY_DATABASE_URL en el .env la reemplaza. Yachay la crea al arrancar si falta."""
    base, _, nombre = config.database_url.rpartition("/")
    nombre, signo, parametros = nombre.partition("?")
    return f"{base}/{nombre}_yachay{signo}{parametros}"


def raiz_yachay() -> "Path":
    """Las cachés de Inteligencia Legislativa (texto de los informes, la última página de El Peruano): $XDG_CACHE_HOME/qillqa/yachay
    (por omisión ~/.cache/qillqa/yachay), borrable. YACHAY_DIR en el .env la reemplaza. Nunca dentro de la biblioteca."""
    from pathlib import Path
    base = Path(config.xdg_cache_home) if config.xdg_cache_home else Path.home() / ".cache"
    return base / "qillqa" / "yachay"


def raiz_rendiciones() -> "Path":
    """Carpeta de las rendiciones: RENDICIONES_DIR o, si falta, <archivo documental>/../rendiciones."""
    from pathlib import Path
    return Path(config.rendiciones_dir) if config.rendiciones_dir else raiz_documentos().parent / "rendiciones"


def raiz_cache_imagenes() -> "Path | None":
    """Carpeta del caché de páginas rasterizadas: IMAGENES_CACHE_DIR o, si falta,
    $XDG_CACHE_HOME/qillqa/imagenes (por omisión ~/.cache/qillqa/imagenes). None = caché apagado
    (IMAGENES_CACHE_MB=0)."""
    from pathlib import Path
    if config.imagenes_cache_mb <= 0:
        return None
    if config.imagenes_cache_dir:
        return Path(config.imagenes_cache_dir)
    base = Path(config.xdg_cache_home) if config.xdg_cache_home else Path.home() / ".cache"
    return base / "qillqa" / "imagenes"


def raiz_documentos() -> "Path":
    """Raíz del archivo documental: MDD_DOCUMENTOS o, si falta, <mdd_ruta>/documentos."""
    from pathlib import Path
    return Path(config.mdd_documentos) if config.mdd_documentos else Path(config.mdd_ruta) / "documentos"
