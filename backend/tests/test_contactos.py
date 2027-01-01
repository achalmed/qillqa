"""Contactos del directorio (2026-10-13, servicios/contactos.py): leer el .vcf del celular y el .csv
de Google Contacts, hallar duplicados (mismo celular, correo o nombre), fusionar sin pisar datos,
exportar a vCard y proponer el remitente de la mesa virtual. Pruebas puras, con datos ficticios."""

from app.servicios import contactos as c

VCF_GOOGLE = (
    "BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Rosa María Quispe Huamán\r\nN:Quispe Huamán;Rosa María;;;\r\n"
    "TEL;TYPE=CELL:+51 987 654 321\r\nTEL;TYPE=WORK:(01) 311-7777\r\nEMAIL;TYPE=INTERNET:rosa.quispe@ejemplo.pe\r\n"
    "EMAIL;TYPE=INTERNET:rosamq@correo.test\r\nORG:Gobierno Regional de Prueba;Gerencia de Desarrollo Social\r\n"
    "TITLE:Gerenta regional\r\nCATEGORIES:Gobierno regional,myContacts\r\nNOTE:Conocida en la sesión\\, del 5 de octubre\r\n"
    "END:VCARD\r\n"
    "BEGIN:VCARD\r\nVERSION:3.0\r\nN:Pérez;Juan;;;\r\nitem1.TEL:987-111-222\r\nitem1.X-ABLabel:Móvil\r\nEND:VCARD\r\n"
)

VCF_ANDROID_21 = (
    "BEGIN:VCARD\nVERSION:2.1\nN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Ram=C3=ADrez;Luc=C3=ADa;;;\n"
    "FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Luc=C3=ADa Ram=C3=ADrez\nTEL;CELL;PREF:0051966555444\n"
    "TEL;HOME:066-312233\nEND:VCARD\n"
)

CSV_GOOGLE = (
    "First Name,Middle Name,Last Name,Organization Name,Organization Title,Notes,Labels,E-mail 1 - Label,E-mail 1 - Value,"
    "Phone 1 - Label,Phone 1 - Value,Phone 2 - Label,Phone 2 - Value\n"
    "Carlos,,Mamani Ccori,Radio de Prueba,Periodista,,* starred ::: Prensa ::: * myContacts,* Work,carlos@radio.test,"
    "Mobile,+51 955 444 333 ::: 944 000 111,Work,066 555 000\n"
    ",,,Sin Nombre SAC,,,,,,,,,\n"
)


def test_vcard_de_google_lee_nombre_telefonos_correos_y_grupos():
    lista = c.leer_vcard(VCF_GOOGLE)
    assert len(lista) == 2
    r = lista[0]
    assert r["nombre"] == "Rosa María Quispe Huamán"
    assert r["celular"] == "987654321" and r["telefono"] == "(01) 311-7777"
    assert r["email"] == "rosa.quispe@ejemplo.pe" and r["email_alterno"] == "rosamq@correo.test"
    assert r["institucion"] == "Gobierno Regional de Prueba" and r["area"] == "Gerencia de Desarrollo Social"
    assert r["cargo"] == "Gerenta regional"
    assert r["etiquetas"] == ["Gobierno regional"]  # «myContacts» es del sistema de Google
    assert r["notas"] == "Conocida en la sesión, del 5 de octubre"
    # Sin FN: el nombre sale de N; el teléfono con prefijo itemN también se lee.
    assert lista[1]["nombre"] == "Juan Pérez" and lista[1]["celular"] == "987111222"


def test_vcard_21_de_android_con_quoted_printable():
    (r,) = c.leer_vcard(VCF_ANDROID_21)
    assert r["nombre"] == "Lucía Ramírez"
    assert r["celular"] == "966555444" and r["telefono"] == "066-312233"


def test_csv_de_google_con_estrella_y_varios_valores():
    lista = c.leer_csv(CSV_GOOGLE)
    assert [x["nombre"] for x in lista] == ["Carlos Mamani Ccori", "Sin Nombre SAC"]
    r = lista[0]
    assert r["celular"] == "955444333" and r["telefono"] == "944000111"  # el segundo número no se pierde
    assert r["email"] == "carlos@radio.test" and r["cargo"] == "Periodista" and r["institucion"] == "Radio de Prueba"
    assert r["favorito"] is True and r["etiquetas"] == ["Prensa"]


def test_leer_archivo_decide_por_el_contenido():
    assert len(c.leer_archivo("contactos.txt", VCF_GOOGLE.encode())) == 2
    assert len(c.leer_archivo("google.csv", ("﻿" + CSV_GOOGLE).encode("utf-8"))) == 2
    for malo in (b"", b"hola mundo"):
        try:
            c.leer_archivo("x.pdf", malo)
        except ValueError:
            pass
        else:
            raise AssertionError("debió rechazarse")


def test_celulares_y_claves():
    assert c.normalizar_celular("+51 987 654 321") == "987654321"
    assert c.normalizar_celular("0051987654321") == "987654321"
    assert c.normalizar_celular("+1 (555) 123-4567") == "+1 (555) 123-4567"
    assert c.clave_telefono("+51 987 654 321") == c.clave_telefono("987654321")
    assert c.clave_nombre("Pérez Quispe, Juan") == c.clave_nombre("juan perez quispe")
    assert c.clave_nombre("Juan") == ""  # un nombre suelto no basta


DIRECTORIO = [
    {"id": 1, "nombre": "Rosa María Quispe Huamán", "cargo": "Gerenta", "celular": "", "telefono": "", "email": "rosa.quispe@ejemplo.pe", "email_alterno": "", "notas": "", "etiquetas": []},
    {"id": 2, "nombre": "Pedro Condori", "cargo": "", "celular": "987 111 222", "telefono": "", "email": "", "email_alterno": "", "notas": "", "etiquetas": ["Prensa"]},
    {"id": 3, "nombre": "Ana Torres Lima", "cargo": "", "celular": "", "telefono": "", "email": "", "email_alterno": "", "notas": "", "etiquetas": []},
]


def test_previa_marca_duplicados_por_celular_correo_y_nombre():
    leidos = [
        {**c.contacto_vacio(), "nombre": "R. Quispe", "email": "ROSA.QUISPE@ejemplo.pe"},
        {**c.contacto_vacio(), "nombre": "Juan Pérez", "celular": "+51987111222"},
        {**c.contacto_vacio(), "nombre": "Torres Lima Ana"},
        {**c.contacto_vacio(), "nombre": "Nueva Persona", "celular": "955000111"},
        {**c.contacto_vacio(), "nombre": "Otra Vez", "celular": "955 000 111"},
    ]
    filas = c.previa(leidos, DIRECTORIO)
    assert [f["accion"] for f in filas] == ["fusionar", "fusionar", "fusionar", "crear", "omitir"]
    assert filas[0]["duplicado"]["persona_id"] == 1 and filas[0]["duplicado"]["motivo"] == "mismo correo"
    assert filas[1]["duplicado"]["persona_id"] == 2 and filas[1]["duplicado"]["motivo"] == "mismo celular"
    assert filas[2]["duplicado"]["motivo"] == "mismo nombre"
    assert filas[4]["repetido_de"] == 3  # repetido dentro del mismo archivo


def test_fusionar_solo_rellena_lo_vacio_y_respeta_lo_protegido():
    p = DIRECTORIO[1]
    cambios = c.fusionar(p, {"celular": "944333222", "email": "pedro@radio.test", "cargo": "Editor", "notas": "Llamar en la tarde", "etiquetas": ["prensa", "Radio"]})
    assert "celular" not in cambios and cambios["telefono"] == "944333222"  # el celular nuevo va al fijo libre
    assert cambios["email"] == "pedro@radio.test" and cambios["cargo"] == "Editor"
    assert cambios["notas"] == "Llamar en la tarde"
    assert cambios["etiquetas"] == ["Prensa", "Radio"]  # sin repetir «prensa»
    assert c.fusionar(p, {"cargo": "Editor"}, protegidos={"cargo"}) == {}
    # Un dato que ya tiene no se pisa ni se duplica.
    assert c.fusionar(DIRECTORIO[0], {"email": "rosa.quispe@ejemplo.pe", "cargo": "Otra"}) == {}


def test_institucion_por_nombre_o_siglas_sin_adivinar():
    insts = [{"id": 1, "nombre": "Gobierno Regional de Prueba", "siglas": "GRP"}, {"id": 2, "nombre": "Municipalidad X", "siglas": ""},
             {"id": 3, "nombre": "Municipalidad X", "siglas": ""}]
    assert c.institucion_por_nombre("gobierno regional de prueba", insts)["id"] == 1
    assert c.institucion_por_nombre("GRP", insts)["id"] == 1
    assert c.institucion_por_nombre("Municipalidad X", insts) is None  # dos iguales: no se adivina
    assert c.institucion_por_nombre("", insts) is None
    # Las siglas que una entidad comparte con sus oficinas son las de la entidad (SUNAT, 2026-12-25).
    una = [{"id": 9, "nombre": "Superintendencia", "siglas": "SUP", "parent_id": 4}, {"id": 10, "nombre": "Adjunta", "siglas": "", "parent_id": 9},
           {"id": 11, "nombre": "Intendencia de Ayacucho", "siglas": "SUP", "parent_id": 10}]
    assert c.institucion_por_nombre("SUP", una)["id"] == 9
    assert c.institucion_por_nombre("SUP", [una[0], {**una[2], "parent_id": 77}]) is None


def test_exportar_vcard_y_volver_a_leerlo():
    texto = c.a_vcard([{"nombre": "Rosa María Quispe; Huamán", "cargo": "Gerenta, regional", "institucion_nombre": "Gobierno Regional de Prueba",
                        "celular": "987654321", "telefono": "066312233", "anexo": "12", "email": "rosa@ejemplo.pe", "etiquetas": ["Gobierno regional"],
                        "notas": "Línea uno\nLínea dos " + "x" * 120}])
    assert "TEL;TYPE=CELL:+51987654321" in texto and "\r\n" in texto
    assert all(len(linea.encode()) <= 75 for linea in texto.split("\r\n"))
    (r,) = c.leer_vcard(texto)
    assert r["nombre"] == "Rosa María Quispe; Huamán" and r["cargo"] == "Gerenta, regional"
    assert r["celular"] == "987654321" and r["email"] == "rosa@ejemplo.pe" and r["etiquetas"] == ["Gobierno regional"]
    assert r["notas"].startswith("Línea uno\nLínea dos")
    assert c.a_vcard([]) == ""


def test_propuesta_del_remitente_de_la_mesa_virtual():
    natural = c.propuesta_remitente({"tipo_persona": "natural", "nombre": "Ana Torres Lima", "telefono": "+51955000111", "correo": "ANA@correo.test",
                                     "doc_numero": "12345678"})
    assert natural["institucion"] is None
    assert natural["persona"] == {"nombre": "Ana Torres Lima", "cargo": "", "celular": "955000111", "email": "ana@correo.test", "etiquetas": ["Mesa de Partes"]}
    juridica = c.propuesta_remitente({"tipo_persona": "juridica", "nombre": "Asociación de Prueba", "doc_numero": "20123456789", "representante": "Luis Soto",
                                      "cargo": "Presidente", "telefono": "966111222", "correo": "", "direccion": "Jr. Falso 123"})
    assert juridica["institucion"]["ruc"] == "20123456789" and juridica["institucion"]["direccion"] == "Jr. Falso 123"
    assert juridica["persona"]["nombre"] == "Luis Soto" and juridica["persona"]["cargo"] == "Presidente"
    # El documento de identidad no pasa al directorio.
    assert "12345678" not in str(natural)
    # La persona propuesta se halla en el directorio por el mismo índice de la importación.
    assert c.Indice(DIRECTORIO).buscar(natural["persona"]) == (3, "nombre")


def test_vcard_con_apellidos_y_otro_celular():
    from app.servicios import contactos

    t = contactos.a_vcard([{"nombre": "Ana Quispe Rojas", "nombres": "Ana", "apellidos": "Quispe Rojas",
                            "celular": "987654321", "celular2": "966111222"}])
    assert "N:Quispe Rojas;Ana;;;" in t
    assert t.count("TEL;TYPE=CELL:") == 2


def test_numeros_pegados_y_validacion(ejemplo=None):
    """2026-10-27: dos fichas traían 18 y 36 dígitos en «celular» (varios números pegados)."""
    assert c.partir_numeros("987111222955444333") == ["987111222", "955444333"]
    assert c.partir_numeros("955555555944333222944444444911111111") == ["955555555", "944333222", "944444444", "911111111"]
    assert c.partir_numeros("+51 987 654 321 51966555444") == ["987654321", "966555444"]
    assert c.partir_numeros("987654321") == [] and c.partir_numeros("9876543219876") == []
    assert c.validar_telefono("+51 987 654 321") == "987654321"
    assert c.validar_telefono("(066) 31-2233", "teléfono") == "(066) 31-2233"
    assert c.validar_telefono("") == ""
    import pytest
    with pytest.raises(ValueError, match="parecen 2 celulares pegados \\(987111222, 955444333\\)"):
        c.validar_telefono("987111222955444333")
    with pytest.raises(ValueError, match="más de 15 dígitos"):
        c.validar_telefono("1234567890123456789")
    with pytest.raises(ValueError, match="menos de 6"):
        c.validar_telefono("12345", "otro celular")


def test_partir_anexo():
    assert c.partir_anexo("(01) 311-7777 anexo 7400, 7401") == ("(01) 311-7777", "7400, 7401")
    assert c.partir_anexo("anexo 3702") == ("", "3702")
    assert c.partir_anexo("066-312233") == ("066-312233", "")
    assert c.partir_anexo("") == ("", "")


def test_separar_titulo_y_recortar_cargo():
    assert c.separar_titulo("Mg. Emiliana Meza Vicente") == ("Magíster:", "Emiliana Meza Vicente")
    assert c.separar_titulo("Dra. Lourdes del Carmen Vigil") == ("Doctora:", "Lourdes del Carmen Vigil")
    assert c.separar_titulo("Ing Esaú Villantoy") == ("Ingeniero:", "Esaú Villantoy")
    assert c.separar_titulo("Rolando Quispe") == ("", "Rolando Quispe")
    assert c.separar_titulo("Ana") == ("", "Ana")
    assert c.recortar_cargo("Secretario General del SOMPH", ["Sindicato de Obreros…", "SOMPH"]) == "Secretario General"
    assert c.recortar_cargo("Presidente de la Asociación de Artesanos Shosaku Nagase", ["Asociación de Artesanos Shosaku Nagase"]) == "Presidente"
    assert c.recortar_cargo("Representante del SITRAOBREMUN en la comisión negociadora 2026-2027", ["SITRAOBREMUN"]) == "Representante en la comisión negociadora 2026-2027"
    assert c.recortar_cargo("Alcalde Distrital de San Juan Bautista", ["Municipalidad Distrital de San Juan Bautista"]) == "Alcalde Distrital de San Juan Bautista"
    assert c.recortar_cargo("Directora (e) de la UGEL Huamanga", ["UGEL Huamanga", "Unidad de Gestión Educativa Local Huamanga"]) == "Directora (e)"
    assert c.recortar_cargo("Dirigente del comité provincial del SUTEP Huanta", ["SUTEP Huanta"]) == "Dirigente del comité provincial"
    assert c.separar_titulo("Licenciado de la Red de Salud Puquio") == ("", "Licenciado de la Red de Salud Puquio")


def test_cargo_sin_lugar():
    from types import SimpleNamespace as F

    ayacucho = F(departamento="Ayacucho", provincia="Huamanga", distrito="Ayacucho", centro_poblado="")
    assert c.cargo_sin_lugar("Secretario general de Ayacucho", ayacucho) == "Secretario general"
    assert c.cargo_sin_lugar("Dirigente de la región Ayacucho", ayacucho) == "Dirigente"
    assert c.cargo_sin_lugar("Presidenta de la provincia de Huamanga", ayacucho) == "Presidenta"
    assert c.cargo_sin_lugar("Alcalde distrital de Ayacucho", ayacucho) == "Alcalde distrital"
    assert c.cargo_sin_lugar("Vocal en Ayacucho de la Corte", ayacucho) == "Vocal de la Corte"
    # Un lugar que no es el de la ficha se queda: no se sabe si sobra.
    assert c.cargo_sin_lugar("Regidor de Huanta", ayacucho) == "Regidor de Huanta"
    assert c.cargo_sin_lugar("Secretario general", ayacucho) == "Secretario general"
    assert c.cargo_sin_lugar("Secretario general de Ayacucho", F(departamento="", provincia="", distrito="", centro_poblado="")) == "Secretario general de Ayacucho"
    assert c.cargo_sin_lugar("", ayacucho) == ""


def test_descarga_markdown_y_excel():
    from datetime import date

    filas = {
        1: {"id": 1, "nombre": "Cina Sánchez G.", "cargo": "Secretaria general", "institucion_nombre": "Municipalidad Distrital de San Juan Bautista",
            "institucion_siglas": "MDSJB", "organizacion": "Sindicato de Obreros de la Municipalidad Distrital de San Juan Bautista",
            "organizacion_siglas": "SOMUN-SJB", "celular": "987654321", "telefono": "066123456", "anexo": "12", "email": "cina@correo.pe",
            "departamento": "Ayacucho", "provincia": "Huamanga", "distrito": "San Juan Bautista", "centro_poblado": "",
            "lugar": "Ayacucho, Huamanga, San Juan Bautista", "etiquetas": ["Gremio o sindicato", "Contacto directo", "Por confirmar"],
            "favorito": False, "destacado": True, "notas": "Vino el lunes.\nTrae oficio."},
        2: {"id": 2, "nombre": "Beto Sulca", "cargo": "", "institucion_nombre": "FREDEPA", "organizacion": "FREDEPA",
            "organizacion_siglas": "", "celular": "", "email": "", "lugar": "", "etiquetas": [], "favorito": True, "destacado": False},
    }
    org1 = filas[1]["organizacion"]
    grupos = [{"titulo": "Ayacucho, Huamanga, San Juan Bautista", "ids": [], "subgrupos": [{"titulo": org1, "ids": [1, 99]}, {"titulo": "FREDEPA", "ids": [2]}]},
              {"titulo": "Vacío", "ids": [99], "subgrupos": []}]
    # Por lugar y luego por organización, solo destacados (el caso de Edison): nada que repita los títulos, sin etiquetas
    # y sin «(destacado)».
    md = c.a_markdown(grupos, filas, "Contactos · Ayacucho, Huamanga · Gremio o sindicato", "solo destacados", hoy=date(2026, 10, 27),
                      agrupar=["lugar", "organizacion"], marcar_destacados=False)
    assert md.startswith("# Contactos · Ayacucho, Huamanga · Gremio o sindicato\n\n27/10/2026 · 2 contactos destacados · solo destacados\n")
    assert "## Ayacucho, Huamanga, San Juan Bautista (2)" in md
    assert f"### {org1} (1)" in md
    assert "- **Cina Sánchez G.** · Secretaria general\n  Cel. 987 654 321 · Tel. 066123456 anexo 12 · cina@correo.pe\n" in md
    for sobra in ("Etiquetas", "Contacto directo", "Por confirmar", "(destacado)", "MDSJB", "SOMUN-SJB", "Notas", "Vacío", "99"):
        assert sobra not in md, sobra
    assert "- **Beto Sulca**\n" in md
    # Todo, sin agrupar por organización ni lugar: la entidad (sin la institución contenida en la organización), el lugar,
    # «(destacado)» para distinguirlos y las notas si se piden.
    md2 = c.a_markdown([{"titulo": "", "ids": [1, 2], "subgrupos": []}], filas, "Contactos", hoy=date(2026, 10, 27), con_notas=True)
    assert "## " not in md2
    assert "- **Cina Sánchez G.** (destacado) · Secretaria general" in md2
    assert f"  {org1} (SOMUN-SJB)\n  Ayacucho, Huamanga, San Juan Bautista\n" in md2
    assert "  Notas: Vino el lunes. Trae oficio." in md2
    assert "  FREDEPA\n" in md2 and "Etiquetas" not in md2
    # Bajo el título de su organización, el empleador sobra aunque su nombre no esté dentro del de la organización; y quien
    # no tiene organización se agrupa por su institución (2026-10-28), que ya es el título.
    sitramun = {**filas[1], "organizacion": "Sindicato Único de Trabajadores Municipales de San Juan Bautista", "organizacion_siglas": "SITRAMUN"}
    assert c._entidad_md(sitramun, ("lugar", "organizacion")) == ""
    assert c._entidad_md({**filas[1], "organizacion": ""}, ("lugar", "organizacion")) == ""
    assert c._entidad_md({**filas[1], "organizacion": ""}, ("lugar",)) == "Municipalidad Distrital de San Juan Bautista (MDSJB)"
    assert c._entidad_md(sitramun, ("lugar",)) == "Municipalidad Distrital de San Juan Bautista (MDSJB) · Sindicato Único de Trabajadores Municipales de San Juan Bautista (SITRAMUN)"
    # Por provincia queda el distrito; por departamento, provincia y distrito.
    assert c._lugar_md(filas[1], ("provincia",)) == "San Juan Bautista"
    assert c._lugar_md(filas[1], ("departamento",)) == "Huamanga, San Juan Bautista"
    xlsx = c.a_excel(grupos, filas, "Contactos", con_notas=False)
    from io import BytesIO
    from openpyxl import load_workbook
    hoja = load_workbook(BytesIO(xlsx)).active
    assert [x.value for x in hoja[1]][:3] == ["Grupo", "Subgrupo", "Nombre"] and "Notas" not in [x.value for x in hoja[1]]
    assert hoja.max_row == 3
    assert [x.value for x in hoja[2]][:3] == ["Ayacucho, Huamanga, San Juan Bautista", org1, "Cina Sánchez G."]


def test_dos_cargos_en_las_descargas():
    from datetime import date
    from io import BytesIO
    from openpyxl import load_workbook

    ana = {"id": 1, "nombre": "Ana Quispe", "cargo": "Docente", "organizacion_cargo": "Delegada", "organizacion": "SUTEP Huamanga",
           "organizacion_siglas": "SUTEP", "institucion_nombre": "UGEL Huamanga", "institucion_siglas": "UGEL-H", "celular": "", "email": ""}
    beto = {"id": 2, "nombre": "Beto Sulca", "cargo": "", "organizacion_cargo": "Secretario general", "organizacion": "FREDEPA",
            "institucion_nombre": "", "celular": "", "email": ""}
    filas = {1: ana, 2: beto}
    md = c.a_markdown([{"titulo": "", "ids": [1, 2], "subgrupos": []}], filas, "X", hoy=date(2026, 10, 27))
    # El de la organización primero y luego el de la institución; sin repetir si son iguales.
    assert "- **Ana Quispe** · Delegada · Docente\n" in md
    assert "- **Beto Sulca** · Secretario general\n" in md
    assert "- **Ana Quispe** · Delegada\n" in c.a_markdown([{"titulo": "", "ids": [1], "subgrupos": []}], {1: {**ana, "cargo": "Delegada"}}, "X", hoy=date(2026, 10, 27))
    hoja = load_workbook(BytesIO(c.a_excel([{"titulo": "", "ids": [1], "subgrupos": []}], filas))).active
    cab = [x.value for x in hoja[1]]
    assert cab[4] == "Cargo en la institución" and "Cargo en la organización" in cab
    fila = [x.value for x in hoja[2]]
    assert fila[4] == "Docente" and fila[cab.index("Cargo en la organización")] == "Delegada"
    # vCard: el título es el cargo en la institución o, sin él, el de la organización.
    assert "TITLE:Docente" in c.a_vcard([ana]) and "TITLE:Secretario general" in c.a_vcard([beto])


def test_markdown_en_tabla():
    from datetime import date

    filas = {
        1: {"id": 1, "nombre": "Rusbel Rupay Cconislla", "cargo": "", "organizacion_cargo": "Secretario general", "organizacion": "SOMUN-AACD",
            "celular": "944000111", "email": "", "destacado": True, "notas": "Llamar | después"},
        2: {"id": 2, "nombre": "Alberto Delgado", "cargo": "", "organizacion_cargo": "Secretario general", "organizacion": "SOMUN-AACD",
            "celular": "", "email": "", "destacado": False},
    }
    grupos = [{"titulo": "Andrés Avelino Cáceres Dorregaray, Huamanga", "ids": [], "subgrupos": [{"titulo": "SOMUN-AACD", "ids": [2, 1]}]}]
    md = c.a_markdown(grupos, filas, "Contactos", hoy=date(2026, 10, 28), agrupar=["distrito", "organizacion"], estilo="tabla")
    assert "### SOMUN-AACD (2)\n\n| Nombre | Cargo | Teléfono |\n| --- | --- | --- |\n" in md
    assert "| **Alberto Delgado** | Secretario general |  |" in md
    assert "| **Rusbel Rupay Cconislla (destacado)** | Secretario general | Cel. 944 000 111 |" in md
    # Las columnas aparecen solo si alguno las tiene; una barra en un dato no rompe la tabla.
    con = c.a_markdown(grupos, filas, "C", hoy=date(2026, 10, 28), agrupar=["distrito", "organizacion"], estilo="tabla", con_notas=True)
    assert "| Nombre | Cargo | Teléfono | Notas |" in con and "Llamar \\| después" in con
    # La lista sigue igual.
    lista = c.a_markdown(grupos, filas, "C", hoy=date(2026, 10, 28), agrupar=["distrito", "organizacion"])
    assert "- **Rusbel Rupay Cconislla** (destacado) · Secretario general\n  Cel. 944 000 111\n" in lista


def test_markdown_tabla_a_medida():
    """El ejemplo de Edison (2026-10-28): una sola tabla numerada con la municipalidad en siglas, el gremio, el nombre, el
    cargo, el lugar sin lo que dice el título y el teléfono; las abreviaturas al pie."""
    from datetime import date

    def f(i, nombre, inst, siglas, org, distrito, cel, cargo="Secretario general"):
        return {"id": i, "nombre": nombre, "cargo": "", "organizacion_cargo": cargo, "institucion_nombre": inst, "institucion_siglas": siglas,
                "organizacion": org, "organizacion_siglas": "", "celular": cel, "email": "", "departamento": "Ayacucho",
                "provincia": "Huamanga", "distrito": distrito, "centro_poblado": "", "lugar": f"Ayacucho, Huamanga, {distrito}", "destacado": True}

    filas = {1: f(1, "Cina Sánchez", "Municipalidad Distrital de San Juan Bautista", "MDSJB", "SOMUN-SJB", "San Juan Bautista", "987654321"),
             2: f(2, "Rusbel Rupay", "Municipalidad Distrital de Andrés Avelino Cáceres Dorregaray", "MD AACD", "SOMUN-AACD",
                  "Andrés Avelino Cáceres Dorregaray", "944000111"),
             3: f(3, "Luis Paredes", "Municipalidad Provincial de Huamanga", "MPH", "SITRAMUN-H", "Ayacucho", "", "Tesorero")}
    grupos = [{"titulo": "MD AACD", "ids": [2], "subgrupos": []}, {"titulo": "MDSJB", "ids": [1], "subgrupos": []},
              {"titulo": "MPH", "ids": [3], "subgrupos": []}]
    columnas = [{"clave": "numero"}, {"clave": "institucion", "rotulo": "Municipalidad", "siglas": True},
                {"clave": "organizacion", "rotulo": "Gremio o sindicato"}, {"clave": "nombre"}, {"clave": "cargo"},
                {"clave": "lugar"}, {"clave": "telefono"}, {"clave": "correo"}]
    md = c.a_markdown(grupos, filas, "Contactos sindicales · Ayacucho, Huamanga", hoy=date(2026, 10, 28), agrupar=["institucion"],
                      marcar_destacados=False, estilo="tabla", columnas=columnas, seguido=True, lugar_comun="provincia")
    assert md.startswith("# Contactos sindicales · Ayacucho, Huamanga\n\n28/10/2026 · 3 contactos destacados\n\n")
    # Una sola tabla, sin títulos de grupo; la columna Correo, que nadie llena, no sale.
    assert "## " not in md and md.count("| N.º |") == 1 and "Correo" not in md
    assert "| N.º | Municipalidad | Gremio o sindicato | Nombre | Cargo | Lugar | Teléfono |\n" in md
    assert "| 1 | MD AACD | SOMUN-AACD | **Rusbel Rupay** | Secretario general | Andrés Avelino Cáceres Dorregaray | Cel. 944 000 111 |" in md
    assert "| 3 | MPH | SITRAMUN-H | **Luis Paredes** | Tesorero | Ayacucho |  |" in md
    assert md.rstrip().endswith("Abreviaturas: MD AACD: Municipalidad Distrital de Andrés Avelino Cáceres Dorregaray; "
                                "MDSJB: Municipalidad Distrital de San Juan Bautista; MPH: Municipalidad Provincial de Huamanga.")
    # Una tabla por grupo: la numeración sigue, la institución del título no se repite (ni entra en la leyenda) y las
    # notas salen con solo elegir su columna.
    filas[1]["notas"] = "Vino el lunes"
    por_grupo = c.a_markdown(grupos, filas, "C", hoy=date(2026, 10, 28), agrupar=["institucion"], estilo="tabla",
                             columnas=columnas + [{"clave": "notas"}])
    assert "## MDSJB (1)\n\n| N.º | Gremio o sindicato | Nombre |" in por_grupo
    assert "| 2 | SOMUN-SJB | **Cina Sánchez (destacado)** |" in por_grupo and "| Vino el lunes |" in por_grupo
    assert "Abreviaturas" not in por_grupo and "Municipalidad |" not in por_grupo
    # Los dos cargos por separado y el orden elegido; sin siglas, el nombre entero y sin leyenda.
    dos = c.a_markdown([{"titulo": "", "ids": [1], "subgrupos": []}], {1: {**filas[1], "cargo": "Obrero"}}, "C", hoy=date(2026, 10, 28),
                       estilo="tabla", columnas=[{"clave": "nombre"}, {"clave": "cargo_organizacion", "rotulo": "En el sindicato"},
                                                 {"clave": "cargo_institucion"}, {"clave": "institucion"}])
    assert "| Nombre | En el sindicato | Cargo en la institución | Institución |" in dos
    assert "| Secretario general | Obrero | Municipalidad Distrital de San Juan Bautista |" in dos and "Abreviaturas" not in dos
    # En lista, las columnas son fichas, no tabla.
    assert "| N.º" not in c.a_markdown(grupos, filas, "C", hoy=date(2026, 10, 28), columnas=columnas)


def test_cuadro_para_imagen_y_pdf():
    """El cuadro que la web dibuja como imagen o PDF (2026-12-21): las mismas celdas que la tabla a medida del .md, con
    columnas comunes a todos los grupos, numeración de corrido, los títulos como bloques y nunca el DNI."""
    from datetime import date

    filas = {1: {"id": 1, "nombre": "Ana Ejemplo", "cargo": "Secretaria", "organizacion_cargo": "", "institucion_nombre": "Municipalidad Provincial de Prueba",
                 "institucion_siglas": "MPP", "organizacion": "", "organizacion_siglas": "", "celular": "987654321", "email": "",
                 "dni": "10000001", "lugar": "", "destacado": False},
             2: {"id": 2, "nombre": "Luis Muestra", "cargo": "", "organizacion_cargo": "Presidente", "institucion_nombre": "",
                 "institucion_siglas": "", "organizacion": "Frente de Prueba", "organizacion_siglas": "FP", "celular": "",
                 "email": "", "dni": "20000002", "lugar": "", "destacado": True}}
    grupos = [{"titulo": "MPP", "ids": [1], "subgrupos": []}, {"titulo": "Frente de Prueba", "ids": [2, 99], "subgrupos": []},
              {"titulo": "Vacío", "ids": [99], "subgrupos": []}]
    q = c.a_cuadro(grupos, filas, " ", hoy=date(2026, 12, 21))
    assert q["titulo"] == "Contactos" and q["subtitulo"] == "21/12/2026 · 2 contactos"
    # Sin columnas elegidas, las de siempre; la que nadie llena no sale.
    assert [k["rotulo"] for k in q["columnas"]] == ["N.º", "Nombre", "Cargo", "Institución", "Organización", "Teléfono"]
    assert q["bloques"] == [{"titulo": "MPP (1)", "nivel": 2}, {"filas": [["1", "Ana Ejemplo", "Secretaria", "MPP", "", "Cel. 987 654 321"]]},
                            {"titulo": "Frente de Prueba (1)", "nivel": 2},
                            {"filas": [["2", "Luis Muestra (destacado)", "Presidente", "", "Frente de Prueba", ""]]}]
    assert q["abreviaturas"] == "Abreviaturas: MPP: Municipalidad Provincial de Prueba."
    assert "10000001" not in str(q) and "20000002" not in str(q)
    # Seguido y con columnas elegidas: un solo bloque sin títulos, con los rótulos propios.
    s = c.a_cuadro(grupos, filas, "C", hoy=date(2026, 12, 21), seguido=True, conteo_titulos=False, marcar_destacados=False, nota=" Nota. ",
                   columnas=[{"clave": "numero"}, {"clave": "nombre", "rotulo": "Quién"}, {"clave": "correo"}])
    assert s["columnas"] == [{"clave": "numero", "rotulo": "N.º"}, {"clave": "nombre", "rotulo": "Quién"}]
    assert s["bloques"] == [{"filas": [["1", "Ana Ejemplo"], ["2", "Luis Muestra"]]}] and s["nota"] == "Nota." and s["abreviaturas"] == ""


def test_markdown_fichas_a_medida():
    """La lista a medida del ejemplo de Edison (2026-10-28): grupos por institución sin conteo, contactos numerados de
    corrido y, debajo de cada uno, «Gremio: …», «Cargo: …», «Teléfono: …»; sin leyenda y con su nota al final."""
    from datetime import date

    def f(i, nombre, org, siglas_org, cel, cargo="Secretario general"):
        return {"id": i, "nombre": nombre, "cargo": "", "organizacion_cargo": cargo, "institucion_nombre": "Municipalidad Distrital de San Juan Bautista",
                "institucion_siglas": "MDSJB", "organizacion": org, "organizacion_siglas": siglas_org, "celular": cel, "email": "",
                "departamento": "Ayacucho", "provincia": "Huamanga", "distrito": "San Juan Bautista", "destacado": True}

    filas = {1: f(1, "Cina Sánchez G.", "Sindicato de Obreros de la MDSJB", "SO-MDSJB", "987654321", "Secretaria general"),
             2: f(2, "Honorio Farfán", "Sindicato Único de Trabajadores Municipales", "", "966666666"),
             3: {**f(3, "Carlos Quispe", "Sindicato de Trabajadores Municipales de Huamanga", "SITRAM-H", "933333333"),
                 "institucion_nombre": "Municipalidad Provincial de Huamanga", "institucion_siglas": "MPH"}}
    grupos = [{"titulo": "Municipalidad Distrital de San Juan Bautista (MDSJB)", "ids": [1, 2], "subgrupos": []},
              {"titulo": "Municipalidad Provincial de Huamanga (MPH)", "ids": [3], "subgrupos": []}]
    columnas = [{"clave": "numero"}, {"clave": "nombre"}, {"clave": "organizacion", "rotulo": "Gremio", "siglas": True},
                {"clave": "cargo"}, {"clave": "telefono"}, {"clave": "correo"}]
    nota = "Nota: las siglas son referenciales."
    md = c.a_markdown(grupos, filas, "Contactos sindicales · Ayacucho, Huamanga", hoy=date(2026, 10, 28), agrupar=["institucion"],
                      marcar_destacados=False, columnas=columnas, lugar_comun="provincia", conteo_titulos=False, abreviaturas=False, nota=nota)
    assert "## Municipalidad Distrital de San Juan Bautista (MDSJB)\n\n1. **Cina Sánchez G.**\n    - Gremio: SO-MDSJB\n" \
           "    - Cargo: Secretaria general\n    - Teléfono: Cel. 987 654 321\n\n2. **Honorio Farfán**\n" \
           "    - Gremio: Sindicato Único de Trabajadores Municipales\n" in md
    assert "## Municipalidad Provincial de Huamanga (MPH)\n\n3. **Carlos Quispe**\n    - Gremio: SITRAM-H\n" in md
    # Sin conteo en los títulos, sin la institución del título, sin correo vacío ni leyenda; la nota cierra.
    assert "(2)" not in md and "Correo" not in md and "Abreviaturas" not in md and "Institución" not in md
    assert md.rstrip().endswith(nota)
    # Con la leyenda (por omisión) y sin N.º: viñetas y las siglas explicadas.
    sin_numero = [x for x in columnas if x["clave"] != "numero"]
    md2 = c.a_markdown(grupos, filas, "C", hoy=date(2026, 10, 28), agrupar=["institucion"], columnas=sin_numero)
    assert "- **Cina Sánchez G.** (destacado)\n  - Gremio: SO-MDSJB\n" in md2 and "## Municipalidad Provincial de Huamanga (MPH) (1)" in md2
    assert "Abreviaturas: SITRAM-H: Sindicato de Trabajadores Municipales de Huamanga; SO-MDSJB: Sindicato de Obreros de la MDSJB." in md2
    # Seguido: sin títulos, la institución vuelve como dato si se eligió; la numeración llega a 10 sin romper la sangría.
    muchos = {i: {**filas[1], "id": i} for i in range(1, 11)}
    seguido = c.a_markdown([{"titulo": "X", "ids": list(range(1, 11)), "subgrupos": []}], muchos, "C", hoy=date(2026, 10, 28),
                           agrupar=["institucion"], columnas=columnas + [{"clave": "institucion", "siglas": True}], seguido=True)
    assert "## " not in seguido and "10. **Cina Sánchez G.** (destacado)\n    - Gremio: SO-MDSJB" in seguido
    assert "    - Institución: MDSJB" in seguido


def test_cambios_en_masa():
    f = {"institucion_id": 5, "cargo": "Docente", "organizacion_cargo": "", "departamento": "Ayacucho", "provincia": "", "distrito": "",
         "etiquetas": ["Prensa", "Por confirmar"]}
    huamanga = {"departamento": "Ayacucho", "provincia": "Huamanga", "distrito": "Ayacucho", "ubigeo": "050101"}
    # Nada pedido, nada cambia; lo igual tampoco.
    assert c.cambios_en_masa(f, {}, False, False, None) == {}
    assert c.cambios_en_masa(f, {"institucion": {"id": 5}, "cargo": "Docente"}, False, False, None) == {}
    # Institución, quitarla, cargo (no a quien tiene cuenta), lugar, etiquetas y destacado.
    assert c.cambios_en_masa(f, {"institucion": {"id": 9}}, False, False, None) == {"institucion_id": 9}
    assert c.cambios_en_masa(f, {"institucion": {"id": None}}, False, False, None) == {"institucion_id": None}
    assert c.cambios_en_masa(f, {"cargo": " Director  regional "}, False, False, None) == {"cargo": "Director regional"}
    assert c.cambios_en_masa(f, {"cargo": "Director"}, False, True, None) == {}
    assert c.cambios_en_masa(f, {}, False, False, huamanga) == huamanga
    assert c.cambios_en_masa(f, {"agregar_etiquetas": ["Gremio o sindicato", "prensa"], "quitar_etiquetas": ["Por confirmar"]}, False, False, None) == {
        "etiquetas": ["Prensa", "Gremio o sindicato"]}
    assert c.cambios_en_masa(f, {"destacar": True}, False, False, None) == {"destacado": True}
    assert c.cambios_en_masa(f, {"destacar": True}, True, False, None) == {}
    assert c.cambios_en_masa(f, {"destacar": False}, True, False, None) == {"destacado": False}
    # La organización y sus siglas (2026-10-30), aunque tenga cuenta.
    assert c.cambios_en_masa(f, {"organizacion": " Sindicato  de Obreros ", "organizacion_siglas": "SOMH"}, False, True, None) == {
        "organizacion": "Sindicato de Obreros", "organizacion_siglas": "SOMH"}


def test_la_clave_del_directorio_es_la_comun_de_la_plataforma():
    """El Directorio y los módulos comparan nombres con el mismo criterio (`tiqsi.nombres_de_persona`, 2026-11-12): la
    clave de siempre no cambia."""
    import re

    import pytest

    comun = pytest.importorskip("tiqsi.nombres_de_persona")
    from app.servicios import contactos

    def de_siempre(nombre):
        palabras = sorted(re.findall(r"[a-zñ0-9]+", contactos.plano(nombre)))
        return " ".join(palabras) if len(palabras) >= 2 else ""

    for nombre in ("Pérez Quispe, Juan", "  José  PÉREZ-Ñañez ", "Ana", "", "Dr. Luis A. Huamán (UGEL)", "María-José O'Neill 2do",
                   "ÁNGEL ÑAHUI", "Sr.  ", "Juan\tPérez\nQuispe"):
        assert contactos.clave_nombre(nombre) == de_siempre(nombre) == comun.clave_nombre(nombre), nombre


def test_propuesta_con_el_cargo_del_documento():
    """2026-11-15: el registro de la Mesa de Partes crea el contacto con el cargo del documento; la mesa virtual, sin él."""
    from app.servicios import contactos as cx

    r = {"tipo_persona": "natural", "nombre": "Dra. Liliana Castillo", "cargo": "Decana", "telefono": "", "correo": ""}
    assert cx.propuesta_remitente(r)["persona"]["cargo"] == ""
    assert cx.propuesta_remitente({**r, "con_cargo": True})["persona"]["cargo"] == "Decana"


def test_la_central_de_una_entidad_no_identifica_a_nadie():
    """Dos funcionarios con el mismo fijo son dos personas; con el mismo celular, aunque uno lo traiga en «teléfono», una."""
    ana = {"id": 1, "nombre": "Ana Quispe Rojas", "telefono": "219-7000"}
    luis = {"id": 2, "nombre": "Luis Huamán Soto", "telefono": "219-7000"}
    assert c.Indice([ana]).buscar(luis) is None
    assert c.Indice([{**ana, "telefono": "", "celular": "987 654 321"}]).buscar({**luis, "telefono": "+51 987654321"}) == (1, "celular")
