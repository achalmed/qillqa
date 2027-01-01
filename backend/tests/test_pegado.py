"""backend/tests/test_pegado.py — el mecanismo común de «pegar el resultado de un prompt»
(servicios/pegado): esquemas del contrato, lector del bloque YAML y del mensaje con
rótulos, validación (tipos, vocabularios, obligatorios, null), asignación a los campos
del formulario y diferencias campo a campo.

Pruebas puras (sin base de datos). Los textos son INVENTADOS.
Uso: cd backend && .venv/bin/python -m pytest -q tests/test_pegado.py
"""
import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "prueba")

import pytest  # noqa: E402

from app.servicios import pegado  # noqa: E402
from app.servicios.pegado import validar as v  # noqa: E402
from app.servicios.pegado.asignar import con_anexos  # noqa: E402
from app.servicios.pegado.comparar import aplicar, etiquetas_de  # noqa: E402
from tests.test_entradas_calendario import AGENDA, COMUNICADO  # noqa: E402  (textos de muestra; Punku tiene los suyos)

RECIBIDO = """Aquí va el resultado del prompt:

```yaml
tipo: documento-recibido
version: 1
documento: "Oficio N.º 0234-2026-MDVE/A"
clase: Oficio
via: Correo institucional
remitente: Juan Prueba Ficticio
remitente_cargo: Alcalde
remitente_institucion: Municipalidad Distrital de Villa Ejemplo
fecha_documento: 12/08/2026
fecha_recepcion: 2026-08-14
std_numero: "0004521"
dirigido_a: Despacho congresal
asunto: Solicito interceder ante el MEF para el proyecto de agua potable de Los Pinos
referencia: null
resumen: |
  Proyecto CUI 1234567 por un millón de soles.
  Gestiones previas sin respuesta.
atencion: gestionar
plazo: 22/08/2026
prioridad: urgente
origen: externo
accion_requerida: Gestionar ante el MEF la priorización del proyecto
norma: NO INDICA
agenda: null
observaciones:
  - La fecha de recepción se tomó del correo.
```

📌 NUEVO DOCUMENTO RECIBIDO
📄 Oficio N.º 0234-2026-MDVE/A
"""


def test_los_esquemas_cargan_y_resuelven_bloques():
    es = pegado.cargar()
    assert {"documento-recibido", "agenda-actividades", "seguimiento-documento", "registro-representacion",
            "proyecto-de-ley", "documento-administrativo"} <= set(es)
    agenda = es["agenda-actividades"]
    assert "titulo" in agenda.bloque("actividad")
    # Un esquema de otro archivo: documento-recibido → agenda-actividades/actividad.
    assert es["documento-recibido"].campos["agenda"]["esquema"] == "agenda-actividades/actividad"
    assert "inicio" in es["documento-recibido"].bloque("agenda-actividades/actividad")
    assert any(f["tipo"] == "documento-recibido" for f in pegado.formatos())


def test_extraer_bloque_con_cerca_sin_cerca_y_sin_bloque():
    b, resto = pegado.extraer_bloque(RECIBIDO)
    assert b.startswith("tipo: documento-recibido") and "observaciones" in b
    assert resto.startswith("Aquí va") and "NUEVO DOCUMENTO RECIBIDO" in resto and "```" not in resto
    sin_cerca = "tipo: agenda-actividades\nversion: 1\nactividades:\n  - titulo: Sesión\n    inicio: 2026-10-20 10:00\n\nMensaje para el grupo"
    b2, resto2 = pegado.extraer_bloque(sin_cerca)
    assert b2.endswith("inicio: 2026-10-20 10:00") and resto2 == "Mensaje para el grupo"
    assert pegado.extraer_bloque("hola") == ("", "hola")


def test_recibido_yaml_se_valida_y_normaliza():
    le = pegado.interpretar(RECIBIDO, ("documento-recibido",))
    assert le.valido and le.fuente == "yaml" and le.tipo == "documento-recibido"
    val = le.valores
    assert val["clase"] == "oficio" and val["via"] == "correo"           # vocabulario y sinónimo
    assert val["atencion"] == "interceder"                                 # sinónimo «gestionar»
    assert val["prioridad"] == "alta"                                      # sinónimo «urgente»
    assert val["fecha_documento"] == "2026-08-12" and val["fecha_recepcion"] == "2026-08-14"
    assert val["plazo"] == "2026-08-22" and val["std_numero"] == "0004521"
    assert "referencia" not in val and "norma" not in val and "agenda" not in val   # null / NO INDICA
    assert val["observaciones"] == ["La fecha de recepción se tomó del correo."]
    assert "Proyecto CUI 1234567" in val["resumen"]
    assert le.resto.startswith("Aquí va") and le.texto == RECIBIDO


def test_asignar_reparte_destinos_anexos_e_informativos():
    le = pegado.interpretar(RECIBIDO)
    campos, anexos, info = pegado.asignar(le)
    assert campos["asunto"].startswith("Solicito interceder") and campos["clase"] == "oficio"
    assert "remitente_institucion" not in campos and "prioridad" not in campos    # destino null
    assert anexos["nota"] == ["Dirigido a: Despacho congresal", "Prioridad: alta", "Origen: externo",
                              "Acción requerida: Gestionar ante el MEF la priorización del proyecto"]
    assert info["observaciones"] == ["La fecha de recepción se tomó del correo."]
    final = con_anexos(campos, anexos, {"nota": "Prioridad: alta"})
    assert final["nota"].startswith("Prioridad: alta\nDirigido a:") and final["nota"].count("Prioridad") == 1


def test_comparar_estados_y_aplicar():
    le = pegado.interpretar(RECIBIDO)
    campos, _, _ = pegado.asignar(le)
    actual = {"asunto": "", "clase": "carta", "std_numero": "0004521", "via": ""}
    dif = pegado.comparar(campos, actual, etiquetas_de(le.esquema), dudosos={"atencion"})
    por = {d["clave"]: d for d in dif}
    assert por["asunto"]["estado"] == "nuevo" and por["asunto"]["aceptar"]
    assert por["clase"]["estado"] == "distinto" and por["clase"]["actual"] == "carta"
    assert "std_numero" not in por                                        # igual: no se lista
    assert por["atencion"]["estado"] == "dudoso" and not por["atencion"]["aceptar"]
    assert por["asunto"]["etiqueta"] == "Asunto" and por["remitente_cargo"]["etiqueta"] == "Cargo del remitente"
    aplicado = aplicar(dif, actual)
    assert aplicado["clase"] == "oficio" and aplicado["atencion"] if "atencion" in aplicado else True
    assert aplicado["std_numero"] == "0004521" and "atencion" not in aplicado



def test_comparar_lista_frente_a_texto_una_por_linea():
    # El formulario guarda destinatarios y copias como texto «uno por línea»; la IA los trae en lista.
    propuesto = {"destinatario_nombre": ["Wilfredo Oscorima Núñez"],
                 "con_copia": ["Director de la DREA", "Archivo"],
                 "tipo": "oficio"}
    actual = {"destinatario_nombre": "Wilfredo Oscorima Núñez ",
              "con_copia": "Director de la DREA\r\nArchivo\n",
              "tipo": "oficio"}
    assert pegado.comparar(propuesto, actual) == []
    otro = pegado.comparar({"con_copia": ["Archivo", "Director de la DREA"]}, actual)
    assert [d["estado"] for d in otro] == ["distinto"]
    assert pegado.comparar({"con_copia": [{"a": 1}]}, {"con_copia": "x"})[0]["estado"] == "distinto"

def test_errores_claros_formato_desconocido_yaml_roto_y_tipo_no_admitido():
    nada = pegado.interpretar("Les comparto el oficio que llegó hoy.")
    assert not nada.valido and "tipo: …" in nada.errores[0] and "documento-recibido" in nada.errores[0]
    roto = pegado.interpretar("tipo: documento-recibido\nasunto: a · origen: b\n  :mal")
    assert not roto.valido and "YAML" in roto.errores[0]
    otro = pegado.interpretar("tipo: agenda-actividades\nversion: 1\nactividades: []", ("documento-recibido",))
    assert not otro.valido and "no acepta" in otro.errores[0]
    inexistente = pegado.interpretar("tipo: factura\nversion: 1")
    assert not inexistente.valido and "no existe" in inexistente.errores[0]
    sin_obligatorio = pegado.interpretar("tipo: documento-recibido\nversion: 1\nremitente: Alguien")
    assert not sin_obligatorio.valido and "Asunto" in sin_obligatorio.errores[0]


def test_dudas_claves_desconocidas_y_version():
    le = pegado.interpretar("tipo: documento-recibido\nversion: 99\nasunto: Prueba\nclase: telegrama\ncolor: rojo")
    assert le.valido  # las dudas no son errores
    assert "clase" in le.dudas and le.dudas["clase"]["valor"] == "telegrama" and "oficio" in le.dudas["clase"]["opciones"]
    assert any("desconocida «color»" in a for a in le.avisos) and any("version 99" in a for a in le.avisos)
    assert "clase" not in le.valores


def test_mensaje_con_rotulos_sigue_valiendo_como_documento_recibido():
    le = pegado.interpretar(COMUNICADO, ("documento-recibido",))
    assert le.valido and le.fuente == "rotulos"
    assert le.valores["asunto"].startswith("Solicito interceder") and le.valores["atencion"] == "interceder"
    ag = pegado.interpretar(AGENDA)
    assert ag.valido and ag.valores["agenda"]["titulo"].startswith("Décima Sesión") and ag.valores["agenda"]["inicio"] == "2026-09-03T18:30:00"
    # En un formulario que no admite recibidos, el mensaje con rótulos no se reconoce.
    assert not pegado.interpretar(COMUNICADO, ("agenda-actividades",)).valido


AGENDA_YAML = """tipo: agenda-actividades
version: 1
actividades:
  - titulo: Sesión ordinaria de la Comisión de Educación
    tipo: sesión de comisión
    inicio: 2026-09-03 18:30
    fin: 2026-09-03 20:00
    lugar: Sala Grau
    modalidad: híbrida
    participa:
      - Diputado titular
    documento: Oficio N.º 1120-2026-CR/CEA
    recordatorio: 60
  - titulo: Ceremonia por el aniversario del distrito
    inicio: 15/09/2026
    todo_el_dia: sí
    tipo: invitación
  - titulo: Sin fecha
    inicio: cuando se pueda
observaciones: []
"""


def test_agenda_lista_de_bloques_con_tipos_sinonimos_y_error_por_fila():
    le = pegado.interpretar(AGENDA_YAML, ("agenda-actividades",))
    assert not le.valido  # la tercera actividad no tiene fecha legible
    assert any("actividades[3]" in e or "Inicio" in e for e in le.errores)
    a1, a2 = le.valores["actividades"][0], le.valores["actividades"][1]
    assert a1["tipo"] == "comision" and a1["modalidad"] == "mixta" and a1["inicio"] == "2026-09-03T18:30:00"
    assert a1["fin"] == "2026-09-03T20:00:00" and a1["recordatorio"] == 60 and a1["participa"] == ["Diputado titular"]
    assert a2["tipo"] == "externa" and a2["inicio"] == "2026-09-15" and a2["todo_el_dia"] is True
    le2 = pegado.interpretar(AGENDA_YAML.replace("  - titulo: Sin fecha\n    inicio: cuando se pueda\n", ""))
    assert le2.valido and len(le2.valores["actividades"]) == 2


SEGUIMIENTO = """tipo: seguimiento-documento
version: 1
documento: OF-0123-2026-2027
expediente_entidad: HT-2026-004512
estado_propuesto: en trámite
ubicacion: Oficina de Planeamiento
plazo_legal:
  norma: TUO de la Ley 27444
  articulo: "35"
  dias: 30
  desde: 2026-09-01
  vence: 2026-10-13
actuaciones:
  - fecha: 2026-09-01
    clase: presentación
    texto: Ingresó por mesa de partes virtual
    fuente: cargo
  - fecha: 2026-09-20
    clase: llamada telefónica
    texto: Se consultó el estado; está en la oficina de planeamiento
respuestas:
  - fecha: 2026-10-01
    documento: Oficio N.º 555-2026-ENTIDAD
    std_numero: "0009988"
    completa: no
pendientes:
  - Reiterar si no responde al 13 de octubre
proxima_revision: 2026-10-14
"""


def test_seguimiento_bloques_anidados_y_vocabularios():
    le = pegado.interpretar(SEGUIMIENTO, ("seguimiento-documento",))
    assert le.valido
    assert le.valores["estado_propuesto"] == "en_tramite"
    assert le.valores["plazo_legal"] == {"norma": "TUO de la Ley 27444", "articulo": "35", "dias": 30, "desde": "2026-09-01", "vence": "2026-10-13"}
    act = le.valores["actuaciones"]
    assert [a["clase"] for a in act] == ["envio", "llamada"]
    assert le.valores["respuestas"][0]["completa"] is False and le.valores["respuestas"][0]["std_numero"] == "0009988"
    campos, anexos, info = pegado.asignar(le)
    assert campos["expediente_entidad"] == "HT-2026-004512" and campos["actuaciones"] == act and campos["plazo_legal"]["dias"] == 30
    assert anexos["std_nota"] == ["Dónde está: Oficina de Planeamiento"]
    assert info["estado_propuesto"] == "en_tramite" and info["proxima_revision"] == "2026-10-14" and info["respuestas"]


@pytest.mark.parametrize("entrada, salida", [
    ("2026-10-11", "2026-10-11"), ("11/10/2026", "2026-10-11"), ("3 de octubre de 2026", "2026-10-03"),
    ("2026-10-11 15:30", "2026-10-11"), ("hoy", ""), ("2026-13-01", ""),
])
def test_fechas_en_todas_sus_formas(entrada, salida):
    assert v.fecha(entrada) == salida


def test_fecha_hora_y_hora():
    assert v.fecha_hora("2026-10-11 15:30") == ("2026-10-11", "15:30")
    assert v.fecha_hora("2026-10-11T09:05:00") == ("2026-10-11", "09:05")
    assert v.fecha_hora("11/10/2026 6:30 p. m.") == ("2026-10-11", "18:30")
    assert v.fecha_hora("11/10/2026") == ("2026-10-11", "")
    assert v.hora("9:00") == "09:00" and v.hora("6:30 pm") == "18:30" and v.hora("nunca") == ""
    assert v.lista("a; b\n- c") == ["a", "b", "c"] and v.lista(None) == [] and v.booleano("Sí") is True


def test_solicitud_con_sumilla_no_exige_asunto():
    texto = """tipo: documento-administrativo
version: 1
tipo_documental: solicitud
sumilla_solicito: "SOLICITO: Revisión de la tarifa"
cuerpo: |
  Presentamos nuestra solicitud.
"""
    lectura = pegado.interpretar(texto, ("documento-administrativo",))
    assert lectura.valido, lectura.errores
    campos, _, _ = pegado.asignar(lectura)
    assert campos["sumilla_solicito"] == "SOLICITO: Revisión de la tarifa"
    assert "asunto" not in campos
    assert not pegado.interpretar(texto.replace("tipo_documental: solicitud", "tipo_documental: oficio")).valido


def test_referencia_y_adjuntos_sin_fecha_anexos_ni_paginas():
    # Edison, 2026-10-18: la IA escribió la Referencia y el «Adj.» con fecha, «y anexos» y páginas.
    texto = """```yaml
tipo: documento-administrativo
version: 1
tipo_documental: oficio
asunto: "Solicita evaluar acciones de control"
referencia:
  - "Oficio Múltiple Nº 007-2026-ENTIDAD-X/P, de 15 de octubre de 2026, y anexos (31 páginas del archivo remitido)."
cuerpo: |
  Es grato dirigirme a usted.
anexo:
  - "Oficio Múltiple Nº 007-2026-ENTIDAD-X/P, de 15 de octubre de 2026, y anexos (31 páginas del archivo remitido)."
```"""
    le = pegado.interpretar(texto, ("documento-administrativo",))
    assert le.valido, le.errores
    campos, _, _ = pegado.asignar(le)
    assert campos["referencia"] == ["Oficio Múltiple Nº 007-2026-ENTIDAD-X/P"]
    assert campos["anexo"] == ["Oficio Múltiple Nº 007-2026-ENTIDAD-X/P"]
    assert any("solo la denominación y el número" in a for a in le.avisos)


RECIBIDO_V2 = """```yaml
tipo: documento-recibido
version: 2
documento: "Oficio N.º 0301-2026-FTR/P"
clase: oficio
categoria: pronunciamiento
categoria_confianza: baja
categoria_alternativas: [comunicacion, seguimiento]
relacion: continuacion
expediente: "EXP-2026-0045"
reunion: "Mesa de trabajo con transportistas (2026-10-10)"
via: std
remitente: "Pedro Prueba"
remitente_cargo: Presidente
remitente_institucion: "Federación de Transportistas de Prueba"
fecha_documento: 2026-10-15
fecha_recepcion: 2026-10-16
std_numero: "0005120"
dirigido_a: Despacho
asunto: Posición del gremio tras la mesa de trabajo
referencia: null
resumen: Reitera los acuerdos de la mesa.
atencion: conocimiento
plazo: null
prioridad: media
origen: externo
accion_requerida: null
norma: null
agenda: null
observaciones: []
```
"""


def test_recibido_v2_trae_categoria_confianza_alternativas_y_cruces():
    le = pegado.interpretar(RECIBIDO_V2, ("documento-recibido",))
    assert le.valido and le.version == 2
    val = le.valores
    assert val["categoria"] == "pronunciamiento" and val["categoria_confianza"] == "baja"
    assert val["categoria_alternativas"] == ["comunicacion", "seguimiento"]
    assert val["relacion"] == "continuacion" and val["expediente"] == "EXP-2026-0045"
    assert val["reunion"].startswith("Mesa de trabajo")
    campos, anexos, informativos = pegado.asignar(le)
    assert campos["categoria"] == "pronunciamiento"          # va a la ficha
    assert "categoria_confianza" not in campos and "expediente" not in campos   # solo cruces e informativos
    assert any("continuacion" in str(v) for v in anexos.values())  # la relación se anexa a la nota
    # Un sinónimo de categoría se normaliza; uno desconocido es una duda con las opciones del vocabulario.
    le2 = pegado.interpretar(RECIBIDO_V2.replace("categoria: pronunciamiento", "categoria: respuesta de gremio"), ("documento-recibido",))
    assert le2.valores["categoria"] == "pronunciamiento"
    le3 = pegado.interpretar(RECIBIDO_V2.replace("categoria: pronunciamiento", "categoria: cosa rara"), ("documento-recibido",))
    assert "categoria" in le3.dudas and set(le3.dudas["categoria"]["opciones"]) == {"comunicacion", "respuesta", "invitacion", "seguimiento", "pronunciamiento", "anexo", "proyecto_ley"}


def test_sin_cerca_el_cuerpo_en_bloque_no_se_corta_en_el_primer_parrafo():
    """2026-10-26: pegado sin ```, el cuerpo de un oficio llegaba solo con su primer párrafo y sin observaciones."""
    texto = (
        "tipo: documento-administrativo\nversion: 1\ntipo_documental: oficio\nasunto: \"Solicita libros\"\n"
        "cuerpo: |\n  Primer párrafo.\n\n  En tal sentido, solicito:\n\n  1. Uno: «Libro».\n  2. Dos.\n\n"
        "  Sin otro particular.\nobservaciones:\n  - \"cuerpo: referencial.\"\n\nGracias por la consulta."
    )
    bloque, resto = pegado.extraer_bloque(texto)
    assert resto == "Gracias por la consulta."
    le = pegado.interpretar(texto, ("documento-administrativo",))
    assert le.valido
    assert le.valores["cuerpo"].startswith("Primer párrafo.\n\nEn tal sentido") and "Sin otro particular." in le.valores["cuerpo"]
    assert le.valores["observaciones"] == ["cuerpo: referencial."]


def test_mocion_de_orden_del_dia():
    # La moción (2026-10-26, prompt 21): la clase se reconoce por su sinónimo y las listas viajan una por línea.
    texto = """```yaml
tipo: mocion
version: 1
tipo_mocion: interpelación
asunto: "Moción por la cual se propone interpelar al ministro de Educación"
autores:
  - Nombre Apellido Uno
adherentes:
  - Nombre Apellido Dos
cuerpo: |
  Que, hay un hecho;
acuerdo:
  - Interpelar al ministro.
pliego:
  - ¿Cuánto se ejecutó?
firmas_minimas: 20
```"""
    le = pegado.interpretar(texto, ("mocion",))
    assert le.valido, le.errores
    campos, _, informativos = pegado.asignar(le)
    assert campos["tipo_mocion"] == "Pedidos de interpelación al Consejo de Ministros o ministros"
    assert campos["adherentes"] == ["Nombre Apellido Dos"] and campos["acuerdo"] == ["Interpelar al ministro."]
    assert informativos["firmas_minimas"] == 20
    # Las mismas doce clases que el registro de tipos de Qillqasqa (el formulario y la extensión).
    from qillqasqa.servicios.mociones import NOMBRES_MOCION
    assert pegado.cargar()["mocion"].campos["tipo_mocion"]["valores"] == NOMBRES_MOCION


# --- lo que devuelven las IA de verdad (2026-10-31, Edison: «no se reconoce el resultado del prompt») -------------

_BASE = 'tipo: documento-recibido\nversion: 6\ndocumento: "Oficio N° 001-2026-GRE"\nclase: oficio\nremitente: "Ana Prueba"\nasunto: "Remito información"\n'


def test_dos_puntos_sin_comillas_se_reparan_y_se_avisa():
    le = pegado.interpretar("```yaml\n" + _BASE.replace('asunto: "Remito información"', "asunto: Remito información: proyecto de agua") + "```",
                            ("documento-recibido",))
    assert le.valido and le.valores["asunto"] == "Remito información: proyecto de agua"
    assert any("entre comillas" in a for a in le.avisos)


def test_varios_bloques_del_recibido_son_los_documentos_del_envio_2026_11_09():
    """Dos oficios en un registro: la IA devuelve un bloque por oficio (con cerca, sin cerca o separados por `---`). Cada
    bloque de más es un documento de `documentos`; antes se leía el primero y el segundo oficio se perdía."""
    otro = _BASE.replace("001-2026", "002-2026").replace("Remito información", "Solicito apoyo")
    for texto in ("```yaml\n" + _BASE + "```\n\n📌 NUEVO DOCUMENTO RECIBIDO\n\n```yaml\n" + otro + "```",
                  _BASE + "\n📌 NUEVO DOCUMENTO RECIBIDO\n\n" + otro,
                  _BASE + otro,
                  "```yaml\n" + _BASE + "---\n" + otro + "```"):
        le = pegado.interpretar(texto, ("documento-recibido",))
        assert le.valido, (texto, le.errores)
        assert le.valores["asunto"] == "Remito información"
        assert [d["asunto"] for d in le.valores["documentos"]] == ["Solicito apoyo"], texto
        assert any("Llegaron 2 bloques: cada uno" in a for a in le.avisos)
    # Un formato sin lista de documentos (la agenda) sigue leyendo el primero y lo dice.
    agenda = 'tipo: agenda-actividades\nversion: 1\nactividades:\n  - titulo: "Sesión"\n    inicio: 2026-11-10 09:00\n'
    le = pegado.interpretar("```yaml\n" + agenda + "```\n\n```yaml\n" + agenda + "```", ("agenda-actividades",))
    assert le.valido and any("se leyó el primero" in a for a in le.avisos)


def test_comillas_tipograficas_y_versiones_anteriores():
    le = pegado.interpretar("```yaml\n" + _BASE.replace('"Ana Prueba"', "“Ana Prueba”").replace("version: 6", "version: 4") + "```",
                            ("documento-recibido",))
    assert le.valido and le.valores["remitente"] == "Ana Prueba" and le.avisos == []


def test_un_bloque_roto_dice_la_linea():
    le = pegado.interpretar("```yaml\ntipo: documento-recibido\nasunto: [abierto\n```", ("documento-recibido",))
    assert not le.valido and "línea 2" in le.errores[0]


def test_reparar_yaml_no_toca_textos_en_bloque_ni_lo_ya_entrecomillado():
    texto = 'a: "x: y"\nb: |\n  linea: con dos puntos\nc: [uno, dos]\nd: libre: sí'
    reparado, n = pegado.lector.reparar_yaml(texto)
    assert n == 1 and 'd: "libre: sí"' in reparado and 'a: "x: y"' in reparado and "b: |" in reparado


def test_comillas_rectas_dentro_de_un_texto():
    """2026-12-28: la cita de una norma traía el nombre de la directiva entre comillas rectas y el bloque no se leía."""
    t = ('tipo: documento-recibido\nversion: 18\nasunto: "Remite la "Directiva N.° 1: pedidos""\n'
         'resumen: "Directiva" aprobada en 2025\nobservaciones:\n  - "Dice "a la brevedad" y no da fecha"\n')
    le = pegado.interpretar(t, ("documento-recibido",))
    assert le.valido, le.errores
    assert le.crudo["asunto"] == 'Remite la "Directiva N.° 1: pedidos"'
    assert le.crudo["resumen"] == '"Directiva" aprobada en 2025'
    assert le.crudo["observaciones"] == ['Dice "a la brevedad" y no da fecha']
    assert any("3 valor(es)" in a for a in le.avisos)


def test_reparar_comillas_no_toca_lo_que_esta_bien_ni_da_por_bueno_lo_cortado():
    bien = 'a: "x \\"y\\" z"\nb: |\n  cita: "la "otra" cosa"\n\n  - "un "dos" tres"\nc: ["uno", "dos"]\nd: "x" # "nota"'
    assert pegado.lector.reparar_yaml(bien) == (bien, 0)
    for cortado in ('resumen: "se aprobó la Directiva', 'resumen: "se aprobó la "Directiva', 'resumen: "la "Directiva" de'):
        le = pegado.interpretar("tipo: documento-recibido\nasunto: Algo\n" + cortado, ("documento-recibido",))
        assert not le.valido and "línea 3, «resumen:" in le.errores[0], cortado


def test_un_envio_con_varios_documentos_distintos():
    """documento-recibido v8 (2026-11-03): el bloque es el primer documento y `documentos` trae los otros, con todas sus
    claves (`@campos`); uno incompleto no tumba el pegado. La clase `memorando` y la categoría `proyecto_ley`."""
    t = """```yaml
tipo: documento-recibido
version: 8
documento: "Oficio N.° 000382-2026-IN/DM"
clase: oficio
categoria: respuesta
asunto: "Remite información"
archivos: ["OFICIO 000382.pdf", "anexo1.pdf"]
documentos:
  - documento: "Memorando N.° 0045-2026-IN/OGPP"
    clase: memorándum
    categoria: proyecto de ley
    asunto: "Opinión sobre el PL"
    archivos: ["MEMO 45.pdf"]
  - documento: "Informe N.° 12-2026"
    clase: informe
```"""
    le = pegado.interpretar(t, ("documento-recibido",))
    assert le.valido, le.errores
    otros = le.valores["documentos"]
    assert [(d["clase"], d.get("categoria")) for d in otros] == [("memorando", "proyecto_ley"), ("informe", None)]
    assert le.valores["archivos"] == ["OFICIO 000382.pdf", "anexo1.pdf"] and otros[0]["archivos"] == ["MEMO 45.pdf"]
    assert "documentos" not in pegado.esquema_de("documento-recibido").bloque("@campos")
    v7 = pegado.interpretar("tipo: documento-recibido\nversion: 7\nasunto: Algo\n", ("documento-recibido",))
    assert v7.valido and not v7.avisos


# --- un bloque opcional a medias no tumba el registro (2026-11-09, la secretaria: «Falta Inicio (agenda.inicio)») ---

_CAPTURA = """```yaml
tipo: documento-recibido
version: 9
documento: "Oficio N° 029-2026-2027-XYZ/SR"
clase: oficio
responde_a_numero: null
responde_a_anio: null
responde_a_expediente: null
responde_a_std: null
reunion: null
via: otro
remitente: "Ana Prueba Ficticia"
remitente_cargo: "Senador de la República"
std_numero: "0000001"
asunto: "Remite información"
agenda:
  titulo: null
  tipo: null
  inicio: null
  todo_el_dia: false
  lugar: null
principal: "OFICIO 029.pdf"
archivos: ["OFICIO 029.pdf", "ANEXO.pdf"]
identificadores:
  - tipo: cui
    valor: null
documentos: []
```"""


def test_agenda_con_todo_en_null_es_agenda_ausente():
    le = pegado.interpretar(_CAPTURA, ("documento-recibido",))
    assert le.valido, le.errores
    assert "agenda" not in le.valores and le.valores["remitente"] == "Ana Prueba Ficticia"
    assert not any("Actividad" in a for a in le.avisos)


def test_agenda_sin_inicio_o_codigo_sin_valor_se_deja_de_lado_con_un_aviso():
    texto = _CAPTURA.replace("  titulo: null", '  titulo: "Reunión de coordinación"')
    le = pegado.interpretar(texto, ("documento-recibido",))
    assert le.valido, le.errores
    assert "agenda" not in le.valores and le.valores["identificadores"] == []
    assert "«Actividad que convoca» incompleto, no se usa: falta Inicio." in le.avisos
    assert any(a.startswith("«Códigos del documento» n.º 1 incompleto") for a in le.avisos)
    # Una fecha ilegible tampoco tumba el registro: se dice cuál.
    le = pegado.interpretar(texto.replace("  inicio: null", "  inicio: por confirmar"), ("documento-recibido",))
    assert le.valido and any("Actividad que convoca" in a and "no es una fecha legible" in a for a in le.avisos)
    # La agenda completa sigue entrando.
    le = pegado.interpretar(texto.replace("  inicio: null", "  inicio: 2026-11-12 10:00"), ("documento-recibido",))
    assert le.valido and le.valores["agenda"]["inicio"] == "2026-11-12T10:00:00"


def test_el_otro_documento_con_agenda_a_medias_tampoco_tumba_el_pegado():
    otro = _CAPTURA.replace("```yaml\n", "").replace("```", "").replace("029-2026", "030-2026").replace("  titulo: null", '  titulo: "Visita"')
    le = pegado.interpretar(_CAPTURA + "\n\n```yaml\n" + otro + "```", ("documento-recibido",))
    assert le.valido, le.errores
    assert [d["documento"] for d in le.valores["documentos"]] == ["Oficio N° 030-2026-2027-XYZ/SR"]
    assert "«Actividad que convoca» (documentos[1]) incompleto, no se usa: falta Inicio." in le.avisos


def test_fuera_de_la_mesa_de_partes_un_bloque_a_medias_sigue_siendo_error():
    """`incompletos: omitir` es de los esquemas de recepción: en una rendición, un comprobante sin importe no se pierde."""
    assert pegado.esquema_de("documento-recibido").incompletos == "omitir"
    assert pegado.esquema_de("comprobantes-gasto").incompletos == "error"
    le = pegado.interpretar('tipo: agenda-actividades\nversion: 1\nactividades:\n  - titulo: "Sesión"\n    inicio: null\n',
                            ("agenda-actividades",))
    assert not le.valido and any("agenda" not in e and "Inicio" in e for e in le.errores)


def test_quien_envia_viaja_a_la_ficha_y_la_version_9_se_lee_sin_aviso_2026_11_11():
    """Esquema 10 (el Oficio N° 029-2026-FENDUPP-H salió con remitente «Congreso de la República»): el tipo de remitente
    por membrete y firma, su confianza, la sede, la evidencia y el indicio de papel pasan con su nombre a los campos que
    recibe la Mesa de Partes (también en cada otro documento del envío); un bloque de la 9 sigue entrando sin aviso."""
    nuevo = _BASE.replace("version: 6", "version: 10") + (
        "remitente_tipo: federación sindical\nremitente_tipo_confianza: alta\nremitente_departamento: \"Junín\"\n"
        "remitente_evidencia: \"membrete: Federación; firma: Secretario General\"\nindicio_impreso: true\n"
        "documentos:\n  - documento: \"Informe N° 1\"\n    asunto: \"Otro\"\n    remitente_tipo: empresa pública\n"
        "    indicio_impreso: false\n")
    le = pegado.interpretar("```yaml\n" + nuevo + "```", ("documento-recibido",))
    assert le.valido and le.avisos == [], (le.errores, le.avisos)
    campos, _, _ = pegado.asignar(le)
    assert {k: campos[k] for k in campos if k.startswith(("remitente_", "indicio"))} == {
        "remitente_tipo": "organizacion", "remitente_tipo_confianza": "alta", "remitente_departamento": "Junín",
        "remitente_evidencia": "membrete: Federación; firma: Secretario General", "indicio_impreso": True}
    assert le.valores["documentos"][0]["remitente_tipo"] == "empresa" and le.valores["documentos"][0]["indicio_impreso"] is False
    viejo = pegado.interpretar("```yaml\n" + _BASE.replace("version: 6", "version: 9") + "```", ("documento-recibido",))
    assert viejo.valido and viejo.avisos == [] and "remitente_tipo" not in viejo.valores


def test_recibido_v11_trae_el_pedido_de_articulado_para_la_ley_de_presupuesto_2026_11_12():
    """Esquema 11 (2026-11-12): `pedido_presupuesto` con cada artículo propuesto; viaja con su nombre a la Mesa de Partes
    (punku/presupuesto.py). La 10 se sigue leyendo sin aviso."""
    texto = """```yaml
tipo: documento-recibido
version: 11
documento: "Oficio N° 0123-2026-UNE/R"
remitente: "Ana Pérez Quispe"
asunto: "Solicitud de inclusión de articulados en la Ley de Presupuesto del Sector Público para el Año Fiscal 2027"
pedido_presupuesto:
  pide: true
  anio_fiscal: "2027"
  instrumento: ley de presupuesto
  proyecto_ley: null
  confianza: alta
  evidencia: "asunto: solicitud de inclusión de articulados"
  articulos:
    - numero: "X"
      titulo: "Financiamiento de becas de la universidad"
      texto: |
        Autorízase, durante el Año Fiscal 2027, la incorporación de recursos hasta por la suma de S/ 14 000 000,00.

        Los recursos no pueden destinarse a fines distintos.
      pliego: "Ministerio de Educación"
      monto: "S/ 14 000 000,00"
      cui: null
      sustento: "Brecha de becas"
```"""
    le = pegado.interpretar(texto)
    assert le.valido, le.errores
    assert le.version == 11 and not [a for a in le.avisos if "versión" in a.lower()]
    p = le.valores["pedido_presupuesto"]
    assert p["pide"] is True and p["instrumento"] == "ley_presupuesto" and p["anio_fiscal"] == "2027"
    a = p["articulos"][0]
    assert a["titulo"] == "Financiamiento de becas de la universidad" and a["monto"] == "S/ 14 000 000,00"
    assert "Los recursos no pueden destinarse" in a["texto"]
    campos, _, _ = pegado.asignar(le)
    assert campos["pedido_presupuesto"]["articulos"][0]["pliego"] == "Ministerio de Educación"
    # La 10, sin el bloque: se lee sin aviso de versión.
    viejo = pegado.interpretar(texto.split("pedido_presupuesto:")[0].replace("version: 11", "version: 10") + "```")
    assert viejo.valido and viejo.version == 10 and "pedido_presupuesto" not in viejo.valores
    assert not [a for a in viejo.avisos if "versión" in a.lower()]


def test_una_unidad_hecha_de_signos_no_es_vacia():
    """2026-11-16: «unidad: "%"» de una cifra de lámina se perdía (normalizar quita los signos); «-» sigue siendo vacío."""
    b = ('tipo: laminas\nversion: 1\nlaminas:\n  - plantilla: cifras\n    titular: x\n    cifras:\n'
         '      - valor: "84,5"\n        unidad: "%"\n        fuente: F\n      - valor: "2"\n        unidad: "-"\n        fuente: F\n')
    cifras = pegado.interpretar(b, ("laminas",)).valores["laminas"][0]["cifras"]
    assert cifras[0]["unidad"] == "%" and "unidad" not in cifras[1]


def test_la_ficha_de_un_anexo_pide_todo_lo_que_la_pantalla_muestra():
    """2026-12-07, Edison, mirando dos informes del MEF que llegaron como anexos: «no está dando la información completa
    de los anexos, debería dar toda la información».

    No era que la IA no leyera: `ficha_anexo` solo declaraba seis claves, así que quién firma el anexo, su cargo, su
    entidad, a quién va, su referencia, lo que pide, su plazo y sus dudas los descartaba el validador y la ficha los
    mostraba siempre vacíos. Ahora el bloque pide lo MISMO que la ficha de un archivo del recibido
    (punku/entradas.py::CAMPOS_FICHA_ARCHIVO), menos `categoria`, que es la relación del ENVÍO con el despacho."""
    from punku.entradas import CAMPOS_FICHA_ARCHIVO

    from app.servicios.pegado.esquemas import esquema_de

    bloque = esquema_de("documento-recibido").bloque("ficha_anexo")
    assert set(bloque) == {"archivo", *CAMPOS_FICHA_ARCHIVO} - {"categoria"}
    assert bloque["archivo"]["obligatorio"] is True
    # La clase se elige de una lista en la pantalla: el bloque la valida con el mismo vocabulario del principal.
    assert bloque["clase"]["tipo"] == "opcion"
