"""backend/tests/test_respaldos.py: los respaldos desde Administración (2026-11-23). Todo sobre una carpeta de prueba: qué
guarda la política, qué se verifica, que el último válido no se borra, los archivos de reemplazo de systemd y los pasos para
restaurar SOLO en la instancia de prueba."""
import asyncio
import hashlib
import os
from pathlib import Path

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://x:y@127.0.0.1/z")
os.environ.setdefault("JWT_SECRET", "x" * 40)

import pytest  # noqa: E402

from app.servicios import respaldos as resp  # noqa: E402
from app.servicios import respaldos_retencion as ret  # noqa: E402

FIN = "\n--\n-- PostgreSQL database dump complete\n--\n"


def test_la_fecha_y_la_etiqueta_salen_del_nombre():
    assert ret.fecha_de("2026-11-21_0746").isoformat() == "2026-11-21T07:46:00"
    assert ret.fecha_de("2026-11-12_antes-retirar-externos").isoformat() == "2026-11-12T00:00:00"
    assert ret.etiqueta_de("2026-11-12_0734_antes-directorio-y-recibidos") == "antes-directorio-y-recibidos"
    assert ret.fecha_de("2026-10-28_1239_antes-token-carga.sql.gz").hour == 12
    assert ret.fecha_de("openproject") is None and ret.fecha_de("2026-13-40_0000") is None


def test_la_politica_se_limpia():
    assert ret.politica_limpia({}) == ret.POLITICA_DE_FABRICA
    assert ret.politica_limpia({"hora": "25:00", "frecuencia": "x", "diarios": 999, "semanales": -3})["hora"] == "03:00"
    p = ret.politica_limpia({"diarios": 999, "semanales": -3, "mensuales": "x"})
    assert (p["diarios"], p["semanales"], p["mensuales"]) == (90, 0, 6)


def test_diarios_semanales_y_mensuales():
    nombres = [f"2026-11-{d:02d}_0300" for d in range(1, 23)] + ["2026-10-31_0300", "2026-10-15_0300", "2026-09-30_0300",
                                                                 "2026-11-20_antes-algo", "2026-10-20_antes-viejo", "openproject"]
    pol = {"diarios": 3, "semanales": 2, "mensuales": 3}
    guardar = ret.a_conservar(nombres, pol)
    assert {"2026-11-22_0300", "2026-11-21_0300", "2026-11-20_0300"} <= guardar          # 3 días
    assert "2026-11-15_0300" in guardar                                                    # la semana anterior (domingo 15)
    assert {"2026-10-31_0300", "2026-09-30_0300"} <= guardar                              # el último de cada mes
    assert "2026-11-20_antes-algo" in guardar and "2026-10-20_antes-viejo" not in guardar  # lo hecho a mano, mientras dura
    sobran = ret.sobran(nombres, pol)
    assert "openproject" not in sobran and "2026-11-01_0300" in sobran and sobran == sorted(sobran, key=ret.fecha_de)


def test_el_mas_reciente_verificado_se_guarda_aunque_sea_viejo():
    nombres = ["2026-11-01_0300", "2026-11-22_0300"]
    assert "2026-11-01_0300" in ret.a_conservar(nombres, {"diarios": 1, "semanales": 0, "mensuales": 0}, {"2026-11-01_0300"})


def test_el_calendario_de_systemd():
    assert ret.calendario({"hora": "03:00"}) == "*-*-* 03:00:00"
    assert ret.calendario({"hora": "14:30", "frecuencia": "cada_12_horas"}) == "*-*-* 02,14:30:00"
    assert ret.calendario({"hora": "05:15", "frecuencia": "semanal"}) == "Sun *-*-* 05:15:00"
    assert ret.calendario({"frecuencia": "apagada"}) is None


def test_los_reemplazos_de_systemd():
    r = resp.reemplazos({"hora": "04:00"}, "/usr/bin/python3", "/ssd/qillqa", "/ops/respaldos.json")
    timer, servicio = r["respaldo-qillqa.timer.d/qillqa-programa.conf"], r["respaldo-qillqa.service.d/qillqa-programa.conf"]
    assert "OnCalendar=\nOnCalendar=*-*-* 04:00:00" in timer   # el vacío borra el de la unidad
    assert "ExecStartPost=\nExecStartPost=/usr/bin/python3 " in servicio and "--raiz /ssd/qillqa --politica /ops/respaldos.json --aplicar" in servicio
    assert resp.reemplazos({"frecuencia": "apagada"}, "p", "r", "j")["respaldo-qillqa.timer.d/qillqa-programa.conf"] is None


@pytest.fixture
def carpeta(tmp_path, monkeypatch):
    raiz = tmp_path / "qillqa"
    for nombre, cortado in (("2026-11-20_0300", False), ("2026-11-21_0746", False), ("2026-11-22_1200", True)):
        d = raiz / nombre
        d.mkdir(parents=True)
        texto = "CREATE TABLE x();" + ("" if cortado else FIN)
        (d / "base_de_datos.sql").write_text(texto)
        if not cortado:   # el que quedó a medias no llegó a escribir sus sumas
            (d / "SHA256SUMS").write_text(f"{hashlib.sha256(texto.encode()).hexdigest()}  ./base_de_datos.sql\n")
    monkeypatch.setenv("QILLQA_RESPALDOS", str(raiz))
    return raiz


def test_la_lista_y_el_ultimo_valido(carpeta):
    lista = resp.listar({})
    assert [x["nombre"] for x in lista] == ["2026-11-22_1200", "2026-11-21_0746", "2026-11-20_0300"]
    assert [x["completo"] for x in lista] == [False, True, True] and lista[0]["clase"] == "programado"
    assert resp.ultimo_valido(lista) == {"2026-11-21_0746"}   # el más nuevo está a medias: no es válido


def test_verificar(carpeta):
    assert resp.verificar("2026-11-21_0746")["ok"] is True
    malo = resp.verificar("2026-11-22_1200")
    assert malo["ok"] is False and "SHA256SUMS" in {d["archivo"] for d in malo["detalle"]}
    (carpeta / "2026-11-20_0300" / "base_de_datos.sql").write_text("dañado")
    assert "la suma no coincide" in resp.verificar("2026-11-20_0300")["detalle"][0]["motivo"]
    with pytest.raises(LookupError):
        resp.verificar("../../etc")


def test_borrar_pide_el_nombre_y_nunca_el_ultimo_valido(carpeta):
    lista = resp.listar({})
    with pytest.raises(ValueError, match="nombre exacto"):
        resp.borrar("2026-11-20_0300", "2026-11-20", lista)
    with pytest.raises(ValueError, match="último respaldo válido"):
        resp.borrar("2026-11-21_0746", "2026-11-21_0746", lista)
    assert resp.borrar("2026-11-20_0300", "2026-11-20_0300", lista)["nombre"] == "2026-11-20_0300"
    assert not (carpeta / "2026-11-20_0300").exists()


def test_descargar_solo_archivos_del_respaldo(carpeta):
    assert resp.archivo("2026-11-21_0746", "base_de_datos.sql").name == "base_de_datos.sql"
    for malo in ("../SHA256SUMS", ".oculto", "no-existe.sql"):
        with pytest.raises(LookupError):
            resp.archivo("2026-11-21_0746", malo)


def test_restaurar_son_pasos_en_la_instancia_de_prueba(carpeta):
    (carpeta / "2026-11-21_0746" / "base_de_datos_minka.sql").write_text("x")
    pasos = resp.pasos_para_restaurar("2026-11-21_0746")
    bases = [p.split()[-1] for p in pasos if "createdb" in p]
    assert bases == ["qillqa_prueba", "qillqa_prueba_minka"]
    assert all("qillqa_prueba" in p for p in pasos if "dropdb" in p or "psql" in p)
    assert not any(" qillqa " in f" {p} " for p in pasos)   # producción, nunca


def test_crear_lanza_en_segundo_plano_y_uno_a_la_vez(tmp_path, monkeypatch):
    guion = tmp_path / "respaldar.sh"
    guion.write_text("#!/bin/sh\necho Respaldando la base de datos...\n")
    guion.chmod(0o755)
    (tmp_path / "logs").mkdir()
    monkeypatch.setattr(resp, "RAIZ_REPO", tmp_path)
    monkeypatch.setitem(resp._TRABAJO, "estado", "")

    async def correr():
        t = await resp.crear(simular=True)
        assert t["estado"] == "corriendo" and t["simular"] is True
        with pytest.raises(RuntimeError):
            await resp.crear()
        for _ in range(50):
            if resp.trabajo()["estado"] != "corriendo":
                break
            await asyncio.sleep(0.05)
        return resp.trabajo()

    fin = asyncio.run(correr())
    assert fin["estado"] == "listo" and fin["codigo"] == 0 and fin["lineas"] == ["Respaldando la base de datos..."]
