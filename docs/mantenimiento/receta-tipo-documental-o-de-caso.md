---
tipo: doc
titulo: "Receta: agregar un tipo documental de lo recibido, un tipo de caso o un tipo de documento propio"
estado: activo
creado: 2026-11-14
genero: guia
---
# Receta: agregar un tipo documental de lo recibido, un tipo de caso o un tipo de documento propio

Hay dos registros distintos, según el documento:

| quiero agregar | dónde | cuánto trabajo |
|---|---|---|
| un tipo de documento que **llega** a la Mesa de Partes (una «esquela», un «informe de supervisión») | `../punku/punku/tipologia.yml`, sección `tipos:` | una línea; sin tocar código |
| un **tipo de caso**, la ficha que reúne varios recibidos (un proyecto de inversión por CUI, un proyecto de ley) | el mismo archivo, sección `casos:` | un bloque; sin tocar código |
| un tipo de documento que el despacho **redacta y numera** (oficio, memorando, informe) | `../qillqasqa/qillqasqa/tipos.py`, diccionario `TIPOS` | una entrada si reusa una clase LaTeX; si no, además una clase en el marco |

Condición, en los tres casos: rama propia en el repositorio (`git switch -c wip/<fecha>-<tema>`) y la instancia de
prueba a mano. La decisión de fondo de los tipos de caso está en `docs/plataforma/propuesta-tipos-de-caso.md`.

## Un tipo documental de lo recibido

Ensayado el 2026-11-14 con «esquela». En `tipologia.yml`, dentro de `tipos:`, en su familia (aquí, comunicaciones):

```yaml
  esquela:           {etiqueta: Esquela, familia: comunicacion, senales: [esquela], perfil: general}
```

| clave | qué es |
|---|---|
| `esquela` (la clave) | el nombre interno: minúsculas, sin tildes, con `_` entre palabras. No se cambia después: los recibidos la guardan |
| `etiqueta` | lo que ve el equipo en la ficha |
| `familia` | el grupo (`comunicacion`, `agenda`, `respuesta`, `pedido`, `informe`, `inversion`…), el de los vecinos |
| `senales` | palabras que, si aparecen en el texto, hacen que la regla **proponga** este tipo; en minúsculas y sin tildes. La persona confirma |
| `perfil` | qué análisis especializado le toca (una clave de la sección `perfiles:`) |
| `caso` (opcional) | a qué tipo de caso alimenta (una clave de `casos:`) |
| `identificadores` (opcional) | los códigos que suele traer (`cui`, `expediente`, `oficio`) |

Verificar, desde `~/Documents/punku`:

```bash
.venv/bin/python -m pytest -q tests/test_tipologia.py
.venv/bin/python -c "from punku import tipologia; print(tipologia.proponer('Esquela N.° 12 del alcalde distrital'))"
```

Qué esperar: `5 passed`, y `('esquela', '«esquela»')`: la regla lo reconoce y dice por qué palabra. Las señales
compiten: «Esquela de invitación del alcalde» propone `invitacion`, porque «invita» es señal de ese tipo. Si escribe un
perfil o un caso que no existe, la prueba falla y lo dice con nombre:

```text
E         Left contains one more item: 'El tipo «esquela» usa el perfil «perfil_que_no_existe», que no existe.'
```

No hace falta tocar el prompt de registro (`prompts/06 legislativo/prompt_13_registro_de_recibido.md`): Qillqa le
añade al final la lista de tipos y de casos cuando se copia (`tipologia.lista_para_prompt()` y su gemela en la web).

## Un tipo de caso

Dentro de `casos:`, copiando la forma de uno existente (`proyecto_inversion` es el más completo):

```yaml
  convenio:
    etiqueta: Convenio interinstitucional
    clave: expediente          # el identificador que une los documentos del caso; sin clave, se agrupan por tema
    perfil: compromisos        # el análisis que usa
    temas: [salud]             # opcional: los temas del Observatorio que muestra junto al caso
    campos:                    # los datos que la ficha del caso muestra
      entidades: Entidades firmantes
      vigencia: Vigencia
```

Y en `tipos:`, los tipos documentales que lo alimentan llevan `caso: convenio` (en el ensayo, `compromiso`). Se
verifica con la misma prueba (`5 passed`). Ojo con `temas`: la prueba no los revisa, y un tema mal escrito no da error,
simplemente no muestra nada. Los que existen son las claves de `TEMAS` en `../qhawana/qhawana/contexto.py`
(`presupuesto`, `inversion`, `salud`, `educacion`, `agro`…). Los
recibidos que ya existen no se reclasifican solos: `POST /api/entradas/casos/reclasificar` propone a cuál caso va
cada uno (simula por omisión; `?aplicar=1` escribe). Eso es un cambio de datos en producción: guía
`corregir-un-dato-en-produccion.md`, con respaldo de `qillqa_punku` antes.

## Un tipo de documento propio (Gestión documental)

En `../qillqasqa/qillqasqa/tipos.py`, el diccionario `TIPOS` tiene una entrada por tipo. La del memorando:

```python
    "memorando": {
        "codigo": "memorando",
        "nombre": "Memorando",
        "serie": "MEM",              # la serie de numeración: MEM-0001-2026…
        "clase": "memorando",        # la clase LaTeX del marco que lo maqueta
        "carpeta": "memorandos",     # la subcarpeta del archivo documental
        "tipodoc": "Memorando",
        "cuerpo_con_secciones": False,
        "campos": _CAMPOS_MEMO,      # los campos del formulario
    },
```

Un tipo que **reusa una clase existente** (otro memorando con su propia serie) es solo una entrada nueva, con una
`serie` y una `carpeta` que no use otro tipo. Un tipo con **forma propia** necesita además una clase LaTeX en el marco
y su constructor en el generador: lea antes `../qillqasqa/marco_documental/README.md` y
`../qillqasqa/marco_documental/docs/escollos-y-trampas.md`, y verifique con

```bash
make -C ~/Documents/qillqasqa/marco_documental plantillas
```

que compila las plantillas de todos los tipos (13 PDF y `salida=0` en 4 min 29 s el 2026-11-14). Después, en la
instancia de prueba, crear un documento del tipo nuevo, generarlo y mirar el PDF. La numeración de una serie nueva
empieza sola en 1; nunca se toca la tabla `contadores`.

## Cerrar

`CHANGELOG.md` del repositorio en `[Unreleased]`, commit de sus archivos y publicar (`operar.md` §Publicar un
cambio). La tipología se lee al arrancar: la API de producción la ve tras el reinicio.
