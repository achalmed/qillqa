---
tipo: doc
titulo: "Respaldar y restaurar las bases de Qillqa"
estado: activo
creado: 2026-11-14
genero: guia
---
# Respaldar y restaurar las bases de Qillqa

Las órdenes se corren desde `~/Documents/qillqa`. Los PDF y los `.tex` no están en las bases: viven en el archivo
documental (`MDD_DOCUMENTOS`), que se respalda aparte con el respaldo general de `~/Documents`.

## Qué respalda el sistema solo

`respaldo-qillqa.timer` corre cada día a las 03:00. Desde el 2026-12-25 lo lleva **Waqaychay** (`../waqaychay`), que llama a
`respaldar.sh`, comprueba las sumas, sella y borra las carpetas `AAAA-MM-DD_HHMM` de más de 6 días, nunca las tres últimas.
Una carpeta con otro nombre (`antes-…`) no la toca. La hora y los días se cambian en la ventana de Waqaychay, con
«Ajustar», o en la terminal (sin `--aplicar`, solo dice qué cambiaría):

```bash
../waqaychay/bin/respaldar.sh ajustar qillqa --hora 03:00 --guardar 6
```

Para ver cuándo corrió y cuándo toca:

```bash
systemctl --user list-timers | grep respaldo-qillqa
```

Cada respaldo es una carpeta `AAAA-MM-DD_HHMM` en `$QILLQA_RESPALDOS` (`$RESPALDOS_DIR/cliente/qillqa`, en el SSD
externo), con un archivo `.sql` por base y `SHA256SUMS`, las huellas que prueban que no se dañaron. **Nunca en la laptop**
(2026-11-21): sin el SSD montado, `respaldar.sh` se detiene con 1 y avisa; móntelo y vuelva a correrlo.

**Qué bases entran:** la documental, la Mediateca y la de cada módulo de `MODULOS_CON_BASE`, en `respaldar.sh`. Yachay
(`qillqa_yachay`, la mayor) y Raphi (`qillqa_raphi`) entran desde el 2026-12-25; los respaldos anteriores no las tienen. Si
aparece otra base `qillqa_…` que nadie copia, el guion lo dice con `[aviso] la base … existe y no se respalda`: agréguela a esa lista.

## Respaldar a mano, antes de un cambio

1. Simular: `./respaldar.sh --simular`. Responde dónde escribiría, qué bases volcaría, `la base responde`, `la carpeta
   existe y se puede escribir` y `Nada se escribió.` Si dice `[error] la base no responde`, `./iniciar.sh` primero.
2. Respaldar: `./respaldar.sh`. Termina con `Sumas de comprobación: …/SHA256SUMS` y la ruta de la carpeta nueva.
3. Comprobar las huellas, desde la carpeta que nombró:

   ```bash
   ( cd "<carpeta del respaldo>" && sha256sum -c SHA256SUMS )
   ```

   Cada archivo debe decir `OK`. Un `FAILED` es un volcado dañado: repita el paso 2.

Para una sola base, con un nombre que diga para qué es (aquí, Yachay antes de una corrección):

```bash
docker exec qillqa-db-1 pg_dump -U qillqa qillqa_yachay | gzip > "$RESPALDOS_DIR/qillqa/qillqa_yachay-antes-<cambio>-$(date +%Y%m%d-%H%M).sql.gz"
```

`$RESPALDOS_DIR` no viene definida en una terminal nueva: antes, `source ~/Documents/core/env.sh` (funciona en zsh y
en bash). Compruebe que la carpeta exista: `ls -d "$RESPALDOS_DIR/qillqa"`.

## Restaurar: ensayar siempre en una base nueva

Nunca se restaura de entrada encima de la base viva. Primero se carga el volcado en una base **nueva** y se compara;
solo si está bien se decide qué hacer. Ejemplo real del 2026-11-14 con la base de Tareas y Agenda:

```bash
R="<carpeta del respaldo>"
docker exec qillqa-db-1 psql -U qillqa -d qillqa -c "CREATE DATABASE qillqa_prueba_restauracion"
docker exec -i qillqa-db-1 psql -U qillqa -d qillqa_prueba_restauracion -q -v ON_ERROR_STOP=1 < "$R/base_de_datos_minka.sql"
echo "salida=$?"
```

`-i` deja pasar el archivo al contenedor; `ON_ERROR_STOP=1` detiene la carga en el primer error en vez de dejar una
base a medias. Qué esperar: `CREATE DATABASE`, unas líneas sueltas con números (las secuencias que el volcado repone) y
`salida=0`. Compare con la base viva:

```bash
for b in qillqa_minka qillqa_prueba_restauracion; do
  echo "$b: $(docker exec qillqa-db-1 psql -U qillqa -d $b -Atc 'SELECT count(*) FROM tareas') tareas"
done
```

Aquel día las dos dijeron `366 tareas`. Para mirar un dato perdido, entre a la base restaurada con psql
(`02-python-node-docker.md` §5) y cópielo **por la web o la API**, nunca con SQL sobre la viva
(`corregir-un-dato-en-produccion.md`). Al terminar, borre la base de ensayo:

```bash
docker exec qillqa-db-1 psql -U qillqa -d qillqa -c "DROP DATABASE qillqa_prueba_restauracion"
```

## Restaurar encima de la base viva (último recurso)

Solo si la base viva se perdió o se dañó entera, con el visto bueno de Edison, fuera de horario y después de haber
ensayado el volcado como arriba. Estos pasos no se ensayaron sobre una base viva; la carga del paso 3 es la misma que
se ensayó arriba en una base nueva.

1. Respaldar lo que haya, aunque esté dañado: `./respaldar.sh`.
2. Pausar el vigilante (`touch .vigilante-pausa`) y apagar la API: `./detener.sh` (la base sigue encendida).
3. Recrear la base y cargar el volcado (ejemplo, Tareas y Agenda):

   ```bash
   docker exec qillqa-db-1 psql -U qillqa -d qillqa -c "DROP DATABASE qillqa_minka" -c "CREATE DATABASE qillqa_minka"
   docker exec -i qillqa-db-1 psql -U qillqa -d qillqa_minka -q -v ON_ERROR_STOP=1 < "$R/base_de_datos_minka.sql"
   ```

   La base principal, `qillqa`, no se puede borrar estando conectado a ella: use `-d postgres` en la primera orden.
4. `./iniciar.sh`, comprobar `/api/health` y abrir el módulo en la web. Quitar la pausa: `gio trash .vigilante-pausa`.
5. Anotar en `docs/decisiones.md` qué pasó, qué respaldo se usó y qué se perdió entre el respaldo y la caída.

Lo escrito entre el último respaldo y la restauración se pierde: por eso el paso 1 de toda corrección es respaldar.
