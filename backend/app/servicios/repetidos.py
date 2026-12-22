"""CONTACTOS REPETIDOS del directorio (2026-10-23, Edison: «hay duplicados; no debe haber duplicados»).

Dos fichas son la misma persona si comparten el nombre (las mismas palabras en cualquier orden, o las mismas letras aunque
falte un espacio: «Nahomy Huallanca» y «NahomyHuallanca»), un celular (los últimos nueve dígitos) o un correo. Los grupos
salen de unir esas coincidencias; un par que alguien marcó «no son la misma persona» no une.

Unir no borra: la ficha principal se completa con lo que le falta de las otras (sin pisar lo que dicta su cuenta de
Qillqa), las etiquetas se suman, las notas distintas se conservan, y las otras quedan inactivas con `unido_a` (lo que
las cita por número, en documentos, recibidos o tareas, sigue encontrándolas). Todo PURO: lo prueba
tests/test_repetidos.py; la API (api/directorio.py) lee, guarda y mueve favoritos y visitas.
"""
from __future__ import annotations

import re
from collections import defaultdict

from app.servicios.contactos import clave_nombre, clave_telefono, limpiar_etiquetas, plano

# Lo que se completa en la principal cuando está vacío (el nombre, nunca: es el de la principal).
COMPLETAR = ("cargo", "tratamiento", "institucion_id", "email", "email_alterno", "telefono", "celular", "celular2", "anexo",
             "oficina", "area", "lugar", "organizacion", "nombres", "apellidos", "formacion", "dni", "foto",
             "departamento", "provincia", "distrito", "centro_poblado", "direccion", "ubigeo", "organizacion_siglas", "organizacion_cargo")


def claves(p: dict) -> set[str]:
    """Las claves por las que una ficha se encuentra con otra."""
    salida: set[str] = set()
    k = clave_nombre(p.get("nombre") or "")
    if k:
        salida.add("n:" + k)
        letras = re.sub(r"[^a-zñ]", "", plano(p.get("nombre") or ""))
        if len(letras) >= 12:
            salida.add("l:" + letras)
    for c in (p.get("celular"), p.get("celular2")):
        t = clave_telefono(c or "")
        if t:
            salida.add("t:" + t)
    dni = re.sub(r"\D", "", p.get("dni") or "")
    if len(dni) == 8:
        salida.add("d:" + dni)
    for e in (p.get("email"), p.get("email_alterno")):
        e = plano(e or "")
        if "@" in e:
            salida.add("e:" + e)
    return salida


def grupos(personas: list[dict], no_repetidos: set[frozenset] = frozenset()) -> list[list[int]]:
    """Los grupos de fichas que parecen la misma persona (de dos o más), cada uno en orden de id."""
    padre = {p["id"]: p["id"] for p in personas}

    def raiz(x: int) -> int:
        while padre[x] != x:
            padre[x] = padre[padre[x]]
            x = padre[x]
        return x

    por_clave: dict[str, list[int]] = defaultdict(list)
    for p in personas:
        for k in claves(p):
            por_clave[k].append(p["id"])
    for ids in por_clave.values():
        for a in ids:
            for b in ids:
                if a < b and frozenset((a, b)) not in no_repetidos:
                    padre[raiz(a)] = raiz(b)
    juntos: dict[int, list[int]] = defaultdict(list)
    for p in personas:
        juntos[raiz(p["id"])].append(p["id"])
    return sorted((sorted(g) for g in juntos.values() if len(g) > 1), key=lambda g: g[0])


def principal_sugerida(fichas: list[dict]) -> int:
    """La que queda: la que tiene cuenta de Qillqa; si no, la más completa; a igualdad, la más antigua."""
    def puntaje(p: dict) -> tuple:
        llenos = sum(1 for c in COMPLETAR if p.get(c))
        return (bool(p.get("usuario_id")), llenos, -p["id"])
    return max(fichas, key=puntaje)["id"]


def fusion(principal: dict, otras: list[dict], dictado: set[str] = frozenset()) -> dict:
    """Los cambios para la principal: lo vacío que otra tiene (salvo lo que dicta la cuenta), las etiquetas sumadas y
    las notas que la principal no tenía."""
    cambios: dict = {}
    for campo in COMPLETAR:
        if campo in dictado or principal.get(campo):
            continue
        valor = next((o.get(campo) for o in otras if o.get(campo)), None)
        if valor:
            cambios[campo] = valor
    # Los correos: uno distinto del de la principal no se pierde (va de alterno), y el alterno nunca repite el principal.
    correo = plano(cambios.get("email") or principal.get("email") or "")
    alterno = cambios.get("email_alterno") or principal.get("email_alterno") or ""
    if plano(alterno) == correo:
        alterno = ""
    if not alterno:
        alterno = next((c for o in otras for c in (o.get("email"), o.get("email_alterno"))
                        if c and "@" in c and plano(c) != correo), "")
    if alterno != (principal.get("email_alterno") or ""):
        cambios["email_alterno"] = alterno
    elif "email_alterno" in cambios and plano(cambios["email_alterno"]) == correo:
        del cambios["email_alterno"]
    etiquetas = limpiar_etiquetas([*(principal.get("etiquetas") or []), *(e for o in otras for e in (o.get("etiquetas") or []))])
    if etiquetas != list(principal.get("etiquetas") or []):
        cambios["etiquetas"] = etiquetas
    notas = (principal.get("notas") or "").strip()
    extra = [n for n in dict.fromkeys((o.get("notas") or "").strip() for o in otras) if n and n not in notas]
    if extra:
        cambios["notas"] = "\n\n".join([notas, *extra]).strip()
    return cambios
