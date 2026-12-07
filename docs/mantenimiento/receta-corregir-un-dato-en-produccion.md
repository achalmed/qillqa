---
tipo: doc
titulo: "Receta: corregir un dato en producción con simulación y respaldo"
estado: activo
creado: 2026-11-14
genero: guia
---
# Receta: corregir un dato en producción con simulación y respaldo

Un dato mal cargado (un remitente equivocado, un recibido en el caso que no era, un destinatario con la ficha
errada) se corrige **por el mismo camino que lo escribió**: la web o la API, nunca con SQL directo sobre la base. El
SQL se salta las reglas del sistema (la numeración, los eventos, la bitácora, la versión del documento) y deja datos
que el sistema no sabe explicar. psql sirve para **mirar**.

El orden es siempre el mismo: **mirar, respaldar, simular, aplicar, verificar, anotar**.

## 1. Mirar

Encontrar el dato y entender por qué está mal. En la web, abrir la ficha. Para ver muchos a la vez, una consulta de
solo lectura en la base del módulo (cuál es cada base: `mapa-del-sistema.md`):

```bash
docker exec qillqa-db-1 psql -U qillqa -d qillqa_punku -c "SELECT id, asunto, remitente FROM entradas WHERE remitente ILIKE '%municipalidad%' ORDER BY id DESC LIMIT 20"
```

`ILIKE` busca sin distinguir mayúsculas; `%` es «cualquier cosa». Anote los `id` que va a corregir.

## 2. Respaldar la base del módulo

```bash
source ~/Documents/core/env.sh
docker exec qillqa-db-1 pg_dump -U qillqa qillqa_punku | gzip > "$RESPALDOS_DIR/qillqa/qillqa_punku-antes-<cambio>-$(date +%Y%m%d-%H%M).sql.gz"
ls -la "$RESPALDOS_DIR/qillqa/" | tail -3      # que el archivo exista y no pese 0
```

Cómo se vuelve atrás desde ese archivo: `respaldar-y-restaurar.md` §Restaurar.

## 3. Uno o pocos datos: por la web

Abrir la ficha, corregir, guardar. La web manda la versión que abrió (`version_base`): si alguien guardó antes, avisa
en vez de pisar. Es el camino preferido; no necesita nada más.

## 4. Muchos datos: una acción del sistema que simula

Lo que se repite se implementa en el sistema, con una simulación por omisión: así se ve el cambio entero antes de
hacerlo. Ejemplos reales que ya existen:

| corrección | acción | simula | aplica |
|---|---|---|---|
| recibidos que van a otro tipo de caso | `POST /api/entradas/casos/reclasificar` | por omisión | `?aplicar=1` |
| instituciones sueltas del Directorio | `POST /api/directorio/instituciones/ordenar` («⋮ › Ordenar instituciones») | por omisión | desde la ventana, desmarcando lo que no |

La regla de oro, sacada de los ensayos del Directorio: **después de aplicar, la misma simulación debe dar 0
cambios**. Si da algo, la corrección no es estable (repite o encadena) y se para ahí.

Si la corrección que necesita no existe, no se escribe un guion suelto: se agrega la acción al módulo, con su
simulación y su prueba, y se publica como cualquier cambio. Una carga única con datos reales va a la carpeta de
operaciones de Qillqa en el despacho, con fecha de retiro (`CLAUDE.md` del repositorio).

## 5. Por la API, a mano

Para algo puntual que la web no ofrece. Primero una sesión, sin que la clave quede en el historial ni a la vista:

```bash
read -rs CLAVE                     # escriba su clave y pulse Intro: no se ve
T=$(jq -n --arg u "<su usuario>" --arg c "$CLAVE" '{usuario: $u, clave: $c}' \
  | curl -s -H 'Content-Type: application/json' -d @- http://127.0.0.1:8000/api/auth/login | jq -r .token)
unset CLAVE
echo "${#T}"                       # un número cercano a 240: hay sesión; 4 («null»): clave errada
```

Ensáyelo antes contra la prueba (puerto 8010, usuario `prueba`). Para corregir un documento de Gestión documental
(`origen='qillqa'`), **leer, cambiar y reenviar `campos` completo con `version_base`**: el `PUT` borra lo que no
viaja, y sin `version_base` pisaría lo que otro guardó.

```bash
curl -s -H "Authorization: Bearer $T" http://127.0.0.1:8010/api/documentos/150 > /tmp/doc-150.json
jq '{version, campos: (.campos|keys)}' /tmp/doc-150.json      # la versión y qué campos tiene
```

Edite `/tmp/doc-150.json` y envíe:

```bash
jq '{campos: .campos, version_base: .version}' /tmp/doc-150.json \
  | curl -s -X PUT -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d @- \
    -w '\nHTTP %{http_code}\n' http://127.0.0.1:8010/api/documentos/150
```

`HTTP 200`: guardado. `HTTP 409` con `"codigo":"documento_modificado"`: alguien lo guardó después de que usted lo leyó;
nada se guardó (así respondió el ensayo del 2026-11-14 con una versión vieja). Vuelva a leerlo y repita. Los campos de
destinatario y copias van **como texto**, nunca como lista: una lista tumbó la bandeja de todos el 2026-10-26. Pruebe
siempre con uno antes que con muchos.

## 6. Verificar y anotar

Volver a mirar con la consulta del paso 1, o la ficha en la web, y comparar con lo anotado. Si fue una acción de
muchos datos, la simulación debe dar 0. Anotar en `estado.md` del repositorio §Hecho qué se corrigió, cuántos, y la ruta
del respaldo del paso 2 (ejemplo real: «Documentos vinculados a su ficha del Directorio», 2026-11-14).
