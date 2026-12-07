---
tipo: doc
titulo: "Herramientas desde cero (2 de 2): Python, Node, Docker, psql y el editor"
estado: activo
creado: 2026-11-14
genero: tutorial
---
# Herramientas desde cero (2 de 2): Python, Node, Docker, psql y el editor

Al terminar habrá corrido las pruebas del servidor, revisado los tipos de la web, consultado la base de prueba y
abierto el código en un editor, sin tocar producción. Supone el tutorial anterior (`01-terminal-y-git.md`).
Tiempo: unos 45 minutos.

Qillqa tiene tres piezas que se mueven solas y una que guarda:

| pieza | lenguaje o programa | dónde vive | puerto |
|---|---|---|---|
| la API (el servidor) | Python, con FastAPI | `backend/` y los módulos hermanos | 8000 (prueba: 8010) |
| la web (lo que ve el equipo) | TypeScript y React, compilados con Node | `frontend/` y la carpeta `web/` de cada módulo | 5173 (prueba: 5198) |
| la edición simultánea | Node (Hocuspocus) | `../qillqasqa/web/colab/` | 8001 (prueba: 8011) |
| la base de datos | PostgreSQL dentro de Docker | el contenedor `qillqa-db-1` | 5432 |

## 1. Python y su entorno virtual

Un **entorno virtual** (venv) es una carpeta con su propio Python y sus propias librerías, para que Qillqa no dependa
de lo instalado en el sistema. El de Qillqa es `backend/.venv`. No se «activa»: se llama a su Python por la ruta.

```bash
cd ~/Documents/qillqa
backend/.venv/bin/python --version
```

Qué esperar: `Python 3.13.9` (la versión instalada al 2026-11-14). Si responde `No such file or directory`, el venv no
existe: `./iniciar.sh` lo regenera, o a mano `python3 -m venv backend/.venv && backend/.venv/bin/pip install -r
backend/requirements.txt -r backend/requirements-dev.txt` y luego los módulos, como dice `docs/desarrollo.md`
§Entorno de desarrollo.

## 2. Correr una prueba

Las pruebas son programas que comprueban que el código hace lo que debe. Empiece por una sola:

```bash
( cd backend && .venv/bin/python -m pytest -q tests/test_pegado.py )
```

Los paréntesis hacen que el `cd` valga solo dentro de ellos: al terminar, sigue en `~/Documents/qillqa`. Qué esperar:
una fila de puntos (cada punto, una prueba que pasó) y al final `N passed in X s`. Una `F` es una prueba que falló;
una `s`, una que se saltó a propósito.

Ahora todas las del anfitrión (tardan un minuto y medio):

```bash
( cd backend && .venv/bin/python -m pytest -q tests )
```

El 2026-11-14 respondió `798 passed, 27 skipped` y nada fallado desde la carpeta principal. Cómo leer un fallo y qué
prueba cada suite: `pruebas.md`.

## 3. Node y npm

Node corre JavaScript fuera del navegador; **npm** instala las librerías de la web (en `frontend/node_modules`) y
corre sus tareas, declaradas en `frontend/package.json` bajo `"scripts"`:

```bash
node --version       # v22.23.3 al 2026-11-14 (lo instala nvm, en ~/.nvm)
grep -A5 '"scripts"' frontend/package.json
```

Verá `"dev": "vite"`, `"build": "tsc && vite build"` y `"preview": "vite preview"`. **`npm run build` en esta carpeta
publica la web de producción al instante**: no lo corra para probar. Para revisar que la web compila sin publicarla:

```bash
( cd frontend && ./node_modules/.bin/tsc --noEmit -p . ; echo "salida=$?" )
```

`tsc` revisa los **tipos**: que cada función reciba lo que espera. Tarda casi dos minutos la primera vez (1 min 50 s
el 2026-11-14) y menos las siguientes, porque recuerda lo ya revisado. Sin errores no imprime nada y muestra `salida=0`.
Con un error muestra `src/archivo.tsx(12,5): error TS2322: …` (archivo, línea, columna y el problema) y `salida=2`.
No se fíe del silencio solo: mire siempre el número de salida (un `node_modules` roto también calla).

## 4. Docker y la base de datos

**Docker** corre programas dentro de **contenedores**, cajas aisladas. Qillqa usa uno, el de PostgreSQL:

```bash
docker ps --format '{{.Names}}\t{{.Status}}'
```

Qué esperar: `qillqa-db-1	Up 26 hours (healthy)`. Si no aparece, la base está apagada: `./iniciar.sh` la levanta.
Si responde `permission denied`, su usuario no está en el grupo `docker` (manual de uso, §2 Requisitos).

Dentro del mismo PostgreSQL hay una base por módulo: `qillqa` (el anfitrión), `qillqa_punku`, `qillqa_minka`… y sus
gemelas de prueba, `qillqa_prueba`, `qillqa_prueba_punku`… El mapa completo está en `mapa-del-sistema.md`.

## 5. Mirar la base con psql

**psql** es la consola de PostgreSQL. Se entra a la base de **prueba**, nunca a la de producción para escribir:

```bash
docker exec -it qillqa-db-1 psql -U qillqa -d qillqa_prueba
```

El prompt cambia a `qillqa_prueba=#`. Pruebe, una por una:

```sql
\dt
SELECT id, usuario, rol FROM usuarios ORDER BY id LIMIT 5;
\d usuarios
\q
```

`\dt` lista las tablas; `\d usuarios` describe una (sus columnas y tipos); `\q` sale. Toda orden SQL termina en `;`.
Si olvida el `;`, el prompt pasa a `qillqa_prueba-#` y espera: escríbalo y pulse `Intro`.

Para una sola consulta sin entrar, `-Atc` imprime el resultado limpio:

```bash
docker exec qillqa-db-1 psql -U qillqa -d qillqa_prueba -Atc "SELECT count(*) FROM usuarios"
```

Regla del sistema: los datos de producción no se cambian con SQL. Se cambian por la web o por la API, con simulación
y respaldo antes (guía `corregir-un-dato-en-produccion.md`). psql sirve para **mirar**.

## 6. ¿Está viva la API?

```bash
curl -s -m 3 http://127.0.0.1:8010/api/health ; echo
```

`curl` pide una página desde la terminal. La API de prueba responde `{"api":"ok","base_de_datos":"ok"}`. Si no hay
nada escuchando en ese puerto, no imprime nada (`curl` sale con 7: «no se pudo conectar»). La de producción es la misma
orden con el puerto 8000: preguntar es inocuo.

## 7. El editor de código

En esta laptop hay dos editores instalados:

- **Positron** (`positron` en la terminal), una variante de VS Code: mismas teclas, mismo panel de archivos, mismo
  buscador. `positron ~/Documents/qillqa` abre la carpeta entera. VS Code como tal no está instalado (2026-11-14); si
  lo instala, todo lo de esta sección vale igual con `code` en lugar de `positron`.
- **Kate** (`kate archivo`), más liviano, configurado desde `~/.dotfiles`.

Tres atajos de Positron o VS Code que bastan para empezar:

| atajo | qué hace |
|---|---|
| `Ctrl+P` | abrir un archivo por su nombre (`navegacion.ts`) |
| `Ctrl+Shift+F` | buscar un texto en toda la carpeta |
| `Ctrl+Shift+G` | el panel de git: qué archivos cambiaron, su diferencia y el commit |

Antes de guardar un cambio, mire en el panel de git que solo aparezcan los archivos que quiso tocar: en `~/Documents`
trabajan varias sesiones a la vez y un `git add` de más se lleva cambios ajenos.

## 8. Una vuelta completa, sin riesgo

Abra `backend/tests/test_pegado.py` en el editor, busque la primera función que empieza con `def test_`, cambie un
valor esperado (por ejemplo un texto entre comillas) y guarde. Corra la prueba del paso 2: verá una `F` y el detalle
`AssertionError` con lo esperado y lo obtenido. Deshaga con `git restore backend/tests/test_pegado.py` y vuelva a
correrla: todo en verde. Esa es la rutina de cada arreglo: cambiar, probar, mirar el `diff`, guardar con commit.

## Lo que aprendió

Llamar al Python del venv, correr pruebas, revisar tipos sin publicar, ver el contenedor, consultar la base de prueba
con psql, preguntar a la API si está viva y moverse por el código. El siguiente paso es `operar.md`.
