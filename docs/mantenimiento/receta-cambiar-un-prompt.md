---
tipo: doc
titulo: "Receta: cambiar un prompt institucional sin romper lo que Qillqa lee al pegarlo"
estado: activo
creado: 2026-11-14
genero: guia
---
# Receta: cambiar un prompt institucional sin romper lo que Qillqa lee al pegarlo

Qillqa no llama a ninguna IA. El equipo copia un prompt desde Qillqa, lo usa en la IA que prefiera y **pega** la
respuesta; Qillqa lee de esa respuesta un bloque `yaml` con reglas fijas. Hay entonces tres piezas que deben decir lo
mismo:

| pieza | dónde | qué fija |
|---|---|---|
| el prompt | `~/Documents/prompts/06 legislativo/prompt_NN_….md` (repositorio `prompts`) | qué le pide a la IA y la forma del bloque que debe devolver |
| el esquema de pegado | `qillqa/backend/app/esquemas/pegado/<tipo>.yml` | qué claves acepta Qillqa, de qué tipo, a qué campo del formulario van |
| el registro del contrato | `prompts/docs/arquitectura.md` §6 Consumidores | quién lee qué y en qué versión |

Las claves de un esquema están explicadas en `backend/app/esquemas/pegado/README.md`. Qillqa lee el prompt de la
carpeta `~/Documents/prompts` cada vez que alguien lo copia: **un cambio en `main` de `prompts` llega al equipo en el
acto**, sin reiniciar nada.

## Cambiar solo las instrucciones (sin tocar el bloque)

Mejorar la redacción, agregar un ejemplo, precisar una regla. El bloque que devuelve no cambia.

1. Rama en `prompts`: `cd ~/Documents/prompts && git switch -c wip/<fecha>-prompt-13`.
2. Editar el prompt. Subir el **parche** de `version:` en su frontmatter (`5.5.0` → `5.5.1`).
3. Validarlo:

   ```bash
   python3 scripts/validar_prompt.py "06 legislativo/prompt_13_registro_de_recibido.md"
   ```

   Termina con una línea `N revisados · F fallos · A avisos · salida S`. `salida 0`: conforme; `1`: solo avisos (por
   ejemplo `L01 más de 200 líneas`, que hoy tiene el 13 y se tolera); `2`: hay fallos, que se corrigen antes de
   seguir. Sin la biblioteca Calibre a mano, `--sin-calibre` (avisa que no comprobó las fuentes).
4. Comprobar que el ejemplo del prompt se sigue leyendo bien:

   ```bash
   ( cd ~/Documents/qillqa/backend && .venv/bin/python -m pytest -q tests/test_pegado_prompts.py tests/test_catalogo_prompts.py )
   ```

   El 2026-11-14: `59 passed`. Esta prueba toma el bloque de la sección «Ejemplo» de cada prompt y lo pasa por el
   esquema: si falla, el bloque que el prompt enseña ya no es el que Qillqa acepta.
5. Fusionar en `main` de `prompts` y regenerar sus índices: `python3 scripts/generar_readme.py --aplicar`.

## Cambiar el bloque (una clave nueva o distinta)

Ejemplo real: el 2026-11-14 el registro de recibidos ganó `tipo_caso`. Fue la versión 13 del esquema
`documento-recibido` y la 5.5.0 del prompt 13.

1. Ramas en `prompts` y en `qillqa` (y en el módulo que use el dato, si guarda algo nuevo).
2. **El esquema primero**: en `qillqa/backend/app/esquemas/pegado/documento-recibido.yml`, la clave nueva bajo
   `campos:`, con `etiqueta`, `tipo` y `destino` (el campo del formulario, o `null` si solo se muestra), y subir su
   `version`. Una clave que el esquema no conoce **se avisa y se ignora** al pegar.
3. **El prompt después**: la clave en su «Formato de salida» y en su «Ejemplo», la `version` del bloque igual a la del
   esquema, y la `version:` del frontmatter con un **menor** (`5.4.0` → `5.5.0`). Si quita o renombra una clave, un
   **mayor**: las respuestas viejas que alguien tenga guardadas dejarán de leerse.
4. **El registro**: la fila del consumidor en `prompts/docs/arquitectura.md` §6, con la versión nueva y la fecha.
5. Verificar con las órdenes de los pasos 3 y 4 de arriba, y en la instancia de prueba: copiar el prompt desde la
   pantalla, pegar un resultado con la clave nueva y ver que la tabla de diferencias la muestra.
6. Publicar **en este orden**: el módulo que guarda el dato, después `qillqa` (el esquema; necesita reiniciar la
   API), y al final `prompts`. Al revés, durante unos minutos el equipo copiaría un prompt que pide una clave que
   Qillqa todavía descarta.

## Un prompt nuevo que Qillqa debe leer

Además de lo anterior: el esquema nuevo en `esquemas/pegado/<tipo>.yml` (su `prompt:` es la ruta del archivo en el
repositorio de prompts), y su categoría en el catálogo, `qillqa/backend/app/esquemas/catalogo.yml`, para que la
pantalla lo ofrezca (`backend/tests/test_catalogo_prompts.py` comprueba que el catálogo se arme de los esquemas). Si la ruta del
`prompt:` está mal escrita, nada falla al arrancar: la pantalla muestra el prompt como «no disponible». Compruébelo en
la web de prueba: el botón de copiar el prompt debe traer el texto completo. Cómo se escribe un prompt
(las ocho secciones, las fuentes) es materia del repositorio `prompts`: `prompts/docs/usar-un-prompt.md` y la
normativa de prompts (`meta/programa/04-normativa/normativa-prompts.md`).
