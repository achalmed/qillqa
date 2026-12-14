---
tipo: doc
titulo: "Migrar la carpeta del USB al nombre de Qillqa"
estado: en_espera
esperando: "la decisión de Edison sobre si se renombra (decisiones.md §Pendientes, 2026-12-08)"
creado: 2026-12-08
genero: explicacion
---
# Migrar la carpeta del USB al nombre de Qillqa

El sincronizador por USB (`sync_usb/`) busca una carpeta llamada `SGDP`, el nombre de la plataforma antes del corte
del 2026-10-22. Este documento dice qué pasaría si se renombrara sin más, qué hay que cambiar antes para que no
pase, y en qué orden se hace. **No está aplicado**: espera la decisión de Edison (`decisiones.md` §Pendientes,
2026-12-08).

Lo primero no es el renombre, es el paso 0: averiguar si hay algo que migrar. Puede que no lo haya.

## 1. Qué está atado al nombre viejo

Tres cosas, y solo tres. El resto de las menciones que se ven en `main.py` son comentarios o repeticiones de estas.

| qué | dónde | qué pasa si cambia solo |
|---|---|---|
| El nombre de la carpeta, `SGDP` | `main.py` `NOMBRE_CARPETA`, usado al buscar la carpeta de la laptop y la del USB | la herramienta deja de encontrar las carpetas que ya existen |
| La papelera, `.sgdp-papelera` | `main.py` `PAPELERA`, donde se guarda lo que se sobrescribe | la papelera vieja queda donde está y deja de llenarse; no se pierde nada |
| La clave que autoriza | el archivo `$HOME/.config/scripts_for_linux/sgdp_usb_clave` y las variables `SGDP_USB_CLAVE_ESPERADA` y `SGDP_USB_CLAVE` | la herramienta se niega a correr y pide que se escriba la clave |

Lo que **no** está atado, aunque lo parezca: los archivos `.sgdp-sync.json` y `.sgdp-usb-sync.json` que aparecen en
`IGNORAR_EXACTOS` no los escribe ni los lee esta herramienta. Son del sincronizador del navegador (el botón
«Sincronizar» de la plataforma). Aquí solo se nombran para no copiarlos al USB, y de hecho ya se ignorarían sin
nombrarlos, porque todo lo que empieza por `.` se ignora. Este renombre no los toca.

## 2. Por qué no se renombra y ya

La herramienta busca la carpeta del USB así: si la ruta que se le da no se llama `SGDP` **y** no tiene dentro una
subcarpeta `Oficios`, usa `<ruta>/SGDP`. Lo normal es dársela como la raíz de la unidad (`--usb
/media/<usuario>/<USB>`), de modo que acaba en `/media/<usuario>/<USB>/SGDP`.

Si se cambia el nombre en el código y nada más, en esa misma unidad la herramienta pasaría a usar
`/media/<usuario>/<USB>/Qillqa`: una carpeta **nueva y vacía**, al lado de la que tiene los documentos. En la
laptop pasa lo mismo: busca `~/Documentos/Qillqa`, `~/Documents/Qillqa` y `~/Qillqa`, no encuentra ninguna y se
detiene diciendo que indique la carpeta con `--local`.

Nada se borra: la herramienta nunca borra, y una supresión no se propaga. Pero el resultado sería una secretaria
viendo su carpeta vacía y el USB con dos carpetas, y el reparto de los documentos entre ambas dependería de quién
hubiera actualizado su laptop y quién no. Eso es lo que hay que evitar, y se evita con el paso 2.

## 3. El plan

### Paso 0 · Averiguar si hay algo que migrar (antes de tocar código)

Puede que esta migración no haga falta. Desde el 2026-10-04 la clave ya no viaja en el código, y el pendiente de
`estado.md` de ese día dice que **falta escribir una clave nueva en cada máquina que sincroniza**. Sin esa clave la
herramienta se niega a correr, así que es posible que no se haya usado desde entonces y que no haya ninguna carpeta
formada después de esa fecha.

En la laptop de Edison, el 2026-12-08, no hay nada: ni `~/Documentos/SGDP`, ni `~/Documents/SGDP`, ni `~/SGDP`, ni
el archivo de la clave, ni las variables. Pero esa es la máquina del servidor, no una de las que sincronizan.

En **cada laptop que sincroniza**, y con el USB conectado, basta mirar (no escribe nada):

```bash
ls -d ~/Documentos/SGDP ~/Documents/SGDP ~/SGDP 2>/dev/null; ls -l ~/.config/scripts_for_linux/ 2>/dev/null; ls /media/$USER/*/ 2>/dev/null
```

- **Si no aparece ninguna carpeta `SGDP` en ninguna laptop ni en el USB**: no hay nada formado. Entonces esto no es
  una migración, es un renombre normal: se hace el paso 2 sin la parte de compatibilidad y se acabó.
- **Si aparecen**: siga con el paso 1.

### Paso 1 · Respaldar el USB

Antes de nada, una copia de la carpeta del USB en el disco, fuera de los repositorios:

```bash
cp -a "/media/$USER/<USB>/SGDP" "$RESPALDOS_DIR/usb-antes-del-renombre-$(date +%Y%m%d)"
```

Compruebe que la copia tiene el mismo número de archivos que el original antes de seguir:

```bash
find "/media/$USER/<USB>/SGDP" -type f | wc -l; find "$RESPALDOS_DIR/usb-antes-del-renombre-$(date +%Y%m%d)" -type f | wc -l
```

### Paso 2 · Que la herramienta entienda los dos nombres (cambio de código)

Esto va primero que cualquier renombre en el disco, y por sí solo no rompe nada: mientras no se renombre ninguna
carpeta, todo sigue funcionando igual que hoy.

- `NOMBRE_CARPETA` pasa a ser una lista en orden, `("Qillqa", "SGDP")`. Al **buscar** una carpeta (en la laptop y en
  el USB) se prueban los dos nombres, el nuevo primero. Al **crear** una carpeta donde no había ninguna, se usa el
  nuevo.
- Cuando se encuentre una carpeta con el nombre viejo, la herramienta lo dice en una línea al empezar, para que se
  sepa cuáles quedan por migrar.
- La papelera pasa a `.qillqa-papelera` al escribir; la vieja se queda donde está, con lo que tenga dentro, y se
  sigue ignorando. (Las dos empiezan por `.`, así que ninguna se copia al USB.)
- La clave se busca en `qillqa_usb_clave` y, si no está, en `sgdp_usb_clave`; se aceptan `QILLQA_USB_CLAVE_ESPERADA`
  y `QILLQA_USB_CLAVE`, y también las dos viejas. El mensaje de «no hay clave configurada» nombra el archivo nuevo.
- Las pruebas: `suite.yml` promete `tests/run.sh -k sync_usb` y `tests/test_simulacion.py`, que se quedaron en
  `scripts-linux`. Hay que traerlas **antes** de este cambio, y añadir dos casos: una carpeta con el nombre viejo se
  encuentra, y una unidad vacía estrena el nombre nuevo.

Verificación del paso 2, sin tocar ningún USB de verdad: con dos carpetas de prueba, una llamada `SGDP` y otra
`Qillqa`, correr `main.py --dry-run` contra cada una y comprobar que las encuentra las dos y que no propone copiar
nada que no sea lo que se puso a mano.

### Paso 3 · Renombrar, máquina por máquina

Con el paso 2 publicado en todas las laptops (no antes), y con el USB conectado en una sola de ellas:

```bash
mv "/media/$USER/<USB>/SGDP" "/media/$USER/<USB>/Qillqa"
mv ~/Documentos/SGDP ~/Documentos/Qillqa
```

El orden entre máquinas no importa, y no hace falta que todas lo hagan el mismo día: con el paso 2, una laptop sin
renombrar encuentra igual la carpeta ya renombrada del USB, y al revés. Eso es justamente lo que compra el paso 2.

Lo que **sí** importa: que el paso 2 esté en todas las laptops antes de renombrar nada. Una laptop con la versión
vieja y una carpeta ya renombrada no se entienden.

### Paso 4 · Comprobar

En cada laptop, con el USB conectado, una simulación antes de cualquier sincronización de verdad:

```bash
cd ~/Documents/qillqa && python3 sync_usb/main.py --usb "/media/$USER/<USB>" --dry-run
```

Debe decir que está todo al día (`= ya al día`) y no proponer copiar nada. Si propone copiar muchos archivos «al
USB» o «a laptop», **pare**: es que está comparando contra una carpeta nueva y vacía. Revise qué carpeta eligió en
cada lado antes de quitar `--dry-run`.

### Paso 5 · Cerrar

- Quitar de `backend/tests/test_nombre_viejo.py` las dos entradas de `sync_usb` (la lista solo se achica), dejando
  las menciones que queden por la compatibilidad con su propia cuenta.
- Anotar en `decisiones.md` la fecha en que se hizo y en qué máquinas, y cerrar el pendiente del 2026-12-08.
- La papelera vieja `.sgdp-papelera` se puede borrar a mano cuando ya no haga falta lo que guarda. Nunca se vacía
  sola, así que sigue ocupando sitio en el USB hasta que alguien la mire.

## 4. Si algo sale mal

No hay pérdida posible de documentos por este cambio: la herramienta no borra nada y una supresión no se propaga.
El peor caso es que queden dos carpetas con los documentos repartidos. Se arregla moviendo el contenido de una a la
otra a mano (`mv`, que no sobrescribe si se usa `mv -n`) y corriendo una simulación antes de volver a sincronizar.
Si se prefiere volver atrás del todo: deshacer los `mv` del paso 3 y volver a la versión anterior del código.
