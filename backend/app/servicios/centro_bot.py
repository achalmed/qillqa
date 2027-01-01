"""backend/app/servicios/centro_bot.py — el CENTRO DE CONTROL DEL BOT de Telegram (2026-11-14, Edison: «un centro de
control del bot dentro de Qillqa, solo para el administrador, donde pueda controlar todo lo posible del bot»).

No guarda nada propio: junta lo que ya existía, cada cosa en su dueño.

- **Avisos** y el interruptor de cada uno: las reglas `publicar` y `telegram` de `reglas_evento` (eventos_sistema.py).
  La vista previa usa el último evento real de ese tipo que la regla publicaría; sin evento, la plantilla tal cual.
- **Programación**: las reglas de lo que sale solo a una hora (programación del día, plazos, recordatorios y, cuando
  existan, el observatorio diario o lo que su vocabulario declare con `programado`) y la ventana de la mañana de Minka
  («agenda.v1».ventana_programacion, ajuste «programacion_ventana»).
- **Estado, pausa, permisos de las órdenes, cuentas vinculadas y temas**: del chat («conversaciones.v1».bot_*, ajuste
  `telegram_control` de Rimay).
- **Mensaje de prueba**: las muestras de siempre (muestras_chat.py), de a un tema.

Lo que el módulo dueño no ofrece todavía (un Rimay o un Minka anteriores) se muestra como «llega con la próxima
actualización», nunca con datos inventados. Lo puro se prueba en tests/test_centro_bot.py.
"""
from __future__ import annotations

import os

# Las secciones de los avisos, por la familia del evento (el prefijo del nombre), en el orden de la pantalla.
SECCIONES = (
    ("entrada", "Recibidos"), ("documento", "Documentos"), ("evento", "Agenda"), ("agenda", "Agenda"),
    ("tarea", "Tareas"), ("pl", "Proyectos de ley"), ("proyecto", "Proyectos de ley"),
    ("sr", "Semana de representación"), ("prensa", "Prensa y noticias"), ("noticias", "Prensa y noticias"),
    ("normas", "Yachay"), ("cuaderno", "Yachay"), ("observatorio", "Observatorio"), ("foto", "Prensa y noticias"),
)
ORDEN_SECCIONES = list(dict.fromkeys(n for _, n in SECCIONES)) + ["Otros"]

# Lo que sale solo a una hora: (evento, nombre, cuándo). El observatorio diario lo trae otro frente: aparece cuando su
# evento entre al vocabulario (o cualquier evento que declare `programado` en él).
PROGRAMADOS = (
    ("agenda.programacion_diaria", "Programación del día", "ventana"),
    ("agenda.plazos", "Plazos por vencer", "ventana"),
    ("evento.recordatorio", "Recordatorios de la agenda", "antes de cada actividad"),
    ("observatorio.diario", "Observatorio diario", "una vez al día"),
)


def con_observatorio(envios: list[dict], ajuste: dict | None) -> list[dict]:
    """La fila «Observatorio diario» con el interruptor propio de Qhawana (2026-11-14): la coyuntura no pasa por reglas
    de eventos, se publica sola con su GIF; `ajuste` es `observatorio.v1`.`coyuntura_ajuste()` o None si no lo ofrece
    (pura)."""
    if ajuste is None:
        return envios
    salida = []
    for e in envios:
        if e["evento"] == "observatorio.diario":
            e = {**e, "existe": True, "activa": bool(ajuste.get("enviar")), "interruptor": "observatorio",
                 "cuando": "cada 3 h de 8:00 a 20:00, solo si hay un dato nuevo", "temas": ["observatorio"],
                 "origen": ajuste.get("origen", "")}
        salida.append(e)
    return salida

# Las variables del entorno que gobiernan el bot. Se muestra solo si están puestas, nunca su valor.
ENTORNO = (
    ("TELEGRAM_TOKEN", "El token del bot (@BotFather); sin él, el bot está apagado"),
    ("TELEGRAM_CHAT", "El grupo que lee y donde escribe"),
    ("TELEGRAM_USUARIO", "La cuenta de Qillqa a cuyo nombre registra lo que llega"),
    ("TELEGRAM_CUENTAS", "Los remitentes autorizados (id de Telegram y usuario de Qillqa)"),
    ("TELEGRAM_CITAR", "A quién cita el aviso de cada tema (si no se eligió en «Temas»)"),
    ("QILLQA_URL_PUBLICA", "El enlace del botón «Abrir en Qillqa»"),
    ("TELEGRAM_MINI_APP", "El nombre corto de la Mini App en @BotFather: con él, «Abrir en Qillqa» abre Qillqa DENTRO de Telegram"),
    ("MINKA_PROGRAMACION_DESDE", "Desde qué hora sale la programación (si no se fijó aquí)"),
    ("MINKA_PROGRAMACION_HASTA", "Hasta qué hora sale la programación (si no se fijó aquí)"),
)

LLEGA_DESPUES = "Llega con la próxima actualización del módulo."


def nombre_de_pila(u) -> str:
    """El primer nombre con que se cita a una cuenta (puro)."""
    texto = (getattr(u, "nombres", "") or getattr(u, "nombre_completo", "") or "").split()
    return texto[0] if texto else u.nombre_usuario


def seccion_de(evento: str) -> str:
    """La sección de los avisos de un evento por su familia (puro)."""
    familia = (evento or "").split(".", 1)[0]
    return next((n for f, n in SECCIONES if f == familia), "Otros")


def tema_de_destino(destino: str) -> str:
    """La clave del tema de una regla `publicar` («canal:agenda» → «agenda»; «canal:{tema_chat}» → «según el recibido»)."""
    d = (destino or "")[6:] if (destino or "").startswith("canal:") else ""
    return "según el recibido" if "{" in d else d


def entorno(ambiente: dict | None = None) -> list[dict]:
    """[{nombre, para_que, puesta}] de las variables del bot (puro con `ambiente`). Nunca el valor."""
    amb = os.environ if ambiente is None else ambiente
    return [{"nombre": n, "para_que": p, "puesta": bool(str(amb.get(n) or "").strip())} for n, p in ENTORNO]


def fila_de_aviso(regla, temas: dict[str, str], ultimos: dict[str, str]) -> dict:
    """La fila de un aviso (una regla `publicar` o `telegram`) para la pantalla (puro). `temas`: clave → nombre;
    `ultimos`: evento → ISO del último emitido."""
    from app.servicios import eventos_sistema as ev

    clave = tema_de_destino(regla.destino) if regla.accion == "publicar" else ""
    return {"id": regla.id, "evento": regla.evento, "que": ev.VOCABULARIO.get(regla.evento, {}).get("que", regla.evento),
            "nombre": regla.nombre or "", "seccion": seccion_de(regla.evento), "accion": regla.accion,
            "tema": clave, "tema_nombre": temas.get(clave, "") if clave else ("Grupo de Telegram" if regla.accion == "telegram" else ""),
            "condicion": regla.condicion or {}, "activa": bool(regla.activa), "de_fabrica": regla.de_fabrica or "",
            "ultimo_evento": ultimos.get(regla.evento)}


def ordenar_avisos(filas: list[dict]) -> list[dict]:
    """Por sección (en el orden de la pantalla) y por nombre (puro)."""
    lugar = {s: i for i, s in enumerate(ORDEN_SECCIONES)}
    return sorted(filas, key=lambda f: (lugar.get(f["seccion"], len(lugar)), f["que"], f["nombre"]))


def programados(vocabulario: dict, reglas: list, ultimos: dict[str, str]) -> list[dict]:
    """Lo que sale solo a una hora, con sus reglas y si su evento ya existe (puro). Un evento del vocabulario con
    `programado` ({"cuando": …}) se suma solo."""
    lista = list(PROGRAMADOS) + [(k, v.get("que", k), str((v.get("programado") or {}).get("cuando") or "una vez al día"))
                                 for k, v in vocabulario.items() if v.get("programado") and k not in {p[0] for p in PROGRAMADOS}]
    salida = []
    for evento, nombre, cuando in lista:
        propias = [r for r in reglas if r.evento == evento and r.accion in ("publicar", "telegram")]
        salida.append({"evento": evento, "nombre": nombre, "cuando": cuando, "existe": evento in vocabulario,
                       "reglas": [{"id": r.id, "nombre": r.nombre or "", "tema": tema_de_destino(r.destino), "activa": bool(r.activa)} for r in propias],
                       "activa": any(r.activa for r in propias), "ultimo_evento": ultimos.get(evento)})
    return salida


def uso_de_temas(temas: list[dict], reglas: list) -> list[dict]:
    """Cada tema con las reglas activas que lo alimentan (puro). «En uso»: tiene una regla activa o un mensaje."""
    por_tema: dict[str, list[str]] = {}
    recibidos = False
    for r in reglas:
        if r.accion != "publicar" or not r.activa:
            continue
        clave = tema_de_destino(r.destino)
        if clave == "según el recibido":
            recibidos = True
            continue
        por_tema.setdefault(clave, []).append(r.nombre or r.evento)
    salida = []
    for t in temas:
        avisos = por_tema.get(t["clave"], [])
        de_recibidos = recibidos and (t["clave"].startswith("recibidos") or t["clave"].startswith("respuestas"))
        salida.append({**t, "avisos": len(avisos) + (1 if de_recibidos else 0),
                       "en_uso": bool(avisos or de_recibidos or t.get("ultimo_mensaje_en")) and not t.get("archivado")})
    return salida


def vista_de_plantilla(texto: str, campos: list[str]) -> str:
    """La plantilla tal cual, con los campos que no trae el evento a la vista (puro): sin un evento real no se inventa."""
    return (texto or "").strip() or " · ".join(f"{{{c}}}" for c in campos[:4])


def ultimo_que_cumple(eventos: list, condicion: dict | None):
    """El primer evento (del más nuevo al más viejo) que cumple la condición de la regla, o None (puro)."""
    from app.servicios.eventos_sistema import cumple

    return next((e for e in eventos if cumple(condicion, e.datos or {})), None)
