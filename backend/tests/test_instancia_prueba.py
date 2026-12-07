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
