---
tipo: doc
titulo: "Receta: agregar un campo a un formulario, de la base a la pantalla"
estado: activo
creado: 2026-11-14
genero: guia
---
# Receta: agregar un campo a un formulario, de la base a la pantalla

Ejemplo real, ensayado el 2026-11-14 en una copia de Punku: un campo nuevo «N.° de expediente del remitente»
(`expediente_remitente`) en la ficha de un recibido de la Mesa de Partes. Cualquier otro campo de cualquier módulo
sigue los mismos siete lugares; para encontrarlos, busque un campo parecido que ya exista (aquí, `std_numero`, el
número de registro STD) y copie su forma en cada uno:

```bash
cd ~/Documents/punku && grep -rn "std_numero" punku/modelos.py punku/db.py punku/api_entradas.py \
  web/src/componentes/entradas/modelo.ts web/src/componentes/entradas/FormularioFicha.tsx | head -20
```

Condición: una rama propia en el módulo (`git switch -c wip/<fecha>-expediente-remitente`), la instancia de prueba a
mano (`instancia-de-prueba.md`) y un respaldo si después se va a publicar. Ojo: la API de producción carga el código de
`~/Documents/punku` tal como esté, así que una rama abierta en esa carpeta puede colarse en producción al próximo
reinicio o a medias. Trabaje fuera de horario, no deje la rama abierta al terminar (`git switch main`) y publique de
corrido (`mapa-del-sistema.md` §Lo que hay que recordar).

## 1. El modelo: qué columna tiene la tabla

`../punku/punku/modelos.py`, en la clase `Entrada`, junto a `std_numero`:

```python
    # El número de expediente que da la entidad remitente (2026-11-14).
    expediente_remitente: Mapped[str] = mapped_column(String(60), default="", server_default="")
```

Esto sirve para las instalaciones nuevas: la tabla nace con la columna.

## 2. La migración: la columna en la base que ya existe

`../punku/punku/db.py`, al final de la tupla `MIGRACIONES` (o al principio: corren todas en cada arranque):

```python
    "ALTER TABLE entradas ADD COLUMN IF NOT EXISTS expediente_remitente varchar(60) NOT NULL DEFAULT ''",
```

`IF NOT EXISTS` la hace repetible: la segunda vez PostgreSQL responde `column … already exists, skipping` y sigue.
`NOT NULL DEFAULT ''` llena con vacío las filas que ya existen. No se borra ni se renombra una columna por esta vía:
eso es una transformación de datos (`docs/desarrollo.md` §Migraciones de esquema).

## 3. La API: que el dato entre

`../punku/punku/api_entradas.py`, en `class Cambio(BaseModel)` (lo que acepta `PUT /api/entradas/{id}`):

```python
    expediente_remitente: str | None = Field(None, max_length=60)
```

**Trampa real:** un campo que la web manda y `Cambio` no declara se **descarta sin aviso**. Así se perdió durante
días el tipo documental que elegían las secretarias (2026-11-07, comentario en el mismo `Cambio`).

## 4. La API: que el dato salga

En la misma `api_entradas.py`, la función `_resumen` arma lo que la API devuelve. Junto a `"std_numero": e.std_numero,`:

```python
        "expediente_remitente": e.expediente_remitente,
```

Sin esto, el dato se guarda pero la pantalla nunca lo ve.

## 5. La web: el tipo

`../punku/web/src/componentes/entradas/modelo.ts`, en `export interface DatosFicha {`, y en la función `datosDe` (lo que el
formulario carga al abrir):

```typescript
  expediente_remitente: string                       // en DatosFicha
  expediente_remitente: e.expediente_remitente ?? '', // en datosDe
```

## 6. La web: el campo en pantalla

`../punku/web/src/componentes/entradas/FormularioFicha.tsx`, junto al de STD:

```tsx
        {campo('expediente_remitente', 'N.° de expediente del remitente')}
```

El texto entre comillas es la etiqueta que verá el equipo (reglas de redacción en `docs/redaccion-administrativa.md`).

## 7. La prueba

En `../punku/tests/test_punku.py`, una prueba que falle si alguien quita el campo de `Cambio`:

```python
def test_el_expediente_del_remitente_viaja_en_el_cambio():
    from punku.api_entradas import Cambio
    datos = Cambio(expediente_remitente="EXP-2026-15").model_dump(exclude_unset=True)
    assert datos == {"expediente_remitente": "EXP-2026-15"}
```

## Verificar

```bash
cd ~/Documents/punku
.venv/bin/python -m pytest -q tests/test_punku.py          # «12 passed» en el ensayo
( cd ~/Documents/qillqa/frontend && ./node_modules/.bin/tsc --noEmit -p . ; echo "salida=$?" )
```

La web de un módulo no tiene `node_modules` propio: la revisa y la compila Qillqa, que la lee de `~/Documents/punku/web`.
Si olvida el paso 5, `tsc` responde, por ejemplo:

```text
FormularioFicha.tsx(75,16): error TS2345: Argument of type '"expediente_remitente"' is not assignable to parameter of type 'keyof DatosFicha'.
modelo.ts(560,3): error TS2353: Object literal may only specify known properties, and 'expediente_remitente' does not exist in type 'DatosFicha'.
```

Se lee así: en `FormularioFicha.tsx`, línea 75, se usa un nombre que `DatosFicha` no tiene. Agregarlo al tipo lo
arregla.

Después, en la instancia de prueba: relanzarla (`scripts/instancia_prueba.sh`, que corre la migración al arrancar),
mirar la columna nueva y probar en la web de prueba que el dato se guarda y vuelve al recargar:

```bash
docker exec qillqa-db-1 psql -U qillqa -d qillqa_prueba_punku -c "\d entradas" | grep expediente
```

Debe mostrar `expediente_remitente | character varying(60) | … | not null | ''::character varying`.

## Cerrar

Una línea en `CHANGELOG.md` del módulo, en `[Unreleased]`; commit solo de sus archivos (`git add` con cada ruta, nunca
`git add -A`); publicar con `operar.md` §Publicar un cambio. La API de producción crea la columna al reiniciar.
