---
tipo: doc
titulo: "Las pruebas: qué comprueba cada suite, cómo se corre y cómo se lee un fallo"
estado: activo
creado: 2026-11-14
genero: referencia
---
# Las pruebas: qué comprueba cada suite, cómo se corre y cómo se lee un fallo

Las cifras de «resultado sano» se midieron el 2026-11-14 en esta laptop; cambian cuando se agregan pruebas, así que lo
que importa es la última línea: `passed` sin `failed`.

## Suites

| suite | qué comprueba | orden (desde la carpeta indicada) | tarda | resultado sano |
|---|---|---|---|---|
| backend de Qillqa | el anfitrión y la frontera con cada módulo, sin base de datos | `qillqa/`: `( cd backend && .venv/bin/python -m pytest -q tests )` | 1 min 30 s | `798 passed, 27 skipped` |
| una prueba sola | lo mismo, de un archivo | `qillqa/`: `( cd backend && .venv/bin/python -m pytest -q tests/test_pegado.py )` | segundos | `N passed` |
| la foto de la API | que ninguna ruta, pantalla ni menú desaparezca o cambie de acceso | `qillqa/`: `( cd backend && .venv/bin/python -m tests.linea_base )` | segundos | líneas `NUEVA` (lo agregado) y ninguna `PIERDE` (lo que desapareció); la prueba `test_linea_base.py` corre con el backend |
| el recorrido | contra la instancia de prueba viva: cada consulta (ninguna 5xx) y nueve flujos de punta a punta | `qillqa/`: `( cd backend && .venv/bin/python -m tests.recorrido --solo barrido )` | 2 min 25 s | `262 consultas … 0 fallos` y `Recorrido en verde.` |
| tipos de la web | que el código de la web del anfitrión y de los módulos encaje | `qillqa/frontend`: `./node_modules/.bin/tsc --noEmit -p . ; echo "salida=$?"` | 1 min 50 s la primera vez | nada impreso y `salida=0` |
| pruebas de la web | la lógica pura de la web (claves, columnas, avisos…) | `qillqa/frontend`: `node --test --experimental-strip-types pruebas/*.test.ts` | 3 s | `# pass 144` y `# fail 0` |
| un módulo | el módulo solo | `<módulo>/`: `.venv/bin/python -m pytest -q tests` | Punku, 25 s | Punku: `502 passed` |
| la web de un módulo | su lógica pura | `<módulo>/`: `node --test --experimental-strip-types web/pruebas/*.test.ts` | segundos | `# fail 0` |
| el marco documental | que las plantillas de todos los tipos compilen a PDF | `qillqa/`: `make -C ../qillqasqa/marco_documental plantillas` | 4 min 30 s | trece `[ok] PDF generado` y sale sin `Error` |
| los prompts | la forma y las fuentes de un prompt | `prompts/`: `python3 scripts/validar_prompt.py "<ruta del prompt>"` | segundos | `salida 0` (o `1` solo con avisos) |
| el contrato de pegado | que el ejemplo de cada prompt se lea con su esquema | `qillqa/`: `( cd backend && .venv/bin/python -m pytest -q tests/test_pegado_prompts.py )` | 15 s | `59 passed` (con el catálogo) |
| la documentación | la normativa de archivos del repositorio | `~/Documents`: `python3 core/archivos.py validar qillqa` | segundos | la línea final con `0 fallos` |
| el índice de `docs/` | que `docs/README.md` esté al día | `~/Documents`: `python3 core/docs.py verificar qillqa` | segundos | sale 0 sin texto |

Las pruebas de Python se corren **desde la carpeta `backend/`** (o la raíz del módulo). Desde otra, todas responden
`ModuleNotFoundError: No module named 'app'` y `N errors`: no es un fallo del código.

El validador de archivos y `core/docs.py` se corren **desde `~/Documents`**. Con otra ruta el validador dice
`0 archivos revisados` y sale 0: es un falso verde.

## Pruebas que vigilan algo en particular

| prueba | vigila | si falla |
|---|---|---|
| `backend/tests/test_capacidades_en_uso.py` | que cada capacidad que se usa esté declarada en el manifiesto | un módulo pide algo que no declaró en `necesita` o `aprovecha`; o se fusionó Qillqa antes que el módulo que lo provee |
| `backend/tests/test_eventos_cableados.py` | que todo evento emitido tenga quién lo oiga, y todo evento del vocabulario quién lo emita | `receta-aviso-o-regla.md` §B |
| `backend/tests/test_linea_base.py` | que nada desaparezca de la API ni de la web | si se retiró algo a propósito, rehacer la foto: `( cd backend && .venv/bin/python -m tests.linea_base --aplicar )` y explicar el diff en el commit |
| `backend/tests/test_nombre_viejo.py` | que el nombre anterior del sistema no vuelva | desde un worktree falla siempre (`diagnostico.md` §Una prueba falla solo desde un worktree) |
| `backend/tests/test_acerca.py` | que el `CHANGELOG.md` se pueda leer para «Acerca de» | una fusión rompió la forma del changelog |
| `../punku/tests/test_tipologia.py` (Punku) | que la tipología no cite perfiles ni casos que no existen | lo dice con el nombre del tipo |

## Cómo leer un fallo de pytest

Una corrida con un fallo termina así:

```text
FAILED tests/test_nombre_viejo.py::test_el_nombre_viejo_no_vuelve - Assertion...
1 failed, 798 passed, 27 skipped, 26 warnings in 84.38s (0:01:24)
```

- `backend/tests/test_nombre_viejo.py` es el archivo; `test_el_nombre_viejo_no_vuelve`, la función. Para correr solo esa:
  `( cd backend && .venv/bin/python -m pytest -q "tests/test_nombre_viejo.py::test_el_nombre_viejo_no_vuelve" )`.
- Más arriba, el bloque de esa prueba muestra la línea que falló, marcada con `>`, y debajo líneas con `E` que dicen
  qué se esperaba y qué llegó. Ejemplo real:

  ```text
  E       assert ['El tipo «es...e no existe.'] == []
  E         Left contains one more item: 'El tipo «esquela» usa el perfil «perfil_que_no_existe», que no existe.'
  ```

  Se lee: se esperaba una lista vacía (`[]`, ningún error) y llegó un error, que dice exactamente qué corregir.
- `-x` detiene la corrida en el primer fallo; `-v` muestra cada prueba por nombre; `-k palabra` corre solo las que
  tienen esa palabra en el nombre.
- Los `warnings` (avisos) no son fallos. Los `InsecureKeyLengthWarning` vienen de la clave corta que las pruebas usan
  a propósito (`JWT_SECRET=prueba`).
- `skipped` es una prueba que se salta sola porque le falta algo de esta máquina (un repositorio hermano, una
  herramienta): no es un fallo.

## Antes de dar por bueno un cambio

- Las pruebas del repositorio que tocó (backend de Qillqa o del módulo).
- Si tocó la web, `tsc` con `salida=0`, **después de la última edición**.
- Si tocó un contrato entre módulos (un manifiesto, una capacidad), las del backend de Qillqa: ahí viven las de
  frontera (`test_<módulo>.py`, `test_capacidades_en_uso.py`).
- Si tocó el marco LaTeX, las plantillas y un documento real recompilado en la prueba.
- Si tocó documentación, el validador y `core/docs.py verificar`.
- El cambio visto en la instancia de prueba, a lo ancho de computadora y de celular.
