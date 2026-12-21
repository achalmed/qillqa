"""backend/app/modelos_llaves.py — las llaves de acceso (WebAuthn) con que cada persona entra con la huella (2026-12-21).

La huella nunca sale del equipo: aquí solo queda la clave PÚBLICA de cada llave. La tabla la crea `create_all`.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, LargeBinary, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.modelos import Base


class LlaveAcceso(Base):
    """Una llave de acceso de una persona, creada en Mi perfil (servicios/llaves_acceso.py). `cv` es la huella de la
    clave vigente al activarla (seguridad.huella_clave): cambiar o restablecer la contraseña la deja sin valor, como a
    las sesiones y a los tokens de los studios."""
    __tablename__ = "llaves_acceso"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), index=True)
    credencial_id: Mapped[str] = mapped_column(String(1400), unique=True)      # base64url; hasta 1023 bytes en la norma
    clave_publica: Mapped[bytes] = mapped_column(LargeBinary)                  # COSE
    firmas: Mapped[int] = mapped_column(BigInteger, default=0)                 # contador del autenticador; 0 si no lo lleva
    respaldada: Mapped[bool] = mapped_column(default=False)                    # copiada a su cuenta de Google o de Apple
    nombre: Mapped[str] = mapped_column(String(120), default="")               # «Chrome en Android»
    cv: Mapped[str] = mapped_column(String(16), default="")
    creada_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    ultimo_uso: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
