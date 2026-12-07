---
tipo: readme
estado: activo
---
# capacitacion/ — el taller «Qillqa · Capacitación del equipo»

Material **vigente** para capacitar a todo el equipo del despacho en el sistema completo:
69 láminas en ocho actos, con tres casos prácticos, ocho comprobaciones y ocho anexos.
A diferencia de `../historial/exposicion-2026-09-04/`, que es un acto pasado y no describe el
sistema de hoy, esto se mantiene al día: si el sistema cambia, cambia el guion y se reconstruye.

`presentacion-qillqa.html` es un **archivo único y autocontenido**: se abre con doble clic, sin
servidor y sin internet. No lleva fuentes incrustadas (usa la del sistema operativo, la misma de
la web de Qillqa).

## Estructura

| carpeta o archivo | qué es | dueño / generador |
|---|---|---|
| `presentacion-qillqa.html` | la presentación, con las notas del expositor inyectadas | `scripts/construir_guion.py` |
| `guion/` | los tramos del guion (`01_…` a `08_…`), lo único que se edita a mano | este repo |
| `guion/99_logistica.md` | lo que el expositor hace antes y después; **no** es guion de una lámina | este repo |
| `guion_orador.md` | el guion ensamblado, para leer o imprimir (generado; no se edita) | `scripts/construir_guion.py` |

## Qué cubre

| acto | qué | láminas |
|---|---|---|
| — | Encuadre: objetivos y reglas del taller | 1–3 |
| I | Por qué existe Qillqa; el menú principal; los veinte módulos; el día de cada puesto | 4–11 |
| II | Entrar, la app del celular, los cuatro controles y Qinti | 12–17 |
| III | Lo que llega: registrar, las cinco salidas, casos y CUI, la mesa virtual | 18–25 |
| IV | Lo que sale: la ruta de ocho pasos, el editor, generar, observar, la bandeja | 26–37 |
| V | Lo que se produce: el Taller, proyectos de ley y la Semana | 38–46 |
| VI | Lo que sostiene: tareas, rendición, directorio, prensa, Raphi, datos y chat | 47–55 |
| VII | Las siete reglas de oro, lo que Qillqa **no** hace, y el cierre | 56–61 |
| — | Anexos: estados, puestos, topes, atajos, glosario, pendientes y fuentes | 62–69 |

El taller está pensado para **dos horas**. En la presentación no hay tiempos escritos a propósito
(Edison, 2026-12-01): el ritmo lo lleva el expositor, y si va con retraso, el orden de recorte
está en `guion/99_logistica.md`. Se recortan láminas, nunca se acelera el habla.

## Exponer con dos pantallas

1. Conectar el proyector y **extender** el escritorio (no duplicarlo: duplicado, el público vería el guion).
2. Abrir la presentación y pulsar **`S`** (o el botón «⧇ Dos pantallas»): esta ventana pasa a ser el
   tablero del expositor y se abre otra con la presentación limpia (Firefox bloquea las ventanas
   abiertas desde el teclado: usar el botón o el enlace del aviso).
3. Arrastrar la segunda ventana al proyector y pulsar **`F`**.
4. Avanzar desde el tablero (flechas, `Espacio` o el mando): la lámina cambia en las dos.
5. Las piezas que se pulsan (el menú de módulos, la ruta del trámite, los puestos, la bandeja y los
   casos) se manejan **en la ventana del proyector**: lo que se pulsa ahí es lo que ve la sala.

Teclas: `C` cronómetro del expositor · `B` (o `.`) pantalla del público en negro · `↑` `↓` desplazan
el guion · `+` `−` tamaño de letra · `I` índice · `T` tema claro u oscuro · `1`–`8` saltar a un acto ·
`G` guion sobre la lámina (sin proyector). La ventana de la audiencia (`?rol=audiencia`) no puede
mostrar el guion: botón oculto, tecla `G` inactiva y notas bloqueadas por CSS.

## Regenerar

```bash
python3 scripts/construir_guion.py              # reconstruye guion_orador.md y las notas (idempotente)
python3 scripts/construir_guion.py --revisar    # solo verifica: avisa de láminas sin guion
```

El mismo generador sirve a las demás presentaciones del repo (`PRESENTACIONES` en el script):
`construir_guion.py exposicion` construye la del 2026-09-04, y `--todas`, las que existan.

## Cómo está hecha, y por qué así

- **Una lámina no resume una pantalla: la reproduce y la hace funcionar** (Edison, 2026-12-01:
  «está llena de cajas y cuadros… tienes que mostrar lo que se va a decir»). El menú principal, la
  bandeja, el editor con su PDF al lado, la ficha de un recibido, el celular y la página pública
  están dibujados con las medidas de `frontend/src/diseno.ts` y los colores de `paleta.ts`. Así, el
  lunes el equipo **reconoce** lo que vio en vez de tener que traducirlo.
- **Las escenas se mueven solas al entrar**: el archivo entra volando y la ficha se llena campo por
  campo, el contador asigna el número y el sello «S/N» se va, dos cursores con nombre escriben en
  la misma frase, las cifras del informe suben desde lo registrado. El motor está en el último
  `<script>` del archivo y el contrato del HTML (`data-paso`, `data-escribir`, `data-contar`) está
  documentado ahí: una lámina nueva no necesita JavaScript nuevo.
- **Los colores son los de la web de Qillqa** (`frontend/src/paleta.ts`), no los de la marca: la
  capacitación enseña pantallas. El vino y el dorado de la identidad siguen en el marco LaTeX y en
  los PDF. Dos temas con los mismos roles, claro y oscuro; el claro es el de sala iluminada e
  impresión. El **papel** es la única superficie fija del archivo: un PDF no tiene modo oscuro.
- **El titular de cada lámina es una oración que afirma**, y la lámina la sostiene con evidencia
  visual (formato aserción-evidencia). Lo que se dice va en el guion, **aparte**.
- **El color nunca es el único código.** Los estados llevan su nombre escrito junto al punto, y el
  resultado de una comprobación se marca con palabra y símbolo (✓ ✕), no solo con verde y rojo.
- **Cada funcionalidad trae su caso práctico**: una situación concreta del despacho, resuelta en la
  pantalla. Además hay tres casos largos que se recorren paso a paso.
- **Nada se inventó.** Cada afirmación sale de la documentación del repo; la lámina 69 lista de
  dónde. Si algo contradice a `../manual-de-uso.md`, manda el manual y se corrige el guion.
- El marco (navegación, índice, dos pantallas, cronómetro del expositor) es el de
  `../historial/exposicion-2026-09-04/`, generalizado a ocho actos: así el equipo conserva las
  teclas que ya aprendió.

## Mantenerla al día

Cuando el sistema cambie, se corrige **el tramo del guion y la lámina**, y se reconstruye. Lo que
más envejece: la lámina 68 (lo que todavía no está, que sale de `../../estado.md` §Por hacer), los
topes del anexo 3 y el catálogo de módulos de la lámina 8 (la tabla `MODULOS` del último `<script>`;
mandan `backend/app/servicios/modulos.py` y `frontend/src/navegacion.ts`).
