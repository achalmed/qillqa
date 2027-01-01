"""backend/app/modelos_reuniones.py — las reuniones grabadas desde Qillqa (2026-12-21, Fase 13, M1 paso 6). Dos tablas de
la plataforma, que crea `create_all`; el audio y sus trozos viven en disco (servicios/reuniones.py::raiz), no aquí.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.modelos import Base


class Reunion(Base):
    """Una reunión grabada. `clave` la inventa el teléfono (un UUID) antes de tener señal: por eso crearla dos veces da
    la misma. `estado`: grabando · incompleta (terminó, faltan trozos) · por_unir · por_transcribir · transcribiendo ·
    lista · fallida. Borrarla vacía la fila y la deja con `borrada_en`: así un teléfono con trozos pendientes recibe un
    «ya no existe» en vez de volver a crearla."""
    __tablename__ = "reuniones"

    id: Mapped[int] = mapped_column(primary_key=True)
    clave: Mapped[str] = mapped_column(String(36), unique=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True, index=True)
    titulo: Mapped[str] = mapped_column(String(200), default="")
    estado: Mapped[str] = mapped_column(String(20), default="grabando", index=True)
    # La constancia del aviso a los presentes: qué se leyó y cuándo lo confirmó quien grabó.
    aviso_texto: Mapped[str] = mapped_column(Text, default="")
    aviso_confirmado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    inicio_en: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    creada_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    ultimo_trozo_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Lo que dijo el teléfono al terminar: cuántos trozos hizo y cuánto grabó.
    trozos_total: Mapped[int | None] = mapped_column(Integer, nullable=True)
    duracion_ms: Mapped[int] = mapped_column(Integer, default=0)
    # Se cerró con lo que había (a mano o por el plazo): los que falten quedan como silencio.
    cerrada: Mapped[bool] = mapped_column(Boolean, default=False)
    faltantes: Mapped[list] = mapped_column(JSON, default=list)       # trozos que no llegaron o no se pudieron leer
    cortes: Mapped[list] = mapped_column(JSON, default=list)          # [{desde, hasta, en_ms}]: ratos en que el teléfono no grabó
    marcas: Mapped[list] = mapped_column(JSON, default=list)          # [{en_ms, nota}]: momentos que se marcaron al grabar
    audio: Mapped[str] = mapped_column(String(80), default="")        # el archivo unido, dentro de su carpeta
    audio_bytes: Mapped[int] = mapped_column(Integer, default=0)
    audio_borrado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    avisado_vence_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    texto: Mapped[str] = mapped_column(Text, default="")
    segmentos: Mapped[list] = mapped_column(JSON, default=list)       # [{d, h, t}]: desde y hasta en segundos, texto
    error: Mapped[str] = mapped_column(Text, default="")
    transcrita_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    borrada_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class TrozoReunion(Base):
    """Un trozo (cerca de un minuto) que ya llegó. Uno por número: el mismo que llega dos veces no se guarda dos veces."""
    __tablename__ = "reunion_trozos"
    __table_args__ = (UniqueConstraint("reunion_id", "n", name="uq_reunion_trozo"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    reunion_id: Mapped[int] = mapped_column(ForeignKey("reuniones.id", ondelete="CASCADE"), index=True)
    n: Mapped[int] = mapped_column(Integer)
    archivo: Mapped[str] = mapped_column(String(80))
    huella: Mapped[str] = mapped_column(String(64))
    bytes: Mapped[int] = mapped_column(Integer, default=0)
    desde_ms: Mapped[int] = mapped_column(Integer, default=0)         # dónde empieza dentro de lo grabado (sin las pausas)
    duracion_ms: Mapped[int] = mapped_column(Integer, default=0)
    recibido_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
