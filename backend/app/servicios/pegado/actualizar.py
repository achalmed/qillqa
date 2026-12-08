"""Un bloque pegado que CORRIGE un registro que ya existe, en vez de crear otro (2026-12-07, Edison: «actualizar la
información de documentos recibidos con prompts para no eliminar un registro y subir de nuevo»). Todo puro: aquí nada
escribe ni consulta la base, como en el resto de `servicios/pegado`.

El camino tiene cuatro pasos, y este módulo es el segundo y el tercero:

1. **a qué registro va**: el bloque lo dice con la clave `recibido` (el número de la Mesa de Partes, `REC-AAAA-NNNNN`, o
   el número del documento), la misma forma con que `seguimiento-recibido` nombra el recibido sobre el que actúa; quien
   llama la resuelve con «recibidos.v1».`buscar` / `ficha`. Sin la clave no hay actualización: el bloque crea como
   siempre (`identificador`);
2. **qué se deja cambiar**: lo que el bloque trae se actualiza, menos dos grupos. Lo que es la IDENTIDAD del registro y
   su TRÁMITE (`INTOCABLES`: el número de registro, la serie, el estado, el expediente, los vínculos) no se toca nunca,
   y si el bloque lo contradice se rechaza ENTERO con el motivo en español, sin aplicar nada a medias (`conflictos`). Lo
   que CONFIRMÓ QUIEN RECIBIÓ el documento (`NO_SE_PISAN`: el canal, la fecha de recepción, la atención, el
   responsable) no se pisa, pero tampoco frena la corrección: se deja fuera y el resto entra;
3. **qué se vería antes de aplicar**: el antes y el después campo por campo, con la tabla de `comparar` (`plan`), y en
   palabras para el chat (`texto_plan`). Un bloque que no cambia nada lo dice y no se escribe;
4. **el rastro**: lo deja quien llama (la fila de `pegados` con quién y cuándo, y el evento del módulo).

Se prueba en `backend/tests/test_pegado_actualizar.py`.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from .comparar import comparar, etiquetas_de
from .esquemas import Esquema

# La clave con que un bloque nombra el registro que corrige, por tipo (la misma palabra que el módulo ya usa).
CLAVE_DESTINO = {"documento-recibido": "recibido"}

# Lo que el sistema asignó al recibir y un bloque pegado NO cambia nunca: {campo de la ficha: por qué}. Es la identidad
# del registro y su trámite, lo que Edison nombró el 2026-12-07 («conservando su número, su trámite y su historia»). Si
# el bloque trae otro valor para alguno, la actualización se RECHAZA ENTERA con su motivo: nada a medias.
INTOCABLES = {
    "registro": "el número de registro de la Mesa de Partes lo pone el sistema al recibir",
    "registro_numero": "el número de registro de la Mesa de Partes lo pone el sistema al recibir",
    "registro_anio": "el año del registro lo pone el sistema al recibir",
    "serie": "la serie la pone el sistema al registrar",
    "estado": "el estado del trámite lo cambia una persona en la Mesa de Partes",
    "expediente": "el expediente se arma en la Mesa de Partes, no desde un resultado de prompt",
    "expediente_id": "el expediente se arma en la Mesa de Partes, no desde un resultado de prompt",
    "responde_a_documento_id": "el vínculo con el documento propio se hace en la Mesa de Partes",
    "respuesta_documento_id": "el vínculo con la respuesta se hace en la Mesa de Partes",
}

# Lo que CONFIRMÓ QUIEN RECIBIÓ el documento y un prompt no tiene por qué saber mejor: no se pisa, pero tampoco frena la
# actualización. El prompt los repite de buena fe (lee el sello, supone el canal), así que rechazar por ellos dejaría la
# corrección inservible: se dejan fuera de lo que se aplica y el resto entra.
NO_SE_PISAN = {
    "via": "el canal de ingreso lo confirma quien recibió el documento",
    "fecha_recepcion": "la fecha de recepción la dice quien recibió el documento",
    "atencion": "el tipo de atención lo decide una persona en la Mesa de Partes",
    "responsable_id": "el responsable lo asigna una persona",
}

# Lo que, de una forma o de otra, nunca se escribe desde un bloque pegado.
FUERA = {**INTOCABLES, **NO_SE_PISAN}


def identificador(valores: dict | None, tipo: str = "documento-recibido") -> str:
    """Lo que el bloque dice del registro que corrige («REC-2026-00224», «Oficio N.º 0123-2026-GR»), sin espacios de más;
    "" si el bloque no lo dice (entonces se crea como siempre)."""
    clave = CLAVE_DESTINO.get(tipo, "")
    if not clave:
        return ""
    return " ".join(str((valores or {}).get(clave) or "").split())


_RE_REGISTRO = re.compile(r"^REC[-\s]?(\d{4})[-\s]?(\d{1,6})$", re.I)


def como_registro(ident: str) -> tuple[int, int] | None:
    """(año, número) si el identificador es un número de registro de la Mesa de Partes («REC-2026-00224»); None si es el
    número de un documento, que se busca de otra manera. Pura."""
    m = _RE_REGISTRO.match((ident or "").strip())
    return (int(m.group(1)), int(m.group(2))) if m else None


def conflictos(propuesto: dict | None, ficha: dict | None) -> list[str]:
    """Los motivos, en español, por los que el bloque NO se puede aplicar: trae un valor distinto para algo que asignó el
    sistema. Lista vacía = se puede aplicar. Quien llama rechaza con el primer motivo y no escribe nada: un pegado no se
    aplica a medias (regla de la casa, `docs/decisiones.md`)."""
    ficha = ficha or {}
    motivos: list[str] = []
    for campo, porque in INTOCABLES.items():
        if campo not in (propuesto or {}):
            continue
        trae, hay = (propuesto or {})[campo], ficha.get(campo)
        if trae in (None, "", [], {}) or _mismo(trae, hay):
            continue
        motivos.append(f"el bloque dice «{campo}: {_corto(trae)}» y el recibido tiene «{_corto(hay)}»: {porque}")
    return motivos


def _corto(v, n: int = 60) -> str:
    t = " ".join(str("" if v is None else v).split())
    return (t[: n - 1] + "…") if len(t) > n else (t or "sin valor")


def _mismo(a, b) -> bool:
    return " ".join(str(a or "").split()).lower() == " ".join(str(b or "").split()).lower()


@dataclass
class Plan:
    """Lo que se haría con el recibido `entidad` si se confirma: `filas` es el antes y el después campo por campo (la
    tabla de `comparar`); `conflictos`, los motivos que lo impiden; `sin_cambios`, que el bloque no cambia nada."""

    identificador: str = ""
    entidad: str = ""
    titulo: str = ""
    filas: list[dict] = field(default_factory=list)
    conflictos: list[str] = field(default_factory=list)

    @property
    def sin_cambios(self) -> bool:
        return not self.filas

    @property
    def aplicable(self) -> bool:
        return not self.conflictos and not self.sin_cambios

    @property
    def campos(self) -> dict:
        """Lo que se guardaría: {campo: valor propuesto} de las filas del plan."""
        return {f["clave"]: f["propuesto"] for f in self.filas}


def plan(propuesto: dict | None, ficha: dict | None, esquema: Esquema | None = None, identificador: str = "",
         entidad: str = "", titulo: str = "", etiquetas: dict[str, str] | None = None) -> Plan:
    """El plan de actualización: los campos del bloque que quedarían distintos en la ficha, sin los que no se tocan.
    `ficha` es lo que hoy tiene el recibido («recibidos.v1».`ficha`). Pura."""
    propuesto = propuesto or {}
    # Primero el rechazo, medido sobre lo que el bloque trae de verdad: si contradice la identidad o el trámite del
    # registro, no hay plan que mirar. Después, lo que se aplicaría, ya sin nada de lo que no se escribe.
    choques = conflictos(propuesto, ficha)
    aplicable = {k: v for k, v in propuesto.items() if k not in FUERA}
    filas = [] if choques else [f for f in comparar(aplicable, ficha or {}, etiquetas_de(esquema, etiquetas))
                                if f["estado"] != "dudoso"]
    return Plan(identificador=identificador, entidad=entidad, titulo=titulo, filas=filas, conflictos=choques)


def texto_plan(p: Plan, confirmado: bool = False) -> str:
    """El antes y el después en palabras, para el chat: una línea por campo que cambia. `confirmado` lo cuenta en pasado
    (ya se aplicó). Pura."""
    donde = p.titulo or p.identificador or p.entidad
    if p.conflictos:
        return f"No actualicé {donde}: " + p.conflictos[0] + "."
    if p.sin_cambios:
        return f"El resultado no cambia nada de {donde}: no toqué el registro."
    lineas = [f"· {f['etiqueta']}: {_corto(f['actual'], 70)} → {_corto(f['propuesto'], 70)}" for f in p.filas]
    if confirmado:
        return f"Actualicé {donde} ({len(p.filas)} dato(s)):\n" + "\n".join(lineas)
    return (f"El resultado corrige {donde}. Cambiaría {len(p.filas)} dato(s):\n" + "\n".join(lineas)
            + "\nToque otra vez «Registrar» para aplicarlo; el número de registro, el trámite y los vínculos no se tocan.")
