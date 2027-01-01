"""backend/tests/test_nombre_viejo.py — el nombre viejo («sgdp») ya no está en la plataforma (fase 10.4 de
docs/plataforma/propuesta-repositorios.md, §8.9, 2026-10-22). Revisa Qillqa y sus repositorios hermanos (los que estén
junto a él) y solo admite la lista de abajo, que se ACHICA: cada entrada dice por qué sigue. Lo histórico (historial,
CHANGELOG, decisiones, la propuesta y la hoja de ruta) no se revisa: cuenta lo que pasó.
"""
import fnmatch
import re
import subprocess
from pathlib import Path

import pytest

QILLQA = Path(__file__).resolve().parents[2]
HERMANOS = ("qillqasqa", "rikchay", "wayra", "ruray", "tullpu", "kuyuy", "awana", "qhawana", "yupay", "minka", "rimay", "punku")
HISTORIA = ("CHANGELOG.md", "*/historial/*", "docs/historial/*", "package-lock.json", "docs/decisiones.md", "*/docs/decisiones.md",
            "docs/plataforma/propuesta-repositorios.md", "docs/plataforma/hoja-de-ruta.md")
EXPORTADOR = "la carpeta de operaciones de la entidad conserva su nombre viejo hasta que él la renombre"

# archivo → (cuántas menciones, por qué)
PERMITIDO = {
    # Lo que nombra a producción hasta el corte (10.6): cosas que existen y corren.
    "qillqa/docs/desarrollo.md": (2, "cuenta cómo se portaba lo de producción hasta el corte"),
    "qillqa/scripts/verde.sh": (6, "fuera de servicio desde el corte; nombra la carpeta y la base anteriores que leía"),
    "qillqa/instalar_enlace_fijo.sh": (2, "el nodo de Tailscale sigue siendo sgdp-despacho: el enlace no cambia (Edison, 2026-10-22)"),
    "qillqa/docs/acceso-permanente.md": (2, "el enlace se queda con el nombre de siempre (Edison, 2026-10-22)"),
    "qillqa/docs/README.md": (13, "el índice generado (core/docs.py) cita los títulos de los documentos del historial"),
    "qillqa/CLAUDE.md": (6, "dice de dónde viene: el sistema anterior, su archivo, sus etiquetas sgdp/* y el enlace sgdp-despacho"),
    "qillqa/estado.md": (7, "la historia del corte: el enlace sgdp-despacho y lo archivado del sistema anterior; en §Por hacer, "
                            "el contenedor y el volumen de Docker que conservan el nombre viejo (los restos del corte, R8) y la "
                            "variable con que el sincronizador USB espera su clave"),
    "qillqa/entorno.sh": (2, "la carpeta de operaciones de la entidad conserva su nombre viejo hasta que el despacho la renombre"),
    # Un acto que ocurrió con ese nombre: su archivo en el historial y su título no se reescriben.
    "qillqa/docs/capacitacion/presentacion-qillqa.html": (1, "dice de qué presentación del historial heredó el motor"),
    "qillqa/scripts/construir_guion.py": (2, "el archivo y el título del acto del 2026-09-04, tal como se llamó"),
    # Lo que protege datos que ya tiene la gente (navegadores, carpetas sincronizadas, calendarios, OpenProject) y las
    # migraciones que permiten restaurar un respaldo archivado del sistema anterior: se quedan tras el corte.
    "qillqa/backend/app/config.py": (1, "recuerda que la clave de la bóveda se llamó SGDP_BOVEDA_CLAVE: cambió de nombre, nunca de valor"),
    "qillqa/backend/app/main.py": (1, "migra las claves del reflejo en OpenProject"),
    "qillqa/backend/app/servicios/openproject_mapa.py": (3, "OpenProject aún guarda claves «sgdp:…» hasta que se reescriben"),
    "qillqa/openproject/bridges/op_api.py": (1, "el puente manual adopta la clave vieja"),
    "qillqa/openproject/bridges/sync_documentos.py": (1, "el puente manual adopta la clave vieja"),
    "qillqasqa/qillqasqa/db.py": (2, "migra origen='sgdp' y las claves «sgdp:doc:N» de las fuentes"),
    "minka/minka/db.py": (2, "migra origen='sgdp' de tareas y eventos"),
    "minka/minka/api_agenda.py": (3, "reconoce los UID `evento-N@sgdp` del calendario exportado antes"),
    "qillqasqa/qillqasqa/api/semanas_sr.py": (1, "quita la clave vieja de un expediente importado antes"),
    "qillqa/frontend/index.html": (7, "copia las claves viejas del navegador —salvo las de la sesión, que nombra una por una con "
                                     "el prefijo viejo (2026-11-25)— y marca la página para la extensión instalada"),
    "qillqa/frontend/src/claves.ts": (4, "la misma copia, con su prueba; DE_LA_SESION nombra con el prefijo viejo las claves de "
                                        "sesión que NO se copian: copiarlas revivía la ficha vencida y no dejaba entrar (2026-11-25)"),
    "qillqa/frontend/pruebas/claves.test.ts": (10, "la prueba de esa copia y de la sesión que no revive: sus datos de prueba son claves viejas"),
    "qillqa/frontend/public/sw.js": (8, "borra los cachés viejos —también al retirarse en desarrollo (2026-11-28)— y atiende a una "
                                       "pestaña abierta antes"),
    "qillqa/frontend/src/sinconexion.ts": (1, "en desarrollo borra los cachés que dejó una versión compilada servida en el mismo "
                                             "puerto, también los del nombre viejo (2026-11-28)"),
    "qillqa/frontend/vite.config.ts": (1, "el worker de despedida que el servidor de desarrollo sirve como /sw.js barre esos "
                                         "mismos cachés viejos (2026-11-28)"),
    "qillqa/frontend/src/api.ts": (3, "habla con un service worker viejo aún activo"),
    "rimay/web/src/componentes/chat/ContadorChat.tsx": (2, "atiende al service worker viejo"),
    "qillqa/frontend/src/mesaExtension.ts": (2, "reconoce la extensión instalada antes"),
    "qillqasqa/web/src/sync/sincronizador.ts": (3, "lee el índice viejo y no vuelve a mandar lo ya importado"),
    "qillqa/frontend/src/sync/almacen.ts": (2, "recupera la carpeta elegida antes del 2026-10-22 (base y marca de la copia)"),
    "rikchay/web/src/componentes/fototeca/copiaLocal.ts": (1, "lee el índice viejo de la copia local"),
    # Valores FIJOS: cambiarlos rompería algo que ya tiene la gente.
    "qillqa/docs/mantenimiento/migrar-la-carpeta-del-usb.md": (26, "el plan para quitarlos de ahí: nombra uno por uno "
                                                                 "lo que habría que renombrar y qué se rompe si se hace mal; se va con el renombre"),
    "qillqa/sync_usb/main.py": (20, "la herramienta que va y viene en un USB entre laptops: la carpeta, la papelera, los índices y el archivo y las variables de la clave ya existen con el nombre viejo en esas máquinas, y renombrarlos partiría la sincronización en dos (R8 del corte; lo decide el despacho con las laptops delante)"),
    "qillqa/sync_usb/README.md": (18, "la herramienta que va y viene en un USB entre laptops: la carpeta, la papelera, los índices y el archivo y las variables de la clave ya existen con el nombre viejo en esas máquinas, y renombrarlos partiría la sincronización en dos (R8 del corte; lo decide el despacho con las laptops delante)"),
    "punku/punku/mesa_virtual.py": (1, "la sal de las fichas y los enlaces de seguimiento de los ciudadanos"),
    "qillqasqa/qillqasqa/servicios/vigencia.py": (4, "el esquema de la huella guardada en cada documento firmado"),
    "qillqasqa/tests/test_vigencia.py": (4, "la prueba de ese esquema"),
    "qillqasqa/qillqasqa/api/mesa.py": (2, "el id de la extensión en Firefox"),
    "qillqasqa/tests/test_extension.py": (2, "comprueba que el id de la extensión en Firefox no cambie"),
    # Los exportadores de demo buscan la carpeta de operaciones de la entidad (y los nombres de su .env). Una mención
    # más desde el 2026-12-07: el comentario que explica por qué manda la carpeta que TIENE el mapa y no la primera que
    # exista (mientras el mapa siga en la del nombre viejo, ninguna demo se exporta).
    "qillqa/scripts/exportar_demo.py": (4, EXPORTADOR + "; los nombres viejos de su .env"),
    "qillqasqa/scripts/exportar_demo.py": (4, EXPORTADOR + "; los nombres viejos de su .env"),
    **{f"{r}/scripts/exportar_demo.py": (2, EXPORTADOR) for r in HERMANOS if r != "qillqasqa"},
}


def _repos() -> list[Path]:
    return [QILLQA] + [QILLQA.parent / r for r in HERMANOS if (QILLQA.parent / r / ".git").exists()]


def _nombre(repo: Path) -> str:
    """Este repo es «qillqa» aunque su carpeta se llame de otro modo (un árbol de trabajo: `.claude/worktrees/<tema>`)."""
    return "qillqa" if repo == QILLQA else repo.name


def _menciones() -> dict[str, int]:
    salida = {}
    for repo in _repos():
        lista = subprocess.run(["git", "-C", str(repo), "ls-files", "--cached", "--others", "--exclude-standard"],
                               capture_output=True, text=True).stdout.split("\n")
        for f in filter(None, lista):
            if any(fnmatch.fnmatch(f, h) for h in HISTORIA) or (repo == QILLQA and f == "backend/tests/test_nombre_viejo.py"):
                continue
            p = repo / f
            if p.is_symlink() or not p.is_file():
                continue
            try:
                n = len(re.findall("sgdp", p.read_text(encoding="utf-8"), re.I))
            except UnicodeDecodeError:
                continue
            if n:
                salida[f"{_nombre(repo)}/{f}"] = n
    return salida


def test_el_nombre_viejo_no_vuelve():
    if not (QILLQA / ".git").exists():
        pytest.skip("sin git (el árbol de la demo)")
    faltas = [f"{f}: {n} (permitido {PERMITIDO.get(f, (0,))[0]})" for f, n in sorted(_menciones().items())
              if n > PERMITIDO.get(f, (0,))[0]]
    assert not faltas, "Vuelve el nombre viejo (escribir «qillqa», o justificarlo en PERMITIDO):\n" + "\n".join(faltas)


def test_la_lista_solo_se_achica():
    if not (QILLQA / ".git").exists():
        pytest.skip("sin git (el árbol de la demo)")
    hay = _menciones()
    presentes = {_nombre(r) for r in _repos()}
    sobran = [f"{f}: permitido {n}, hay {hay.get(f, 0)}" for f, (n, _) in sorted(PERMITIDO.items())
              if f.split("/", 1)[0] in presentes and hay.get(f, 0) < n]
    assert not sobran, "Bajó: achicar PERMITIDO:\n" + "\n".join(sobran)
