---
tipo: doc
titulo: "Glosario de los términos técnicos de la guía de mantenimiento"
estado: activo
creado: 2026-11-14
genero: referencia
---
# Glosario de los términos técnicos de la guía de mantenimiento

En orden alfabético. Cada término dice qué es y, cuando ayuda, dónde aparece en Qillqa.

| término | qué es |
|---|---|
| **409** | respuesta de la API que dice «choque»: lo que usted quiso guardar ya cambió desde que lo abrió. Nada se guardó (`documento_modificado`) |
| **422** | respuesta de la API que dice «lo que mandó no tiene la forma que espero» (falta un campo, un tipo equivocado). Suele aparecer cuando la API no se reinició tras un cambio |
| **500** | «error del servidor»: algo falló dentro de la API. La causa está en `logs/api.log`, en un bloque `Traceback` |
| **anfitrión** | el programa que monta los módulos y pone lo común (sesión, cuentas, menú). En la plataforma es Qillqa (`backend/app/plataforma.py`) |
| **API** | la parte del sistema que atiende pedidos de la web y responde datos; corre en el puerto 8000. Cada dirección que atiende (`/api/entradas`) es una **ruta** o *endpoint* |
| **bandeja** | la tabla de cada módulo donde se anotan los eventos antes de salir al bus; así no se pierden si la API se cae (`../tiqsi/tiqsi/bandeja_sql.py`) |
| **base de datos** | donde se guardan los datos, en tablas. Qillqa usa PostgreSQL, con una base por módulo (`qillqa`, `qillqa_punku`…) |
| **bloqueo** | cuando una operación en la base reserva una fila o tabla y las demás esperan. Una cadena de bloqueos traba la API (`diagnostico.md` §Error 500) |
| **bus** | el reparto de eventos entre módulos: quien emite no sabe quién escucha (`../tiqsi/tiqsi/eventos.py`) |
| **capacidad** | un conjunto cerrado de funciones que un módulo ofrece a los demás, con nombre y versión: `documentos.v1`, `medios.v2` |
| **carpeta de inicio** | la carpeta propia del usuario en la laptop; se escribe `~` |
| **columna** | cada dato de una tabla (el asunto, el remitente). Una columna nueva se agrega con una **migración** |
| **commit** | en git, una foto guardada de los cambios, con autor, fecha y mensaje. En la base de datos, el momento en que una operación queda guardada de verdad |
| **compilar** | transformar el código en lo que se ejecuta. En la web, `vite build` arma `frontend/dist`; en LaTeX, `lualatex` arma el PDF |
| **conflicto** | cuando dos ramas cambiaron la misma línea y git no sabe cuál dejar; se resuelve a mano (`01-terminal-y-git.md` §10) |
| **contenedor** | una caja aislada donde corre un programa con todo lo que necesita. PostgreSQL corre en el contenedor `qillqa-db-1` |
| **contrato** | lo que un módulo promete a otro: sus capacidades, sus eventos, la forma de sus datos. El `.v1` es su versión |
| **Docker** | el programa que corre los contenedores (`docker ps`, `docker exec`) |
| **edición simultánea** | que dos personas escriban a la vez el mismo documento. La sostiene un servidor aparte, en el puerto 8001 (Hocuspocus con Yjs) |
| **editable (instalación)** | un módulo instalado con `pip install -e`: Python lo lee de su carpeta tal como esté, sin copiarlo. Por eso un cambio en la carpeta llega a producción |
| **`.env`** | el archivo con las claves y rutas de la instalación (contraseña de la base, token del bot). Vive en la carpeta de operaciones del despacho, nunca en un repositorio |
| **esquema (de la base)** | la forma de las tablas: qué columnas tienen y de qué tipo |
| **esquema de pegado** | el archivo YAML que dice qué claves acepta Qillqa al pegar la respuesta de un prompt (`backend/app/esquemas/pegado/`) |
| **etiqueta (git)** | un nombre fijo puesto a un commit, para volver a él: `antes-<cambio>-<fecha>` |
| **evento** | el aviso de algo que ya pasó: `entrada.registrada`, `documento.numerado` |
| **FastAPI** | la librería de Python con la que está hecha la API |
| **fusionar** (*merge*) | unir los cambios de una rama en otra, normalmente en `main` |
| **git** | el programa que guarda la historia de cada repositorio |
| **instancia de prueba** | una segunda Qillqa en la laptop, con bases y carpetas propias, para probar sin tocar producción (puerto 8010) |
| **JSON** | un formato de texto para datos, con llaves y comillas: `{"api": "ok"}`. Es lo que responde la API |
| **LuaLaTeX** | el programa que compone los PDF oficiales a partir del `.tex`. El formato lo pone el marco documental |
| **`main`** | la rama principal de cada repositorio: lo que corre en producción |
| **manifiesto** | el archivo donde un módulo declara quién es, qué ofrece, qué necesita y qué eventos escucha (`<módulo>/manifiesto.py`) |
| **marco documental** | las clases y plantillas LaTeX de los documentos oficiales (`../qillqasqa/marco_documental/`) |
| **`max_connections`** | el tope de conexiones simultáneas que acepta PostgreSQL; aquí, 100 |
| **migración** | el cambio de la forma de una tabla. En la plataforma se hace al arrancar, con `ALTER TABLE … ADD COLUMN IF NOT EXISTS` |
| **módulo** | un proyecto de la plataforma con su propio repositorio, que el anfitrión monta: Punku, Minka, Rimay… |
| **Node** y **npm** | Node corre JavaScript fuera del navegador; npm instala las librerías de la web y corre sus tareas (`npm run …`) |
| **pg_dump** | la orden que vuelca una base entera a un archivo `.sql`: el respaldo |
| **pool de conexiones** | el grupo de conexiones a la base que la API mantiene abiertas para no abrir una por pedido; si se agota, la API se traba (`QueuePool limit … reached`) |
| **PostgreSQL** | el gestor de base de datos de la plataforma |
| **prompt** (de la terminal) | la línea donde se escribe una orden, que termina en `%` o `$` |
| **prompt** (de IA) | las instrucciones que el equipo copia desde Qillqa y pega en una IA; viven en el repositorio `prompts` |
| **proxy** | un intermediario que reenvía pedidos: `vite preview` reenvía a la API todo lo que empieza con `/api` |
| **psql** | la consola de PostgreSQL, para consultar una base |
| **puerto** | el número con que un programa escucha en la laptop: 8000 la API, 5173 la web, 5432 la base |
| **rama** (*branch*) | una línea de commits que avanza aparte de `main`; aquí, `wip/<fecha>-<tema>` |
| **referencia** | el nombre de una cosa de otro módulo, sin copiarla: `recibidos:entrada:45` |
| **regla** | lo que el sistema hace solo cuando ocurre un evento: avisar, crear una tarea, publicar en un tema (Administración → Reglas) |
| **repositorio** | una carpeta con su historia en git; cada proyecto de la plataforma es uno |
| **respaldo** | una copia de las bases para volver atrás (`respaldar.sh`) |
| **revert** | deshacer un commit con otro commit que lo invierte, sin borrar la historia |
| **ruta** | la dirección de un archivo o carpeta (`~/Documents/qillqa/logs/api.log`); en la API, la dirección de un pedido |
| **service worker** | la parte de la web que se guarda en el navegador para abrir sin red; también la que puede mostrar una versión vieja |
| **simular** | correr una acción mostrando lo que haría, sin hacerlo: `--simular`, `--dry-run`, o sin `--aplicar` |
| **systemd** y **timer** | el sistema que arranca servicios solos en la laptop: `qillqa.service` al encender, `respaldo-qillqa.timer` a las 03:00, `vigilante-qillqa.timer` cada minuto |
| **tabla** | un conjunto de filas con las mismas columnas: `entradas`, `documentos`, `tareas` |
| **Tailscale Funnel** | lo que publica la web de la laptop en un enlace fijo de internet, sin abrir puertos (`docs/acceso-permanente.md`) |
| **tema** (del chat) | una conversación con nombre dentro del chat (Mesa de Partes, Agenda); el puente de Telegram lo copia como tema del grupo |
| **Tiqsi** | el contrato con que los módulos se conectan al anfitrión: manifiesto, capacidades, eventos, referencias |
| **token** | una credencial temporal que prueba que alguien inició sesión, o la clave del bot de Telegram. No se pega en chats ni en repositorios |
| **transacción** | un grupo de cambios en la base que se guardan todos juntos o ninguno |
| **TypeScript** y **tsc** | el lenguaje de la web (JavaScript con **tipos**, que dicen qué forma tiene cada dato) y su revisor, que detecta errores antes de publicar |
| **uvicorn** | el programa que pone a correr la API en su puerto |
| **venv** (entorno virtual) | una carpeta con su propio Python y sus librerías: `backend/.venv` |
| **`version_base`** | la versión de un documento que la web abrió; la API la compara al guardar para no pisar lo que otro guardó después |
| **vigilante** | el guion que cada minuto mira si Qillqa responde y la reinicia tras dos minutos sin servicio (`scripts/vigilante.sh`) |
| **Vite** | la herramienta que sirve la web en desarrollo (`npm run dev`) y la compila (`vite build`) |
| **worktree** | una segunda carpeta de trabajo del mismo repositorio, en otra rama, para no tocar la carpeta principal |
| **YAML** | un formato de texto para datos, con sangrías y `clave: valor`: `tipologia.yml`, los esquemas de pegado |
