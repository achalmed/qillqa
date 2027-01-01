"""Punto de entrada de la API de Qillqa.

Fase 1: autenticación, documentos (oficio), numeración oficial y
generación de PDF vía el Marco Documental.
"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from sqlalchemy import text
from starlette.middleware.gzip import DEFAULT_EXCLUDED_CONTENT_TYPES, GZipMiddleware

from app import plataforma
from app.cambios_repetidos import CambiosRepetidos
from app.config import config, secreto_de_fabrica

# Los `log.info` de la aplicación («Documento N compilado en 4,9 s», avisos de la escalera de
# la firma…) no llegaban a api.log: uvicorn configura solo SUS loggers y el raíz quedaba sin
# manejador (auditoría 2026-10-10). Nivel INFO al raíz, mismo formato que uvicorn.
logging.basicConfig(level=logging.INFO, format="%(levelname)s:     %(name)s: %(message)s")
# El token de sesión que viaja en la dirección de un WebSocket (`/api/chat/ws?token=…`) no se escribe en api.log
# (2026-11-10): se tapa antes de que uvicorn anote la conexión.
from app.servicios.registro_seguro import proteger_registro  # noqa: E402

proteger_registro()
from app.db import SesionAsincrona, engine, preparar_mediateca
from app.modelos import Base
from app.semillas import sembrar
from app.servicios import modulos
from app.servicios.acerca import VERSION
from app.servicios.conocimiento.almacen import INDICE_DE_TEXTO


@asynccontextmanager
async def ciclo_de_vida(app: FastAPI):
    if secreto_de_fabrica():
        raise RuntimeError("JWT_SECRET falta o es el de fábrica: defina uno propio en el .env (openssl rand -hex 32) "
                           "antes de arrancar. Con el de fábrica cualquiera firma una sesión de administrador.")
    proteger_registro()   # otra vez al arrancar: alcanza a los manejadores que se hayan puesto después de cargar
    # Fase 1: el esquema se crea/actualiza al arrancar (Alembic llegará
    # cuando el modelo se estabilice).
    # La Mediateca, en su propia base (2026-10-19): se crea si falta, con sus tablas e índices.
    await preparar_mediateca()
    async with engine.begin() as conexion:
        await conexion.run_sync(Base.metadata.create_all)
        # Migración ligera (sin Alembic): añadir columnas nuevas de forma idempotente, sin perder datos (create_all no
        # altera tablas ya existentes). Las de Gestión documental, Proyectos de ley y la Semana (Qillqasqa) las hace su
        # módulo al arrancar (servicios/qillqasqa_db.py::preparar, desde Q5a); aquí, las de la plataforma.
        for sql in (
            # El nombre viejo sale de los datos (2026-10-22, fase 10.4; propuesta §8.9): idempotente, al arrancar; el corte lo aplica
            # sobre los datos de producción y su vuelta atrás es restaurar el respaldo del corte.
            # Las claves del reflejo en OpenProject: sin esto, la sincronización crearía allá paquetes repetidos.
            "UPDATE op_enlaces SET clave = 'qillqa:' || substr(clave, 6) WHERE clave LIKE 'sgdp:%' AND NOT EXISTS "
            "(SELECT 1 FROM op_enlaces n WHERE n.clave = 'qillqa:' || substr(op_enlaces.clave, 6))",
            # Presencia (2026-10-19): cada persona puede ocultar su estado a los demás (el administrador lo ve).
            "ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS mostrar_presencia boolean NOT NULL DEFAULT true",
            "ALTER TABLE instituciones ADD COLUMN IF NOT EXISTS recepcion_canal varchar(20) NOT NULL DEFAULT ''",
            "ALTER TABLE instituciones ADD COLUMN IF NOT EXISTS recepcion_dato varchar(300) NOT NULL DEFAULT ''",
            "ALTER TABLE instituciones ADD COLUMN IF NOT EXISTS recepcion_nota text NOT NULL DEFAULT ''",
            "ALTER TABLE instituciones ADD COLUMN IF NOT EXISTS clase varchar(20) NOT NULL DEFAULT ''",
            "ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS persona_id integer REFERENCES personas(id) ON DELETE SET NULL",
            # Diccionario compartido (2026-11-28): de qué lengua es cada palabra; vacío, de cualquiera.
            "ALTER TABLE palabras ADD COLUMN IF NOT EXISTS idioma varchar(5) NOT NULL DEFAULT ''",
        ):
            await conexion.execute(text(sql))
        # Datos al primer ingreso (2026-10-18, servicios/perfil.py::pide_bienvenida). Al crear la
        # columna, quien ya usó el sistema (con latido) queda al día; quien nunca entró, pendiente.
        # Solo esa vez: después, NULL es «todavía no confirmó sus datos».
        existe = (await conexion.execute(text(
            "SELECT 1 FROM information_schema.columns WHERE table_name = 'usuarios' AND column_name = 'datos_completos_en'"
        ))).first()
        if not existe:
            await conexion.execute(text("ALTER TABLE usuarios ADD COLUMN datos_completos_en timestamptz"))
            await conexion.execute(text("UPDATE usuarios SET datos_completos_en = ultima_actividad WHERE ultima_actividad IS NOT NULL"))
        # Módulo Contraseñas (2026-10-08): columnas nuevas de credenciales.
        for columna in (
            "categoria varchar(60) NOT NULL DEFAULT ''",
            "favorita boolean NOT NULL DEFAULT false",
            "ultimo_uso timestamptz",
            "creado_en timestamptz NOT NULL DEFAULT now()",
            "ingresos jsonb NOT NULL DEFAULT '[]'::jsonb",
            "privada_de integer REFERENCES usuarios(id)",   # «Solo para mí» (2026-12-29)
            "creado_por integer REFERENCES usuarios(id)",
        ):
            await conexion.execute(text(f"ALTER TABLE credenciales ADD COLUMN IF NOT EXISTS {columna}"))
        # Organigramas del directorio institucional (categoría de órgano, orden entre hermanos y procedencia del dato).
        for columna in (
            "categoria varchar(40) NOT NULL DEFAULT ''",
            "orden integer NOT NULL DEFAULT 0",
            "fuente varchar(200) NOT NULL DEFAULT ''",
            "url_fuente text NOT NULL DEFAULT ''",
            "fecha_consulta varchar(20) NOT NULL DEFAULT ''",
            "norma varchar(300) NOT NULL DEFAULT ''",
            "ruc varchar(20) NOT NULL DEFAULT ''",
            # Lugar por ubigeo (2026-10-27): departamento, provincia, distrito, centro poblado y código INEI.
            "departamento varchar(60) NOT NULL DEFAULT ''",
            "provincia varchar(60) NOT NULL DEFAULT ''",
            "distrito varchar(80) NOT NULL DEFAULT ''",
            "centro_poblado varchar(120) NOT NULL DEFAULT ''",
            "ubigeo varchar(6) NOT NULL DEFAULT ''",
            # El directorio completo de las entidades (2026-10-28): horario, correo de la mesa de partes virtual,
            # procedencia de cada dato y pendientes.
            "horario varchar(200) NOT NULL DEFAULT ''",
            "email_mesa_partes varchar(200) NOT NULL DEFAULT ''",
            "procedencia jsonb NOT NULL DEFAULT '[]'::jsonb",
            "pendientes jsonb NOT NULL DEFAULT '{}'::jsonb",
        ):
            await conexion.execute(text(f"ALTER TABLE instituciones ADD COLUMN IF NOT EXISTS {columna}"))
        # Directorio institucional: datos de contacto completos de las personas.
        for columna in (
            "celular varchar(80) NOT NULL DEFAULT ''",
            "anexo varchar(20) NOT NULL DEFAULT ''",
            "oficina varchar(200) NOT NULL DEFAULT ''",
            "area varchar(200) NOT NULL DEFAULT ''",
            "email_alterno varchar(200) NOT NULL DEFAULT ''",
            # Contactos como Google Contacts (2026-10-13): foto y etiquetas (grupos).
            "foto varchar(200) NOT NULL DEFAULT ''",
            "etiquetas jsonb NOT NULL DEFAULT '[]'::jsonb",
            # Registro de visitas y gremios (2026-10-22): de dónde es y su organización fuera del directorio.
            "lugar varchar(120) NOT NULL DEFAULT ''",
            "organizacion varchar(200) NOT NULL DEFAULT ''",
            # Ficha más fina (2026-10-23): nombres y apellidos aparte, otro celular y la formación.
            "nombres varchar(100) NOT NULL DEFAULT ''",
            "apellidos varchar(100) NOT NULL DEFAULT ''",
            "celular2 varchar(80) NOT NULL DEFAULT ''",
            "formacion varchar(200) NOT NULL DEFAULT ''",
            # El DNI del contacto (2026-12-21).
            "dni varchar(8) NOT NULL DEFAULT ''",
            # Las siglas de la organización aparte de su nombre (2026-10-27).
            "organizacion_siglas varchar(40) NOT NULL DEFAULT ''",
            # El cargo en la organización aparte del cargo en la institución (2026-10-27).
            "organizacion_cargo varchar(120) NOT NULL DEFAULT ''",
            # Repetidos (2026-10-23): la ficha unida apunta a la que quedó.
            "unido_a integer",
            # Lugar por ubigeo (2026-10-27): los campos de verdad; `lugar` queda como texto derivado.
            "departamento varchar(60) NOT NULL DEFAULT ''",
            "provincia varchar(60) NOT NULL DEFAULT ''",
            "distrito varchar(80) NOT NULL DEFAULT ''",
            "centro_poblado varchar(120) NOT NULL DEFAULT ''",
            "direccion varchar(200) NOT NULL DEFAULT ''",
            "ubigeo varchar(6) NOT NULL DEFAULT ''",
        ):
            await conexion.execute(text(f"ALTER TABLE personas ADD COLUMN IF NOT EXISTS {columna}"))
        # Cuentas: cambio de clave obligatorio, último latido y datos de la persona (nombres, DNI, correo, cargo;
        # perfil 2026-10-12: celular, foto e «Info»). Las cuentas que YA existen quedan con debe_cambiar_clave false.
        for columna in (
            "debe_cambiar_clave boolean NOT NULL DEFAULT false",
            "ultima_actividad timestamptz",
            "nombres varchar(80) NOT NULL DEFAULT ''",
            "apellidos varchar(80) NOT NULL DEFAULT ''",
            "dni varchar(15) NOT NULL DEFAULT ''",
            "email varchar(120) NOT NULL DEFAULT ''",
            "cargo varchar(120) NOT NULL DEFAULT ''",
            "telefono varchar(20) NOT NULL DEFAULT ''",
            "foto varchar(200) NOT NULL DEFAULT ''",
            "acerca varchar(140) NOT NULL DEFAULT ''",
        ):
            await conexion.execute(text(f"ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS {columna}"))
        # Avisos: el proyecto y el destino exacto de cada aviso.
        await conexion.execute(text("ALTER TABLE notificaciones ADD COLUMN IF NOT EXISTS proyecto_id integer"))
        await conexion.execute(
            text("ALTER TABLE notificaciones ADD COLUMN IF NOT EXISTS destino varchar(80) NOT NULL DEFAULT ''")
        )
        # El documento de un aviso es de Gestión documental (su base, Qillqasqa Q5a): el modelo ya no tenía clave
        # foránea, pero la tabla la conservaba y rechazaba el aviso de todo documento con número nuevo (2026-10-27,
        # las primeras mociones de saludo programadas: «documento_id=426 is not present in table documentos»).
        await conexion.execute(text("ALTER TABLE notificaciones DROP CONSTRAINT IF EXISTS notificaciones_documento_id_fkey"))
        # Fototeca: desde el 2026-10-19 sus tablas e índices viven en la base de la Mediateca
        # (app.db.preparar_mediateca, más arriba); las de aquí quedan solo como origen de la migración.
        # Las de la Mesa de Partes (la tabla `entradas` y sus índices) las hace su módulo: servicios/punku_db.py
        # (Punku P1a). `pegados` la crea create_all.
        for indice in (
            # Las de Tareas y Agenda (eventos, autoría, clase) las hace su módulo: servicios/minka_db.py (fase 10.2b).
            # Las del chat (índices, notas de voz, canales únicos, visto y leído, tarjetas) las hace su módulo:
            # servicios/rimay_db.py (Rimay R3). Aquí queda el nombre de las reglas (son de Qillqa).
            # Recibidos pasa a llamarse «Mesa de Partes» (2026-10-13): el nombre de sus reglas, si conservan el de fábrica.
            "UPDATE reglas_evento SET nombre = replace(nombre, 'canal Recibidos', 'canal Mesa de Partes') "
            "WHERE de_fabrica LIKE 'canal-recibidos%' AND nombre LIKE '%canal Recibidos%'",
            # La bandeja de salida durable (fase 10.2b, 2026-10-20): lo emitido antes se da por repartido (sus reglas
            # ya corrieron); desde aquí, cada evento nuevo nace pendiente y el repartidor lo entrega al bus.
            "ALTER TABLE eventos_sistema ADD COLUMN IF NOT EXISTS repartido_en timestamptz DEFAULT now()",
            "ALTER TABLE eventos_sistema ALTER COLUMN repartido_en DROP DEFAULT",
            "ALTER TABLE eventos_sistema ADD COLUMN IF NOT EXISTS intentos_reparto integer NOT NULL DEFAULT 0",
            "ALTER TABLE eventos_sistema ADD COLUMN IF NOT EXISTS error_reparto text NOT NULL DEFAULT ''",
            "CREATE INDEX IF NOT EXISTS ix_eventos_sistema_por_repartir ON eventos_sistema (id) WHERE repartido_en IS NULL",
            # Los momentos que se marcan mientras se graba una reunión (2026-12-24).
            "ALTER TABLE reuniones ADD COLUMN IF NOT EXISTS marcas json NOT NULL DEFAULT '[]'",
            *INDICE_DE_TEXTO,
        ):
            await conexion.execute(text(indice))
    async with SesionAsincrona() as sesion:
        await sembrar(sesion)
    async with SesionAsincrona() as sesion:
        from app.servicios import avisos_chat
        from app.servicios import eventos_sistema

        await eventos_sistema.sembrar_fabrica(sesion)
        # Los temas del chat los siembra el chat al arrancar (su manifiesto, Rimay R2).
        # Una vez: lo publicado antes del 2026-10-18 pasa al formato del equipo (idempotente por ajuste; lo compone
        # Qillqa y lo aplica el chat por su contrato).
        try:
            await avisos_chat.redactar_avisos_viejos(sesion)
        except Exception:  # noqa: BLE001  un fallo aquí no impide arrancar
            logging.getLogger("qillqa.chat").exception("No se pudieron reescribir los avisos viejos del chat")
            await sesion.rollback()
    # Las tareas en segundo plano de cada módulo (Telegram, OpenProject, recordatorios, programación del día)
    # las declara su manifiesto y las lanza el anfitrión (app/plataforma.py); un fallo allá no toca la API.
    await plataforma.anfitrion.arrancar()
    yield
    await plataforma.anfitrion.detener()


app = FastAPI(
    title=config.nombre_sistema,
    description=(
        "API de Qillqa, gestión documental. "
        "El formato de los documentos lo define el Marco Documental "
        "(LaTeX); esta API gestiona contenido, numeracion, estados, "
        "versiones y usuarios."
    ),
    version=VERSION,
    lifespan=ciclo_de_vida,
    # Sin el esquema público (AD-04): solo con DOCUMENTACION_API=1 (config.py::documentacion_api).
    docs_url="/docs" if config.documentacion_api else None,
    redoc_url="/redoc" if config.documentacion_api else None,
    openapi_url="/openapi.json" if config.documentacion_api else None,
)

# Módulos apagados desde Administración (2026-10-18): su API responde 403 `modulo_apagado`.
app.add_middleware(modulos.GuardianModulos)

# Lo que un equipo sube al volver el servidor, una sola vez aunque lo repita (2026-12-25).
app.add_middleware(CambiosRepetidos)

# Respuestas comprimidas (2026-11-07): `vite preview` comprime sus archivos pero no lo que pasa por su proxy, y el
# directorio completo (≈ 5 MB de JSON) viajaba entero por el enlace en cada guardado. Las respuestas parciales (206)
# nunca se comprimen; los PDF, como imágenes y videos, ya vienen comprimidos.
app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=6,
                   exclude_content_types=(*DEFAULT_EXCLUDED_CONTENT_TYPES, "application/pdf"))

# Los módulos se montan por su manifiesto (fase 10.2, contrato de Tiqsi): app/plataforma.py dice qué routers
# trae cada uno y en qué orden; tests/test_linea_base.py vigila que nada cambie (rutas, acceso y precedencia).
plataforma.anfitrion.montar(app)
