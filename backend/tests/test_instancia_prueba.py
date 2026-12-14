"""backend/tests/test_instancia_prueba.py — la instancia de prueba no enciende el puente de Telegram (2026-11-10):
`scripts/instancia_prueba.sh` quita toda variable `TELEGRAM_*` antes de lanzar la API. Sin red y sin lanzar nada: del
guion se toma solo ese bucle y se corre sobre variables inventadas.
"""
import re
import subprocess
from pathlib import Path

GUION = Path(__file__).resolve().parents[2] / "scripts" / "instancia_prueba.sh"


def _bucle() -> str:
    texto = GUION.read_text(encoding="utf-8")
    m = re.search(r"^for var in \$\(compgen -v \| grep -E '\^TELEGRAM_'.*?^done$", texto, re.MULTILINE | re.DOTALL)
    assert m, "instancia_prueba.sh ya no quita las variables TELEGRAM_*"
    return m.group(0)


def _correr(preparar: str) -> list[str]:
    guion = f"set -euo pipefail\n{preparar}\n{_bucle()}\ncompgen -v | grep -E '^(TELEGRAM_|OTRA_)' || true\n"
    r = subprocess.run(["bash", "-c", guion], capture_output=True, text=True, timeout=20,
                       env={"PATH": "/usr/bin:/bin"})
    assert r.returncode == 0, r.stderr
    return r.stdout.split()


def test_quita_toda_variable_de_telegram_y_deja_las_demas():
    quedan = _correr("export TELEGRAM_TOKEN=inventado TELEGRAM_CHAT=-100 TELEGRAM_USUARIO=bot TELEGRAM_CUENTAS=a:1\n"
                     "export TELEGRAM_LO_QUE_VENGA=1 OTRA_TELEGRAM_COSA=se-queda")
    assert quedan == ["OTRA_TELEGRAM_COSA"]


def test_sin_variables_de_telegram_el_guion_sigue():
    # Con `set -e` y `pipefail`, un grep sin coincidencias no debe cortar el arranque de la prueba.
    assert _correr("export OTRA_COSA=1") == ["OTRA_COSA"]


def test_el_bucle_va_antes_de_lanzar_la_api():
    texto = GUION.read_text(encoding="utf-8")
    assert texto.index(_bucle()) < texto.index("uvicorn")


# --- el grupo de prueba y su Mini App (2026-12-09) ------------------------------------------------------------
#
# Una Mini App es de un BOT, no de un grupo: la prueba usa la del bot de prueba y nunca hereda la de producción.


def _bloque_de_prueba() -> str:
    """Desde que el guion aparta lo de producción hasta que suelta sus variables de trabajo."""
    texto = GUION.read_text(encoding="utf-8")
    m = re.search(r'^_tg_token=.*?^unset _tg_token[^\n]*$', texto, re.MULTILINE | re.DOTALL)
    assert m, "instancia_prueba.sh ya no arma el Telegram de prueba"
    return m.group(0)


def _telegram_de_la_prueba(preparar: str) -> dict[str, str]:
    guion = (f"set -euo pipefail\nexport QILLQA_URL_PUBLICA=https://prueba.ejemplo\n{preparar}\n{_bloque_de_prueba()}\n"
             "for v in $(compgen -v | grep -E '^TELEGRAM_' || true); do echo \"$v=${!v}\"; done\n")
    r = subprocess.run(["bash", "-c", guion], capture_output=True, text=True, timeout=20,
                       env={"PATH": "/usr/bin:/bin"})
    assert r.returncode == 0, r.stderr
    return dict(linea.split("=", 1) for linea in r.stdout.split() if "=" in linea)


_PRODUCCION = "export TELEGRAM_TOKEN=1:prod TELEGRAM_CHAT=-100 TELEGRAM_CUENTAS=9:ana TELEGRAM_MINI_APP=qillqa\n"


def test_la_mini_app_de_prueba_es_la_del_bot_de_prueba():
    queda = _telegram_de_la_prueba(_PRODUCCION + "export TELEGRAM_PRUEBA_TOKEN=2:prueba TELEGRAM_PRUEBA_CHAT=-200 "
                                                 "TELEGRAM_PRUEBA_MINI_APP=qillqaprueba")
    assert queda["TELEGRAM_TOKEN"] == "2:prueba" and queda["TELEGRAM_CHAT"] == "-200"
    assert queda["TELEGRAM_MINI_APP"] == "qillqaprueba"
    assert queda["TELEGRAM_CUENTAS"] == "9:ana"      # las mismas personas, para entrar con su cuenta


def test_la_mini_app_de_produccion_nunca_pasa_a_la_prueba():
    """Sus enlaces abrirían la web real con la firma del otro bot."""
    queda = _telegram_de_la_prueba(_PRODUCCION + "export TELEGRAM_PRUEBA_TOKEN=2:prueba TELEGRAM_PRUEBA_CHAT=-200")
    assert "TELEGRAM_MINI_APP" not in queda
    assert not [v for v in queda if v.startswith("TELEGRAM_PRUEBA_")]   # ni sobra nada de lo de prueba


def test_sin_el_bot_de_prueba_no_hay_mini_app_aunque_se_declare():
    """Con solo el grupo (o solo el nombre de la app) la prueba sigue sin Telegram: una Mini App sin su bot no firma."""
    assert _telegram_de_la_prueba(_PRODUCCION + "export TELEGRAM_PRUEBA_CHAT=-200 TELEGRAM_PRUEBA_MINI_APP=x") == {}


def test_el_bot_de_produccion_no_sirve_de_bot_de_prueba_ni_con_mini_app():
    queda = _telegram_de_la_prueba(_PRODUCCION + "export TELEGRAM_PRUEBA_TOKEN=1:prod TELEGRAM_PRUEBA_CHAT=-200 "
                                                 "TELEGRAM_PRUEBA_MINI_APP=x")
    assert queda == {}


def test_la_prueba_vincula_sus_propias_cuentas():
    """Las de producción no existen en la base de prueba: sin un mapa propio nadie entraría a la Mini App."""
    prueba = "export TELEGRAM_PRUEBA_TOKEN=2:prueba TELEGRAM_PRUEBA_CHAT=-200 "
    assert _telegram_de_la_prueba(_PRODUCCION + prueba + "TELEGRAM_PRUEBA_CUENTAS=9:prueba")["TELEGRAM_CUENTAS"] == "9:prueba"
    assert _telegram_de_la_prueba(_PRODUCCION + prueba)["TELEGRAM_CUENTAS"] == "9:ana"   # sin él, el de siempre
