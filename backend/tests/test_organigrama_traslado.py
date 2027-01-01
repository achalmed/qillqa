"""El plan de una carga de organigrama cuando la estructura cambia (servicios/organigrama_traslado.py, 2026-12-22).
Datos inventados, sin base."""
from types import SimpleNamespace as N

from app.servicios import organigrama_traslado as ot


def nodo(nombre, hijos=(), antes=(), absorbe=(), siglas=""):
    return N(nombre=nombre, siglas=siglas, tipo="organo", categoria="", hijos=list(hijos), antes=list(antes), absorbe=list(absorbe))


def hay(id, padre, nombre, origen="organigrama", activo=True):
    return {"id": id, "parent_id": padre, "nombre": nombre, "origen": origen, "activo": activo}


VIEJO = [
    hay(2, 1, "Gerencia General"),
    hay(3, 2, "Oficina de Protocolo"),
    hay(4, 2, "Dirección de Personal"),
    hay(5, 4, "Área de Seguros"),
    hay(6, 4, "Área de Bienestar"),
    hay(7, 1, "Mesa de ayuda", origen="manual"),
]


def test_sin_antes_el_plan_es_el_de_siempre():
    plan = ot.planear(1, VIEJO, [nodo("Gerencia General", [nodo("Oficina de Protocolo"), nodo("Archivo")])], reemplazar=True)
    ops = plan["ops"]
    assert [o["op"] for o in ops] == ["poner", "poner", "poner", "desactivar", "desactivar", "desactivar"]
    assert ops[0]["id"] == 2 and ops[1]["id"] == 3 and ops[2]["nuevo"] < 0 and ops[2]["parent"] == 2
    assert [o["id"] for o in ops[3:]] == [4, 5, 6]                  # Personal ya no figura, y sus áreas salen con ella
    assert not plan["dudas"]


def test_antes_mueve_el_organo_viejo_con_su_id():
    nuevo = [nodo("Dirección de Servicios", [nodo("Departamento de Protocolo", antes=["Oficina de Protocolo"])])]
    plan = ot.planear(1, VIEJO, nuevo)
    crear, mover = plan["ops"]
    assert crear["nuevo"] == -1
    assert mover["id"] == 3 and mover["de_nombre"] == "Oficina de Protocolo" and mover["parent"] == -1
    # Cargarlo otra vez no vuelve a mover nada: ya está bajo su padre con su nombre.
    despues = VIEJO[:1] + [hay(3, 9, "Departamento de Protocolo"), hay(9, 1, "Dirección de Servicios")] + VIEJO[2:]
    otra = ot.planear(1, despues, nuevo)
    assert [("id" in o, "de_nombre" in o) for o in otra["ops"]] == [(True, False), (True, False)]


def test_un_hijo_renombrado_no_se_desactiva_antes_de_moverse():
    nuevo = [nodo("Gerencia General", [nodo("Dirección de Personal", [nodo("Área de Bienestar y Seguros", antes=["Área de Bienestar"], absorbe=["Área de Seguros"])])])]
    plan = ot.planear(1, VIEJO, nuevo, reemplazar=True)
    por = {(o["op"], o.get("id")): o for o in plan["ops"]}
    assert por[("poner", 6)]["de_nombre"] == "Área de Bienestar"
    assert por[("absorber", 5)]["en"] == 6
    assert [o["id"] for o in plan["ops"] if o["op"] == "desactivar"] == [3]      # solo Protocolo, que ya no figura
    assert ("desactivar", 7) not in por                                         # lo puesto a mano no se toca


def test_lo_que_no_se_puede_resolver_queda_en_dudas():
    doble = VIEJO + [hay(8, 2, "Área de Seguros")]
    plan = ot.planear(1, doble, [nodo("Seguros", antes=["Área de Seguros"])])
    assert "nuevo" in plan["ops"][0] and "2 órganos" in plan["dudas"][0]
    dentro = ot.planear(1, VIEJO, [nodo("Gerencia General", [nodo("Dirección de Personal", [nodo("Gerencia", antes=["Gerencia General"])])])])
    assert not any("de_nombre" in o for o in dentro["ops"])                     # ya está emparejada: no se toma como vieja
    ciclo = ot.planear(1, VIEJO, [nodo("Otra", [nodo("X", absorbe=["Otra"])])])
    assert not any(o["op"] == "absorber" for o in ciclo["ops"])


def test_absorber_pasa_las_dependencias_y_el_resumen_cuenta_personas():
    plan = ot.planear(1, VIEJO, [nodo("Dirección de Gestión", antes=["Gerencia General"], absorbe=["Dirección de Personal"])])
    assert [o["op"] for o in plan["ops"]] == ["poner", "absorber"]
    filas = ot.resumen(plan["ops"], {2: 3, 4: 5}, {1: "Entidad", 2: "Gerencia General", 4: "Dirección de Personal"})
    assert filas[0] == {"accion": "trasladar", "id": 2, "de": "Gerencia General", "a": "Dirección de Gestión",
                        "padre_antes": "Entidad", "padre": "Entidad", "personas": 3}
    assert filas[1]["accion"] == "absorber" and filas[1]["personas"] == 5


def test_un_organo_que_pasa_a_una_rama_posterior_no_se_desactiva_antes_de_moverse():
    # El sobre trae primero la Dirección de Personal (ya sin Bienestar) y después la Oficina de Protocolo, que la recibe.
    nuevo = [nodo("Gerencia General", [
        nodo("Dirección de Personal", [nodo("Área de Seguros")]),
        nodo("Oficina de Protocolo", [nodo("Área de Bienestar", antes=["Área de Bienestar"])]),
    ])]
    plan = ot.planear(1, VIEJO, nuevo, reemplazar=True)
    mover = next(o for o in plan["ops"] if o.get("de_nombre") == "Área de Bienestar")
    assert mover["id"] == 6 and mover["parent"] == 3
    assert not [o for o in plan["ops"] if o["op"] == "desactivar" and o["id"] == 6]
    assert not plan["dudas"]


def test_el_id_manda_sobre_el_nombre_y_conserva_protege_lo_que_cuelga():
    def con_id(n, id, conserva=False):
        n.id, n.conserva = id, conserva
        return n

    # «Dirección de Personal» (4) sale a la raíz con otro nombre; el que hoy se llama así por fuera no se confunde.
    plan = ot.planear(1, VIEJO, [
        nodo("Mesa de ayuda"),
        con_id(nodo("Gerencia General"), 2),
        con_id(nodo("Recursos Humanos"), 4, conserva=True),
    ], reemplazar=True)
    puestos = {o.get("id"): o for o in plan["ops"] if o["op"] == "poner"}
    assert puestos[4]["de_nombre"] == "Dirección de Personal" and puestos[4]["de_parent"] == 2 and puestos[4]["parent"] == 1
    assert "de_nombre" not in puestos[2] and not plan["dudas"]
    assert [o["id"] for o in plan["ops"] if o["op"] == "desactivar"] == [3]          # las áreas 5 y 6 se quedan
    baja = [f for f in ot.resumen(plan["ops"], {3: 2}, {1: "Entidad", 2: "Gerencia General"}) if f["accion"] == "desactivar"]
    assert baja == [{"accion": "desactivar", "id": 3, "de": "Oficina de Protocolo", "padre": "Gerencia General", "personas": 2}]


def test_un_id_ajeno_o_repetido_queda_en_dudas():
    a, b = nodo("Gerencia General"), nodo("Otra")
    a.id, b.id = 99, 3
    c = nodo("Repetida")
    c.id = 3
    plan = ot.planear(1, VIEJO, [a, b, c])
    assert len(plan["dudas"]) == 2 and plan["ops"][0]["id"] == 2                      # sin id válido, por su nombre


def test_lo_que_cuelga_de_un_organo_que_sale_sale_con_el():
    """El Banco de la Nación (2026-12-25): la 1164 seguía activa bajo la 1163, ya de baja."""
    arbol = [*VIEJO, hay(8, 5, "Equipo de Pólizas"), hay(9, 6, "Comité de Bienestar", origen="manual"),
             {**hay(10, 4, "Escuela"), "categoria": "adscrito"}]
    plan = ot.planear(1, arbol, [nodo("Gerencia General", [nodo("Oficina de Protocolo"), nodo("Área de Seguros", antes=["Área de Seguros"])])],
                      reemplazar=True)
    bajas = [o["id"] for o in plan["ops"] if o["op"] == "desactivar"]
    assert bajas == [8, 4, 6]                                       # Seguros pasó a otro lugar: se queda
    assert len(plan["dudas"]) == 2                                  # lo puesto a mano y la entidad adscrita, a decidir
