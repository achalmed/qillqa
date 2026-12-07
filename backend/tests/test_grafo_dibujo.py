"""El DIBUJO del recorrido de la web (frontend/src/componentes/grafo/estilo.ts: `disponerRecorrido` y
`enlacesDelRecorrido`), ejecutado de verdad: se empaqueta con el esbuild de la web y se corre en node con el mapa del
OM-0013-2026-2027 (CTS docentes, 2026-11-08). Sin node_modules en la web o sin node, se omite.

1. Once cargos de recepción subidos SIN destinatario: las respuestas de la UGEL Sucre y de la UGEL Huanta colgaban del
   mismo cargo (la pista por parecido comparaba el nombre del archivo, el asunto, igual en todos, y en el empate se
   quedaba con el primero). Sin destinatario, la respuesta sale del firmado; con él, de su cargo.
2. Con 2 saltos, la flecha a la persona que firma sale de los archivos del recibido (sus informes); la directa
   recibido → persona solo queda cuando el recibido no tiene archivos a la vista (1 salto).
"""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

WEB = Path(__file__).resolve().parents[2] / "frontend"
ESBUILD = WEB / "node_modules" / ".bin" / "esbuild"
NODE = shutil.which("node")

pytestmark = pytest.mark.skipif(not ESBUILD.exists() or not NODE, reason="sin node_modules de la web o sin node")


def _dibujar(tmp_path: Path, nodos: list[dict], aristas: list[dict]) -> list[tuple[str, str]]:
    modulo = tmp_path / "estilo.mjs"
    subprocess.run([str(ESBUILD), str(WEB / "src/componentes/grafo/estilo.ts"), "--bundle", "--format=esm", "--platform=node",
                    "--log-level=error", f"--outfile={modulo}"], check=True, cwd=WEB)
    guion = tmp_path / "dibujar.mjs"
    guion.write_text(
        "import { disponerRecorrido, enlacesDelRecorrido } from './estilo.mjs'\n"
        f"const nodos = {json.dumps(nodos)}\nconst aristas = {json.dumps(aristas)}\n"
        "disponerRecorrido(nodos, aristas)\n"
        "const id = (x) => (typeof x === 'string' ? x : x.id)\n"
        "console.log(JSON.stringify(enlacesDelRecorrido(nodos, aristas).map((a) => [id(a.source), id(a.target)])))\n",
        encoding="utf-8")
    salida = subprocess.run([NODE, str(guion)], check=True, capture_output=True, text=True).stdout
    return [tuple(x) for x in json.loads(salida)]


def N(i, tipo, etiqueta="", **kw):
    return {"id": i, "tipo": tipo, "subtipo": tipo, "etiqueta": etiqueta, "titulo": kw.pop("titulo", ""), "grado": 1, **kw}


def A(s, t, tipo, **kw):
    return {"source": s, "target": t, "tipo": tipo, "fiable": True, "etiqueta": "", **kw}


UGEL = ["Huamanga", "Sucre", "Huanta", "La Mar", "Cangallo", "Vilcas Huamán", "Lucanas", "Parinacochas",
        "Páucar del Sara Sara", "Víctor Fajardo", "Huanca Sancos"]
ASUNTO = "Información sobre el pago de la CTS a docentes cesantes"


def _om13(con_destinatario: bool, con_informes: bool = True) -> tuple[list[dict], list[dict]]:
    nodos = [N("doc:13", "documento", "OM-0013-2026-2027", titulo=ASUNTO, fecha="2026-10-01"),
             N("archivo:1", "archivo", "FIRM-OM-0013-2026-2027_CTS-docentes.pdf", categoria="firmado", documento=13)]
    aristas = [A("doc:13", "archivo:1", "firmado")]
    for i, u in enumerate(UGEL, start=100):
        nodos.append(N(f"archivo:{i}", "archivo", "CR-OM-0013-2026-2027_CTS-docentes.pdf", titulo="CR-OM-0013-2026-2027_CTS-docentes.pdf",
                       categoria="recepcion", documento=13, destinatario=f"Director de la UGEL {u}" if con_destinatario else ""))
        aristas.append(A("doc:13", f"archivo:{i}", "recepcion"))
    for eid, numero, persona, ugel, informes in ((433, "000433", "Zócimo de la Cruz Pomasoncco", "Sucre", (106, 181)),
                                                 (1732, "001732", "Jhuliana Saly Quilca Ramírez", "Huanta", (152, 661))):
        nodos += [N(f"entrada:{eid}", "entrada", f"Oficio N° {numero}-2026-GRA/DREA-UGEL", titulo=ASUNTO, fecha="2026-10-20"),
                  N(f"persona:{eid}", "persona", persona, titulo=f"Director de la UGEL {ugel}"),
                  N(f"inst:{eid}", "institucion", f"UGEL {ugel}")]
        aristas += [A(f"entrada:{eid}", "doc:13", "responde"), A(f"entrada:{eid}", f"persona:{eid}", "remitente"),
                    A(f"entrada:{eid}", f"inst:{eid}", "emitido_por"), A(f"persona:{eid}", f"inst:{eid}", "trabaja_en")]
        if con_informes:
            for inf in informes:
                nodos.append(N(f"anexo_rec:{inf}", "archivo", f"Informe N° 000{inf}-2026-GRA/DREA-UGEL", categoria="anexo"))
                aristas.append(A(f"entrada:{eid}", f"anexo_rec:{inf}", "anexo"))
    return nodos, aristas


def _de(enlaces, destino):
    return {s for s, t in enlaces if t == destino}


def test_cargos_sin_destinatario_la_respuesta_sale_del_firmado(tmp_path):
    enlaces = _dibujar(tmp_path, *_om13(con_destinatario=False))
    # Antes: las dos respuestas salían del mismo cargo («archivo:100», el primero del empate).
    assert _de(enlaces, "entrada:433") == {"archivo:1"}
    assert _de(enlaces, "entrada:1732") == {"archivo:1"}


def test_cada_respuesta_sale_del_cargo_de_su_ugel(tmp_path):
    enlaces = _dibujar(tmp_path, *_om13(con_destinatario=True))
    assert _de(enlaces, "entrada:433") == {"archivo:101"}    # UGEL Sucre
    assert _de(enlaces, "entrada:1732") == {"archivo:102"}   # UGEL Huanta


def test_el_dato_de_la_mesa_de_partes_manda(tmp_path):
    nodos, aristas = _om13(con_destinatario=True)
    aristas.append(A("archivo:102", "entrada:433", "respuesta_destinatario"))   # la Mesa de Partes dice otra cosa
    assert _de(_dibujar(tmp_path, nodos, aristas), "entrada:433") == {"archivo:102"}


def test_dos_saltos_la_persona_sale_de_los_informes_del_recibido(tmp_path):
    enlaces = _dibujar(tmp_path, *_om13(con_destinatario=True))
    assert _de(enlaces, "persona:433") == {"anexo_rec:106", "anexo_rec:181"}
    assert _de(enlaces, "persona:1732") == {"anexo_rec:152", "anexo_rec:661"}
    assert {("entrada:433", "anexo_rec:106"), ("persona:433", "inst:433")} <= set(enlaces)
    # La institución sigue llegando por la persona: sin la flecha recibido → institución, que repite el camino.
    assert _de(enlaces, "inst:433") == {"persona:433"} and _de(enlaces, "inst:1732") == {"persona:1732"}


def test_un_salto_sin_archivos_a_la_vista_la_flecha_es_directa(tmp_path):
    enlaces = _dibujar(tmp_path, *_om13(con_destinatario=True, con_informes=False))
    assert _de(enlaces, "persona:433") == {"entrada:433"}
    assert _de(enlaces, "persona:1732") == {"entrada:1732"}
    assert _de(enlaces, "inst:433") == {"persona:433"}
