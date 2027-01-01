---
tipo: readme
estado: activo
---
# backend/ — API de Qillqa (FastAPI, Python 3.14): tipos, numeración, trámite, generación LaTeX y directorio

## Uso

```bash
# Los módulos de la plataforma se instalan en editable: la API los importa (`from minka`, …).
/usr/bin/python3 -m venv .venv     # el Python del sistema (normativa 5.6); un venv graba la ruta absoluta del intérprete
.venv/bin/pip install -r requirements.txt -r requirements-dev.txt \
  $(for m in tiqsi raphi ruray awana kuyuy minka punku qhawana qillqasqa rikchay \
             rimay tullpu wayra yachay yupay; do printf -- '-e ../../%s ' "$m"; done)
DATABASE_URL="postgresql+asyncpg://qillqa:<clave>@127.0.0.1:5432/qillqa" .venv/bin/uvicorn app.main:app --port 8000
.venv/bin/python -m pytest -q tests          # pruebas puras, sin base de datos
```

En el uso normal lo arranca `../iniciar.sh` con el entorno del `.env`. Documentación viva de la API:
`http://127.0.0.1:8000/docs`.

## Estructura

| carpeta o archivo | qué es | dueño / generador |
|---|---|---|
| `app/main.py` | punto de entrada; crea y migra el esquema al arrancar (`create_all` + `ALTER … IF NOT EXISTS`) | este repo |
| `app/config.py` | toda la configuración, desde variables de entorno (`pydantic-settings`); ningún módulo lee `os.environ` | este repo |
| `../../qillqasqa/qillqasqa/tipos.py` | registro de tipos documentales: campos, serie, carpeta, formato de número | este repo |
| `../../qillqasqa/qillqasqa/flujo.py` | matriz de transiciones de estado por rol | este repo |
| `app/modelos.py`, `app/db.py` | modelo SQLAlchemy y sesión asíncrona | este repo |
| `app/seguridad.py`, `app/semillas.py` | JWT, contraseñas (normalización única), siembra inicial (cuentas, contadores, reglas de copia) | este repo |
| `app/api/` | un router por recurso: `health`, `auth`, `tipos`, `documentos`, `seguimiento`, `heredados`, `incorporacion`, `adjuntos`, `directorio`, `copias`, `ajustes`, `admin`, `sync`, `estadisticas`, `notificaciones`, `presencia` (equipo en línea), `openproject` (estado del reflejo, agenda y asignaciones), `proyectos` (plataforma: fases, tareas, partes, fuentes, «mis tareas»), `informes_sr` (los PDF de cada semana, solo lectura), `semanas_sr` (Semana de representación: actividades, pedidos, fotos, textos, generar y registrar el ISR), `colab` (para el servidor de edición simultánea: acceso con la sesión de la persona; estado Yjs y borrador vivo con secreto interno), `archivos` (toda respuesta de archivo), `mesa_publica` (la mesa de partes virtual: las ÚNICAS rutas nuevas sin sesión, `/api/publico/mesa`), `mesa_virtual` (lo del equipo) y `rendiciones` (rendición de cuentas de viáticos: comprobantes, movilidad, controles, Anexos 3 y 4, Excel; `docs/arquitectura.md` §32) | este repo |
| `app/servicios/` | reglas de negocio: `numeracion`, `tramite`, `envio`, `revision`, `firma`, `nombres`, `carpetas`, `expediente`, `imagen`, `sync`, `cuentas`, `copias`, `ambito`, `directorio`, `ubigeo` (el lugar por catálogo INEI: resolver, reconocer un texto, derivar `lugar`; el catálogo en `app/datos/`), `incorporacion`, `proyectos`, `comparativo` (cuadro comparativo derivado de las modificatorias), `informes_sr`, `semanas_sr` (ida y vuelta exacta entre los YAML del expediente y la base) · `generador_sr` (lanza el generador del marco por `generar.sh`), `fuentes` (claves `calibre:`/`datafw:`/`qillqa:doc:`), `colab` (edición simultánea: nombres con generación, borrador vivo, reinicio), `openproject` · `openproject_mapa` · `openproject_sync` (reflejo en OpenProject y lo que vuelve), `mesa_virtual` (días hábiles y horario, código, archivos, límites; modelos en `../../punku/punku/modelos.py`) · `cargo_pdf` (el cargo en PDF sin dependencias), `rendicion` (cálculo puro de la liquidación, controles e importe en letras; desde el 2026-10-22 en Yupay, `../../yupay/yupay/modelos.py`) · `rendicion_comision` (la comisión y su movilidad compartida: tramos, constancia de cambios, deshacer, migración) · `rendicion_tex` (los Anexos 3 y 4 para el marco) · `rendicion_excel` (la liquidación con fórmulas) · `redaccion_chat` (lo que el sistema publica en el chat, escrito como el equipo en Telegram)… | este repo |
| `app/api/conocimiento.py`, `app/servicios/conocimiento/`, `app/modelos_conocimiento.py` | el conocimiento institucional del Directorio (2026-12-24): lo que se sabe de cada órgano como hechos con cita, calidad y vigencia; `vocabulario` (clases y grupos), `lectura` (valida el YAML), `plan` (qué es nuevo, qué cambia, qué sale), `estructura` (fotos del árbol y su comparación), `prompt` (el prompt por documento) y `almacen` (lo que toca la base: ficha, historia, buscar, aplicar, revertir). `docs/organigramas.md` §Conocimiento institucional |
| `app/servicios/organigramas/` | los organigramas (2026-12-24): `criterios` (qué une a dos órganos y con qué sustento), `auditoria` (la revisión y su estado), `dibujo` (qué se representa, qué va aparte y qué queda fuera; puro), `vistas` (la funcional, la interinstitucional y la histórica; puro), `carga` (pone en el Directorio la estructura de un documento, sin confirmar), `mias` (las vistas que cada persona ajusta) y `almacen` (lo que lee y guarda de la base). `docs/organigramas.md` §El dibujo |
| `../../qillqasqa/qillqasqa/latex/` | `generador` (maestro y `metadata.tex` desde `campos`), `serializador` (TipTap → LaTeX, lista blanca), `lector` (LaTeX → campos), `compilador` (`build.sh` del marco), `importador`, `redaccion` | este repo |
| `tests/` | pruebas `pytest` (rutas, re-anclaje, siembra de contadores, proyectos, edición simultánea…) | este repo |
| `Dockerfile`, `requirements*.txt` | imagen del modo completo y dependencias | este repo |

## Límite honesto

- Sin Alembic: las migraciones son `ALTER TABLE … IF NOT EXISTS` en `main.py` (`../docs/desarrollo.md`).
- Sin pruebas de la API ni de la base: los contratos se verifican a mano y compilando.
- La API de `iniciar.sh` corre sin `--reload`; cambiar código exige reiniciarla.
