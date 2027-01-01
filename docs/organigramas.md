---
tipo: doc
titulo: "Organigramas oficiales en el Directorio (Jerarquía)"
estado: activo
---

# Organigramas oficiales en el Directorio (Jerarquía)

> Los PDF oficiales están en Calibre (serie «Organigramas oficiales») y las transcripciones (`<sigla>.json`), con su cargador `cargar_en_qillqa.py`, en `bookmarks/instituciones/_organigramas/`; aquí no se guardan copias.

La pestaña **Directorio → Jerarquía** es el mapa navegable del Estado: cada
institución puede tener su organigrama oficial cargado como datos (no como
imagen), con procedencia verificable. Este documento define el flujo para
cargar o actualizar el organigrama de una institución.

## Principios (pedido de Edison, 2026-08-24)

- **Solo fuentes oficiales**: gob.pe (página institucional → sección
  Organigrama), Portal de Transparencia Estándar, portal propio, ROF/MOP y las
  resoluciones que aprueban la estructura. Nunca blogs ni fuentes informales.
- **Sin simplificar**: se registran TODAS las dependencias que figuren en el
  organigrama oficial (Alta Dirección, OCI, Procuraduría, órganos de línea /
  apoyo / asesoramiento, oficinas, subsecretarías, programas, proyectos,
  organismos adscritos…). El máximo detalle oficialmente disponible.
- **Datos, no imágenes**: si el organigrama solo existe como PDF/imagen, se
  transcribe a estructura jerárquica; el PDF queda como respaldo vía
  `url_fuente`.
- **Procedencia siempre**: cada nodo guarda `fuente`, `url_fuente`,
  `fecha_consulta` y `norma` (la RM/DS que aprueba la estructura). Eso permite
  re-verificar y actualizar cuando el ROF cambie.

## Qué representa un organigrama y con qué criterios (2026-12-24)

El dibujo dice tres cosas distintas y no las mezcla: **qué clase de órgano es** (por su lugar), **qué lo une a otro** (por
el trazo) y **de dónde se sabe** (por la cita, en su ficha). Los criterios viven en
`backend/app/servicios/organigramas/criterios.py`; la revisión (`auditoria.py`) y el dibujo usan los mismos.

| criterio | regla | sustento |
|---|---|---|
| qué es | la representación gráfica de las unidades de organización y sus relaciones jerárquicas; lo que cuenta es el ROF, y el dibujo no cambia la naturaleza de un órgano | D.S. 054-2018-PCM, art. 7 y glosario; Lineamientos 02-2020-SGP, p. 24 y 25 |
| niveles | primero, alta dirección, resolutivos y consultivos; segundo, línea, asesoramiento y apoyo; tercero, unidades orgánicas | D.S. 054-2018-PCM, art. 9 |
| lugar | arriba, la alta dirección con el control, la defensa y los consultivos a su altura; al medio, el apoyo a la izquierda y el asesoramiento a la derecha; abajo, la línea y los desconcentrados; programas y proyectos, tras una línea punteada | Lineamientos, p. 41, 42 y 71 a 73 |
| órgano de control | línea punteada: depende de la Contraloría, no de la entidad | Lineamientos, p. 28 y 72; Ley 27972, art. 30 (municipalidades); Ley 27867, art. 75 (gobiernos regionales) |
| procuraduría | vinculada administrativa y funcionalmente a la Procuraduría General del Estado | D. Leg. 1326, art. 24; Ley 27972, art. 29 |
| especializados | la clase es de los órganos que el reglamento llama así; la norma general no la define. A la altura de la alta dirección, con línea continua | ROF del MININTER, art. 145 y Anexo 1; ROF del MEF, art. 44 |
| consultivos y de coordinación | sin línea de autoridad ni dependencia jerárquica | D.S. 054-2018-PCM, art. 15; Lineamientos, p. 30; Ley 27972, art. 98, 102 y 106 |
| adscritos | se unen al ministerio, no a un órgano suyo, y la adscripción no es subordinación | D.S. 054-2018-PCM, art. 36; Ley 29158, art. 28 |
| no se grafican | gabinete de asesores, comisiones, comités, grupos y equipos de trabajo, unidades funcionales | Lineamientos, p. 73; D.S. 064-2021-PCM, Décima Disposición Complementaria Final |
| puntos de atención | el local donde se presta un servicio (Centro Emergencia Mujer, módulo del Centro MAC, biblioteca pública) no es un órgano: no se le pide clase y va en «Fuera del organigrama». Si su reglamento le da clase o norma, manda el reglamento | D.S. 054-2018-PCM, art. 9 y 14; el ROF o el manual de cada entidad, que no los lista como órganos |

Dos advertencias. Los Lineamientos **recomiendan**: el organigrama que aprobó una entidad puede apartarse, y entonces manda
el suyo (el MEF une su órgano de control con línea continua; la ONPE usa la discontinua también para lo temporal). Esa
**convención es un dato de la entidad**, no una excepción en el código. Y ninguna norma peruana fija colores, grosores ni el
trazo de la coordinación entre entidades: lo que Qillqa elija ahí es criterio propio y así se dice en la leyenda.

### El dibujo

`dibujo.armar(...)` decide qué se representa y la web solo lo traza (`frontend/src/componentes/organigrama/`): pantalla,
impresión y SVG pintan el mismo trazado. Reglas, iguales para todas las entidades:

- **Encabeza** el único órgano del primer nivel. Si hay varios y ningún documento dice cuál manda, los reúne la caja de la
  entidad: ese caso se corrige en el dato, no aquí.
- **Los adscritos** van al pie, sin línea, aunque en el Directorio cuelguen de un despacho. Cada uno tiene su organigrama.
- **Fuera del organigrama** queda, con su motivo y a un toque: lo que tiene vida propia, las oficinas regionales que el
  Directorio guarda aparte de la estructura (son de la entidad, y así se dice), los gremios y lo añadido a mano que
  ningún documento nombra (esto último, solo si la entidad ya tiene órganos tomados de su norma).
- **A quién más responde** un órgano va escrito en su caja («En lo técnico: Ministerio de Educación»), no como otra línea.
- **Se abre plegado** lo que organiza otra norma y las clases con cuatro o más hermanos de iguales dependencias.
- **Por verificar**: la dependencia puesta a mano sin documento se dice en el panel del órgano.

Lo que declara el organigrama aprobado y ninguna regla deduce es un dato (`conocimiento_organigramas`), que un administrador
guarda con `PUT /api/directorio/conocimiento/instituciones/{id}/organigrama`:

```json
{"documento": "ROF, O.R. 003-2025-GRA/CR, Anexo 001",
 "trazos": {"organo_control": "discontinua", "860": "discontinua"},
 "bandas": {"2887": "Órganos descentralizados"}, "dentro": {"337": 336},
 "cabezas": [{"a": 334, "b": 336, "vinculo": "coordinacion"}], "leyenda": ["Línea continua: línea jerárquica"]}
```

`trazos` cambia la línea de una clase o de un órgano, **nunca su vínculo**; `dentro` mete un órgano en la caja de otro;
`cabezas` pone dos a la misma altura (`b` es el eje).

Cuando el oficial no dibuja el árbol del Directorio (2026-12-29) se declaran además `cuelga` {órgano: caja de la que sale}, `tambien`
{órgano: [a quién más lo une]; vacía, a nadie más} y `fuera` {rama: `anterior` | `no_dibujado`}. El caso es el Congreso: su organigrama
es el del Servicio Parlamentario y encabeza la Comisión Directiva, mientras el Directorio guarda cada mesa directiva y sus comisiones
dentro de su cámara. **No mueve ninguna ficha** y la revisión no discute lo que ahí se declara. `anterior` es para una rama que ya no
rige y conserva personas porque ningún documento dice a dónde pasaron. Una carga posterior por YAML no borra estas tres.

También puede venir en el YAML, con los códigos del documento (§Cómo se carga).

### Las otras vistas (2026-12-25)

Seis vistas de los mismos datos; ninguna guarda órganos ni relaciones. Las reglas de la funcional, la interinstitucional y la histórica
están en `servicios/organigramas/vistas.py`.

- **Funcional** (`GET …/organigrama/relaciones`): las mismas cajas, con lo primero que la norma encarga a cada órgano y con cuántos se
  relaciona. El encargo se cita, no se redacta: la frase «encargado de…» de su naturaleza y, si no la hay, su primera función.
  Al tocar un órgano se dibujan sus relaciones; todas a la vez no se leen.
- **Interinstitucional** (la misma lectura): la entidad y, en franjas, a quién está adscrita, a quién supervisa, con quién
  coordina…, también lo que otra entidad declara con ella. No hay línea de mando. A quien la norma solo nombra se lo busca por
  su nombre exacto; si no aparece, o hay dos iguales, va con borde discontinuo y sin ficha. Dice «Deducida» o «Por verificar» solo si
  ninguna de sus citas es firme. Donde una norma la vincula, no se repite como adscrita por estar en esa carpeta del Directorio.
- **Histórica** (`…/organigrama/versiones` y `…/versiones/{id}?contra=`): una estructura guardada, con el mismo motor, frente a otra o
  a la de hoy (0). Cada caja dice qué cambió, con «antes» o «después» solo si las dos dicen desde cuándo rigen. Lo que está solo en
  la otra se nombra en la leyenda. Si una nombra menos de la mitad que la otra se avisa: lo que una norma modificatoria no
  nombra no quedó suprimido.
- **Personalizada** (`…/organigrama/mias`, tabla `conocimiento_organigrama_vistas`): lo que una persona elige ver, con nombre y solo
  para ella. Guarda el ajuste (desde qué órgano, qué clases, cuáles oculta, qué va bajo el nombre, qué ramas pliega); el dibujo sale
  de los datos de hoy y un órgano que ya no esté se ignora. Solo quita: no mueve cajas ni cambia líneas, y al ocultar un órgano se va
  su rama entera, porque colgarla del de arriba diría una dependencia falsa. Cuántos faltan se dice en pantalla, en la hoja y en el
  SVG (`organigrama/personalizada.ts`).

### La revisión

La dependencia que dice la norma se compara con la caja que sostiene al órgano, y se sube solo por dos cajas que no mandan por su
cuenta: la que reúne a varios (el mismo artículo dice de ella y de sus miembros de quién dependen, como las intendencias por tipo)
y la cabeza del destino (depender de una dirección regional es colgar de su dirección). Un nombre que suele tener persona jurídica
propia es una duda (`media`): lo decide su reglamento o su norma de creación.

`auditoria.revisar(...)` mira una entidad con reglas generales y devuelve hallazgos con gravedad (`grave` cambia el
significado, `media` lo vuelve dudoso, `leve` le falta un dato), sustento, corrección y dónde se corrige: en el `dato` o en el
`dibujo`. No corrige nada. Lo que solo se ve mirando el PDF oficial entra como `cotejo`, con su documento.

El estado de un organigrama sale de contra qué se miró: **verificado** (una persona cotejó todo con el oficial y no queda nada
grave), **parcialmente verificado** (hay estructura cargada o un cotejo a medias), **sin verificar** (nombra su norma y nadie la
cotejó) y **en construcción** (sin documento o sin órganos). El sistema nunca se da por verificado a sí mismo: que el árbol
coincida con lo que se cargó dice que se guardó bien, no que se leyó bien.

Lo que el documento ya responde no se duda: la clase que da la estructura cargada, los órganos que nombra dos veces, la dependencia de
la Contraloría o de la Procuraduría General (es su sistema, no otra caja) y los programas con su propio manual de operaciones.

### Quién lo cotejó (2026-12-25)

El botón «Revisión» del organigrama enseña el documento y la norma, su fecha de aprobación y vigencia, lo que falta, las
observaciones por gravedad y el historial. «Revisión de organigramas» (menú «⋮» del Directorio) lista todas las entidades, primero
las que tienen algo grave. Leer es de cualquier cuenta; cotejar, anotar y decidir, de quien administra.

1. **Cotejar.** Con el oficial al lado: que estén todos los órganos, de quién depende cada uno y con qué línea. Se guarda el
   documento, si se comparó todo o una parte, quién y cuándo. Solo un cotejo de todo, hecho por una persona y sin nada grave
   abierto, deja el organigrama verificado; el de un asistente queda dicho y no basta.
2. **Anotar** lo que la regla no ve, sobre un órgano, con el artículo o la página que lo dice. Sin sustento no se guarda.
3. **«Está bien así»**: la observación se aparta con su motivo y se puede volver a abrir. La decisión vale para lo que se leyó: si la
   regla dice después otra cosa de ese órgano, la observación vuelve.

El cotejo guarda la foto de lo dibujado (superior, nombre, clase, vínculo y trazo de cada caja). Si algo cambia después, el
organigrama baja a parcial y se dice qué cambió. Los pasos (`conocimiento_organigrama_pasos`) no se editan ni se borran: el estado se
deduce de ellos (`servicios/organigramas/revision.py`). Por API: `GET` y `POST …/instituciones/{id}/organigrama/revision`, y
`GET …/conocimiento/organigramas` para todas.

## Flujo de carga (por institución)

1. **Ubicar el organigrama oficial**: en gob.pe, la página
   `https://www.gob.pe/institucion/<slug>/institucional` suele enlazar el PDF
   del organigrama (con la RM que lo aprueba). Descargarlo y **archivarlo** en
   Calibre (serie «Organigramas oficiales»; fuente documental para consulta
   posterior: los enlaces de gob.pe son efímeros).
2. **Transcribir el árbol** al formato JSON de nodos (ver ejemplo abajo),
   respetando niveles, orden de hermanos y las bandas del organigrama
   (programa / adscritos / proyecto especial → `categoria`).
3. **Cargar** con el endpoint (solo administrador):

   ```
   POST /api/directorio/instituciones/{id}/organigrama
   {
     "fuente": "gob.pe — <institución>: Organigrama oficial",
     "url_fuente": "<URL del PDF oficial>",
     "fecha_consulta": "AAAA-MM-DD",
     "norma": "RM/DS que aprueba la estructura",
     "reemplazar": true,
     "nodos": [ {"nombre": "...", "tipo": "organo|oficina|unidad|programa|proyecto|organismo",
                 "categoria": "alta_direccion|organo_control|organo_defensa|organo_linea|organo_apoyo|organo_asesoramiento|organo_desconcentrado|unidad_organica|programa|proyecto|adscrito|comision",
                 "siglas": "", "hijos": [ ... ]} ]
   }
   ```

   Es **idempotente** (upsert por nombre bajo cada padre). Con
   `reemplazar=true`, los nodos de organigrama previos que ya no figuren se
   **desactivan** (no se borran) — así se actualiza una estructura cuando
   cambia el ROF sin perder histórico.
4. **Adscritos que ya existen** como entidades raíz del directorio (tienen su
   propia mesa de partes): NO duplicarlos en `nodos`; re-vincularlos con
   `PUT /instituciones/{id}` poniendo `parent_id` (la institución madre),
   `categoria="adscrito"` y su nombre oficial completo.

## Cuando la estructura cambia (2026-12-22)

Una institución aprueba un organigrama nuevo y el Directorio ya tiene el anterior, con personas en sus órganos. Cargar
el nuevo encima empareja por nombre bajo cada padre: lo que cambió de nombre o de lugar se crearía otra vez y sus
personas quedarían en el órgano viejo. El sobre declara el traslado en cada nodo:

- `"antes": ["Oficina de Protocolo"]`: este órgano es aquel con otro nombre u otro padre. Se renombra y se mueve el
  viejo: conserva su id, sus personas y todo lo que apunta a él.
- `"absorbe": ["Área de Seguros"]`: ese órgano desaparece dentro de este. Sus personas, credenciales, enlaces y
  dependencias pasan aquí y el viejo queda desactivado, con una nota.

Antes de cargar se simula (`"simular": true`, o `--simular` en el cargador): la respuesta trae `plan` (cada traslado,
absorción, alta y baja con las personas que mueve) y `dudas` (lo que no se hace por no adivinar: un nombre viejo que
llevan dos órganos, un traslado que metería a un órgano dentro de sí mismo). Un órgano que se parte en dos no se
declara: se deja donde está y sus personas se reparten después. Con `"reemplazar": false` nada se desactiva por no
figurar. El plan lo arma `backend/app/servicios/organigrama_traslado.py`, que es puro.

## Conocimiento institucional: qué hace cada órgano (2026-12-24)

El organigrama dice quién depende de quién; el conocimiento dice **qué es y qué hace cada órgano, y con qué norma**.
Vive en el Directorio (no es un módulo aparte): la identidad de un órgano es su fila de `instituciones`, la misma que
usan la Mesa de Partes, los documentos y el Mapa.

**Qué se guarda.** Cada dato es un *hecho* de un órgano (`backend/app/modelos_conocimiento.py`): su clase, su texto,
su cita (artículo, literal, numeral), su página, la norma de la que viene ese texto, su fuente, su calidad y su
vigencia. Las clases se agrupan como las lee la ficha (`backend/app/servicios/conocimiento/vocabulario.py`):

| grupo | clases |
|---|---|
| identidad | naturaleza, finalidad, misión, visión, ámbito, objetivos |
| funciones | funciones, competencias, atribuciones, sistemas administrativos o funcionales a cargo |
| base legal | normas |
| procedimientos | procedimientos, servicios, procesos, documentos que emite |
| relaciones | de quién depende, con quién coordina, a quién supervisa, qué tiene adscrito, qué integra |
| recursos | presupuesto, personal, metas, indicadores |
| historia | hitos |

**Tres calidades.** `extraido` (está literal en la fuente y lleva cita), `inferido` (se deduce de ella) y
`por_verificar`. Un dato «extraído» sin cita se guarda como «por verificar» y se avisa. Nada se inventa: lo que el
documento no dice no se carga.

**Nada se pisa.** Un hecho no se edita: el nuevo cierra al anterior y lo deja como versión. Por eso se puede ver un
órgano «como estaba el» día que se pida, y deshacer una carga entera (se borra lo que creó y vuelve a regir lo que
había cerrado; si otra carga posterior se apoyó en ella, primero se deshace la posterior).

**Presupuesto: solo donde corresponde.** Un dato de presupuesto se carga en el órgano que es pliego o unidad
ejecutora, nunca repartido entre sus oficinas. Lo que una dirección «administra» se escribe como función, no como
presupuesto suyo.

### Cómo se carga

1. En la ficha de la entidad, «Cargar» (o «Cargarlas desde su reglamento» si aún no tiene nada). Solo el administrador.
2. Se elige el documento y se copia el prompt. Lo arma Qillqa (`backend/app/servicios/conocimiento/prompt.py`) y lleva
   los órganos de la entidad con su id, para que el asistente los nombre sin ambigüedad. Hay prompt para el ROF, MOP o
   ley de organización; el TUPA; los planes (PEI, POI, PESEM); los documentos de personal (CAP, CPE, PAP, MOF, MCC,
   MPP); una norma suelta; y uno general.
3. Se le da al asistente el prompt y el PDF oficial; devuelve un YAML «conocimiento-institucional» versión 1
   (`backend/app/servicios/conocimiento/lectura.py` lo valida).
4. Se pega y se pulsa «Revisar». Nada se escribe: se ve qué es nuevo, qué cambia (con el texto anterior), qué se
   retira y qué órganos no se ubicaron. Cada dato tiene su casilla.
5. Si el YAML trae `estructura`, «Ver cómo quedaría» carga todo de verdad, dibuja el resultado, le pasa la revisión y lo deshace
   (`POST /api/directorio/conocimiento/ensayar-organigrama`). Enseña lo que se crea, se mueve y se desactiva, el dibujo y solo
   las observaciones que hoy no están. Si la estructura cambia, se acepta aparte y la anterior queda guardada.
6. «Guardar». La carga queda en la pestaña Historia, con su «Deshacer», que también devuelve la convención del dibujo.

**La convención del dibujo, en el YAML** (2026-12-25; opcional, los archivos de antes se leen igual). Solo si el documento trae el
dibujo, y siempre con los códigos de `estructura`:

```yaml
estructura:
  - {codigo: "01", nombre: "Consejo Regional", categoria: alta_direccion}
  - {codigo: "02", nombre: "Gobernación Regional", categoria: alta_direccion}
  - {codigo: "02.1", nombre: "Vicegobernación Regional", padre: "02", dentro: "02"}
  - {codigo: "09", nombre: "Proyecto Especial", padre: "02", trazo: discontinua, banda: "Órganos descentralizados"}
organigrama:
  documento: "Organigrama, Anexo 1 del ROF"
  trazos: {organo_control: discontinua}
  cabezas: [{a: "01", b: "02", vinculo: coordinacion}]
  leyenda: ["Línea continua: línea jerárquica"]
```

`cabezas` solo vale entre órganos que dependen directamente de la entidad. Lo que declara el YAML reemplaza a la convención anterior; sin nada de esto, la anterior se queda. El vínculo jurídico no va
aquí: es la dependencia citada (`relaciones`, `tipo: depende_de`). La vigencia va en `fuente`.

**Lo que no cuadra se dice antes de cargar**: un superior que no está en el documento, dos órganos que dependen uno del otro, un
código o un id repetido, una categoría desconocida. El órgano sin superior claro conserva el lugar que tiene.

El emparejamiento (`backend/app/servicios/conocimiento/plan.py`): un dato ya cargado se reconoce por su texto, por su
clave (el literal) o por parecido; solo se da de baja lo que falta en una clase que el YAML declara completa.

### Cómo se incorpora una entidad completa

Una entidad por sesión de trabajo (Edison, 2026-12-24). El avance de todas: `plataforma/hoja-de-ruta.md` §Fase 15.

1. **Lo que hay.** Su fila en el Directorio, sus duplicados, su organigrama con norma y fecha, las personas en sus
   órganos, y si Yachay, Calibre o datafw ya tienen sus documentos. La identidad no se duplica nunca.
2. **La norma vigente.** El ROF y todas sus modificatorias, por su página de gob.pe, El Peruano o el portal de
   transparencia; si hay texto integrado, ese. Se anota norma, fecha, dirección y página. Una estructura anterior a
   una reorganización no se carga como vigente.
3. **El texto.** `pdftotext -layout` y `backend/app/servicios/conocimiento/reglamento.py` (artículos, literales y
   páginas, igual para todo reglamento); un escaneo pasa antes por OCR y lo dudoso queda `por_verificar`. Lo que
   `revisar()` avise se mira en el PDF. Asignar cada artículo a su órgano es propio de cada documento.
4. **El YAML**, uno por documento: primero el ROF, después la ley de organización y funciones, el TUPA, los planes.
5. **Cotejo**: al menos un artículo por órgano de línea contra el PDF, el número de literales de cada artículo, y
   ninguna función sin cita.
6. **Simular en producción** (`organigrama-propuesto` y la carga con `simular`), y leer el plan entero: bajas,
   traslados con personas, `dudas`, `fuera`. La instancia de prueba no tiene los árboles de los adscritos.
   Cada nodo de `estructura` lleva el `id` del órgano que ya está: manda sobre el nombre y reconoce también al que se
   añadió a mano. Lo que cuelga de un órgano que el documento nombra sin desarrollar no se da de baja (`conservados`).
   En `completo` va solo la clase que ese documento trae entera. Un ROF nuevo cierra lo del ROF anterior; lo que otra
   resolución o ley dio al órgano se queda, y la revisión dice cuánto.
7. **Aplicar con el visto bueno de Edison**: el organigrama, revisar de nuevo (0 sin ubicar) y guardar el conocimiento.
8. **Comprobar**: la ficha en pantalla, «¿Quién ve esto?» con tres temas reales, y la Historia.
9. **Anotar** su fila del avance y lo que falta, con su motivo.

Las relaciones llevan su tipo exacto. Un **adscrito** o un organismo con autonomía es una entidad propia, con su fila y
su organigrama: se relaciona, no se dibuja como oficina del ministerio. Una dirección regional sectorial depende del
gobierno regional en lo administrativo y se relaciona con el ministerio en lo funcional o técnico-normativo.

### Cómo se consulta

- **La ficha**: «Qué es y qué hace», con una pestaña por lo que hay. Un dato se despliega y muestra su norma de
  origen, su fuente con enlace y desde cuándo rige.
- **El organigrama**: tocar un órgano lo elige y abre su panel al lado (abajo, en el celular). Un punto marca los
  órganos con funciones cargadas.
- **«¿Quién ve esto?»** (menú «⋮» del Directorio): un tema, una función o una norma; responde el órgano y el artículo.
  Entiende el plural y unas pocas familias de palabras («sindicatos» halla «sindical»; «ambulancias», «atención móvil de
  urgencias»): están en `vocabulario.FAMILIAS`, y se añade una cuando un tema real no halla lo que está cargado.
- **Historia**: como estaba en una fecha, lo que cambió, las estructuras guardadas (y su comparación con la actual),
  las fuentes y las cargas.

Las rutas están bajo `/api/directorio/conocimiento` (`backend/app/api/conocimiento.py`); leer es de cualquier cuenta,
cargar y deshacer son del administrador.

En el borrador de un documento, «Quién ve este asunto» (2026-12-24) busca el asunto en las funciones del destinatario y
en las de otras entidades. Compara palabras: el artículo es lo que sustenta, no el orden de la lista. Si la entidad no
tiene su reglamento cargado, lo dice; cargar una entidad la suma sin tocar código.

### Qué está y qué falta de cada entidad (2026-12-25)

El anillo de la lista, la ficha y la pestaña «Avance» salen de una sola medida (`backend/app/servicios/conocimiento/avance.py`),
para las entidades que no dependen de nadie y para los adscritos, contando solo los órganos de su propio organigrama.

| aspecto | listo | a medias |
|---|---|---|
| organigrama | 80 % de los órganos con la norma que los aprueba | hay órganos, sin su norma |
| funciones | 80 % de los órganos con las suyas | algunos, o solo las generales |
| base legal | hay normas y el documento de organización (ROF, MOP, MOF, ley, reglamento o Constitución) | uno de los dos |
| funcionarios | personas para el 80 % de los órganos | menos, o sin organigrama contra el cual contar |
| trámites | hay procedimientos y su TUPA | uno de los dos |
| planes | PEI y POI; en un ministerio, también PESEM | alguno |
| contacto | mesa de partes, correo, dirección y RUC | alguno |

«Listo» quiere decir que está cargado, no que alguien lo cotejó: del organigrama cotejado se dice aparte. El presupuesto no
entra, porque solo corresponde a un pliego o a una unidad ejecutora. Lo que se marca a mano manda sobre lo medido y se quita
desde el mismo menú.

### El piloto: MEF

Fuente: el Texto Integrado Actualizado del ROF, Resolución Ministerial N.° 291-2026-EF/41 (gob.pe, 15/07/2026, 153
páginas), y el organigrama del 31/07/2026. El Directorio tenía la estructura del 27/09/2023. Ensayado completo en la
instancia de prueba: 110 órganos y 1632 datos (1345 funciones, 111 relaciones, 109 naturalezas, 52 normas, 8
competencias y 7 sistemas administrativos con el MEF como rector), todos con artículo, literal y página. El portal
`mef.gob.pe` no deja leer con herramientas automáticas: las fuentes se tomaron de gob.pe. Lo que falta, en
`docs/plataforma/hoja-de-ruta.md` (fase 15).

## Scripts de ejemplo (cargas reales)

Cada carga real deja su script en `scripts/siembra/` como registro reproducible (árbol
transcrito + metadata + URL oficial embebida). Sirven de plantilla: copiar,
reemplazar el árbol y la metadata, y ejecutar con la API encendida.

- `scripts/siembra/organigrama_pcm_ejemplo.py` — PCM, 71 dependencias.
- `scripts/siembra/organigrama_minedu_ejemplo.py` — MINEDU, 91 dependencias.
- `scripts/siembra/organigrama_congreso_ejemplo.py` — Congreso, 68 dependencias.
- `scripts/siembra/organigrama_ayacucho_ejemplo.py` — GORE Ayacucho, 63 dependencias.
- `scripts/siembra/organigrama_mef_ejemplo.py` — MEF, 120 dependencias.
- `scripts/siembra/organigrama_pj_ejemplo.py` — Poder Judicial, 73 dependencias.
- `scripts/siembra/organigrama_mininter_ejemplo.py` — MININTER, 75 dependencias.
- `scripts/siembra/organigrama_rree_ejemplo.py` — RREE (Relaciones Exteriores), 108 dependencias.
- `scripts/siembra/organigrama_minsa_ejemplo.py` — MINSA (Salud), 85 dependencias.
- `scripts/siembra/organigrama_contraloria_ejemplo.py` — Contraloría (CGR), 74 dependencias.
- `scripts/siembra/organigrama_presidencia_ejemplo.py` — Despacho Presidencial, 22 dependencias.
- `scripts/siembra/organigrama_promperu_ejemplo.py` — PROMPERÚ, 31 dependencias.
- `scripts/siembra/organigrama_inei_ejemplo.py` — INEI, 20 dependencias.
- `scripts/siembra/organigrama_onpe_ejemplo.py` — ONPE, 44 dependencias.
- `scripts/siembra/organigrama_bcrp_ejemplo.py` — BCRP (Organigrama General), 22 dependencias.
- `scripts/siembra/organigrama_unsch_ejemplo.py` — UNSCH (Univ. San Cristóbal de Huamanga), 51 dependencias.

Desde el 3.er lote (2026-08-25) el registro reproducible es un **envelope JSON
por institución** (`<sigla>.json` en `bookmarks/instituciones/_organigramas/`; árbol + metadata + `target_id` o
`create`), que se carga con el **cargador genérico** `scripts/siembra/cargar_organigrama_generico.py`
(`python3 scripts/siembra/cargar_organigrama_generico.py <ruta>/<x>.json` — adjunta bajo
un id existente o crea la entidad y luego adjunta). Útil para SUNAT (parseado por
la numeración del ROF) y las municipalidades (creadas desde su organigrama).

## Estado de cobertura

| Institución | Estado | Fuente oficial |
|---|---|---|
| PCM | ✅ 71 dependencias | gob.pe · RM 141-2021-PCM y modif. hasta RM 234-2026-PCM |
| MEF | ✅ 120 dependencias | gob.pe · organigrama 27/09/2023 (ROF) |
| MINEDU | ✅ 91 dependencias (hasta 3.er nivel) | gob.pe · D.S. 001-2015-MINEDU |
| MININTER | ✅ 75 dependencias | gob.pe · RM 1050-2019-IN, modif. 0429-2026-IN y 0642-2026-IN |
| RR.EE. (Relaciones Exteriores) | ✅ 108 dependencias | gob.pe · RM 0516-2025-RE (Texto Integrado del ROF) |
| MINSA (Salud) | ✅ 85 dependencias | gob.pe / El Peruano · D.S. 008-2017-SA (organigrama 24/04/2017) |
| Poder Judicial | ✅ 73 dependencias | gob.pe · RA 302-2024-CE-PJ y RA 420-2024-CE-PJ |
| Congreso de la República | ✅ 68 dependencias (Servicio Parlamentario) | gob.pe · Acuerdo de Mesa 059-2023-2024/MESA-CR |
| Gobierno Regional de Ayacucho | ✅ 63 dependencias | gob.pe · ROF (organigrama modificado 2025) |
| Contraloría General de la República | ✅ 74 dependencias | gob.pe · ROF (organigrama oficial CGR) |
| Despacho Presidencial | ✅ 22 dependencias | gob.pe · Res. 000044-2024/DP-SG (Anexo 02, Sección 2 del ROF) |
| PROMPERÚ | ✅ 31 dependencias | gob.pe · ROF (organigrama estructural); adscrito a MINCETUR |
| INEI | ✅ 20 dependencias | gob.pe · D.S. 043-2001-PCM, mod. 066-2003-PCM |
| ONPE | ✅ 44 dependencias | gob.pe · Res. Jefatural 125-2024-JN |
| BCRP | ✅ 22 dependencias (Organigrama General) | bcrp.gob.pe · ROF, Título IX (Organigrama General) |
| Universidad Nacional de San Cristóbal de Huamanga (UNSCH) | ✅ 51 dependencias | unsch.edu.pe · ROF 2021, RR 041-2021-UNSCH (Art. 5) |
| Banco de la Nación | ✅ 76 dependencias | bn.com.pe · ROF 2025 (Art. 4) + organigrama Anexo 1 |
| SUNAT | ✅ 316 dependencias | Anexo 1 del ROF (R.S. 000149-2024/SUNAT), hasta División |
| SBS | ✅ 90 dependencias | ROF SBS-010-24 (Res. SBS 00189-2026), Art. 9 |
| Tribunal Constitucional | ✅ 23 dependencias | Sección Segunda del ROF |
| PRONABEC | ✅ 28 dependencias | Organigrama del MOP (gob.pe) |
| SUNEDU | ✅ 29 dependencias | Organigrama 2024 (gob.pe) |
| DRE Ayacucho | ✅ 9 dependencias | ROF (bajo GORE Ayacucho) |
| DIRESA Ayacucho | ✅ 19 dependencias | O.R. 018-2018-GRA/CR · 7 Redes de Salud + 9 Hospitales |
| PRIDER | ✅ 14 dependencias | MOP (D.R. 0002-2026-GRA/GR); órgano desconc. GORE Ayacucho |
| Muni. Provincial de Huamanga | ✅ 71 dependencias | Ordenanza Municipal 013-2021-MPH/A |
| Muni. Provincial de Huanta | ✅ 52 dependencias | organigrama oficial (munihuanta.gob.pe) |
| Muni. Provincial de Cangallo | ✅ 27 dependencias | estructura orgánica (gob.pe/municangallo) |
| Muni. Distrital de Chuschi | ✅ 37 dependencias | organigrama 2023-2026 |
| Muni. Distrital de San Juan Bautista | ✅ 34 dependencias | ROF (Anexo Organigrama), Huamanga |
| Muni. Distrital de Jesús Nazareno | ✅ 37 dependencias | ROF (Anexo Organigrama), Huamanga |
| Resto (13 ministerios, otros poderes/GORE, autónomos, universidades, munis…) | Pendiente — bajo demanda | — |

> Nota: el distrito de **Ayacucho (cercado)** no tiene municipalidad distrital
> propia — lo gobierna la Municipalidad Provincial de Huamanga (ya cargada).

Cuántas instituciones hay en el directorio lo dice la página Directorio («estado de la base») o
`GET /api/directorio/estado`. La cobertura total del Estado es una campaña incremental: pedir
«carga el organigrama de <institución>» y se investiga (gob.pe → Organigrama →
PDF oficial) → se transcribe a árbol → se carga → se verifica. Ritmo sano: una
o dos instituciones por sesión, con verificación.

> `GET /api/directorio/instituciones` y la página cargan hasta `limite=5000`: con los
> organigramas el directorio supera las 500 dependencias y el árbol se truncaba.
