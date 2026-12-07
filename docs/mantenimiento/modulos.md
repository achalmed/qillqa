---
tipo: doc
titulo: "Ficha de mantenimiento de cada módulo: dónde está su código, su base, sus pruebas y sus eventos"
estado: activo
creado: 2026-11-14
genero: referencia
---
# Ficha de mantenimiento de cada módulo: dónde está su código, su base, sus pruebas y sus eventos

Lo que hace falta para encontrar algo en un módulo. Qué es cada uno para el usuario está en `mapa-del-sistema.md`;
cómo se usa, en su `README.md`. Todos siguen la misma forma, así que lo aprendido en uno vale en los demás.

## La forma común

| qué | dónde, en `~/Documents/<módulo>/` |
|---|---|
| el manifiesto (quién es, qué ofrece y necesita, qué escucha) | `<módulo>/manifiesto.py` |
| las tablas | `<módulo>/modelos.py` |
| la conexión a su base y las migraciones (`MIGRACIONES`) | `<módulo>/db.py` (Rikchay: en `modelos.py`) |
| la configuración (variables de entorno) | `<módulo>/config.py` |
| las rutas de la API | `<módulo>/api*.py` |
| lo que ofrece a otros módulos | `<módulo>/contrato.py` |
| lo que emite por su bandeja | `<módulo>/eventos.py` (en los que tienen base) |
| correr el módulo solo, sin Qillqa | `<módulo>/sola.py` |
| la web | `<módulo>/web/src/`; lo que Qillqa importa, `web/src/componentes/<carpeta>/modulo.ts` |
| las pruebas | `tests/` (Python) y `<módulo>/web/pruebas/` (web) |

Órdenes, iguales en todos, desde la carpeta del módulo:

```bash
.venv/bin/python -m pytest -q tests                                     # sus pruebas
node --test --experimental-strip-types web/pruebas/*.test.ts            # las de su web, si tiene
grep -rn "emitir(" <módulo>/*.py | grep -oE '"[a-z_]+\.[a-z_]+"' | sort -u   # qué eventos emite
```

Las pruebas de cómo encaja cada módulo en Qillqa no están en el módulo sino en `qillqa/backend/tests/`
(`test_<módulo>*.py`, `test_capacidades_en_uso.py`, `test_eventos_cableados.py`).

## Ficha por módulo

| módulo | id | base | carpeta de código | qué emite | qué escucha (además del núcleo) | solo, en el puerto |
|---|---|---|---|---|---|---|
| Punku, Mesa de Partes | `recibidos` | `qillqa_punku` | `punku/` | `entrada.*` (registrada, asignada, respondida, vencida, archivada, subsanada, eliminada, restaurada, proyecto_ley) | `directorio.unidas`, `recibidos.conciliar` | 8034 |
| Qillqasqa, Gestión documental, Proyectos y Semana | `documentos`, `proyectos`, `representacion` | `qillqa_qillqasqa` | `qillqasqa/` (y el marco en `marco_documental/`) | `documento.*`, `proyecto.*`, `sr.*`, `pl.parte_estado` | `bitacora.nueva`, `directorio.unidas` | 8040 (colab 8001) |
| Yachay («Investigación y escritura») | `inteligencia` | `qillqa_yachay` (sin variable: derivada) | `yachay/` | `normas.*`, `cuaderno.nota_publicada` | — | no corre solo |
| Qhawana, Observatorio | `observatorio` | sin base | `qhawana/` | — | — | 8035 |
| Rimay, chat y Telegram | `chat` | `qillqa_rimay` | `rimay/` | — | `conversaciones.*` (publicar, actualizar, retirar, mover), `referencias.reapuntar` | 8033 |
| Minka, Tareas y Agenda | `tareas` | `qillqa_minka` | `minka/` | `tarea.*`, `evento.*`, `agenda.*`, `entrada.agendada` | `documento.numerado`, `documento.estado`, `documento.eliminado`, `proyecto.eliminado`, `entrada.registrada`, `entrada.eliminada`, `entrada.restaurada`, `directorio.unidas` | 8032 |
| Rikchay, Mediateca | `fototeca` | `mediateca` | `rikchay/` | `foto.oficial`, `fototeca.foto.subida` | — | 8030 |
| Yupay, Rendición | `rendicion` | `qillqa_yupay` | `yupay/` | — | — | 8031 |
| Awana, piezas de Prensa | `piezas` | `qillqa_awana` | `awana/` | `prensa.pieza_registrada`, `prensa.pieza_estado` | — | 8039 |
| Tullpu, fotos de Prensa | `fotos` | — | `tullpu/` | — | — | 8037 |
| Kuyuy, videos de Prensa | `videos` | — | `kuyuy/` | — | — | 8038 |
| Wayra, kit de OBS | `obs` | — | `wayra/` | — | — | 8036 |
| Ruray, base de los editores | (no es módulo) | — | `ruray/`, `estudio/` | — | — | — |
| Tiqsi, el contrato | (no es módulo) | — | `tiqsi/` | — | — | — |

«El núcleo» es Qillqa: escucha todos los prefijos de eventos que alimentan reglas (lista `eventos=` del núcleo en
`backend/app/plataforma.py`). La tabla de qué capacidad ofrece cada uno y quién la usa está en sus manifiestos; para
una sola, `grep -rn '"documentos.v1"' ~/Documents/*/*/manifiesto.py ~/Documents/qillqa/backend/app/plataforma.py`.

## Lo que cada módulo tiene de particular

- **Punku**: la tipología (`../punku/punku/tipologia.yml`) manda en tipos documentales y casos (`receta-tipo-documental-o-de-caso.md`);
  el modelo `Cambio` de `api_entradas.py` descarta en silencio un campo que no declara (`receta-agregar-un-campo.md`).
- **Qillqasqa**: el número oficial nunca se pone a mano (`../qillqasqa/qillqasqa/servicios/numeracion.py`); el contenido de un documento del
  sistema se edita por la web o la API, nunca en el `.tex`; compilar solo con `../qillqasqa/marco_documental/scripts/build.sh`
  (`CLAUDE.md` de Qillqa). La edición simultánea: `../qillqasqa/web/colab/servidor.ts` y `../qillqasqa/qillqasqa/servicios/colab.py`.
- **Yachay**: su base es la más grande y **no entra en el respaldo diario** (`respaldar-y-restaurar.md`); lee Calibre
  y Zotero en solo lectura; sus secciones, en `../yachay/docs/secciones.md`.
- **Qhawana**: no tiene base; sus datos son archivos en `QHAWANA_DIR` que genera desde datafw
  (`receta-indicador-del-observatorio.md`).
- **Rimay**: el puente de Telegram (`../rimay/rimay/telegram.py`) y el motor de órdenes del bot; el catálogo de órdenes está en
  `../rimay/docs/catalogo-de-ordenes.md`. Lo privado nunca sale al grupo (`es_tema_publico`).
- **Minka**: sus tareas en segundo plano (recordatorios cada 15 minutos, la programación del día) corren dentro de la API.
- **Rikchay**: su base se llama `mediateca`, no `qillqa_…`; sus migraciones están en `modelos.py`.
- **Tullpu, Kuyuy, Awana**: los tres se apoyan en Ruray; un cambio en `ruray/` los toca a los tres. Sus páginas viven
  en la carpeta principal y se sirven sin compilar: editar ahí es publicar.

## Lagunas conocidas de la documentación de los módulos (2026-11-14)

Cada módulo tiene en su `README.md` una sección «Mantener» con su base, dónde se agrega una columna, sus eventos y
sus pruebas de frontera (ramas `wip/2026-11-14-mantener`, por fusionar después de esta carpeta). Siguen faltando:

- Las **tablas** de cada base, explicadas: hoy solo están en `<módulo>/modelos.py`, con sus comentarios.
- Una sección de **diagnóstico** propia en cada módulo: mientras, `diagnostico.md` de esta carpeta.
- Las pruebas web de Tiqsi no tienen orden en su `package.json` (se corren con `node --test`, como dice su README).
- Tullpu y Kuyuy usan `medios.v2` de la Mediateca por Ruray sin declararlo en `aprovecha` de su manifiesto, y
  `sesion.v1`, que ofrece Qillqa, no lo pide nadie: son del código, no de la documentación.
