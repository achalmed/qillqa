---
tipo: doc
titulo: "Operar Qillqa: comprobar que está vivo, leer los registros y publicar un cambio"
estado: activo
creado: 2026-11-14
genero: guia
---
# Operar Qillqa: comprobar que está vivo, leer los registros y publicar un cambio

Las órdenes se corren desde `~/Documents/qillqa`. Encender y apagar, el enlace público, las cuentas y el texto del
aviso a todos ya están en `docs/manual-de-uso.md` Parte A; esta guía no los repite.

## Comprobar que todo está vivo

```bash
curl -s -m 3 http://127.0.0.1:8000/api/health ; echo
ss -ltnp | grep -E ':(8000|8001|5173) '
docker ps --format '{{.Names}}\t{{.Status}}'
scripts/vigilante.sh --estado
```

| orden | sano | si no |
|---|---|---|
| `curl …/api/health` | `{"api":"ok","base_de_datos":"ok"}` | nada impreso: la API no corre; `"base_de_datos"` distinto de `ok`: la API corre pero no llega a PostgreSQL. Ver `diagnostico.md` |
| `ss -ltnp` | tres líneas: 8000 (`uvicorn`), 8001 (`node`, la edición simultánea), 5173 (la web) | falta una: esa pieza está caída |
| `docker ps` | `qillqa-db-1 … (healthy)` | no aparece: `./iniciar.sh` la levanta |
| `vigilante.sh --estado` | `falta: nada · fallos seguidos: 0` | nombra lo que falta. El vigilante reinicia solo tras dos minutos sin servicio y avisa al celular de los administradores |

Para saber si el arranque automático está bien: `systemctl --user is-active qillqa.service` responde `active`.

## Leer los registros

Cada pieza escribe en `logs/`. Los importantes:

| registro | quién escribe | qué buscar |
|---|---|---|
| `logs/api.log` | la API | `Traceback`, `ERROR`, `ErrorDeMontaje`; cada petición con su código (`200 OK`, `500 Internal Server Error`) |
| `logs/web-build.log` | la compilación de la web | `error TS…` (un error de tipos impide publicar) |
| web.log (en `logs/`) | el servidor de la web (`vite preview`) | errores del proxy hacia la API |
| `logs/colab.log` | la edición simultánea | por qué se cayó el 8001 |
| `logs/arranque.log` | el arranque automático al encender | `npm` no encontrado, la base que no responde |
| `logs/vigilante.log` | el vigilante | cuándo reinició y por qué |

```bash
tail -50 logs/api.log                         # lo último
tail -f logs/api.log                          # en vivo (Ctrl+C para salir)
grep -n -i -E "traceback|error" logs/api.log | tail -20
```

Cada arranque guarda el registro anterior como `<nombre>.log.1`: tras un reinicio, la causa de la caída está en
`logs/api.log.1` o `logs/colab.log.1`. Un segundo reinicio la pisa, así que cópielo antes si lo va a estudiar. Las
líneas de `api.log` **no llevan hora**: para saber si algo es reciente, mire `tail -f` un minuto.

## Saber quién está trabajando antes de publicar

Publicar reinicia la API (unos 15 segundos sin servidor). Antes, mire quién hizo algo más que estar con la pestaña
abierta. Esta orden cuenta, por conexión, las peticiones reales de las últimas 3000 líneas, sin los latidos que manda
toda pestaña abierta:

```bash
tail -3000 logs/api.log | grep -E '"(GET|POST|PUT|DELETE|PATCH) ' \
  | grep -v -E '/api/(presencia|notificaciones|anuncios/vigente|chat/no-leidos|uso|health)' \
  | awk '{print $2}' | cut -d: -f1 | sort | uniq -c | sort -rn
```

Responde una línea por dirección, con su número de peticiones delante. Una sola dirección con peticiones (la suya):
puede publicar directo. Varias: hay equipo trabajando; siga el orden del aviso (`docs/manual-de-uso.md` §Aviso a
todos): avisar, esperar tres minutos, publicar, pedir que recarguen.

## Publicar un cambio

Condición: el cambio está en una rama con sus pruebas en verde (`pruebas.md`) y probado en la instancia de prueba
(`instancia-de-prueba.md`). Fusionar en `main` ya es tocar producción, porque la API carga el código de las carpetas
(`mapa-del-sistema.md`): los pasos 2 a 5 van de corrido.

1. **Respaldar**: `./respaldar.sh` (guía `respaldar-y-restaurar.md`).
2. **Fusionar en orden**: primero el módulo que ofrece, después el que usa, al final Qillqa. En cada repositorio:

   ```bash
   cd ~/Documents/<módulo> && git switch main && git merge --no-ff wip/<fecha>-<tema>
   ```

3. **Revisar los tipos** de la web: `( cd ~/Documents/qillqa/frontend && ./node_modules/.bin/tsc --noEmit -p . ;
   echo "salida=$?" )`. Debe decir `salida=0`. Un error aquí, si se publica, deja la web sin compilar.
4. **Reiniciar y compilar**:

   ```bash
   cd ~/Documents/qillqa
   setsid nohup ./iniciar.sh > logs/publicar-$(date +%F-%H%M).log 2>&1 < /dev/null & disown
   ```

   `iniciar.sh` cierra la API vieja por su número de proceso, levanta la nueva (que pone al día el esquema de cada
   base), relanza la edición simultánea y compila la web **en paralelo**, mientras la anterior sigue sirviendo. Si la
   web no cambió, no la compila (`QILLQA_COMPILAR=1 ./iniciar.sh` obliga). `setsid nohup … & disown` hace que siga
   corriendo aunque cierre la terminal. Es la forma con que se publicó en noviembre de 2026; para esta guía no se
   ensayó, porque reinicia producción.
5. **Esperar el final**: `tail -f logs/publicar-*.log` hasta ver `Qillqa EN MARCHA (arranque en N s)`; tarda entre
   medio minuto y minuto y medio. Luego el `curl` de salud.
6. **Pedir que recarguen**: `scripts/aviso.sh "Llegó una actualización: recargue la página." --accion recargar`.
   Las pestañas viejas no mandan `version_base` y chocarían al guardar.

Si la compilación falla, la web anterior sigue en pie y el registro dice `error TS…` con el archivo y la línea:
corríjalo en `main`, vuelva al paso 3 y relance. Si la API no vuelve, `diagnostico.md` §La API no responde.

## Detener una pieza sin tumbar otra

Nunca `pkill -f <patrón>`: el 2026-10-19 un `pkill` mató la edición simultánea de producción en lugar de la de prueba.
Busque el número de proceso por su puerto, confirme qué es y de qué carpeta corre, y solo entonces deténgalo:

```bash
ss -ltnp | grep ':8010 '                 # el número aparece como pid=NNNN
ps -o pid,lstart,args -p NNNN            # qué es y desde cuándo corre
readlink /proc/NNNN/cwd                  # desde qué carpeta: la suya, no la de otra sesión
kill NNNN
```

Para apagar todo, `./detener.sh` (API y web) o `./detener.sh --todo` (también la base).

## Pausar el vigilante durante un mantenimiento

`touch .vigilante-pausa` en la raíz de Qillqa: el vigilante no reinicia nada mientras exista. Al terminar,
`gio trash .vigilante-pausa`. Olvidarlo deja el sistema sin vigilancia.
