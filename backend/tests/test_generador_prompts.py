"""La página «Generador de prompts» solo para su dueño (2026-11-16, Edison: «esta sección debe ser visible solo para mí; en
todos los demás lugares los prompts siguen sin ninguna restricción»). Puro: `ve_generador_prompts` de app/config.py."""

from app import config as c


def _con(monkeypatch, para: str = "", dueno_yachay: str = "") -> None:
    monkeypatch.setattr(c.config, "qillqa_generador_prompts_para", para)
    monkeypatch.setattr(c.config, "yachay_dueno_trabajos_personales", dueno_yachay)


def test_solo_el_dueno_lo_ve(monkeypatch):
    _con(monkeypatch, para="dueno")
    assert c.ve_generador_prompts("dueno")
    assert c.ve_generador_prompts("  Dueno ")   # sin distinguir mayúsculas ni espacios
    assert not c.ve_generador_prompts("otra")
    assert not c.ve_generador_prompts(None)
    assert not c.ve_generador_prompts("")


def test_sin_variable_propia_vale_el_dueno_de_yachay(monkeypatch):
    _con(monkeypatch, dueno_yachay="dueno")
    assert c.ve_generador_prompts("dueno")
    assert not c.ve_generador_prompts("otra")


def test_la_variable_propia_manda_sobre_la_de_yachay(monkeypatch):
    _con(monkeypatch, para="uno", dueno_yachay="otro")
    assert c.ve_generador_prompts("uno")
    assert not c.ve_generador_prompts("otro")


def test_sin_ninguna_nadie_lo_ve(monkeypatch):
    _con(monkeypatch)
    assert not c.ve_generador_prompts("")
    assert not c.ve_generador_prompts("cualquiera")
