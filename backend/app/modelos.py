"""Modelos de la base de datos de Qillqa.

Los de Gestión documental, Proyectos de ley y la Semana de representación (Qillqasqa) viven en app/modelos_qillqasqa.py
desde la fase 10.2b (Q5a, 2026-10-21), con su Base propia.

Todas las tablas centrales llevan despacho_id y periodo desde el dia 1
(multi-despacho futuro). El contenido del documento es JSON de TipTap
(JSONB): la fuente de verdad del contenido, nunca LaTeX.
"""

from datetime import datetime

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Usuario(Base):
    __tablename__ = "usuarios"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre_usuario: Mapped[str] = mapped_column(String(50), unique=True)
    nombre_completo: Mapped[str] = mapped_column(String(120))
    # Datos de la persona (Edison 2026-09-05): nombres y apellidos por
    # separado —de ahí salen el correo institucional y el usuario—, DNI (clave
    # inicial de un solo uso), correo y cargo. `nombre_completo` se mantiene
    # como «nombres apellidos» para todo lo que ya lo usa (bitácora, bandeja).
    nombres: Mapped[str] = mapped_column(String(80), default="")
    apellidos: Mapped[str] = mapped_column(String(80), default="")
    dni: Mapped[str] = mapped_column(String(15), default="")
    email: Mapped[str] = mapped_column(String(120), default="")
    cargo: Mapped[str] = mapped_column(String(120), default="")
    # Su ficha en el DIRECTORIO (2026-10-10): la cuenta manda; al cambiar nombre, cargo o correo
    # aquí, la persona del directorio se pone al día (servicios/cuentas.py::sincronizar_persona).
    persona_id: Mapped[int | None] = mapped_column(ForeignKey("personas.id", ondelete="SET NULL"), nullable=True)
    # PERFIL (2026-10-12, servicios/perfil.py): celular peruano de 9 dígitos, la foto (ruta
    # relativa a la raíz documental, `chat/perfiles/u<id>-<sha8>.jpg`) y «Info» como en WhatsApp.
    telefono: Mapped[str] = mapped_column(String(20), default="")
    foto: Mapped[str] = mapped_column(String(200), default="")
    acerca: Mapped[str] = mapped_column(String(140), default="")
    clave_hash: Mapped[str] = mapped_column(String(200))
    # administrador | secretaria | asesor | diputado | prensa | invitado
    rol: Mapped[str] = mapped_column(String(20), default="secretaria")
    activo: Mapped[bool] = mapped_column(default=True)
    # Presencia (2026-10-19): si los demás ven su estado en línea; el administrador lo ve siempre.
    mostrar_presencia: Mapped[bool] = mapped_column(default=True)
    # La clave vigente es TEMPORAL: la puso el administrador al crear la cuenta
    # o al restablecerla, y viajó por WhatsApp o correo. Mientras esta marca
    # esté puesta, el sistema NO deja usar nada hasta cambiarla (Edison
    # 2026-09-05). Se apaga sola cuando la persona elige su propia clave.
    debe_cambiar_clave: Mapped[bool] = mapped_column(default=False)
    # Último latido de la persona (servicios/presencia.py), para «visto hace
    # 3 h» en la lista del equipo. Se escribe como mucho cada 2 minutos.
    ultima_actividad: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Cuándo confirmó sus datos en el paso de bienvenida (2026-10-18). NULL: todavía no; mientras
    # tanto el sistema no deja seguir (428 `datos_pendientes`), salvo a los cargos exceptuados
    # (servicios/perfil.py::pide_bienvenida). Quien administra puede volver a pedirlos.
    datos_completos_en: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class SolicitudClave(Base):
    """Alguien pulsó «¿Olvidaste tu contraseña?» en la pantalla de inicio.

    El sistema no tiene correo de los usuarios (ni servidor de envío), así que
    no hay recuperación por enlace: lo que hay es un AVISO al administrador,
    que restablece la cuenta a su clave inicial y se lo comunica por donde ya
    se hablan. La solicitud se guarda aunque el usuario no exista —así el
    formulario responde siempre lo mismo y nadie puede averiguar qué cuentas
    hay probando nombres— y en ese caso `usuario_id` queda en NULL.
    """

    __tablename__ = "solicitudes_clave"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Lo que la persona escribió, tal cual (puede no corresponder a nadie).
    nombre_usuario: Mapped[str] = mapped_column(String(50))
    usuario_id: Mapped[int | None] = mapped_column(
        ForeignKey("usuarios.id"), nullable=True
    )
    nota: Mapped[str] = mapped_column(Text, default="")
    atendida: Mapped[bool] = mapped_column(default=False)
    atendida_por: Mapped[int | None] = mapped_column(
        ForeignKey("usuarios.id"), nullable=True
    )
    atendida_en: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Ajuste(Base):
    """Ajustes de la entidad (clave -> JSON). Hoy: formato predeterminado
    por tipo documental («convertir a predeterminado» del panel Formato),
    bajo la clave fmt_defecto_<tipo>."""

    __tablename__ = "ajustes"

    despacho_id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    clave: Mapped[str] = mapped_column(String(60), primary_key=True)
    valor: Mapped[dict] = mapped_column(JSONB, default=dict)


class Consolidado(Base):
    """Una CONFIGURACIÓN de consolidado guardada con nombre (2026-11-08; servicios/consolidados.py): la fuente, las columnas,
    los filtros, el orden, la agrupación y el cruce, tal como el motor la ejecuta con datos frescos cada vez. `predefinido`
    recuerda de cuál nació; `compartido` la deja ver a todo el despacho (si no, solo a quien la guardó)."""

    __tablename__ = "consolidados"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(200))
    descripcion: Mapped[str] = mapped_column(Text, default="")
    configuracion: Mapped[dict] = mapped_column(JSONB, default=dict)
    predefinido: Mapped[str] = mapped_column(String(60), default="")
    compartido: Mapped[bool] = mapped_column(default=True)
    creado_por: Mapped[int | None] = mapped_column(Integer, nullable=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ConsolidadoDocumento(Base):
    """El CONSOLIDADO DE UNA TABLA DE UN DOCUMENTO (2026-11-12; servicios/consolidados_documento.py). Edison: «los documentos
    que usan consolidados quedan vinculados al consolidado que los generó… en los dos sentidos». Uno por tabla: nace copiado de
    una plantilla (`origen`: «predefinido:<clave>» o «guardado:<id>») y desde entonces es solo de ese documento. La
    CONFIGURACIÓN es la única verdad; la tabla del documento (nodo `table` con `consolidado` = id y `consolidado_version`) es
    su salida. `excluidos`: las filas quitadas a mano desde el documento; `tabla`: rótulos de columna, total y numeración.
    `version` sube con cada cambio, venga de Consolidados o del documento. `congelado`: el documento se firmó y su tabla es
    ya una foto."""

    __tablename__ = "consolidados_documento"

    id: Mapped[int] = mapped_column(primary_key=True)
    documento: Mapped[str] = mapped_column(String(40), index=True)
    nombre: Mapped[str] = mapped_column(String(200))
    configuracion: Mapped[dict] = mapped_column(JSONB, default=dict)
    tabla: Mapped[dict] = mapped_column(JSONB, default=dict)
    excluidos: Mapped[list] = mapped_column(JSONB, default=list)
    origen: Mapped[str] = mapped_column(String(80), default="")
    # El TEMA del laboratorio en que se ve (el `caso` de esquemas/consolidados.yml: «1» proyectos de inversión, «5» proyectos de ley).
    tema: Mapped[str] = mapped_column(String(20), default="", index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    congelado: Mapped[bool] = mapped_column(default=False)
    creado_por: Mapped[int | None] = mapped_column(Integer, nullable=True)
    actualizado_por: Mapped[int | None] = mapped_column(Integer, nullable=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ConsultaGuardada(Base):
    """Una CONSULTA del panel común de filtros guardada con nombre (2026-11-10; fase 2 del plan de los filtros; api/consultas.py):
    lo elegido en las facetas de una `vista` («oficio_varios_cui», «recibidos»…), tal como `@qillqa/tiqsi` lo arma
    (`Seleccion` de web/src/facetas.ts). Se vuelve a aplicar sobre los datos de ese momento; `compartido` la deja ver a todo el
    despacho (si no, solo a quien la guardó)."""

    __tablename__ = "consultas_guardadas"

    id: Mapped[int] = mapped_column(primary_key=True)
    vista: Mapped[str] = mapped_column(String(80), index=True)
    nombre: Mapped[str] = mapped_column(String(200))
    seleccion: Mapped[dict] = mapped_column(JSONB, default=dict)
    compartido: Mapped[bool] = mapped_column(default=True)
    creado_por: Mapped[int | None] = mapped_column(Integer, nullable=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class PromptFavorito(Base):
    """Los FAVORITOS de cada cuenta en el Generador de prompts (2026-11-10; fase 6 del plan de los filtros; api/pegar.py), como
    la estrella del directorio (`contactos_favoritos`): `clave` es la de la entrada del catálogo («analisis-documental:pedido»).
    Cada persona tiene los suyos; un favorito cuyo prompt ya no está en el catálogo simplemente no se ve."""

    __tablename__ = "prompts_favoritos"

    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), primary_key=True)
    clave: Mapped[str] = mapped_column(String(120), primary_key=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PromptPropio(Base):
    """Un PROMPT DEL EQUIPO agregado desde el Generador de prompts (2026-11-10; fase 6 del plan de los filtros; api/pegar.py).
    Edison eligió guardarlo en la base de Qillqa y no en el repositorio de prompts: entra al catálogo como «Del equipo»
    (clave `propio:<id>`) con su categoría, su finalidad y la pantalla donde se usa (`ruta`), y se copia como los demás.
    `version` sube cada vez que se cambia el texto. Lo cambia o lo quita quien lo agregó o un administrador."""

    __tablename__ = "prompts_propios"

    id: Mapped[int] = mapped_column(primary_key=True)
    categoria: Mapped[str] = mapped_column(String(40))
    nombre: Mapped[str] = mapped_column(String(200))
    finalidad: Mapped[str] = mapped_column(Text, default="")
    texto: Mapped[str] = mapped_column(Text)
    ruta: Mapped[str] = mapped_column(String(200), default="")
    version: Mapped[int] = mapped_column(Integer, default=1)
    creado_por: Mapped[int | None] = mapped_column(Integer, nullable=True)
    actualizado_por: Mapped[int | None] = mapped_column(Integer, nullable=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Credencial(Base):
    """Usuario y clave de una cuenta (mesas de partes y otros sitios; módulo Contraseñas, 2026-10-08): la clave va CIFRADA
    (servicios/boveda.py) y solo se descifra a pedido, con registro en AccesoCredencial."""

    __tablename__ = "credenciales"

    id: Mapped[int] = mapped_column(primary_key=True)
    institucion_id: Mapped[int | None] = mapped_column(ForeignKey("instituciones.id"), nullable=True)
    nombre: Mapped[str] = mapped_column(String(200), default="")
    url: Mapped[str] = mapped_column(String(500), default="")
    usuario: Mapped[str] = mapped_column(String(200), default="")
    clave_cifrada: Mapped[str] = mapped_column(Text, default="")
    notas: Mapped[str] = mapped_column(Text, default="")
    # Módulo Contraseñas (2026-10-08): agrupar, marcar y saber cuándo se usó.
    categoria: Mapped[str] = mapped_column(String(60), default="")
    # Formas de ingreso del MISMO sitio (Edison 2026-10-08: «con DNI, con correo… agrupados, no
    # en varias cuentas»): [{id, tipo, usuario, cifrada}]. La primera se copia en usuario y
    # clave_cifrada (api/contrasenas.py, `sincronizar`).
    ingresos: Mapped[list] = mapped_column(JSONB, default=list)
    favorita: Mapped[bool] = mapped_column(default=False)
    ultimo_uso: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado_por: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id"), nullable=True)
    actualizado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class AccesoCredencial(Base):
    """Quién vio o copió la clave de una mesa de partes y cuándo (solo se agrega)."""

    __tablename__ = "accesos_credencial"

    id: Mapped[int] = mapped_column(primary_key=True)
    credencial_id: Mapped[int] = mapped_column(ForeignKey("credenciales.id", ondelete="CASCADE"))
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id"))
    accion: Mapped[str] = mapped_column(String(20), default="revelar")
    en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# --------------------------- Directorio institucional --------------------
# Base de datos de referencia (instituciones, personas y sus enlaces) que
# alimenta el autocompletado del formulario. Es NACIONAL (compartida, sin
# despacho_id): un dato se registra una vez y se reutiliza en todos los
# documentos. Se siembra desde ~/Documents/bookmarks (ver servicios/directorio).


class Institucion(Base):
    """Entidad del directorio: ministerio, GORE, municipalidad, organismo,
    universidad, etc. Jerárquica por `parent_id` (Perú → Ministerio →
    Viceministerio → Dirección → Oficina)."""

    __tablename__ = "instituciones"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(300))
    siglas: Mapped[str] = mapped_column(String(60), default="")
    # ministerio | poder | autonomo | organismo | regulador | region |
    # municipalidad | universidad | empresa | direccion | oficina | otro
    tipo: Mapped[str] = mapped_column(String(40), default="otro")
    sector: Mapped[str] = mapped_column(String(80), default="")
    nivel_gobierno: Mapped[str] = mapped_column(String(20), default="")  # nacional|regional|local
    # Jerarquía: institución padre (nullable = raíz).
    parent_id: Mapped[int | None] = mapped_column(
        ForeignKey("instituciones.id"), nullable=True
    )
    # Clasificación del órgano en el ROF (organigrama): alta_direccion |
    # organo_linea | organo_apoyo | organo_asesoramiento | organo_control |
    # organo_resolutivo | organo_desconcentrado | unidad_organica | programa |
    # proyecto | adscrito | comision | "" (entidad raíz).
    categoria: Mapped[str] = mapped_column(String(40), default="")
    # Orden del nodo entre sus hermanos (según el organigrama oficial).
    orden: Mapped[int] = mapped_column(Integer, default=0)
    # Procedencia del dato (actualización periódica del organigrama):
    fuente: Mapped[str] = mapped_column(String(200), default="")
    url_fuente: Mapped[str] = mapped_column(Text, default="")
    fecha_consulta: Mapped[str] = mapped_column(String(20), default="")
    # Norma que aprueba la estructura (ROF/resolución), cuando corresponda.
    norma: Mapped[str] = mapped_column(String(300), default="")
    region: Mapped[str] = mapped_column(String(80), default="")
    # Lugar por ubigeo (2026-10-27, servicios/ubigeo.py): departamento, provincia y distrito del catálogo INEI, el centro
    # poblado si aplica y el código del nivel conocido (`050000`, `050100`, `050101`). `region` queda como el departamento
    # (lo que leen el buscador y los organigramas); `direccion`, más abajo, es la dirección exacta.
    departamento: Mapped[str] = mapped_column(String(60), default="", server_default="")
    provincia: Mapped[str] = mapped_column(String(60), default="", server_default="")
    distrito: Mapped[str] = mapped_column(String(80), default="", server_default="")
    centro_poblado: Mapped[str] = mapped_column(String(120), default="", server_default="")
    ubigeo: Mapped[str] = mapped_column(String(6), default="", server_default="")
    url_oficial: Mapped[str] = mapped_column(Text, default="")
    url_mesa_partes: Mapped[str] = mapped_column(Text, default="")
    # Para el directorio completo de las entidades (2026-10-28, Edison: «agregar los cuatro»; todo vive en el Directorio,
    # nada en Excel): el HORARIO de atención de la sede y de su mesa de partes presencial; el CORREO de la mesa de partes
    # virtual, aparte del `email` general; la PROCEDENCIA de cada dato (lista de {campo, url, fecha, confirmar}: de
    # dónde salió y cuándo, y si falta confirmarlo; `fuente`, `url_fuente` y `fecha_consulta` siguen siendo la general) y
    # los PENDIENTES de la entidad ({falta: [campos], confirmar: [campos], nota}). Los dos últimos llegan por la API.
    horario: Mapped[str] = mapped_column(String(200), default="", server_default="")
    email_mesa_partes: Mapped[str] = mapped_column(String(200), default="", server_default="")
    procedencia: Mapped[list] = mapped_column(JSONB, default=list, server_default="[]")
    pendientes: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    # Cómo RECIBE documentos la entidad cuando no tiene mesa de partes virtual (2026-10-10,
    # Edison: «algunos solo tienen WhatsApp, un correo o atención presencial»):
    # canal = virtual | correo | whatsapp | presencial | otro; dato = el correo, el número, la
    # dirección u horario; nota = lo que hay que saber («llevar dos copias», «solo mañanas»).
    recepcion_canal: Mapped[str] = mapped_column(String(20), default="")
    recepcion_dato: Mapped[str] = mapped_column(String(300), default="")
    recepcion_nota: Mapped[str] = mapped_column(Text, default="")
    email: Mapped[str] = mapped_column(String(200), default="")
    telefono: Mapped[str] = mapped_column(String(80), default="")
    direccion: Mapped[str] = mapped_column(Text, default="")
    # RUC de la entidad: hace falta para trámites administrativos (boletos,
    # facturación, mesas de partes). Pedido de Edison 2026-09-04.
    ruc: Mapped[str] = mapped_column(String(20), default="")
    activo: Mapped[bool] = mapped_column(default=True)
    notas: Mapped[str] = mapped_column(Text, default="")
    # Origen del registro: 'import' (sembrado), 'manual' (creado por el usuario).
    origen: Mapped[str] = mapped_column(String(20), default="manual")
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    actualizado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Persona(Base):
    """Autoridad o funcionario ligado a una institución y un cargo. Al cambiar
    la autoridad se edita este registro (los documentos anteriores conservan su
    dato; los nuevos toman el vigente)."""

    __tablename__ = "personas"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(200))
    cargo: Mapped[str] = mapped_column(String(200), default="")
    tratamiento: Mapped[str] = mapped_column(String(40), default="")  # Señor/Señora/…
    institucion_id: Mapped[int | None] = mapped_column(
        ForeignKey("instituciones.id"), nullable=True
    )
    email: Mapped[str] = mapped_column(String(200), default="")
    # Correo alterno (personal) cuando el institucional no es el de uso diario.
    email_alterno: Mapped[str] = mapped_column(String(200), default="")
    telefono: Mapped[str] = mapped_column(String(80), default="")
    # Contacto ampliado (pedido de Edison 2026-09-04): el celular es el dato
    # que más se usa en el despacho, y el ANEXO es la vía interna del Congreso.
    celular: Mapped[str] = mapped_column(String(80), default="")
    anexo: Mapped[str] = mapped_column(String(20), default="")
    # Oficina / sede física (p. ej. «Jr. Carabaya, 4.º piso» o «edificio
    # Roberto Ramírez del Villar, oficina 403»).
    oficina: Mapped[str] = mapped_column(String(200), default="")
    # Área o unidad dentro de la institución, cuando el cargo no la nombra.
    area: Mapped[str] = mapped_column(String(200), default="")
    activo: Mapped[bool] = mapped_column(default=True)
    notas: Mapped[str] = mapped_column(Text, default="")
    origen: Mapped[str] = mapped_column(String(20), default="manual")
    # Contactos como Google Contacts (2026-10-13, servicios/contactos.py): la foto (ruta relativa a
    # la raíz documental, `directorio/fotos/p<id>-<sha8>.jpg`) y las ETIQUETAS o grupos del equipo
    # («Prensa», «Comisión de Educación», «Gobierno regional»), que sirven para filtrar y exportar.
    foto: Mapped[str] = mapped_column(String(200), default="", server_default="")
    etiquetas: Mapped[list] = mapped_column(JSONB, default=list, server_default="[]")
    # Registro de visitas y gremios (2026-10-22, la secretaria: «un registro de visitas con nombre, número y otros datos;
    # uno o dos celulares de cada gremio, barriada, sindicato o persona sola»): de DÓNDE es (provincia o distrito, para
    # agrupar por lugar) y la ORGANIZACIÓN que no está en el directorio de instituciones (el sindicato, el consejo
    # estudiantil, la junta vecinal). Las visitas, en `visitas_contacto`.
    lugar: Mapped[str] = mapped_column(String(120), default="", server_default="")
    organizacion: Mapped[str] = mapped_column(String(200), default="", server_default="")
    # Lugar por ubigeo (2026-10-27, servicios/ubigeo.py; Edison: «departamento, provincia, distrito, centro poblado si aplica y
    # dirección exacta si aplica»): los campos de verdad, con el código INEI del nivel conocido. `lugar` pasa a ser el texto
    # DERIVADO «Departamento, Provincia, Distrito[, Centro poblado][, dirección]», recalculado al guardar, que siguen leyendo
    # la bandeja, los filtros, la búsqueda y las exportaciones.
    departamento: Mapped[str] = mapped_column(String(60), default="", server_default="")
    provincia: Mapped[str] = mapped_column(String(60), default="", server_default="")
    distrito: Mapped[str] = mapped_column(String(80), default="", server_default="")
    centro_poblado: Mapped[str] = mapped_column(String(120), default="", server_default="")
    direccion: Mapped[str] = mapped_column(String(200), default="", server_default="")
    ubigeo: Mapped[str] = mapped_column(String(6), default="", server_default="")
    # Ficha de contacto más fina (2026-10-23, Edison: «dos campos, uno nombre y otro apellido; puede tener dos números;
    # lo que estudia es distinto de su cargo»): NOMBRES y APELLIDOS por separado (`nombre` sigue siendo el nombre completo
    # que usan los documentos: se arma con los dos), un SEGUNDO CELULAR y la FORMACIÓN (la carrera o escuela profesional:
    # Economía, Administración, Educación secundaria). La organización (el consejo estudiantil, el sindicato) va aparte de
    # la institución donde está (la UNSCH, el pedagógico).
    nombres: Mapped[str] = mapped_column(String(100), default="", server_default="")
    apellidos: Mapped[str] = mapped_column(String(100), default="", server_default="")
    celular2: Mapped[str] = mapped_column(String(80), default="", server_default="")
    formacion: Mapped[str] = mapped_column(String(200), default="", server_default="")
    # El DNI (2026-12-21, Edison, al pasar las hojas de asistencia de la Semana de Representación: «su DNI debe estar
    # registrado en Qillqa, pero no en el PDF»): 8 dígitos o vacío (`contactos.validar_dni`). Es un dato personal: se ve
    # en la ficha y sirve para hallar repetidos, pero no sale en la vCard, en los PDF ni en los listados.
    dni: Mapped[str] = mapped_column(String(8), default="", server_default="")
    # Las SIGLAS de la organización aparte de su nombre completo (2026-10-27, Edison: «nombre completo y su sigla en otro
    # campo; no podemos combinar esos datos»), como `siglas` de la institución.
    organizacion_siglas: Mapped[str] = mapped_column(String(40), default="", server_default="")
    # El CARGO en la organización aparte del cargo en la institución (2026-10-27, Edison: «en la institución puede tener un
    # cargo y en la organización otro»): `cargo` es el de la institución (lo que leen los oficios y las reglas de copia);
    # este, el del sindicato, frente o asociación («Secretario general»).
    organizacion_cargo: Mapped[str] = mapped_column(String(120), default="", server_default="")
    # Repetidos (2026-10-23, servicios/repetidos.py): la ficha que se unió a otra queda inactiva y apunta a la que quedó
    # (lo que la cita por número la sigue encontrando).
    unido_a: Mapped[int | None] = mapped_column(Integer, nullable=True)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    actualizado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class ContactoFavorito(Base):
    """Los FAVORITOS de cada cuenta en el directorio (2026-10-13), como la estrella de Google
    Contacts: salen arriba de la lista. Cada persona del equipo tiene los suyos."""

    __tablename__ = "contactos_favoritos"

    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), primary_key=True)
    persona_id: Mapped[int] = mapped_column(ForeignKey("personas.id", ondelete="CASCADE"), primary_key=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ContactoDestacado(Base):
    """Los DESTACADOS de cada cuenta (2026-10-27, Edison: «resaltar un contacto respecto de su grupo, sin que suba a
    Favoritos ni se mueva del orden A–Z»): un favorito de segundo nivel que solo se ve dentro de su grupo. Cada
    persona del equipo tiene los suyos."""

    __tablename__ = "contactos_destacados"

    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), primary_key=True)
    persona_id: Mapped[int] = mapped_column(ForeignKey("personas.id", ondelete="CASCADE"), primary_key=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PropuestaContacto(Base):
    """Lo que el teléfono de alguien del equipo propone al Directorio (2026-12-21, Edison: «del teléfono a Qillqa»; docs/decisiones.md
    §Contactos y calendario en el teléfono): un contacto nuevo o una corrección guardados en la cuenta «Qillqa» de sus contactos. Queda
    POR REVISAR hasta que alguien del equipo lo acepta (entra al Directorio por el camino de siempre, con su validación y su
    bitácora) o lo rechaza; el Directorio no se toca antes. `ref` es el contacto en ese teléfono («<teléfono>:<id>»): si vuelve a
    cambiar mientras está por revisar, se pone al día la misma propuesta. `cambios`: lo que propone, en el vocabulario de los
    contactos (nombres, apellidos, nombre, cargo, institucion, telefonos, correos); `antes`: lo que el teléfono tenía de esa ficha."""

    __tablename__ = "propuestas_contacto"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), index=True)
    ref: Mapped[str] = mapped_column(String(80))
    persona_id: Mapped[int | None] = mapped_column(Integer, nullable=True)   # None: un contacto nuevo
    cambios: Mapped[dict] = mapped_column(JSONB, default=dict)
    antes: Mapped[dict] = mapped_column(JSONB, default=dict)
    estado: Mapped[str] = mapped_column(String(20), default="por_revisar", index=True)   # por_revisar | aceptada | rechazada
    motivo: Mapped[str] = mapped_column(Text, default="")
    resuelta_por: Mapped[int | None] = mapped_column(Integer, nullable=True)
    resuelta_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    creada_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizada_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class VisitaContacto(Base):
    """Una VISITA a la entidad (2026-10-22): quién vino, cuándo, a qué y dónde se le atendió («Oficina de la región»,
    «Semana de representación»…). El registro de visitas del Directorio y la ficha de cada contacto la leen; se exporta
    a Excel."""

    __tablename__ = "visitas_contacto"

    id: Mapped[int] = mapped_column(primary_key=True)
    persona_id: Mapped[int] = mapped_column(ForeignKey("personas.id", ondelete="CASCADE"), index=True)
    fecha: Mapped[str] = mapped_column(String(10))  # AAAA-MM-DD, como el resto de la plataforma
    motivo: Mapped[str] = mapped_column(Text, default="")
    donde: Mapped[str] = mapped_column(String(120), default="")
    registrado_por: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Enlace(Base):
    """Enlace institucional (mesa de partes, portal oficial, transparencia,
    funcionarios, datos, etc.) asociado a una institución. Uno-a-muchos."""

    __tablename__ = "enlaces_institucionales"

    id: Mapped[int] = mapped_column(primary_key=True)
    institucion_id: Mapped[int] = mapped_column(ForeignKey("instituciones.id"))
    # mesa_partes | oficial | transparencia | funcionarios | seguimiento |
    # datos | servicio | otro
    tipo: Mapped[str] = mapped_column(String(40), default="otro")
    url: Mapped[str] = mapped_column(Text)
    etiqueta: Mapped[str] = mapped_column(String(200), default="")
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Notificacion(Base):
    """Aviso PERSONAL dentro del sistema (Edison 2026-09-05): «te observaron el
    documento», «subsanaron tu observación, revísala», «dieron conformidad».
    No hay correo ni mensajería externa: la campana de la bandeja los muestra
    y quedan como leídos al abrirlos. Es trazabilidad, no chat: nunca se
    borran, solo se marcan leídos."""

    __tablename__ = "notificaciones"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id"))
    # El documento es de Gestión documental (Qillqasqa Q5a): su número, sin clave foránea.
    documento_id: Mapped[int | None] = mapped_column(
        Integer, nullable=True
    )
    # observacion | subsanacion | conformidad | reapertura | indicacion
    # Aviso de un PROYECTO (mención, tarea, fase) en vez de un documento.
    proyecto_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    tipo: Mapped[str] = mapped_column(String(20), default="")
    texto: Mapped[str] = mapped_column(Text)
    # Dónde se hace el trabajo, dentro del proyecto (2026-10-01): «parte:<clave>»,
    # «tarea:<id>», «fase:<id>», «conversacion», «resumen». Abrir el aviso lleva
    # ahí directamente, sin buscar.
    destino: Mapped[str] = mapped_column(String(80), default="")
    leida: Mapped[bool] = mapped_column(default=False)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Anuncio(Base):
    """Aviso a TODOS que pide una acción (2026-10-05): «llegó una actualización,
    recargue». Sale en el centro de la pantalla de cada persona con un solo botón;
    cada navegador recuerda el último que vio. Uno vigente a la vez: publicar uno
    nuevo retira el anterior. Nunca se borran (trazabilidad)."""

    __tablename__ = "anuncios"

    id: Mapped[int] = mapped_column(primary_key=True)
    texto: Mapped[str] = mapped_column(String(300))
    # recargar | entendido — el botón que se ofrece.
    accion: Mapped[str] = mapped_column(String(20), default="entendido")
    autor_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id"), nullable=True)
    activo: Mapped[bool] = mapped_column(default=True)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    vence_en: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class OpEnlace(Base):
    """Un elemento de Qillqa reflejado en OpenProject (2026-10-02).

    `clave` es el localizador estable que también se escribe en el campo «Ruta en
    disco» del paquete de trabajo (`qillqa:doc:12`, `qillqa:pl:3`, `qillqa:pl-fase:40`,
    `qillqa:pl-tarea:7`): el mismo que usaba el puente de `openproject/`, así lo ya
    sincronizado se reconoce y no se duplica. `huella` resume lo último enviado:
    si no cambia, no se vuelve a escribir. `op_cerrado` recuerda el último estado
    visto en OpenProject para devolver a Qillqa solo lo que cambió ALLÁ."""

    __tablename__ = "op_enlaces"

    id: Mapped[int] = mapped_column(primary_key=True)
    clave: Mapped[str] = mapped_column(String(60), unique=True)
    wp_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    huella: Mapped[str] = mapped_column(String(64), default="")
    op_cerrado: Mapped[bool | None] = mapped_column(nullable=True)
    error: Mapped[str] = mapped_column(Text, default="")
    intentos: Mapped[int] = mapped_column(Integer, default=0)
    sincronizado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class OpAsignacionVista(Base):
    """Asignaciones de OpenProject ya avisadas en la campana de Qillqa: un paquete
    asignado a una persona se avisa una vez, no en cada revisión."""

    __tablename__ = "op_asignaciones_vistas"
    __table_args__ = (UniqueConstraint("wp_id", "op_usuario_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    wp_id: Mapped[int] = mapped_column(Integer)
    op_usuario_id: Mapped[int] = mapped_column(Integer)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# AlbumFoto y Foto viven desde el 2026-10-19 en la base propia de la Mediateca (app/modelos_mediateca.py); desde la
# fase 10.2b nadie fuera de la Mediateca los importa: se piden por «medios.v2» (servicios/fototeca_contrato.py).


class Pegado(Base):
    """Un resultado de prompt pegado en el sistema y aplicado (2026-10-11; servicios/pegado,
    `docs/plataforma/propuesta-automatizacion.md` §3.4). Es la trazabilidad del mecanismo
    común: el texto íntegro que se pegó, el `tipo` del contrato, lo que el sistema propuso
    y lo que la persona aceptó, sobre qué entidad (`entrada:12`, `evento:7`, `doc:95`,
    `sr:2`) y quién. Nunca se borra; se lee desde el historial de la entidad. La IA la usa
    la persona fuera del sistema: aquí solo queda lo que trajo."""

    __tablename__ = "pegados"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)
    tipo: Mapped[str] = mapped_column(String(60), index=True)
    version: Mapped[int] = mapped_column(default=1)
    fuente: Mapped[str] = mapped_column(String(20), default="yaml")   # yaml | rotulos
    texto: Mapped[str] = mapped_column(Text, default="")
    campos_propuestos: Mapped[dict] = mapped_column(JSONB, default=dict)
    campos_aplicados: Mapped[dict] = mapped_column(JSONB, default=dict)
    # Lo que la persona rechazó o dejó en duda, para aprender qué falla del prompt.
    rechazados: Mapped[list] = mapped_column(JSONB, default=list)
    entidad: Mapped[str] = mapped_column(String(80), default="", index=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PersonaCambio(Base):
    """El historial de cambios de una ficha del Directorio (2026-12-13, Edison: «la fecha y hora de la última
    actualización de los datos, como su número, su nombre… y su opción de historial de cambios»): quién cambió qué y
    cuándo. `cambios` es {campo: [antes, después]}; solo se anota lo que de verdad cambió."""

    __tablename__ = "persona_cambios"

    id: Mapped[int] = mapped_column(primary_key=True)
    persona_id: Mapped[int] = mapped_column(Integer, index=True)
    en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    por: Mapped[int | None] = mapped_column(Integer, nullable=True)
    por_nombre: Mapped[str] = mapped_column(String(200), default="")
    cambios: Mapped[dict] = mapped_column(JSONB, default=dict)


class EventoSistema(Base):
    """Un hecho del sistema que otros módulos pueden escuchar (2026-10-12, fase 7;
    `docs/plataforma/propuesta-automatizacion.md` §4): «se registró un recibido», «se numeró un
    documento», «se agendó un evento». Lo emite el módulo dentro de su transacción
    (`servicios/eventos_sistema.emitir`) con una `clave` única de idempotencia: un mismo hecho
    nunca produce dos acciones. `acciones` anota lo que las reglas hicieron con él."""

    __tablename__ = "eventos_sistema"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(60), index=True)
    entidad: Mapped[str] = mapped_column(String(80), index=True, default="")
    datos: Mapped[dict] = mapped_column(JSONB, default=dict)
    clave: Mapped[str] = mapped_column(String(160), unique=True)
    emitido_por: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)
    acciones: Mapped[list] = mapped_column(JSONB, default=list)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    procesado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # La bandeja de salida durable (fase 10.2b, 2026-10-20; servicios/eventos_bandeja.py): el repartidor del
    # anfitrión entrega el evento al bus de Tiqsi, para los módulos que lo escuchan, y anota cuándo o por qué no.
    repartido_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    intentos_reparto: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    error_reparto: Mapped[str] = mapped_column(Text, default="", server_default="")


class ReglaEvento(Base):
    """Qué hacer cuando ocurre un evento del sistema (2026-10-12, fase 7): una fila por regla,
    editable en Administración → Reglas y siempre apagable (lo automático se muestra y se puede
    apagar). `condicion` es un mapa simple {campo: valor} sobre `datos` del evento (vacío = siempre);
    `accion`: 'notificar' (a `destino`: responsable | autor | equipo | rol:<rol> | usuario:<id>),
    'tarea' (crea una tarea para `destino` con `texto` como título) o 'publicar' (en el canal
    `destino` del chat, fase 8). `texto` es una plantilla con {campos} del evento. Las de fábrica
    (`de_fabrica`) se siembran una vez y no se vuelven a crear si alguien las borra."""

    __tablename__ = "reglas_evento"

    id: Mapped[int] = mapped_column(primary_key=True)
    evento: Mapped[str] = mapped_column(String(60), index=True)
    nombre: Mapped[str] = mapped_column(String(160), default="")
    condicion: Mapped[dict] = mapped_column(JSONB, default=dict)
    accion: Mapped[str] = mapped_column(String(20), default="notificar")
    destino: Mapped[str] = mapped_column(String(120), default="responsable")
    texto: Mapped[str] = mapped_column(Text, default="")
    activa: Mapped[bool] = mapped_column(default=True)
    de_fabrica: Mapped[str] = mapped_column(String(60), default="")   # clave de siembra; '' = la creó una persona
    creado_por: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Uso(Base):
    """ESTADÍSTICAS DE USO (2026-10-19, Edison): telemetría propia, sin servicios externos y SIN
    CONTENIDO. Cada fila es un hecho de la web: una vista de un módulo (con cuánto duró), un error de
    JavaScript (mensaje y pila recortados) o el arranque de una pestaña; con el aparato (ancho, alto,
    clase) y la versión de la web. Nunca textos de documentos, asuntos, nombres de terceros, mensajes
    del chat ni búsquedas: `ruta` lleva los ids reemplazados por «:id» y sin query. Retención acotada
    (`servicios/uso.py::RETENCION_DIAS`). Lo que se recoge y lo que no: docs/decisiones.md."""

    __tablename__ = "uso"

    id: Mapped[int] = mapped_column(primary_key=True)
    momento: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True, index=True)
    # vista | error | arranque
    accion: Mapped[str] = mapped_column(String(20), default="vista")
    modulo: Mapped[str] = mapped_column(String(30), default="")
    ruta: Mapped[str] = mapped_column(String(120), default="")
    duracion_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # celular | tableta | escritorio, y el tamaño de la ventana.
    aparato: Mapped[str] = mapped_column(String(12), default="")
    ancho: Mapped[int] = mapped_column(Integer, default=0)
    alto: Mapped[int] = mapped_column(Integer, default=0)
    version: Mapped[str] = mapped_column(String(24), default="")
    # Solo en los errores: mensaje y pila recortados.
    detalle: Mapped[str] = mapped_column(String(700), default="")


class TokenCarga(Base):
    """Un TOKEN DE CARGA (2026-10-28, docs/decisiones.md §Tokens de carga): lo que un script de la entidad
    presenta en vez de usuario y clave para cargar el Directorio. Lo genera un administrador en
    Administración → Integraciones y se ve UNA sola vez: aquí queda su `jti`, no el token. Sirve solo
    para su `alcance` (hoy, «directorio»: las rutas `/api/directorio/*`), vence en `vence_en` (horas,
    nunca días) y se revoca poniendo `revocado_en`; no se borra, para que el registro de usos quede."""

    __tablename__ = "tokens_carga"

    id: Mapped[int] = mapped_column(primary_key=True)
    jti: Mapped[str] = mapped_column(String(40), unique=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id"), index=True)
    nombre: Mapped[str] = mapped_column(String(120), default="")
    alcance: Mapped[str] = mapped_column(String(30), default="directorio")
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    vence_en: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revocado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revocado_por: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)
    usos: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    ultimo_uso: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class UsoTokenCarga(Base):
    """Cada petición atendida con un token de carga: método y ruta, sin consulta ni cuerpo (solo se agrega).
    Lo que la petición cambió queda además en la bitácora, a nombre de quien generó el token."""

    __tablename__ = "usos_token_carga"

    id: Mapped[int] = mapped_column(primary_key=True)
    token_id: Mapped[int] = mapped_column(ForeignKey("tokens_carga.id", ondelete="CASCADE"), index=True)
    momento: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    metodo: Mapped[str] = mapped_column(String(8), default="")
    ruta: Mapped[str] = mapped_column(String(200), default="")


class TokenStudio(Base):
    """Un TOKEN PERSONAL DE LOS STUDIOS (2026-11-17, docs/decisiones.md §Tokens de los studios): lo que Biblioteca Studio,
    LaTeX Studio y Datafw Studio presentan para hablar con Yachay a nombre de una persona. Lo emite y lo revoca la propia
    persona en Mi perfil; se ve UNA vez, al crearlo, y aquí queda solo su huella (SHA-256 del token, que es aleatorio y
    largo: no hace falta sal). Vale solo en las rutas de su `alcance` (hoy «yachay»: `/api/inteligencia/*`), con el rol y
    la privacidad de su dueño de HOY; dura meses (`vence_en`), no horas como el de carga, y deja de valer si se revoca,
    si la cuenta se desactiva o si cambia la clave (`cv`, la misma huella que llevan las sesiones)."""

    __tablename__ = "tokens_studios"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), index=True)
    nombre: Mapped[str] = mapped_column(String(120), default="")
    alcance: Mapped[str] = mapped_column(String(30), default="yachay")
    escritura: Mapped[bool] = mapped_column(default=True, server_default="true")   # False: solo lectura (GET)
    huella: Mapped[str] = mapped_column(String(64), unique=True)       # sha256 hex del token
    prefijo: Mapped[str] = mapped_column(String(16), default="")        # «qst_ab12cd…»: para reconocerlo en la lista
    cv: Mapped[str] = mapped_column(String(16), default="")             # huella de la clave al emitirlo (seguridad.huella_clave)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    vence_en: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revocado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    usos: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    ultimo_uso: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Palabra(Base):
    """Una PALABRA DEL DICCIONARIO COMPARTIDO (2026-11-28, pedido de Edison sobre el editor: «que me ayude Qinti
    mostrándome las palabras a corregir o para agregar al diccionario, y que ese diccionario esté en nuestra base de
    datos»). Es lo que el corrector acepta aunque Hunspell no lo conozca: siglas (UGEL, NEXUS), nombres propios,
    lugares del Perú, términos científicos y jurídicos. Una sola base para Qillqa y para los programas de escritorio
    (KDE, LibreOffice, TeXstudio, LaTeX Studio), que reciben esto mismo como su diccionario personal: se agrega una
    vez y la ven todos.

    `clave` es la forma comparable (minúsculas y sin tildes) y es única: la misma palabra no entra dos veces aunque
    se escriba con otra caja. `retirada_en` marca lo que alguien quitó a propósito, para que la vuelta desde el
    escritorio no lo reviva (la sincronización importa primero y exporta después)."""

    __tablename__ = "palabras"

    id: Mapped[int] = mapped_column(primary_key=True)
    texto: Mapped[str] = mapped_column(String(120))                 # tal como se escribe: «UGEL», «Ayacucho»
    clave: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    # general | siglas | nombres | lugares | cientifico | juridico | despacho
    ambito: Mapped[str] = mapped_column(String(20), default="general")
    # De qué lengua es la palabra: «es», «en»… y VACÍO cuando vale para cualquiera, que es el caso de las siglas,
    # los nombres propios y los lugares (2026-11-28, al traer terminología científica en español y en inglés: una
    # palabra inglesa no debe darse por buena en un documento en español, pero «UGEL» vale en los dos).
    idioma: Mapped[str] = mapped_column(String(5), default="", server_default="")
    nota: Mapped[str] = mapped_column(String(300), default="")      # qué es, cuando no se adivina
    # persona | directorio | ubigeo | escritorio | lote
    origen: Mapped[str] = mapped_column(String(20), default="persona")
    agregada_por: Mapped[int | None] = mapped_column(
        ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True
    )
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    retirada_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class NotaAdhesiva(Base):
    """Una NOTA ADHESIVA pegada a un registro (2026-12-13, pedido de Edison: apuntes rápidos sobre una ficha, un recibido,
    un documento o una hoja, sin tocar el registro; api/adhesivas.py, servicios/adhesivas.py, docs/arquitectura.md §44).

    `entidad` es la clave del mapa («persona:5», «inst:4», «entrada:7», «doc:12», «hoja:3», «evento:8»…), en su forma
    canónica: no se copia el nombre del registro, se resuelve al leer (servicios/etiquetas.py). `rotulo` es cómo lo
    llamaba la pantalla que creó la nota y solo sirve de respaldo para lo que el resolvedor no nombra. Una nota nace
    privada (`compartida` falso: solo la ve quien la escribió, tampoco el administrador). Quitarla la archiva
    (`archivada_en`); eliminarla es lógico (`eliminada_en`). `version` sube en cada guardado: quien guarda sobre una
    versión vieja recibe 409 `nota_modificada`. `aviso_en` es el recordatorio (solo para su autor) y `avisada_en`, cuándo
    salió a la campana. `ancla` queda para la fase 2 (una celda o un tramo de texto de la hoja)."""

    __tablename__ = "notas_adhesivas"

    id: Mapped[int] = mapped_column(primary_key=True)
    entidad: Mapped[str] = mapped_column(String(120), index=True)
    ancla: Mapped[str] = mapped_column(String(120), default="", server_default="")
    rotulo: Mapped[str] = mapped_column(String(200), default="", server_default="")
    texto: Mapped[str] = mapped_column(Text)
    # amarillo | verde | azul | rosa | lila | gris
    color: Mapped[str] = mapped_column(String(12), default="amarillo", server_default="amarillo")
    compartida: Mapped[bool] = mapped_column(default=False, server_default="false")
    fijada: Mapped[bool] = mapped_column(default=False, server_default="false")
    aviso_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    avisada_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    autor_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    creada_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Sin `onupdate`: la pone la API al cambiar el contenido; que salga el recordatorio o se una la ficha no la mueve.
    actualizada_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    archivada_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    eliminada_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
