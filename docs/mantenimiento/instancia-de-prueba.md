---
tipo: doc
titulo: "Probar un cambio en la instancia de prueba, sin tocar producción"
estado: activo
creado: 2026-11-14
genero: guia
---
# Probar un cambio en la instancia de prueba, sin tocar producción

La instancia de prueba es una segunda Qillqa en la misma laptop, con sus propias bases (`qillqa_prueba`,
`qillqa_prueba_<módulo>`), sus propias carpetas (en `~/.local/state/qillqa-prueba`) y sin salida al mundo: sin
OpenProject, sin el grupo de Telegram del despacho y sin los enlaces públicos. Todo cambio se mira ahí antes de
publicarlo.

| pieza | producción | prueba |
|---|---|---|
| API | 8000 | 8010 |
| edición simultánea | 8001 | 8011 |
| web | 5173 (compilada) | 5198 (modo desarrollo, se lanza aparte) |
| cuenta | la de cada persona | `prueba`, con la clave de `~/.local/state/qillqa-prueba/clave_admin` |

## Entrar desde Administración

En la laptop del despacho, abra **Administración → Entorno de prueba**. Arriba dice qué responde ahora mismo: si está
todo arriba, el botón abre la otra pestaña en el acto; si falta alguna pieza, la nombra y el botón la arranca.
Active **Arranque automático** y pulse **Iniciar sesión en Qillqa de prueba**.
El botón comprueba la API, la edición simultánea y la web, y arranca los servicios de prueba que faltan.
Desde frío eso tarda: mientras trabaja se ven los segundos que van y la pieza que todavía falta, y si no lo consigue
se lee en la pantalla el motivo que dio el guion (por ejemplo, «La web de prueba no respondió.»).
Para usar la terminal, desactive el interruptor y pulse **Copiar** junto al comando que necesite. La preferencia se guarda para su cuenta en ese navegador.
La nueva pestaña abre el formulario de la cuenta `prueba`. El arranque manual se describe a continuación.

## Copiar un documento real a la prueba

Desde el propio documento: en Gestión documental, abra el documento y, en **Más acciones** (⋮), pulse **Copiar a prueba**
(solo lo ve el dueño del sistema, y nunca dentro de Qillqa de prueba; vale también en el espacio personal). Lo copia a la
base de prueba (`app/servicios/pasar_a_prueba.py`; el ítem es la pieza `prueba.CopiarDocumento` de `anfitrionWeb.ts`): número,
contenido, versiones, observaciones y su carpeta entera (PDF y adjuntos) bajo `$ESTADO/docs` (o `$ESTADO/personal`).
De producción solo se lee. Las cuentas pasan a la de prueba con el mismo usuario o a «prueba»; el borrador vivo y la
edición simultánea empiezan de cero. Copiar otra vez el mismo documento reemplaza su copia y lo hecho sobre ella. La
base de prueba debe existir: si nunca se levantó, primero `--asegurar`. Si el documento ya tiene copia, el ítem dice
**Volver a copiar a prueba** y pide confirmar; al terminar ofrece **Abrir la copia**.

## Antes de empezar: ¿ya está corriendo?

Otras sesiones de trabajo la usan a la vez. Mírelo antes de lanzarla:

```bash
curl -s -m 3 http://127.0.0.1:8010/api/health ; echo
ss -ltnp | grep -E ':(8010|8011|5198) '
```

Si responde `{"api":"ok","base_de_datos":"ok"}`, ya está arriba: úsela tal cual. Relanzarla corta a quien la esté
usando. Mire también cuántas conexiones tiene abiertas PostgreSQL, porque el tope es 100 y cada API ocupa varias:

```bash
docker exec qillqa-db-1 psql -U qillqa -d qillqa -Atc "SELECT count(*) FROM pg_stat_activity"
```

Por encima de 80, no lance otra API: cierre primero las de prueba que nadie usa (`diagnostico.md` §too many clients).

## Levantarla

```bash
cd ~/Documents/qillqa
scripts/instancia_prueba.sh
```

Para esta guía no se relanzó (estaba en uso por otras sesiones); lo que sigue es lo que imprime el guion. Qué esperar,
en unos 20 segundos: `API de prueba en http://127.0.0.1:8010 — usuario «prueba», clave en …` y la línea
de la edición simultánea. La primera vez crea las bases de prueba y la clave. Si dice `Alto: … no apunta a una base
de prueba; la prueba no arranca para no tocar producción.`, el guion encontró una base de producción en el entorno y
se negó a seguir: es la protección que nació del incidente del 2026-10-22 (`docs/decisiones.md`); no la rodee.
Si dice `La API de prueba no respondió`, el porqué está en `~/.local/state/qillqa-prueba/api.log`.

La API de prueba corre el código de la carpeta desde la que se lanzó el guion (aquí, `~/Documents/qillqa` y los
módulos de `~/Documents`). Para probar el código de una rama, esa rama tiene que estar en esas carpetas, o hay que
lanzar una API privada desde el worktree (`docs/desarrollo.md`).

## Abrir la web de prueba

En otra terminal:

```bash
cd ~/Documents/qillqa/frontend
VITE_API_PROXY=http://127.0.0.1:8010 VITE_COLAB_PROXY=ws://127.0.0.1:8011 npm run dev -- --port 5198 --strictPort
```

En un segundo responde `VITE … ready` y la dirección `Local: http://localhost:5198/`; la primera carga en el navegador
tarda más, porque Vite prepara las librerías (`Re-optimizing dependencies`). Para comprobar que llega a la API de
prueba: `curl -s http://127.0.0.1:5198/api/health` debe responder `{"api":"ok","base_de_datos":"ok"}` (ensayado el
2026-11-14 en el puerto 5299, para no chocar con el 5198 de otra sesión).

Desde la laptop, en **Administración → Entorno de prueba**, pulse **Iniciar sesión en Qillqa de prueba**. Se abre otra pestaña con el usuario `prueba` seleccionado. También puede abrir `http://localhost:5198`. Entre con `prueba` y la clave (`cat ~/.local/state/qillqa-prueba/clave_admin`). Los
cambios de la web se ven al guardar el archivo, sin compilar. Un cambio en un módulo (`../<módulo>/web`) no se ve
hasta reiniciar este servidor (`Ctrl+C` y la misma orden). Si la página dice «El sistema está tardando en abrir» con
`createTheme_default is not a function` en la consola del navegador, es el preempaquetado de Vite, no su cambio:
`diagnostico.md` §La web de prueba no abre.

**Nunca `npm run build` en `~/Documents/qillqa/frontend`**: compila sobre `frontend/dist`, que es lo que sirve
producción, y publica al instante.

## Ver un cambio del servidor

La API de prueba no se recarga sola. Tras cambiar un `.py`, relance el guion (`scripts/instancia_prueba.sh`): detiene
la anterior por su puerto y levanta otra con el código nuevo. Para saber si la que corre es anterior a su cambio,
compare su hora de arranque con la del último commit:

```bash
ps -o lstart= -p "$(ss -ltnp | grep ':8010 ' | grep -oP 'pid=\K[0-9]+')"
git -C ~/Documents/<módulo> log -1 --format=%cd
```

## Detenerla o empezar de cero

```bash
scripts/instancia_prueba.sh --detener   # apaga la API, la edición simultánea y el estudio de prueba
scripts/instancia_prueba.sh --limpia    # BORRA las bases de prueba y la clave, y las crea de nuevo
```

`--limpia` borra lo que otras sesiones hayan dejado en la prueba (cuentas, documentos, casos): pregunte antes. La web
de prueba se detiene con `Ctrl+C` en su terminal.

## Telegram de prueba

Si el `.env` trae `TELEGRAM_PRUEBA_TOKEN` y `TELEGRAM_PRUEBA_CHAT`, la prueba habla con un **segundo bot** en un
**grupo de prueba**; si no, la prueba va sin Telegram. Nunca usa el bot ni el grupo del despacho (manual de uso,
§Bot de Telegram, «El grupo de prueba, con su propio bot»).
