"""backend/app/modelos_conocimiento.py — el conocimiento institucional del Directorio (2026-12-24).

Las tablas de la plataforma, que crea `create_all`. La identidad de cada institución, órgano o unidad orgánica
sigue siendo su fila de `instituciones`: aquí solo se cuelga lo que se SABE de ella, y nada se guarda dos veces.

- `conocimiento_fuentes`: el documento oficial del que sale el dato (un ROF, un TUPA, una ley).
- `conocimiento_hechos`: una afirmación sobre un órgano (una función, una norma de su base legal, una relación, un
  procedimiento, una cifra de presupuesto), con su cita, su calidad y su vigencia. Un hecho nunca se edita: el que lo
  reemplaza lo cierra y apunta a él (`anterior_id`), así se puede preguntar cómo era en una fecha.
- `conocimiento_estructuras`: la foto de la estructura orgánica que aprueba cada norma, para comparar dos versiones.
- `conocimiento_importaciones`: cada carga, con su texto íntegro, para ver qué entró y poder revertirla.
- `conocimiento_organigramas`: cómo dibuja cada entidad su organigrama oficial.
- `conocimiento_organigrama_pasos`: quién lo cotejó, qué observó y qué dio por bueno, en orden.
- `conocimiento_organigrama_vistas`: los organigramas que cada persona ajustó para sí.
- `conocimiento_avance`: lo que una persona marcó a mano sobre el avance de una entidad (2026-12-25).
- `conocimiento_seguimiento`: cuándo se revisó cada dato, si le toca y cada cuánto mirarlo, dicho a mano (2026-12-25).
- `conocimiento_novedades`: lo que las fuentes oficiales publicaron y falta revisar (2026-12-25).
"""
from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.modelos import Base


class FuenteInstitucional(Base):
    """Un documento oficial. `institucion_id` es la entidad a la que pertenece (la raíz, no el órgano). `clave` la
    identifica dentro de la entidad («rof-2026»): cargar dos veces el mismo documento no crea dos fuentes."""
    __tablename__ = "conocimiento_fuentes"
    __table_args__ = (Index("ix_conocimiento_fuente_clave", "institucion_id", "clave", unique=True),)

    id: Mapped[int] = mapped_column(primary_key=True)
    institucion_id: Mapped[int] = mapped_column(ForeignKey("instituciones.id", ondelete="CASCADE"), index=True)
    clave: Mapped[str] = mapped_column(String(80))
    # rof | mop | mof | ley | reglamento | tupa | pei | poi | pesem | cap | cpe | pap | mapro | memoria | presupuesto | otro
    tipo: Mapped[str] = mapped_column(String(20), default="otro")
    titulo: Mapped[str] = mapped_column(String(400))
    # La norma que lo aprueba («Resolución Ministerial N.° 291-2026-EF/41») y, si está en Inteligencia Legislativa, su clave.
    norma: Mapped[str] = mapped_column(String(300), default="")
    norma_clave: Mapped[str] = mapped_column(String(120), default="")
    fecha_publicacion: Mapped[date | None] = mapped_column(Date, nullable=True)
    vigente_desde: Mapped[date | None] = mapped_column(Date, nullable=True)
    vigente_hasta: Mapped[date | None] = mapped_column(Date, nullable=True)
    url: Mapped[str] = mapped_column(Text, default="")
    fecha_consulta: Mapped[date | None] = mapped_column(Date, nullable=True)
    calibre_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    paginas: Mapped[int | None] = mapped_column(Integer, nullable=True)
    nota: Mapped[str] = mapped_column(Text, default="")
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ImportacionConocimiento(Base):
    """Una carga aplicada. Guarda el YAML tal como llegó y el recuento de lo que hizo; `revertida_en` dice que se
    deshizo (sus hechos se borraron y los que había cerrado volvieron a estar vigentes)."""
    __tablename__ = "conocimiento_importaciones"

    id: Mapped[int] = mapped_column(primary_key=True)
    institucion_id: Mapped[int] = mapped_column(ForeignKey("instituciones.id", ondelete="CASCADE"), index=True)
    fuente_id: Mapped[int | None] = mapped_column(ForeignKey("conocimiento_fuentes.id", ondelete="SET NULL"), nullable=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)
    texto: Mapped[str] = mapped_column(Text, default="")
    resumen: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    # Si la carga creó la fuente (al revertir se va con ella) o la fuente ya estaba.
    creo_fuente: Mapped[bool] = mapped_column(default=False)
    creada_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    revertida_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revertida_por: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)


class Hecho(Base):
    """Una afirmación sobre un órgano, con su sustento.

    `clase` dice qué es (servicios/conocimiento/vocabulario.py); `clave` la identifica dentro del órgano y de su clase
    («art48.a»), y es lo que empareja una versión con la siguiente. `datos` lleva lo estructurado de cada clase (el tipo
    y el número de una norma, los requisitos de un procedimiento, el PIA y el PIM de un año). `destino_id` es el otro
    extremo de una relación cuando está en el Directorio; si no, su nombre va en `datos.destino`.

    `calidad`: extraido (está en la fuente, con su cita) · inferido (lo dedujo quien lo cargó) · por_verificar.
    Vigente hoy = `cerrado_por_id` nulo. `vigente_desde`/`vigente_hasta` son fechas del mundo (las de la norma), no de
    la carga."""
    __tablename__ = "conocimiento_hechos"
    __table_args__ = (
        Index("ix_conocimiento_hecho_org", "institucion_id", "clase"),
        Index("ix_conocimiento_hecho_destino", "destino_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    institucion_id: Mapped[int] = mapped_column(ForeignKey("instituciones.id", ondelete="CASCADE"))
    clase: Mapped[str] = mapped_column(String(30))
    clave: Mapped[str] = mapped_column(String(120), default="")
    orden: Mapped[int] = mapped_column(Integer, default=0)
    titulo: Mapped[str] = mapped_column(String(400), default="")
    texto: Mapped[str] = mapped_column(Text, default="")
    datos: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    destino_id: Mapped[int | None] = mapped_column(ForeignKey("instituciones.id", ondelete="SET NULL"), nullable=True)
    fuente_id: Mapped[int | None] = mapped_column(ForeignKey("conocimiento_fuentes.id", ondelete="SET NULL"), nullable=True)
    # Dónde está en la fuente («art. 48, lit. a»), su página, y de qué norma viene ese texto cuando la fuente lo dice
    # (un texto integrado anota «Texto según el artículo 24 … del Decreto Supremo N.° 256-2019-EF»).
    cita: Mapped[str] = mapped_column(String(200), default="")
    pagina: Mapped[str] = mapped_column(String(20), default="")
    origen_normativo: Mapped[str] = mapped_column(String(400), default="")
    calidad: Mapped[str] = mapped_column(String(20), default="extraido")
    vigente_desde: Mapped[date | None] = mapped_column(Date, nullable=True)
    vigente_hasta: Mapped[date | None] = mapped_column(Date, nullable=True)
    anterior_id: Mapped[int | None] = mapped_column(ForeignKey("conocimiento_hechos.id", ondelete="SET NULL"), nullable=True)
    importacion_id: Mapped[int | None] = mapped_column(
        ForeignKey("conocimiento_importaciones.id", ondelete="SET NULL"), nullable=True, index=True)
    cerrado_por_id: Mapped[int | None] = mapped_column(
        ForeignKey("conocimiento_importaciones.id", ondelete="SET NULL"), nullable=True, index=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class EstructuraVersion(Base):
    """La estructura orgánica que aprueba una fuente, como lista plana de nodos
    `{codigo, nombre, padre, categoria, institucion_id}` (`padre` es el código del padre). No reemplaza al árbol vivo
    de `instituciones`: es su foto fechada, para comparar dos versiones y saber cómo era en una fecha."""
    __tablename__ = "conocimiento_estructuras"

    id: Mapped[int] = mapped_column(primary_key=True)
    institucion_id: Mapped[int] = mapped_column(ForeignKey("instituciones.id", ondelete="CASCADE"), index=True)
    fuente_id: Mapped[int | None] = mapped_column(ForeignKey("conocimiento_fuentes.id", ondelete="SET NULL"), nullable=True)
    importacion_id: Mapped[int | None] = mapped_column(
        ForeignKey("conocimiento_importaciones.id", ondelete="SET NULL"), nullable=True, index=True)
    etiqueta: Mapped[str] = mapped_column(String(200), default="")
    vigente_desde: Mapped[date | None] = mapped_column(Date, nullable=True)
    nodos: Mapped[list] = mapped_column(JSONB, default=list, server_default="[]")
    creada_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class OrganigramaOficial(Base):
    """Lo que declara el organigrama aprobado de una entidad y no sale de ninguna regla: cómo traza cada vínculo, qué bandas
    separa y qué órganos pone a la misma altura (`datos`, ver servicios/organigramas/dibujo.py). `completo` quedó sin uso el mismo
    día: quien lo cotejó y cuánto está en `PasoOrganigrama`."""
    __tablename__ = "conocimiento_organigramas"

    institucion_id: Mapped[int] = mapped_column(ForeignKey("instituciones.id", ondelete="CASCADE"), primary_key=True)
    documento: Mapped[str] = mapped_column(String(400), default="")
    completo: Mapped[bool] = mapped_column(default=False, server_default="false")
    datos: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class AvanceAMano(Base):
    """Un aspecto del avance de una entidad que alguien dio por listo o que no corresponde (una entidad sin TUPA), con su
    nota. Manda sobre lo medido (servicios/conocimiento/avance.py); quitar la fila devuelve la entidad a lo medido."""
    __tablename__ = "conocimiento_avance"

    institucion_id: Mapped[int] = mapped_column(ForeignKey("instituciones.id", ondelete="CASCADE"), primary_key=True)
    aspecto: Mapped[str] = mapped_column(String(20), primary_key=True)
    estado: Mapped[str] = mapped_column(String(20))
    nota: Mapped[str] = mapped_column(String(300), default="", server_default="")
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class SeguimientoDeDato(Base):
    """Lo que una persona dice de un dato o documento de una entidad (2026-12-25, servicios/conocimiento/seguimiento.py): que
    lo revisó, que le toca o no, cada cuánto mirarlo o cuándo vence. `clave`: «funcionarios», «contacto» o un documento de la
    matriz. La clave «gobpe» es de la máquina: cuándo leyó la página de la entidad y a quiénes encontró (`datos`)."""
    __tablename__ = "conocimiento_seguimiento"

    institucion_id: Mapped[int] = mapped_column(ForeignKey("instituciones.id", ondelete="CASCADE"), primary_key=True)
    clave: Mapped[str] = mapped_column(String(30), primary_key=True)
    corresponde: Mapped[bool | None] = mapped_column(nullable=True)
    revisado_en: Mapped[date | None] = mapped_column(Date, nullable=True)
    cada_meses: Mapped[int | None] = mapped_column(Integer, nullable=True)
    vence: Mapped[date | None] = mapped_column(Date, nullable=True)
    nota: Mapped[str] = mapped_column(String(300), default="", server_default="")
    datos: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class NovedadOficial(Base):
    """Algo que una fuente oficial publicó y toca a una entidad (2026-12-25, servicios/conocimiento/novedades.py): se propone,
    nunca se escribe solo. `estado`: nuevo | atendido | descartado. La `huella` no deja proponer dos veces lo mismo."""
    __tablename__ = "conocimiento_novedades"
    __table_args__ = (Index("ix_conocimiento_novedad_huella", "institucion_id", "huella", unique=True),)

    id: Mapped[int] = mapped_column(primary_key=True)
    institucion_id: Mapped[int] = mapped_column(ForeignKey("instituciones.id", ondelete="CASCADE"))
    asunto: Mapped[str] = mapped_column(String(30))
    origen: Mapped[str] = mapped_column(String(20))
    huella: Mapped[str] = mapped_column(String(64))
    titulo: Mapped[str] = mapped_column(Text, default="")
    # De gob.pe, el YAML listo para revisar en «Cargar lista»; de un documento recibido, lo que dijo de una oficina (JSON); de El Peruano, vacío.
    pegado: Mapped[str] = mapped_column(Text, default="", server_default="")
    url: Mapped[str] = mapped_column(Text, default="")
    fecha: Mapped[date | None] = mapped_column(Date, nullable=True)
    estado: Mapped[str] = mapped_column(String(20), default="nuevo", server_default="nuevo", index=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)
    creada_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PasoOrganigrama(Base):
    """Un acto de la revisión de un organigrama (`tipo`, ver servicios/organigramas/revision.py): un cotejo con el oficial, una
    observación o una decisión sobre ella. Nunca se edita ni se borra: el estado de hoy se deduce de todos, y son su historial."""
    __tablename__ = "conocimiento_organigrama_pasos"

    id: Mapped[int] = mapped_column(primary_key=True)
    institucion_id: Mapped[int] = mapped_column(ForeignKey("instituciones.id", ondelete="CASCADE"), index=True)
    tipo: Mapped[str] = mapped_column(String(20))
    datos: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class VistaDeOrganigrama(Base):
    """Un organigrama ajustado por una persona para su consulta: qué muestra y qué no (`ajuste`, ver `Ajuste` en
    servicios/organigramas/mias.py). Es suya y no dice nada de la entidad: aquí no hay ni un dato del organigrama."""
    __tablename__ = "conocimiento_organigrama_vistas"
    __table_args__ = (UniqueConstraint("usuario_id", "institucion_id", "nombre"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"))
    institucion_id: Mapped[int] = mapped_column(ForeignKey("instituciones.id", ondelete="CASCADE"), index=True)
    nombre: Mapped[str] = mapped_column(String(80))
    ajuste: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
