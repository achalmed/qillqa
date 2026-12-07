---
tipo: doc
titulo: "Diagnóstico por síntoma: qué mirar y qué hacer cuando algo falla"
estado: activo
creado: 2026-11-14
genero: referencia
---
# Diagnóstico por síntoma: qué mirar y qué hacer cuando algo falla

Cada entrada dice el síntoma tal como se ve, qué mirar primero, las causas que ya pasaron (con su fecha) y qué hacer.
Las órdenes se corren desde `~/Documents/qillqa`. Antes de reiniciar nada en horario de trabajo, `operar.md` §Saber
quién está trabajando. Los problemas de uso (contraseñas, enlace, PDF que tarda) están en `docs/manual-de-uso.md`
§Problemas comunes.

## La API no responde

**Se ve así:** la web dice «sin conexión» o «No se pudieron cargar los documentos»; `curl -s -m 3
http://127.0.0.1:8000/api/health` no imprime nada.

**Mirar:** `ss -ltnp | grep ':8000 '` (¿hay alguien escuchando?) y `tail -50 logs/api.log`.

| lo que dice `logs/api.log` | causa | qué hacer |
|---|---|---|
| `ErrorDeMontaje` con una lista de causas | un manifiesto mal escrito, dos módulos que ofrecen la misma capacidad, o una capacidad que se `necesita` y nadie ofrece (`mapa-del-sistema.md` §Tiqsi) | corregir el manifiesto que nombra; si vino de una fusión reciente, revertirla (`git revert -m 1 <commit>`) y relanzar |
| `ModuleNotFoundError: No module named '<módulo>'` | el venv perdió un módulo instalado en modo editable | `backend/.venv/bin/pip install --no-deps -e ../<módulo>` y relanzar |
| `Waiting for application startup.` y nada más | la API nueva espera a que la vieja suelte la base: sus migraciones no pueden alterar una tabla que la vieja tiene tomada (2026-10-24) | cerrar la API vieja por su número de proceso (`operar.md` §Detener una pieza) y relanzar `./iniciar.sh` |
| `address already in use` | otra API ocupa el puerto 8000 | `ss -ltnp \| grep ':8000 '`, confirmar con `ps` y `readlink /proc/<pid>/cwd`, detenerla |
| `too many clients` | PostgreSQL llegó a su tope de conexiones | ver «too many clients», abajo |
| el registro está vacío o es de horas atrás | la API ni empezó: falló el arranque antes | `tail -30 logs/arranque.log`; y `./entorno.sh --comprobar` (cada línea debe decir `existe`) |

Si el `.env` tiene un valor con espacios sin comillas, `iniciar.sh` se corta al leerlo. Se comprueba sin arrancar nada:

```bash
bash -c 'source entorno.sh && qillqa_cargar_env && echo bien'
```

Sano, responde `bien`. Con el error, nombra la línea y la palabra suelta: `line 12: dos: command not found` quiere
decir que en la línea 12 hay un `CLAVE=uno dos` sin comillas. Un valor con espacios va entre comillas simples
(`VITE_NOMBRE_DESPACHO='Despacho de …'`). El `bash -c` hace falta: `entorno.sh` es de bash y, cargado directo en la
terminal de esta laptop (zsh), no define sus variables.

Si `iniciar.sh` dice `Otro arranque lleva 15 minutos en curso`, otro arranque tiene tomado el candado: `lsof
.iniciar.lock` dice quién; con el sistema arriba no debe listar a nadie.

## Error 500

**Se ve así:** una acción concreta falla con «Error del servidor»; o todo falla a la vez.

**Mirar:** `grep -n -B2 -A25 "Traceback" logs/api.log | tail -60`. La última línea del bloque es la causa (por
ejemplo `AttributeError: 'ConfigPunku' object has no attribute 'region_despacho'`) y las de arriba dicen en qué
archivo y línea pasó.

- **Una sola acción falla**: es un error de código en esa pantalla. El archivo del traceback dice en qué módulo
  buscar. Reprodúzcalo en la instancia de prueba antes de arreglarlo.
- **Falló justo después de fusionar en `main`, sin reiniciar** (2026-11-09): la API vieja cargó del disco una parte del
  código nuevo y la mezcló con lo viejo que tenía en memoria. Se arregla con el reinicio (`operar.md` §Publicar). Por
  eso se fusiona solo cuando se va a publicar en seguida.
- **Todo da 500 con la API viva** y el registro dice `QueuePool limit of size 5 overflow 10 reached` (2026-10-24):
  las peticiones esperan una fila bloqueada y retienen sus conexiones hasta agotar las de la API. Ver quién bloquea a
  quién en la base del módulo (Gestión documental, en el ejemplo):

  ```bash
  docker exec qillqa-db-1 psql -U qillqa -d qillqa_qillqasqa -c \
    "SELECT pid, pg_blocking_pids(pid) AS bloqueado_por, state, left(query, 60) FROM pg_stat_activity
     WHERE cardinality(pg_blocking_pids(pid)) > 0"
  ```

  Sin filas: no hay cadena. Con filas, cerrar una conexión no basta (la siguiente repite el ciclo): cerrar la API por
  su número de proceso y relanzar.
- **Con el proxy delante, una API caída también se ve como 500** en el navegador: si `curl …/api/health` no responde,
  el problema es «La API no responde».

## «too many clients» (el tope de conexiones de PostgreSQL)

**Se ve así:** en `logs/api.log` o al lanzar una API de prueba, `FATAL: sorry, too many clients already`; la API nueva
no arranca, aunque producción siga respondiendo.

**Por qué pasa:** PostgreSQL admite 100 conexiones (`max_connections`). Cada API abre un grupo de conexiones por cada
base que usa (la principal y una por módulo), y cada grupo puede crecer hasta 15. Tres o cuatro APIs de prueba
olvidadas bastan: el 2026-11-14 a las 14:50 se llegó a 100/100, con la 8010 ocupando 34, producción 28 y dos APIs de
prueba de otras sesiones 21 y 17.

**Mirar:**

```bash
docker exec qillqa-db-1 psql -U qillqa -d qillqa -Atc "SELECT count(*) FROM pg_stat_activity"
docker exec qillqa-db-1 psql -U qillqa -d qillqa -c "SELECT datname, count(*) FROM pg_stat_activity
  WHERE datname IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 10"
pgrep -af "[u]vicorn app.main"
```

La última lista cada API con su `--port`. Producción es la 8000; la 8010 es la prueba común; las demás son APIs
privadas de alguna sesión.

**Qué hacer:** detener las APIs de prueba que nadie usa, una por una y por su número de proceso (`operar.md` §Detener
una pieza), empezando por las que lleven más tiempo sin uso (`ps -o pid,lstart,args`). Nunca la 8000. No se sube
`max_connections` sin decidirlo con Edison: cada conexión gasta memoria de la laptop.

## La web no compila

**Se ve así:** `iniciar.sh` termina con «No se pudo compilar la interfaz», o la web sigue con la versión anterior.

**Mirar:** `grep -n "error TS" logs/web-build.log | head`. Cada línea dice archivo, línea, columna y el problema:
`src/componentes/X.tsx(42,7): error TS1117: An object literal cannot have multiple properties with the same name.`

- **Un error de tipos**: corregirlo en el archivo y la línea indicados, revisar con `tsc` (`02-python-node-docker.md`
  §3) y relanzar. El 2026-10-29 un `lineHeight` repetido, agregado después del último `tsc`, dejó la web caída tres
  minutos: corra `tsc` **después** de la última edición.
- **`tsc` no dice nada pero algo falla**: mire su número de salida (`echo "salida=$?"`) y que `frontend/node_modules`
  sea una carpeta: `stat -c %F frontend/node_modules` debe decir `directory`. Un enlace roto hace callar a `tsc`
  (2026-10-31).
- **Un módulo nuevo en `frontend/package.json`**: `iniciar.sh` reinstala; si no, `( cd frontend && npm install )`.

## La página vieja en el navegador

**Se ve así:** alguien no ve un cambio ya publicado, o ve un PDF viejo.

- **La web vieja**: la aplicación queda guardada en el navegador (el *service worker*) para abrir sin red. Recargar
  con `F5`; en el celular, «Reparar la aplicación» en la pantalla de carga (no borra datos). Para todos a la vez:
  `scripts/aviso.sh "Llegó una actualización: recargue la página." --accion recargar`.
- **La web no se recompiló**: `iniciar.sh` no compila si la huella de la interfaz no cambió (`La interfaz no cambió
  desde su última compilación`). `QILLQA_COMPILAR=1 ./iniciar.sh` obliga.
- **Un PDF viejo**: todo archivo debe salir por `enviar_archivo` (`backend/app/api/archivos.py`), que manda las
  cabeceras de caché. Un endpoint nuevo con un `FileResponse` suelto vuelve a servir PDF viejos (2026-09-08).

## El bot de Telegram no envía

**Mirar:** `scripts/telegram.sh comprobar`. Solo lee: dice si el token vale, si el bot lee todo el grupo, su papel en
él y si la API tiene el puente activo, sin mostrar el token. Sale `0` conectado, `1` con avisos, `2` fallo, `3`
apagado. Sana, termina con `Conectado.` y `La API, en su registro: Puente de Telegram activo …`.

| síntoma | causa | qué hacer |
|---|---|---|
| `3` apagado | no hay `TELEGRAM_TOKEN` en el `.env` | manual de uso §Bot de Telegram, pasos 1 a 6 |
| el bot no ve los mensajes del grupo | la privacidad del bot sigue encendida | @BotFather → `/setprivacy` → *Disable* |
| un webhook estorba | otro programa registró el bot | lo dice `comprobar`; el puente lee por sondeo y no convive con un webhook |
| los avisos salen sin botón «Abrir en Qillqa» | falta `QILLQA_URL_PUBLICA` | ponerla en el `.env` y reiniciar la API |
| una orden no responde a alguien | su id no está en `TELEGRAM_CUENTAS` | agregarlo (`id:usuario`) y reiniciar la API |
| un aviso se repite en cada vuelta | su entidad pasa de 40 caracteres y Rimay la guarda vacía (`../rimay/rimay/chat.py`, hallado el 2026-11-14) | acortar la entidad del aviso |
| los dos bots se quitan las novedades | la prueba usaba el bot de producción | la prueba usa solo `TELEGRAM_PRUEBA_*` (`instancia-de-prueba.md`) |

Un token rechazado no tumba la API: lo anota una vez en `logs/api.log` (`grep -i telegram logs/api.log | tail`) y
reintenta cada minuto.

## La edición simultánea pierde texto

**Se ve así:** «perdimos lo escrito», «no guarda», o la etiqueta «Edición simultánea no disponible».

**Mirar primero el servidor, antes de reiniciar nada:** `ss -ltnp | grep ':8001 '` y `tail -50 logs/colab.log` (si
ya hubo un reinicio, `logs/colab.log.1`).

- **El servidor 8001 se cayó** (2026-10-12: se borró un borrador abierto y el servidor terminó). Sin él, cada pestaña
  guarda por turnos y chocan entre sí. Lo escrito queda en el navegador de cada persona: relanzar (`./iniciar.sh`, o
  el vigilante lo hace solo) y avisar que abran el documento y pulsen **«Cargar mis cambios»**.
- **El texto desaparece después de publicar una versión con una marca o un nodo nuevo del editor** (2026-10-19): una
  pestaña o un servidor con el esquema viejo **borra** el texto que no reconoce. Al publicar un cambio así, reiniciar
  la API y la edición simultánea juntas (`iniciar.sh` lo hace) y mandar «Recargar ahora» a todos.
- **El texto sale duplicado**: algo reemplazó el contenido por fuera de la edición compartida sin pasar por
  `reiniciar()` de `../qillqasqa/qillqasqa/servicios/colab.py`. Restaurar la versión anterior desde el historial del
  documento y avisar al equipo; el arreglo es de código.

## La web de prueba no abre

**Se ve así:** en `http://localhost:5198`, «El sistema está tardando en abrir», y en la consola del navegador
`createTheme_default is not a function` (2026-10-28).

Si la consola señala `createTheme_default is not a function` al cargar `@mui/material/Box`, el navegador se detuvo
antes de montar React. El aviso de señal lenta aparece por tiempo transcurrido. Desde el 2026-11-27 la configuración
de Vite hace que Box inicialice el tema antes de usarlo al preparar las dependencias de desarrollo.
El acceso de Administración abre `http://localhost:5198/login?entorno=prueba`. La comprobación consiste en ver
«Qillqa de prueba» y el campo de contraseña en el navegador. Una respuesta satisfactoria de `/api/health` comprueba
únicamente la API y su base de datos.

## Una fusión choca en `CHANGELOG.md` o `docs/decisiones.md`

Cada sesión añade líneas al mismo lugar de estas bitácoras. La resolución correcta conserva las dos partes:

```bash
git show :1:CHANGELOG.md > /tmp/base.md      # el original común
git show :2:CHANGELOG.md > /tmp/nuestro.md   # el de la rama donde está parado
git show :3:CHANGELOG.md > /tmp/suyo.md      # el de la rama que entra
git merge-file --union /tmp/nuestro.md /tmp/base.md /tmp/suyo.md
cp /tmp/nuestro.md CHANGELOG.md && git add CHANGELOG.md
```

Compare el largo antes y después (`wc -l CHANGELOG.md`): debe ser la suma de lo de las dos ramas. El 2026-11-14 un
`sed` para resolver esto borró 1300 líneas. Después, `( cd backend && .venv/bin/python -m pytest -q
tests/test_acerca.py )`, que lee el `CHANGELOG`.

## Una prueba falla solo desde un worktree

`backend/tests/test_nombre_viejo.py` reconoce cada repositorio por el nombre de su carpeta (`qillqa/…`). Desde un
worktree la carpeta se llama distinto (`documentacion-manual-882b8c/…`) y la prueba falla con `… (permitido 0)` en
archivos que no se tocaron. Es un falso rojo: córrala desde `~/Documents/qillqa` para confirmarlo.
