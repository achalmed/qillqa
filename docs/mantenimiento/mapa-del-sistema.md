---
tipo: doc
titulo: "Mapa del sistema: los proyectos de la plataforma, cómo se conectan y dónde guarda cada uno sus datos"
estado: activo
creado: 2026-11-14
genero: explicacion
---
# Mapa del sistema: los proyectos de la plataforma, cómo se conectan y dónde guarda cada uno sus datos

Este documento explica cómo está armado Qillqa, para que al ver un error se sepa en qué carpeta buscar. No dice cómo
operar (`operar.md`) ni cada decisión con su fecha (`docs/arquitectura.md`, `docs/decisiones.md`).

## La idea: un anfitrión y sus módulos

Qillqa empezó como un solo programa. Desde octubre de 2026 es un **anfitrión** que monta **módulos**: cada módulo
es un repositorio git propio, en una carpeta hermana de `~/Documents/qillqa`, con su código de servidor (Python), su
web (React) y casi siempre su propia base de datos. El anfitrión pone lo común: el inicio de sesión, las cuentas, el
Directorio, el menú, la administración y el arranque. Los módulos ponen cada pantalla del menú.

Por qué así: un módulo se puede probar y mejorar solo, puede salir como demo pública sin arrastrar al despacho, y un
error en uno no tiene por qué tumbar a los demás. El precio es que un cambio a veces cruza dos o tres repositorios, y
hay que fusionarlos en orden (el que provee antes que el que consume).

## Los proyectos

| proyecto | qué es para el usuario | id en el menú | su base | carpeta de datos |
|---|---|---|---|---|
| `qillqa` | el anfitrión: entrada, Inicio, Directorio, Administración, Mapa de relaciones, Consolidados | núcleo | `qillqa` | `$QILLQA_OPERACIONES` (el `.env` y los respaldos) |
| `tiqsi` | el contrato que todos firman (no tiene pantallas) | — | — | — |
| `punku` | Mesa de Partes: lo recibido y la mesa de partes virtual | `recibidos` | `qillqa_punku` | `PUNKU_DIR` |
| `qillqasqa` | Gestión documental, Proyectos de ley, Semana de representación y el marco LaTeX | `documentos`, `proyectos`, `representacion` | `qillqa_qillqasqa` | `MDD_DOCUMENTOS` (los PDF), `ISR_RAIZ` |
| `yachay` | Yachay («Investigación y escritura»): normas, cuadernos, el grafo normativo, los documentos de `escritura` | `inteligencia` | `qillqa_yachay` | `YACHAY_DIR` |
| `qhawana` | el Observatorio de datos (los datos los produce `datafw`) | `observatorio` | sin base | `QHAWANA_DIR` |
| `rimay` | el chat y el puente con Telegram | `chat` | `qillqa_rimay` | `RIMAY_DIR` |
| `minka` | Tareas y Agenda | `tareas` | `qillqa_minka` | `MINKA_DIR` |
| `rikchay` | la Mediateca (fotos, videos, personas, lugares) | `fototeca` | `mediateca` | `MEDIATECA_DIR` |
| `yupay` | Rendición de cuentas de viáticos | `rendicion` | `qillqa_yupay` | `RENDICIONES_DIR` |
| `ruray` | la base común de los editores de Prensa (no es módulo: la importan los tres siguientes) | — | — | — |
| `tullpu`, `kuyuy`, `awana` | Prensa: editor de fotos, de videos y de piezas | `fotos`, `videos`, `piezas` | `qillqa_awana` (solo Awana) | `TULLPU_DIR`, `KUYUY_DIR`, `AWANA_DIR` |
| `wayra` | el kit de transmisiones para OBS | `obs` | — | `WAYRA_DIR` |
| `raphi` | PDF, conversiones y ofimática | — | `qillqa_raphi` | `RAPHI_DIR` |

Todas las bases viven en el **mismo** PostgreSQL, el contenedor `qillqa-db-1`. Cada una tiene una gemela de prueba con
`_prueba` en el nombre (`qillqa_prueba`, `qillqa_prueba_punku`…), que usa la instancia de prueba. Las variables de
la última columna, y las `*_DATABASE_URL` de cada base, están en el `.env` de la carpeta de operaciones; para ver dónde
apunta una, desde `~/Documents/qillqa`: `bash -c 'source entorno.sh && qillqa_cargar_env && echo "$MDD_DOCUMENTOS"'`
(el `bash -c` hace falta: `entorno.sh` es de bash y la terminal de esta laptop es zsh).
Yachay y Raphi no tienen variable: derivan su nombre de la base principal (`backend/app/config.py`, `url_yachay` y
`url_raphi`).

## Tiqsi: el contrato

Cada módulo declara quién es en un **manifiesto**, un objeto Python en `<módulo>/<módulo>/manifiesto.py`. El de Tareas
y Agenda (`../minka/minka/manifiesto.py`) dice, entre otras cosas:

- `routers`: las direcciones de la API que atiende (`/api/tareas`, `/api/agenda`);
- `necesita=("identidad.v1",)`: sin quién le diga qué cuenta inició sesión, no arranca;
- `aprovecha=(…, "documentos.v1", "recibidos.v1", …)`: lo usa si está, y si no, sigue sin eso;
- `ofrece={"tareas.v1": …, "agenda.v1": …}`: lo que pone a disposición de los demás;
- `eventos={"documento.numerado": […], "entrada.registrada": […]}`: a qué hechos de otros módulos reacciona;
- `al_arrancar`, `tareas`: lo que corre al encender (preparar su base) y en segundo plano (los recordatorios).

Una **capacidad** (`tareas.v1`, `documentos.v1`) es una lista cerrada de funciones que un módulo ofrece a otros. El
`.v1` es su versión: si un día cambia de forma incompatible, nace `.v2` y conviven hasta que los consumidores migren
(así pasó con `medios.v2` de la Mediateca). Un módulo nunca importa el código interno de otro: pide la capacidad por
su nombre (`../tiqsi/tiqsi/modulo.py`, `capacidad` y `opcional`). `backend/tests/test_capacidades_en_uso.py` vigila que todo lo
que se usa esté declarado.

Un **evento** es un aviso de algo que ya pasó: «el documento 120 se numeró» (`documento.numerado`). Quien lo emite no
sabe quién lo escucha. El **bus** (`../tiqsi/tiqsi/eventos.py`) lo entrega a cada suscriptor; si uno falla, los demás lo reciben
igual. Los eventos se guardan antes en una **bandeja** en la base del módulo (`../tiqsi/tiqsi/bandeja_sql.py`) y salen a lo sumo
dos segundos después del commit: si la API se cae en medio, al volver los entrega.

Una **referencia** (`recibidos:entrada:45`, `documentos:documento:120`) nombra una cosa de otro módulo sin copiarla;
el dueño la «resuelve» cuando hace falta mostrarla (`../tiqsi/tiqsi/referencias.py`).

El **anfitrión** (`../tiqsi/tiqsi/anfitrion.py`; en Qillqa, `crear_anfitrion` en `backend/app/plataforma.py`, con la lista
`MODULOS`) revisa todos los manifiestos antes de arrancar. Si dos ofrecen lo mismo, si a uno le falta lo que
necesita o si un manifiesto está mal escrito, la API **no arranca** y `logs/api.log` dice todas las causas juntas
(`ErrorDeMontaje`). Si todo está bien, monta las direcciones de cada módulo en orden, corre sus `al_arrancar` y
lanza sus tareas.

En la web pasa lo mismo: cada módulo exporta su `modulo.ts` (`@qillqa/minka/modulo`) y el anfitrión lo importa en
`frontend/src/App.tsx` y `frontend/src/navegacion.ts`. `frontend/package.json` enlaza cada módulo con
`"@qillqa/<módulo>": "file:../../<módulo>/web"`: la web se compila desde las carpetas hermanas.

## El grafo de relaciones

Tres cosas distintas se llaman parecido:

- La tabla **`relaciones`** de Gestión documental (`../qillqasqa/qillqasqa/modelos.py`, base `qillqa_qillqasqa`)
  guarda que un documento responde a otro, cita una norma o atiende un recibido. Se escribe por la capacidad
  `relaciones.v1` (`../qillqasqa/qillqasqa/servicios/relaciones_contrato.py`).
- El **Mapa de relaciones** (`/mapa` en la web) no tiene tabla propia: `backend/app/servicios/grafo.py` lo arma al
  vuelo preguntando a cada módulo por su capacidad (documentos, recibidos, proyectos, semanas, normas…) y lo sirve en
  `/api/grafo`. Si un módulo está apagado, su parte del mapa simplemente no aparece.
- El **grafo normativo** de Yachay (`../yachay/yachay/grafo.py`) relaciona normas entre sí (modifica, deroga,
  reglamenta), con su propia tabla `relaciones` en `qillqa_yachay`.

## Por dónde pasa un pedido

Cuando alguien abre la Mesa de Partes en el navegador:

1. La web (`frontend/dist`, servida por `vite preview` en el puerto 5173) pide `/api/entradas`.
2. El mismo `vite preview` reenvía todo lo que empieza con `/api` a la API, en `127.0.0.1:8000`.
3. La API (`uvicorn app.main:app`) comprueba la sesión (`backend/app/seguridad.py`) y pasa el pedido al router de
   Punku (`../punku/punku/api_entradas.py`).
4. Punku lee su base `qillqa_punku` y, si necesita el nombre de un remitente, lo pide a `directorio.v1` del anfitrión.
5. La respuesta vuelve por el mismo camino. Lo que cambió dispara eventos (`entrada.registrada`), que Minka, Rimay y
   el núcleo reciben por el bus.

Desde fuera de la laptop, delante de todo está **Tailscale Funnel**, que publica el 5173 en el enlace fijo
(`docs/acceso-permanente.md`).

## Lo que hay que recordar de esta forma de armar

- **Producción carga el código desde las carpetas de trabajo.** Los módulos están instalados «en modo editable»
  (`pip install -e ../<módulo>`): la API lee `~/Documents/<módulo>` tal como esté. Fusionar en `main` de un módulo
  ya es tocar producción, aunque nadie reinicie (`docs/decisiones.md` §Producción corre desde los árboles de trabajo).
- **El esquema de cada base se pone al día al arrancar.** No hay Alembic: cada módulo tiene en su `db.py` (Rikchay,
  en `modelos.py`) una lista de `ALTER TABLE … ADD COLUMN IF NOT EXISTS` que corre en su `al_arrancar`.
- **Un cambio de contrato se publica en orden**: primero el que ofrece, después el que usa, y al final Qillqa.
