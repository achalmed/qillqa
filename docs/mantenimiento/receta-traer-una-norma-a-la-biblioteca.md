---
tipo: doc
titulo: "Receta: traer una norma nueva a la biblioteca (Calibre y Zotero) y sumarla a la colección"
estado: activo
creado: 2026-11-15
genero: guia
---
# Receta: traer una norma nueva a la biblioteca y sumarla a la colección

Una norma que el despacho necesita y que no está en la biblioteca (la Ley 28077, que modifica la Ley de Canon; su
reglamento, el D.S. 005-2002-EF) entra por los cuatro primeros pasos del Método Documental: **verificar** que no esté,
**localizarla y descargarla** de la fuente oficial, **catalogarla** en Calibre y **pasarla a Zotero**. Lo hace
Biblioteca Studio (`~/Documents/biblioteca-studio`), que es lo único que escribe en la biblioteca: con Calibre cerrado,
con un candado para que no escriban dos a la vez y con un respaldo verificado antes. Qillqa solo se lo pide.

Hay dos caminos: el de la web (lo normal) y el de la terminal (lo mismo, a mano, para cuando la web no está o para ver
cada paso). En los dos, **primero se simula**: se ve qué se hará y nada se escribe hasta confirmar.

## Antes de empezar

- **Cierre Calibre** en la laptop. Si está abierto, la web lo dice («Calibre está abierto: ciérrelo para catalogar») y
  no deja traer; la terminal sale con el código 75. Zotero puede estar abierto: hace falta abierto en el paso 4.
- Tenga el **tipo y el número** de la norma: «Ley 28077», «D.S. 005-2002-EF», «Decreto Legislativo 1440».

## 1. Por la web

1. Yachay › **Normas** › **Colección**, botón **Traer una norma nueva** (arriba, junto a «Sumar de la
   biblioteca»; también aparece cuando una búsqueda en «Sumar» no encuentra nada).
2. Escriba la norma y pulse **Revisar**. Sale la lista de los cuatro pasos y cómo quedará: título, emisor, fecha,
   serie y etiquetas. Si ya estaba en la biblioteca, lo dice y ofrece sumarla a la colección sin traer nada.
3. **Revise los datos**, sobre todo la **fecha**: es la que publica gob.pe y a veces no es la de la norma. Abra el PDF
   con el enlace «abrirlo» y corríjala si hace falta (AAAA-MM-DD). La serie se propone sola cuando la norma modifica o
   reglamenta otra que ya está (la 28077 y el reglamento toman la serie de la Ley 27506, «Marco legal 06 - Presupuesto»).
4. Escriba en **Por qué está en la colección** una línea (se ve en la ficha) y pulse **Traer y sumar**. Tarda menos de
   un minuto: descarga el PDF, lo cataloga en Calibre y lo suma a la colección con sus páginas.
5. Al final dice «Quedó en la biblioteca (libro N) y en la colección» y deja la **ruta de un archivo `.ris`**, con un
   botón **Copiar**. Ese archivo es el paso a Zotero (abajo, §3).

## 2. Por la terminal

```bash
cd ~/Documents/biblioteca-studio
```

Simular (no descarga ni escribe nada):

```bash
python3 main.py traer Ley 28077
```

Responde con los pasos y los datos, por ejemplo:

```
traer «Ley 28077» — por-traer
  00 Verificar si ya existe           no-existe      identificador norma:ley_28077: 0
  01 Localizar en la fuente oficial   localizada     Congreso-Leyes: https://www.leyes.congreso.gob.pe/Documentos/Leyes/28077.pdf
  02 Catalogar en Calibre             por-aplicar    «Ley N.° 28077. Ley que modifica …» · Congreso de la República · …
  03 Pasar a Zotero                   por-aplicar    un .ris de este libro (tipo statute, con su número y su fecha) …
  Serie    Marco legal 06 - Presupuesto [12]
  Simulación: nada se descargó ni se escribió. Con --aplicar se trae (Calibre cerrado).
```

Corregir lo que haga falta y traerla de verdad (con Calibre cerrado):

```bash
python3 main.py traer Ley 28077 --fecha AAAA-MM-DD --aplicar   # la fecha, solo si la propuesta estaba mal
```

Las opciones que corrigen lo propuesto son `--titulo`, `--emisor`, `--fecha`, `--serie` y `--tags`. Al terminar dice
el número de libro y la ruta del `.ris`. Para sumarla a la colección, en la web: Colección › Sumar de la biblioteca,
buscar el número y **Sumar**.

| sale | qué quiere decir | qué hacer |
|---|---|---|
| `existe` | ya estaba en la biblioteca | sumarla a la colección desde la web |
| `no-localizada` | ni el Congreso ni gob.pe la tienen | conseguir el PDF oficial y catalogarlo con `ingesta` (`biblioteca-studio/ingesta/README.md`) |
| `no-reconocida` | no entendió el tipo o el número | escribirlo como «Ley 28077» o «Decreto Supremo 005-2002-EF» |
| código 75 | Calibre abierto o la biblioteca ocupada | cerrar Calibre o esperar unos minutos y repetir |

## 3. Pasarla a Zotero (paso 03, a mano)

Zotero no se escribe por fuera mientras está abierto, así que este paso lo hace Zotero mismo:

1. Abra Zotero. **Archivo › Importar…**, elija el archivo `.ris` de la ruta que dio la web o la terminal
   (`biblioteca-studio/ingesta/salida_ris/traer_<libro>_<norma>.ris`) y marque **enlazar a los archivos en su ubicación
   original** (no copiarlos). Entra como «Ley» (`statute`) con su número, su fecha y el PDF enlazado.
2. Cierre Calibre y guarde la clave de Zotero en Calibre, primero simulando:

```bash
cd ~/Documents/biblioteca-studio
lectura/main.sh --enlazar
lectura/main.sh --enlazar --aplicar
```

Desde ahí la sincronización de cada noche (`sincronizar-zotero`) mantiene iguales Calibre y Zotero: Zotero manda en
los datos para citar y Calibre en los archivos.

## 4. Si algo salió mal

- **Volver atrás en Calibre**: cada escritura deja un respaldo de `metadata.db` en
  `$RESPALDOS_DIR/biblioteca/puerta/ingesta/` (sin el disco externo, en `~/.local/state/biblioteca/respaldos/ingesta/`).
  Con Calibre cerrado, copiar el respaldo encima de `~/Documents/biblioteca/metadata.db`
  (`biblioteca-studio/CLAUDE.md` §Deshacer). Avise antes: deshace todo lo escrito después.
- **El PDF original** queda en `biblioteca-studio/entrada/` hasta que se archive (`ingesta/main.sh archivar --aplicar`).
- **Comprobar que está**: `python3 main.py verificar "Ley 28077"` debe responder `existe` con su número de libro.

## Probarlo sin tocar la biblioteca

Las pruebas lo hacen sobre una copia de la biblioteca (nunca sobre la real):

```bash
cd ~/Documents/biblioteca-studio
python3 -m pytest -q tests/fuentes/test_traer.py                 # sin red: simular, traer en la copia, Calibre ocupado
TRAER_RED=1 python3 -m pytest -q -s tests/fuentes/test_traer_red.py   # las tres normas del canon, de verdad, en la copia
```

Más sobre el porqué: `../decisiones.md` §Traer una norma nueva desde Qillqa (2026-11-15).
