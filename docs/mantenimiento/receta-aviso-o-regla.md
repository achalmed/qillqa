---
tipo: doc
titulo: "Receta: un aviso nuevo en el chat o en Telegram, con una regla o con un evento nuevo"
estado: activo
creado: 2026-11-14
genero: guia
---
# Receta: un aviso nuevo en el chat o en Telegram, con una regla o con un evento nuevo

Un aviso automático tiene tres piezas: un **evento** (algo que pasó: `entrada.registrada`), una **regla** (cuando pasa
eso, publicar tal texto en tal tema) y el **tema** del chat, que el puente de Telegram copia al grupo. La explicación
está en `docs/arquitectura.md` §24; cómo se usa la pantalla, en `docs/manual-de-uso.md` §Reglas.

Antes de escribir código, vea en qué caso está:

| quiero | caso |
|---|---|
| avisar de algo que ya tiene evento (un recibido nuevo, un documento numerado, una tarea asignada) | A, sin código |
| cambiar el texto o el tema de un aviso que ya sale | A, sin código |
| avisar de algo que hoy no emite ningún evento | B, con código |

La lista de eventos que existen, con los datos que trae cada uno, es `VOCABULARIO` en
`backend/app/servicios/eventos_sistema.py`; en la web, Administración → Reglas la muestra al crear una regla.

## A. Una regla, sin código

1. En la **web de prueba** (`instancia-de-prueba.md`), Administración → Reglas → nueva regla.
2. Elija el evento, la condición (por ejemplo, `atencion` igual a `urgente`; vacía, siempre), la acción `publicar` y el
   destino (un tema del chat, `canal:<clave>`). El texto es una plantilla: lo que va entre llaves se reemplaza por el
   dato del evento. La regla de fábrica de la Mesa de Partes dice:

   ```text
   Nuevo recibido de {remitente}: «{asunto}» · {atencion} · plazo {plazo}
   ```

   Los nombres válidos son los `campos` del evento en el vocabulario, en minúsculas y con `_`. Si un dato llega vacío,
   se quita entero el tramo que lo contiene (los tramos van separados por « · »): sin plazo, el aviso termina en
   «… · urgente», sin un «plazo » colgando (`plantilla` en `eventos_sistema.py`).
3. Provoque el evento en la prueba (registre un recibido) y mire el tema del chat. Si la prueba tiene su grupo de
   Telegram (`TELEGRAM_PRUEBA_*`), el aviso sale también allí.
4. Si se ve bien, repita la regla en producción desde la misma pantalla. Una regla se apaga con su interruptor: no
   hace falta borrarla.

Para ver cómo queda un tema con datos reales sin esperar un evento, `POST /api/reglas/muestras?temas=<clave>` manda
una muestra y `DELETE` con lo mismo la retira; `simular=true` dice qué saldría, sin enviar (manual de uso §Bot de
Telegram).

## B. Un evento nuevo, con código

Ejemplo: avisar cuando un recibido cambia de responsable dentro de la Mesa de Partes (Punku).

1. **Emitirlo** donde pasa el hecho, dentro de la misma transacción que lo guarda. En Punku, con
   `../punku/punku/eventos.py`:

   ```python
   from punku import eventos as punku_eventos
   punku_eventos.emitir(sesion, "entrada.reasignada", f"entrada:{e.id}",
                        {"asunto": e.asunto, "responsable_id": e.responsable_id}, usuario_id=usuario.id)
   ```

   No hace commit: se guarda con el cambio o no se guarda, y sale por la bandeja del módulo a lo sumo dos segundos
   después. El nombre va como `<cosa>.<qué le pasó>`, en participio. En el anfitrión se usa `emitir_seguro` del mismo
   `eventos_sistema.py`.
2. **Que alguien lo oiga**: el núcleo ya escucha `entrada.*` (lista `eventos=` del núcleo en
   `backend/app/plataforma.py`). Un prefijo nuevo (`convenio.*`) hay que agregarlo ahí; si no, el bus lo da por
   entregado sin que nadie lo oiga y la regla nunca sale. Así se perdió `pl.parte_estado` hasta el 2026-11-12.
3. **Ofrecerlo a las reglas**: una línea en `VOCABULARIO`, con qué dice y qué campos trae:

   ```python
       "entrada.reasignada": {"que": "Un recibido cambió de responsable", "campos": ["asunto", "responsable_id"]},
   ```

4. **Si debe salir siempre**, una regla de fábrica en la lista `FABRICA` del mismo archivo (con su `de_fabrica`, una
   clave única). Se siembra una sola vez; si alguien la borra, no vuelve.
5. **Probar**:

   ```bash
   ( cd ~/Documents/qillqa/backend && .venv/bin/python -m pytest -q tests/test_eventos_cableados.py tests/test_eventos_sistema.py )
   ```

   El 2026-11-14: `17 passed`. `test_eventos_cableados.py` lee el código de cada módulo y falla si un evento que se emite
   no lo oye nadie, o si el vocabulario ofrece uno que nadie emite. Las pruebas se corren **desde `backend/`**: desde
   otra carpeta responden `ModuleNotFoundError: No module named 'app'` y `2 errors`, que no es un fallo del código.
6. En la instancia de prueba, provocar el hecho y ver el aviso. Publicar el módulo antes que Qillqa.

## Lo que el bot nunca publica

Los chats directos, «Mis notas», los grupos privados y los temas archivados no salen a Telegram, en ningún sentido. La
regla vive en un solo lugar, `es_tema_publico` de `../rimay/rimay/telegram.py`: un aviso a un tema privado se queda en
Qillqa. Una entidad de aviso de más de 40 caracteres se guarda vacía y el aviso se repite (`diagnostico.md` §El bot).
