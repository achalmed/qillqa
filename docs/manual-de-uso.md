---
tipo: doc
titulo: "Manual de uso de Qillqa: operación (encender, compartir, cuentas, respaldos) y uso diario"
estado: activo
---
# Manual de uso de Qillqa

Dos partes: **A. Operación**, para quien administra el sistema en la laptop-servidor, y **B. Uso
diario**, para el equipo del despacho (puede copiarse desde ahí y enviarse). Los comandos son los
del README (`README.md` §Uso); este manual dice cuándo y por qué se usan. Nada aquí es de un
despacho concreto: las cuentas, el enlace y la dirección del servidor viven en
`<despacho>/operaciones/qillqa/README.md`.

## Parte A — Operación

### 1. Qué es

Una página web para que el equipo del despacho genere los documentos oficiales (oficios,
memorandos, informes, solicitudes, actas) desde el navegador, **sin tocar LaTeX**. El formato
(membrete, sello, firma) lo pone el Marco Documental (`../qillqasqa/marco_documental/`) con el perfil del
despacho (`MDD_PERFIL`); las personas solo escriben el contenido.

### 2. Requisitos (una sola vez)

- **Docker** (para la base de datos): `sudo apt install docker.io docker-compose-v2 && sudo usermod -aG docker $USER`
  (cerrar sesión y volver a entrar).
- **Node.js** (nvm) y **Python 3** para la web y la API.
- **TeX Live** con LuaLaTeX en el host (modo laptop) o la imagen `latex/` (modo completo).
- Un `.env` a partir de `.env.example` con las claves y las rutas del despacho (`MDD_RUTA`,
  `MDD_PERFIL`, `MDD_DOCUMENTOS`, `BOOKMARKS_RUTA`, `JWT_SECRET`, `VITE_NOMBRE_DESPACHO`,
  `ADMIN_USUARIO`). La API crea esa cuenta administradora al arrancar si no existe, con el
  usuario como clave inicial: entrar y cambiarla es lo primero.

### 3. Encender y apagar

`./iniciar.sh` levanta base de datos, API y web y al final imprime las direcciones (en esta
laptop, `http://localhost:5173`; en la misma red WiFi, `http://<IP-de-la-laptop>:5173`, IP que
puede cambiar al reconectar). La primera vez tarda más (instala dependencias). `./detener.sh`
apaga API y web; `./detener.sh --todo` apaga también la base de datos. Si la laptop se suspende,
API y web mueren: volver a `./iniciar.sh` (idempotente).

### 4. Compartir con el equipo (enlace permanente)

`./instalar_enlace_fijo.sh`, una sola vez: instala Tailscale, conecta la laptop a la cuenta del
despacho, publica el sistema con Funnel en una dirección **fija** `https://<laptop>.<red>.ts.net`
y deja el arranque automático (`qillqa.service`, ver `sistema/README.md`). Desde entonces el enlace
es siempre el mismo, se manda una vez, se publica solo al encender la laptop y vuelve a responder
solo cuando vuelve el internet. Con la laptop apagada, nadie entra. Todo va cifrado (HTTPS), sin
abrir puertos del router y detrás de usuario y contraseña. Detalle y aviso opcional por Telegram
(`TELEGRAM_TOKEN`, `TELEGRAM_CHAT` en `.env`): `docs/acceso-permanente.md`.

| Para… | Comando |
|---|---|
| Ver cuál es el enlace | `./enlace.sh --ver` |
| Publicar a mano | `./enlace.sh` |
| Dejar de publicar (el enlace queda reservado) | `./enlace.sh --apagar` |
| Ver si el arranque automático está bien | `systemctl --user status qillqa.service` |
| Túnel temporal de respaldo (enlace nuevo cada vez) | `./compartir.sh` |

### 5. Cuentas y contraseñas

Cada persona tiene una **cuenta propia** con su cargo; del cargo salen los permisos
(`../qillqasqa/qillqasqa/flujo.py`): **Administrador**, todo (eliminar, convertir documentos del archivo,
gestionar cuentas y directorio); **Diputado** y **Asesor**, revisar, observar y aprobar;
**Secretaría**, redactar, generar, enviar y registrar cargos. «Administrador del sistema» es una
casilla aparte, no un cargo.

- **Crear una cuenta** (Administración): nombres, apellidos, DNI y cargo. El sistema genera el
  correo institucional (inicial del primer nombre + primer apellido + dominio del Congreso) y el
  usuario (parte local del correo); todo se puede escribir a mano. La **contraseña inicial es el
  DNI** (o el usuario, si no hay DNI) y sirve una sola vez: al primer ingreso el sistema obliga a
  elegir una propia (mínimo 8 caracteres, distinta del DNI y del usuario).
- **Repartir el primer acceso**: al crear la cuenta (o con el ícono **Compartir** de su fila) sale el
  mensaje listo para pegar en WhatsApp o Telegram: saludo, enlace, usuario, contraseña temporal y los
  pasos. Si prefiere mandar la contraseña por otro canal, use «Solo la contraseña». Al entrar, la persona elige la suya
  y nadie más —ni el administrador— la conoce. Un chip «clave temporal» marca a quien aún no lo
  hizo. **Si alguien la olvida**, se restablece con la misma llave.
- **Datos al primer ingreso**: después de elegir su contraseña, la persona confirma nombres, celular,
  correo y cargo (paso 2 de 2) y recién entra; el chip «datos pendientes» marca a quien le falta. No se
  pide a los cargos marcados en Administración → Cuentas → «Datos al primer ingreso» (de fábrica,
  Diputado). Al editar una cuenta, «Pedirle que confirme sus datos al entrar» lo vuelve a pedir.
- **El recorrido de bienvenida**: después de sus datos, Qinti le muestra a la persona nueva el Inicio, el menú, los
  módulos principales, los avisos y su cuenta. La primera vez no se puede saltar; dura unos dos minutos. «recorrido
  pendiente» marca a quien aún no lo hizo. Al editar una cuenta, «Que Qinti le haga el recorrido» lo vuelve a pedir.
- **Cuando alguien deja el despacho: Cesar** (el ícono de su fila). La ventana muestra lo que deja abierto (tareas,
  recibidos, claves compartidas que vio) y lo que hay que hacer a mano fuera de Qillqa: sacarlo del grupo de Telegram,
  quitar su cuenta de OpenProject, pedir la baja de su correo y recoger la credencial. Al confirmar, su acceso se
  cierra en el acto, esté donde esté: contraseña, huella, celular y avisos. Lo que hizo se conserva con su nombre.
  Reparta antes sus tareas y recibidos, uno por uno.
- **Si vuelve: Reincorporar**, en la misma fila. Confirma de nuevo sus datos y pasa el recorrido. Su contraseña
  anterior ya no sirve: déle una temporal con la llave.
- **Módulos** (Administración → Módulos): cada uno se apaga con su interruptor y su mensaje. Apagado,
  sale del menú de todos y su página muestra el mensaje; se enciende en el mismo lugar. Gestión
  documental, Directorio y Administración no se apagan.
- **La propia contraseña** se cambia pulsando el nombre en la barra superior. Cambiar la del
  administrador nada más instalar: con el enlace público es lo primero que alguien probaría.
- **Entrar con la huella**: en Mi perfil, “Entrar con la huella”, con la contraseña actual y en cada equipo propio. Desde
  entonces, la pantalla de ingreso de ese equipo ofrece “Entrar con la huella” (o el rostro, o el PIN del equipo). Ahí
  mismo se ve el último uso y se quita un equipo perdido. Solo con el enlace https de siempre; se enciende en el `.env`
  (`QILLQA_LLAVES_RP_ID`).
- **Token para cargas** (Administración → Integraciones): lo que usan los scripts que cargan el
  Directorio en vez de su usuario y clave, para no escribirla en cada corrida. Escriba para qué es
  («Directorio de Ayacucho»), elija cuándo vence (1, 8 o 24 horas) y pulse **Generar**: el token se
  ve **una sola vez**, con «Copiar». Guárdelo en la terminal con

  ```bash
  python3 scripts/token_carga.py guardar
  ```

  (lo pega sin que se vea ni quede en el historial; queda en el archivo `token-carga` de la carpeta de
  operaciones de Qillqa en el despacho, con permiso 600). Desde ahí cada cargador corre sin pedir nada
  hasta que vence; `python3 scripts/token_carga.py estado` dice cuánto le queda y si la API lo acepta, y
  `olvidar` lo borra. Al vencer, el script borra el archivo y pide generar otro. El token sirve **solo
  para el Directorio** y con los permisos de quien lo generó: en cualquier otra parte del sistema no
  abre nada. La lista de la misma tarjeta muestra cada token con su estado, cuántas veces se usó y
  cuándo; **Revocar** lo corta en la petición siguiente. Cada petición queda registrada (método y
  ruta) y lo que cambió, en la bitácora, a nombre de quien lo generó.

### 6. Mantenimiento

- **Respaldos**: `./respaldar.sh` guarda un volcado de cada base en
  `$RESPALDOS_DIR/cliente/qillqa/`, en el SSD externo (`QILLQA_RESPALDOS`; `--simular` dice dónde y qué, sin escribir); sin el
  SSD montado no respalda, y nunca en la laptop (2026-11-21). Los PDF y `.tex` viven en el archivo documental
  (`MDD_DOCUMENTOS`): copiarlo también a un disco externo cada cierto tiempo. `respaldo-qillqa.timer` lo
  corre a diario a las 03:00 por Waqaychay, que además lo comprueba y borra los de más de 6 días.
- **Registros**: `api.log` (en `logs/`) (API), `web.log` (en `logs/`) y `web-build.log` (en `logs/`) (web), `colab.log` (en `logs/`) (edición
  simultánea), `arranque.log` (en `logs/`) (arranque automático); hasta la ola 9 estaban en la raíz del repo.
- **Actualizar**: detener, traer los cambios (`git pull`), volver a `./iniciar.sh`. No reiniciar
  en horario de trabajo sin avisar (las pestañas abiertas deben recargar).

### 7. Problemas comunes

| Síntoma | Solución |
|---|---|
| «No se pudieron cargar los documentos», chips en rojo | La API o la BD no están corriendo: `./iniciar.sh` de nuevo. |
| El equipo no puede entrar | `./enlace.sh --ver`; la laptop debe estar encendida (no suspendida) y con internet. Si aún no se instaló el enlace fijo, `./instalar_enlace_fijo.sh`. |
| En el teléfono, «Sin conexión» o la barra con la dirección de Qillqa arriba | Casi siempre es el enlace público (Tailscale) caído, no la app. Qillqa avisa solo en la laptop (y al celular si tiene los avisos encendidos) con «Qué hacer». Con el vigía instalado (`sudo sistema/instalar_vigia_tailscale.sh --aplicar`, una vez) se reinicia solo en unos tres minutos; sin él, `sudo systemctl restart tailscaled`. Si se cae una y otra vez, la red de la laptop le corta la conexión: conéctela a otro wifi. Al volver, cierre la app del teléfono y ábrala de nuevo para que la barra se vaya. |
| «Failed to fetch» al pulsar Ingresar | Es un fallo de red (servidor caído), no de contraseña: la pantalla la sirvió el modo sin conexión. |
| «Demasiados intentos desde esta conexión» al ingresar | Cinco claves erradas con el mismo usuario en 15 minutos (o treinta con cualquiera) desde esa conexión: esperar 15 minutos, o entrar desde otra. Un reinicio de la API también lo levanta. |
| Tras cambiar la contraseña, el otro aparato pide ingresar | Es lo esperado: cambiar la clave cierra las demás sesiones. |
| “Su contraseña cambió después de activar esta huella” | Entrar con la contraseña nueva y volver a activarla en Mi perfil. |
| No aparece “Entrar con la huella” | El equipo no tiene bloqueo de pantalla, o Qillqa se abrió con otra dirección que la del enlace. |
| El PDF tarda ~15 segundos | Normal: LaTeX arma el documento con el membrete real. |
| «El enlace no es una dirección web válida» | Una dirección tenía caracteres no permitidos; usar una `http(s)` normal. |
| Se cerró la laptop y todo se apagó | `./iniciar.sh`. Los datos no se pierden (BD y disco). |
| La web no sube tras encender | Mirar `web-build.log` (en `logs/`) (suele ser `npm` fuera del PATH del servicio). |
| La aplicación se queda en la pantalla de carga (vino, con la hoja) | Esperar: a los 15 s ofrece «Reintentar». Si sigue igual y hay internet, «Reparar la aplicación» vuelve a bajarla (no borra datos ni lo pendiente de enviar). Una publicación ya no deja la aplicación en blanco (`docs/arquitectura.md` §31). |
| «Edición simultánea no disponible» en un proyecto | El servidor de colaboración no corre: mirar `colab.log` y `./iniciar.sh`. Mientras tanto se escribe por turnos y nada se pierde; la página vuelve sola al modo compartido. |

### Aviso a todos (antes y después de una actualización)

Una actualización en horario de trabajo va en este orden (Edison 2026-10-05):

1. **Avisar que guarden**: `scripts/aviso.sh "En 3 minutos se actualizará el sistema. Por favor GUARDE AHORA lo que
   está editando y no cierre la pestaña." --accion entendido`.
2. **Esperar** esos minutos (`tail -f` sobre `api.log` en `logs/` muestra los guardados que siguen llegando).
3. **Publicar**: `./iniciar.sh` reinicia la API (unos 15 segundos sin servidor) y compila la web mientras sigue
   sirviendo la anterior (sin cortes); comprobar `/api/health`. Una publicación tarda entre medio minuto y minuto y
   medio.
4. **Pedir que recarguen**: el aviso con `--accion recargar` (abajo), que reemplaza al del paso 1.

Si alguien no alcanzó a guardar, el editor de documentos conserva una copia en su navegador y las partes del
proyecto de ley se guardan solas y reintentan al volver el servidor.

Publicar no deja a nadie en blanco: quien tenga el sistema abierto sigue trabajando con la versión anterior y
quien lo abre recibe la nueva; el celular la guarda entera para abrir sin red. Si se cambió `frontend/vite.config.ts`
o `frontend/vite.publicacion.ts`, `./iniciar.sh` reinicia además el servidor de la web (unos segundos).

Después de publicar una versión, las pestañas abiertas siguen con la anterior hasta recargar. Para pedírselo
a todos: en **Administración → Avisos**, botón «Recargar ahora», o desde la terminal
`scripts/aviso.sh "Llegó una actualización: recargue la página." --accion recargar`. Sale en el centro de la
pantalla de cada persona; con `--accion entendido` es un aviso que solo se lee. Uno vigente a la vez (publicar
otro retira el anterior), vence a las 24 h; `scripts/aviso.sh --retirar` lo quita antes.

El aviso **no se escribe en el chat** (desde el 2026-11-10). Para que vaya además a «General», se añade `--chat` (en
Administración, el interruptor «Publicarlo también en el chat (General)», apagado de fábrica). Con `--chat` y
`--accion recargar`, «Qillqa · Novedades» recibe solo lo del CHANGELOG que aún no se anunció; si no queda nada nuevo, no
sale nada.

### Bot de Telegram (encenderlo y comprobarlo)

El grupo de Telegram del despacho funciona como un canal más del chat (Rimay): lo que se escribe en el grupo queda en
Qillqa, y lo que el equipo escribe en ese canal desde Qillqa llega al grupo. Los archivos del grupo se quedan en el
chat: un documento entra a la Mesa de Partes solo con `/registrar`, y una foto o un video a la Mediateca solo con
`/mediateca`, en su leyenda o respondiendo a él (2026-11-10). Las órdenes (`/pendientes`, `/cui 2345678`, `/buscar <texto>`,
`/ayuda`…) consultan; las que cambian algo piden «Confirmar» antes (Parte B, §El asistente en cada tema). El bot lee el grupo por sondeo (no necesita el enlace público ni abrir puertos) y la API lo
lanza sola al arrancar si el `.env` trae su token; sin token, nada cambia.

El token es una credencial: lo pega una persona en el `.env` de la carpeta de operaciones, nunca en un repo ni en un
chat. En orden:

1. **Crear el bot**: en Telegram, @BotFather → `/newbot` (nombre y usuario terminado en `bot`). Guarda el token que da.
2. **Dejarlo leer el grupo**: @BotFather → `/setprivacy` → el bot → *Disable*. Sin esto, en un grupo solo ve las
   órdenes, no los documentos ni los mensajes.
3. **Añadirlo al grupo** y hacerlo **administrador** (basta con enviar mensajes; no hace falta que borre ni invite).
4. **Pegar en el `.env`** (`$QILLQA_OPERACIONES/.env`, permiso 600; un valor con espacios, entre comillas simples):
   `TELEGRAM_TOKEN=` el token y, si ya se sabe, `TELEGRAM_CHAT=` el id del grupo (negativo; el de un supergrupo empieza
   con `-100`). Opcionales: `TELEGRAM_CUENTAS=` «id_de_telegram:usuario_de_qillqa,…» (el id de cada persona lo da
   @userinfobot; con la lista, solo ellas registran documentos, a nombre de su cuenta) y `TELEGRAM_USUARIO=` (la cuenta
   a cuyo nombre registra el puente; vacío, el primer administrador).
5. **Comprobar**: `scripts/telegram.sh comprobar`. Dice si el token vale, si el bot lee todo el grupo, si hay un
   webhook que estorbe, el grupo y el papel del bot en él, y cuántos remitentes están autorizados, sin mostrar el
   token. Sin `TELEGRAM_CHAT`, escriba `/ayuda` en el grupo y vuelva a comprobar: lista los grupos que le escribieron con
   su id, para copiarlo al `.env`. Sale 0 conectado, 1 con avisos, 2 fallo, 3 apagado.
6. **Reiniciar la API** fuera de horario (`kill $(pgrep -f "[u]vicorn app.main:app") && ./iniciar.sh`): lee el `.env`
   al arrancar. A los 15 segundos, `scripts/telegram.sh comprobar` muestra al final «Puente de Telegram activo».
7. **Probar**: `/pendientes` en el grupo y un PDF enviado como archivo (debe aparecer en la Mesa de Partes y en el
   canal «Telegram · …» del chat).

**Los temas del chat, en el grupo** (desde el 2026-11-09). Si el grupo de Telegram tiene **Temas** activados, el bot
crea uno por cada tema abierto del chat de Qillqa (Mesa de Partes, Documentos, Agenda, Programación del día…), la primera
vez que algo se publica en él. Cada aviso automático del sistema llega a su tema, con el botón **«Abrir en Qillqa»**, que
abre la ficha en la web (si no hay sesión, pide entrar y luego la abre). Lo que se escribe en un tema de Telegram queda en
el mismo tema de Qillqa, y al revés. Para esto el bot necesita, como administrador, el permiso **«Gestionar temas»**, y
`QILLQA_URL_PUBLICA` en el `.env` (el enlace https; sin él, los avisos salen sin botón). Los temas privados, los directos
y los grupos de Qillqa nunca salen a Telegram. Sin Temas en el grupo, los avisos llegan al hilo principal con el nombre de
su tema delante.

**Pasar el bot a otro grupo sin perder nada** (2026-11-10). Un grupo nuevo para el bot (el `TELEGRAM_CHAT` cambia)
empieza **en adopción**: el bot no crea ningún tema, para no duplicar los que el grupo ya tiene, y un aviso de un tema
aún sin vincular queda solo en Qillqa (no cae en el General). Nada se borra: un tema adoptado conserva toda su historia;
si un día sale de Qillqa, se cierra, nunca se borra. En orden:

1. El grupo, con **Temas** activados. El bot, **administrador** con «Gestionar temas», «Fijar mensajes» y «Borrar
   mensajes» (solo borra sus propios avisos cuando cambian de tema).
2. Añadir el bot y escribir `/ayuda` en el grupo: el registro (`scripts/telegram.sh comprobar`) da el id del grupo.
3. En el `.env`, `TELEGRAM_CHAT=` ese id (`TELEGRAM_CUENTAS` no cambia: va por persona, no por grupo). Reiniciar la API.
4. **Adoptar**: dentro de cada tema que ya existe, quien administra Qillqa escribe `/vincular <clave>` (la lista de
   claves: `/temas`). El tema toma el nombre y el ícono de Qillqa y su historia sigue completa. `/temas pendientes`
   dice qué temas de Qillqa aún no tienen el suyo.
5. `/temas crear`: crea los temas que falten y abre la creación (desde ahí, como en el grupo de siempre).
6. `/presentar todos`: un mensaje de inicio en cada tema (qué es y sus órdenes principales), una sola vez por tema;
   dentro de un tema, `/presentar` lo publica solo ahí.

**El grupo de prueba, con su propio bot.** Para probar sin tocar el grupo del despacho: un segundo bot (@BotFather) en el
grupo de prueba, y en el `.env` `TELEGRAM_PRUEBA_TOKEN=` y `TELEGRAM_PRUEBA_CHAT=`. Solo la instancia de prueba
(`scripts/instancia_prueba.sh`) los usa; nunca el bot ni el grupo de producción. Para que la prueba reconozca los temas
que el grupo de prueba ya tiene: con el entorno de producción, `python -m rimay.temas_telegram exportar > mapa.json`
(antes de cambiar `TELEGRAM_CHAT`), y con el de la prueba, `python -m rimay.temas_telegram importar mapa.json`
(simula) y `--aplicar`.

**La Mini App, en el grupo de prueba.** Una Mini App es de un bot, no de un grupo: se declara en el bot de prueba y el
del despacho no se entera. La prueba nunca hereda `TELEGRAM_MINI_APP`, que es la de producción.

1. La web de prueba necesita una dirección `https`. Con Tailscale, un segundo Funnel en otro puerto, que no toca el
   del despacho (443 → 5173): `tailscale funnel --bg --https=8443 http://127.0.0.1:5198`. Se apaga con
   `tailscale funnel --https=8443 off`.
2. En @BotFather, con el bot de prueba: `/newapp`, la dirección del paso 1 y un nombre corto (por ejemplo
   `qillqaprueba`).
3. En el `.env`: `TELEGRAM_PRUEBA_MINI_APP=` (el nombre corto), `QILLQA_PRUEBA_URL_PUBLICA=` (la dirección del paso 1)
   y `TELEGRAM_PRUEBA_CUENTAS=` (`<id de Telegram>:prueba`, con el mismo formato de `TELEGRAM_CUENTAS`). Las cuentas
   de producción no existen en la base de prueba, así que sin ese mapa nadie entra: el guion lo avisa.
4. `scripts/instancia_prueba.sh` y la web de prueba en 5198, compilada y no en modo de desarrollo, que es como abre
   desde Telegram: `npx vite build --outDir <carpeta fuera del repo>` y `npx vite preview --outDir <esa carpeta>
   --port 5198`, con `VITE_API_PROXY=http://127.0.0.1:8010` (nunca `npm run build`, que publica producción). Desde
   entonces, los «Abrir en Qillqa» que el bot escribe en el grupo de prueba abren Qillqa de prueba dentro de Telegram,
   con la sesión de la cuenta vinculada. Con la Mini App declarada el bot pone además sus dos entradas fijas: el botón
   «Qillqa» junto al campo de texto de su chat privado y, en el General del grupo, un mensaje anclado con el enlace.
   Quien administra puede desanclarlo y así se queda; al quitar la variable, el bot retira las dos.

**Los temas como un tablero** (desde el 2026-11-09). Cada documento, recibido o actividad tiene **un solo aviso vivo**:
cuando cambia de estado, el aviso anterior desaparece (en Qillqa y en el grupo) y el nuevo llega al tema que le toca, como
un pósit que se mueve de columna. Así quedan las secciones del chat, en el orden del flujo:

| sección | tema | qué queda en él | de dónde viene y a dónde va |
|---|---|---|---|
| Mesa de Partes | Recibidos por atender | lo que llegó y espera respuesta (y su subsanación); si vence, su aviso pasa a «VENCIÓ EL PLAZO» | al responderse pasa a «Recibidos atendidos» |
| Mesa de Partes | Recibidos atendidos | lo ya respondido | último paso |
| Documentos | En revisión | lo que pasa a revisión, observado o observado después del envío | al numerarse pasa a «Por firmar y enviar» |
| Documentos | Por firmar y enviar | lo numerado y lo firmado | al enviarse pasa a «Enviados» |
| Documentos | Enviados | lo que salió y espera respuesta | con la primera actuación o el estado del trámite pasa a «En seguimiento» |
| Documentos | En seguimiento | el último estado de cada documento en trámite | queda ahí; se retira si se archiva |
| Agenda | Programación del día | solo la de hoy (la de ayer se retira) | cada mañana |
| Agenda | Agenda | cada actividad que no es Pleno, comisión ni Semana de representación | cada recordatorio reemplaza al aviso anterior |
| Agenda | Tareas del equipo | cada tarea que se asigna a alguien, con su responsable y su plazo | una por tarea |
| Legislativo | Pleno · Comisiones | las sesiones de cada uno, con sus recordatorios | ya no se repiten en «Agenda» |
| Legislativo | Proyectos de ley | los proyectos recibidos y cada parte de un proyecto propio que se aprueba u observa | queda ahí |
| Legislativo | Inteligencia Legislativa | las alertas de las normas que citan los documentos del despacho, por gravedad | cada vez que el análisis encuentra alertas nuevas |
| Observatorio y datos | Observatorio | lo que cambie en los datos del Observatorio, con su gráfico | (por implementar: hoy el tema existe y está vacío) |

Un documento que vuelve a borrador o se archiva sale del tablero. El tema «Documentos» (antes solo con lo numerado) queda
archivado, y en el grupo de Telegram se cierra. Los demás temas (General, Reuniones y acuerdos, Proyectos de ley,
Prensa, Representación…) siguen como estaban. Telegram solo deja borrar lo que tiene menos de 48 horas: un aviso más
viejo no se borra, se reduce a una línea («↪️ Pasó a «Enviados».») sin botones. Al reiniciar la API la primera vez, el
chat retira los avisos repetidos de antes (queda el último de cada cosa) y anota sus números en el ajuste `chat_tablero`
de Rimay, para poder deshacerlo.

**Sincronía con el grupo, archivos y privacidad** (desde el 2026-11-09).

- **Ida y vuelta.** Lo que alguien escribe en un tema de Qillqa sale a su tema de Telegram con su **usuario** de Qillqa en
  negrita (`eachalma: …`), no con el nombre completo. Si lo edita o lo borra en Qillqa, la copia de Telegram se edita o se
  borra. Lo que se edita en Telegram se pone igual en Qillqa. Telegram no avisa a los bots de lo que se borra allá: eso
  queda en Qillqa.
- **Los avisos llevan sus archivos.** Debajo de cada aviso, como respuesta a él:
  - un recibido: su documento principal y sus anexos, tal como llegaron (el Word o el Excel original, si lo hay);
  - un documento numerado, firmado o enviado: su PDF (el firmado, si ya está);
  - una actividad: su ficha en imagen, la misma de «Copiar como imagen».

  Si el aviso pasa de tema, los archivos pasan con él. Si la actividad cambia, la ficha de debajo se cambia por la nueva.
- **Agendas reprogramadas** (desde el 2026-11-24). Al cambiar la fecha o la hora (arrastrando la tarjeta, con «Mover» o en
  la ficha) de lo confirmado sale un aviso «REPROGRAMADA» con la fecha nueva y la de antes, y el anterior de esa actividad
  se borra de Qillqa y de Telegram. Cambiarle el estado (suspender, cancelar, marcar realizado, volver a confirmar) hace lo
  mismo. Descartarla no manda nada y retira su aviso. Poner en el calendario o mover lo **por confirmar** no manda nada: su
  aviso en «Solicitudes de reunión» se pone al día («CONFIRMADA», «DESCARTADA», la fecha nueva). Se apaga en
  Administración → Reglas.
- **Reuniones que confirma una entidad** (desde el 2026-12-11). Si un recibido responde a un oficio del despacho que pedía
  una reunión y la concede, no entra como solicitud: la actividad que el oficio dejó por confirmar pasa a confirmada (o
  nace confirmada, si no había ninguna) y su aviso dice «REUNIÓN CONFIRMADA POR LA ENTIDAD», con nuestro documento y el que
  la confirma. La ventana de registro lo anuncia antes de guardar. Si no corresponde, en la ficha de la actividad,
  «Estado → por confirmar». Una actividad reservada se confirma igual, pero no se anuncia hasta publicarla.
- **Lo de la Semana de representación, en su tema** (desde el 2026-12-11). Las actividades confirmadas de ese tipo, con sus
  recordatorios y cambios, salen en «Semana de representación». La solicitud aún por confirmar sigue en «Solicitudes de
  reunión».
- **Agendas editadas.** El aviso y sus recordatorios se reescriben en Qillqa y en Telegram. Si la actividad cambia de tipo
  (de reunión a Pleno), su aviso pasa al tema que le toca.
- **Agendas registradas tarde.** Telegram y el chat fechan cada mensaje al enviarlo, y eso no se puede cambiar. Por eso, una
  actividad registrada después de realizada sale como «AGENDA — ACTIVIDAD YA REALIZADA», con su fecha arriba, sin
  prioridad y con «Se registró el …, después de realizarse.».
- **Ordenar los temas.** Desde el menú ⋮ de un tema:
  - **«Cambiar el nombre»** y **«Archivar»**: el tema de Telegram se renombra o se borra; todo queda en Qillqa.
  - **«Fusionar con otro tema…»** (solo el administrador; se elige el destino en una lista): los mensajes y los
    integrantes pasan al destino, el tema queda archivado con la nota de adónde fue, y lo que el sistema publicaba en él
    llega desde entonces al destino. En Telegram, el tema viejo se renombra «Origen → Destino» y se cierra con su historia,
    sin borrarse.
  - **«Quitar de Telegram»**: el tema deja de salir al grupo y el bot no lo lee; su tema de Telegram se borra y todo queda
    en Qillqa. «Sacar a Telegram» lo vuelve a abrir.
- **Lo que el bot nunca ve.** Solo los temas del equipo con Telegram encendido: nunca un chat directo, «Mis notas», un
  grupo privado ni un tema archivado, en ninguno de los dos sentidos. Esa regla vive en un solo lugar
  (`../rimay/rimay/telegram.py`, `es_tema_publico`).

**Adoptar los temas de un grupo que ya existe** (desde el 2026-11-09). Quien administra Qillqa escribe la orden dentro
de cada tema de Telegram:
- `/vincular <clave>`: ese tema pasa a ser el de Qillqa. Toma su nombre y su ícono, y conserva toda su historia.
- `/fusionar <clave>`: el tema que sobra se cierra con su historia, y lo que aún se escriba en él entra al tema de Qillqa.
- `/temas`: lista los temas de Qillqa con su clave.

El mapa del grupo del despacho está en `docs/decisiones.md` §La estructura de temas. El sistema nunca borra un tema adoptado: si
se archiva en Qillqa, en Telegram se cierra. Los nueve retirados (2026-12-31 y 2027-01-01) no se vuelven a crear. Para ver cómo queda un tema, `POST /api/reglas/muestras?temas=agenda,pleno`
manda una muestra con datos reales a esos temas, y `DELETE /api/reglas/muestras?temas=…` las retira. Sin `temas=` hay que
pedir `todos=true` de forma expresa (si no, responde 422 y no envía nada); `simular=true` dice qué saldría y dónde, sin
enviar. Las muestras no son parte de publicar una versión.

**Repetir y recordar en la Agenda** (desde el 2026-11-09). «Se repite» ofrece todos los días, de lunes a viernes, cada
semana, cada dos semanas, cada mes (el mismo día o «el segundo martes», «el último viernes»), cada año y «Personalizada…»
(cada N días, semanas, meses o años); termina nunca, un día o tras unas veces. «Recordatorios» admite varios a la vez (a
la hora, 5, 10, 15 y 30 minutos, 1, 2 y 3 horas, uno y dos días, una semana antes) y ahora también avisa en las series,
por cada vez que se repite. Cada recordatorio llega a la campana de quien va y al tema del evento, donde reemplaza al aviso
anterior del mismo evento.

**Las órdenes, por módulo** (desde el 2026-11-09; al día el 2026-11-10). Cada consulta cabe en una orden y responde
ordenada: un encabezado con el emoji del módulo, secciones con título, campos en negrita y listas numeradas; un mensaje
largo se parte en varios. Responden solo a los remitentes de `TELEGRAM_CUENTAS`; lo oculto o privado nunca sale. Desde
el 2026-11-10 hay 223 órdenes en 17 módulos: 32 cambian algo y piden confirmar, y 6 son solo de administración. `/ayuda`
es la bienvenida; `/ayuda mesa` (o `documentos`, `agenda`, `tareas`, `legislativo`, `semana`, `inteligencia`, `datos`,
`prensa`, `mediateca`, `herramientas`, `equipo`, `directorio`, `viaticos`, `chat`) explica las de un módulo con su
ejemplo, y `/comandos` las lista todas. Qué sirve en cada tema, cómo se confirma y lo que nunca se hace desde el chat:
Parte B, §El asistente en cada tema.

**El General y las secciones en el grupo** (desde el 2026-11-09). El General de Qillqa es el General del grupo de
Telegram: lo que se escribe ahí queda en el General de Qillqa, y al revés. Telegram no tiene secciones ni deja ordenar los
temas (van por actividad), así que cada tema lleva el ícono de su sección: 💬 Equipo, 📁 Mesa de Partes, 📝 Documentos,
📆 Agenda, 🏛 Legislativo, 📰 Prensa y medios, 🗣 Representación. Un tema archivado en Qillqa se borra del grupo al
reiniciar la API (sus mensajes eran copias; el original queda en Qillqa). Los temas que alguien crea a mano en Telegram no
se tocan.

**En el grupo**, `/ayuda` muestra las órdenes en secciones, y el botón «/» junto a la caja de texto las ofrece con su
descripción en español. Si una orden sale como `/pendientes@qillqa_bot`, es la aplicación de Telegram: lo añade al tocar
una orden dentro de un mensaje de un grupo. Escrita a mano o elegida del menú «/», suele salir sola.

**Pasar de un grupo de prueba al del despacho**: añadir el bot al grupo nuevo como administrador y escribir ahí
cualquier cosa; `scripts/telegram.sh comprobar` lo lista en «Otros grupos donde está el bot» con su id. Ese id va en
`TELEGRAM_CHAT` y se reinicia la API. El grupo de prueba deja de leerse (el bot puede salir de él).

Si Telegram rechaza el token o hay un webhook puesto, la API no se cae: lo anota una vez en `logs/api.log` y reintenta
cada minuto. Para apagar el bot, se borra `TELEGRAM_TOKEN` del `.env` y se reinicia la API.

### A quién cita cada aviso de Telegram

Algunos avisos terminan con el nombre de una persona, para que Telegram le avise a ella. Para cambiarlo: **Administración ›
Bot de Telegram › Temas**, busque el tema (por ejemplo, «Documentos · Por firmar y enviar»), pulse **«Cambiar»**, encienda a quien
corresponda y guarde. Sin nadie encendido, el aviso sale sin nombre. Vale desde el siguiente aviso, sin reiniciar; los ya
enviados no cambian. Solo se puede citar a quien tiene su Telegram vinculado, y una cuenta cesada deja de citarse sola.

## Parte B — Uso diario

> Copie desde aquí para enviarlo al equipo.

### Cómo entrar

1. Abra el navegador (Chrome) y vaya al **enlace del despacho** (el enlace permanente
   `https://<laptop>.<red>.ts.net` que le pasaron una sola vez). Funciona desde cualquier
   lugar con internet.
2. Escriba su **usuario** (o su correo institucional) y su **contraseña** y pulse
   **Ingresar**. La primera vez la contraseña es temporal (la entrega quien administra el
   sistema): al pulsar Ingresar se abre sola la pantalla «Elija su contraseña», con la
   temporal ya escrita; basta escribir la nueva dos veces. Si Chrome muestra un aviso de
   «contraseña insegura» o «filtrada», se refiere a la temporal: ciérrelo y siga.
3. Se abre el **menú principal** (Inicio): cada módulo —Gestión documental, Proyectos de ley,
   Semana de representación, Directorio— con sus accesos directos, y arriba lo que le toca.
   - **☰** (arriba a la izquierda) abre el menú con todos los módulos desde cualquier pantalla.
   - Debajo de la barra están las **opciones del módulo** en el que está (en la gestión
     documental: Bandeja, En revisión, Por firmar, Nuevo documento…); dentro de un proyecto,
     sus pestañas (Texto, Ficha y equipo, Fases y tareas…).
   - Sus iniciales (arriba a la derecha) llevan a «Cambiar mi contraseña» y «Salir».
   - **En el celular** abajo hay una barra con Inicio · Documentos · Mesa de Partes · Chat · Agenda · Más.
     En un documento o un proyecto, arriba sale un conmutador (Redactar / Vista PDF; Partes /
     parte / PDF). Si el teléfono no muestra el PDF dentro de la página, pulse **Abrir PDF**.
   - **En el celular y la tableta** las opciones del módulo no van en pestañas: el **botón redondo
     de abajo a la derecha** (el mismo del chat) abre una hoja con las secciones (círculos vino) y
     las acciones (círculos dorados: Nuevo documento, Nueva tarea…); la sección en la que está lleva
     un anillo. Arriba se lee dónde está: «Documentos · Bandeja». En el Chat ese botón es
     «Nueva conversación». En la computadora las pestañas siguen bajo la barra.
   - Los diálogos salen en el celular como **hoja desde abajo**, a lo ancho; las ayudas («?»),
     igual, en pocas líneas.

### Qillqa como app en el celular (2026-11-13)

- **Instalar desde Chrome** (Android) o Safari (iPhone): abrir el enlace del despacho, menú ⋮ → **Instalar
  aplicación** (en iPhone: Compartir → **Añadir a pantalla de inicio**). Queda un ícono «Qillqa» que abre sin barra
  del navegador; manteniendo el dedo sobre el ícono salen atajos a Documentos, Mesa de Partes, Chat, Agenda y
  Directorio. Se actualiza solo con cada publicación.
- **Lo ya abierto queda en el equipo**: documentos, contactos, chat y agenda abren al instante aunque la señal sea mala
  y se ponen al día solos. Cerrar sesión no lo borra. En un equipo prestado: **Mi perfil → Borrar los datos de este
  equipo** (dice cuánto ocupan; en el servidor no se borra nada).
- **Atrás** (el gesto o el botón de Android) cierra primero lo que esté abierto (un diálogo, un menú, el visor) y
  recién después vuelve a la pantalla anterior.
- **Los documentos de una persona**: Directorio → su ficha → **Documentos** abre la bandeja con su nombre puesto en
  el buscador. El buscador de la bandeja no exige tildes ni el orden de las palabras («garcia oficio»).

### Los avisos (2026-11-25)

- **El mensaje breve** que aparece un momento se oculta deslizándolo a un lado, con el ratón o con el dedo, o tocándolo.
- **La campana** junta lo no leído por lo que es. El punto marca leído (en el celular, también deslizando); las dos rayitas, toda
  la sección. Lo leído queda al pie.

### Qinti, su compañera de trabajo (2026-11-24)

- **Con el dedo**: un toque abre lo que hay por mirar; frotarla, la acaricia; mantenerla pulsada la lleva adonde quiera; un golpe
  hacia su borde la arrima. La hoja se cierra bajándola.
- **Tóquela**: ofrece lo que hay por hacer en esa pantalla y sus herramientas; cada línea abre el lugar exacto. La **×** la
  calla por hoy en ese asunto. No cambia ni envía nada por su cuenta.
- **Con el ratón**: arrástrela adonde no le estorbe y acaríciela pasando el cursor; con dos clics, o con **Jugar**, se esconde.
- **Los textos cortados** los dice ella al pasarles el cursor por encima; en **Mi Qinti** se pueden dejar junto al cursor.
- **Un punto dorado** dice que tiene algo útil. Mientras usted escribe se queda quieta y, si tapa el campo, se desvanece.
- **Quieta**, en su panel: callada por hoy. **Mi Qinti**: cuánto participa (tranquila, atenta, ayudante), plumaje, lo
  que lleva, tamaño, dónde está y si trina. Oculta, se recupera en el menú de su cuenta.
- **Sus personalidades**: cambia con el módulo, la hora y lo que pasa (aplicada al redactar, irónica en la Mesa de Partes,
  detective en Yachay, soñadora de noche…). En **Mi Qinti** puede dejar fija la que prefiera.
- **Sus travesuras**: si nadie usa la pantalla cuatro minutos hace una, y se duerme. Mover el mouse no la arregla: haga un clic,
  pulse una tecla o desplace, y todo vuelve; nada se borra. Cuatro al día como mucho. Se apagan en **Mi Qinti**; «Travesura»,
  en su panel, le pide una.
- **Le enseña**: en su panel, «Recorrido por Qillqa» repite el recorrido de bienvenida y «Cómo se usa…» explica el
  módulo abierto. Se avanza con «Siguiente» o con las flechas; se cierra con la × o con Escape.
- **No tapa**: si queda encima de un texto, un campo o un botón, vuela sola a un sitio libre.
- **Jugar**: a veces se esconde y a veces dice «¡Atrápeme!» y salta cuando la tocan; a la cuarta se deja.
- **Su ropa** (Mi Qinti → Lleva): de fábrica no lleva nada; si quiere, lentes, chalina, lupa, boina, gorro, chullo, poncho, chullo y poncho, sombrero o corbata.
- **Quitársela a una persona** (administración): Administración → Cuentas, el ícono del pajarito de su fila o «Editar datos».

### Proyectos de ley: título y estructura

- Al abrir una parte se queda en modo escribir sola (si nadie más la tiene).
- **Título de la ley**: elija su forma («Ley que modifica…», «Ley de…», «Ley Orgánica de…»…) y
  escriba lo que sigue; debajo se ve cómo saldrá. Ese título es el del PDF y el del proyecto.
- Las partes del articulado y de las disposiciones traen su **estructura base**: complete lo que
  está [entre corchetes]. **Estructura** agrega Libro, Sección, Título, Capítulo, Subcapítulo,
  Artículo o Disposición con su número, y **Renumerar todo** rehace la numeración.
- **Eliminar** (papelera en la cabecera): el administrador, o el responsable mientras el proyecto
  está en borrador. El proyecto se retira de las listas; sus versiones y archivos se conservan.

### Cómo crear un documento

> Arriba de la bandeja están las **etapas** (Borradores, En revisión, Observados, Por firmar, Por
> enviar, Enviados y **A mi cargo**): un toque muestra solo esos. Dentro de un documento, el recuadro
> **«Siguiente paso»** dice qué toca ahora y trae su botón, y el índice (Seguimiento · Datos · Cuerpo ·
> Anexos · Archivos y firmado) lleva a cada parte del formulario.

1. En **Gestión documental** pulse **«Nuevo documento»** y elija el tipo (Oficio, Oficio múltiple,
   Carta, Memorando, Informe, Solicitud o Acta).
2. Llene los datos del formulario a la izquierda (destinatario, asunto,
   etc.). La **fecha** ya viene con la de hoy; puede cambiarla. Para enviar: el botón **«Mesa de
   partes»** de la barra (cuando el documento ya tiene número; también en «Más acciones») muestra la
   mesa de partes de cada destinatario: «Abrir mesa de partes» y copiar el enlace; si la institución no
   la tiene, «Añadir» la guarda en el directorio para todos (la lupa la busca en la web). Desde la
   lista, el ícono de bandeja de «Institución destino» (o «⋮ → Mesa de partes del destinatario» en el
   celular) la abre sin abrir el documento; en el Directorio, «⋮ → Mesas de partes que faltan» lista
   las que aún no están, con los documentos que van a ellas.
3. Escriba el **cuerpo** en el editor, como en Word: hay botones para
   **negrita**, cursiva, subrayado, viñetas, listas numeradas y **alfabéticas** (a), b), c); Tab
   dentro de una lista crea una sublista), sangría, enlaces, notas al pie y **tablas** (clic
   derecho sobre una tabla: alinear, filas, columnas; dentro de una celda funcionan los mismos
   botones). En «⋯»: alineación, tipo de sangría, títulos y **salto de página**. Es la misma barra
   en los oficios, cartas, informes y en las partes de un proyecto de ley.
   - Puede **copiar y pegar desde Word o Excel** (incluso tablas): se
     acomodan solas.
4. **Se guarda solo**: a los pocos segundos de dejar de escribir, el sistema guarda y la vista
   previa (el PDF de la derecha) se pone al día; no hay que pulsar nada. **Guardar** (o Ctrl+S)
   lo hace al instante. En un documento firmado no se guarda solo: guardar anularía la firma y
   eso se decide con Guardar.

### Reservar un vuelo del diputado

**Gestión documental › Nuevo documento › Reservar un vuelo.** Todo está en una ventana:

1. **Llame a la aerolínea.** Están el teléfono, la opción que se marca, el RUC del convenio y los datos del pasajero; un toque
   copia cada uno. Diga la fecha, la hora y si es ida o retorno. Llegará un correo: revise los datos y confirme la reserva.
2. **Haga la carta.** Elija el PDF de la reserva: la carta se llena con su código, vuelo, fecha, ruta y horas. Revíselos y pulse
   «Crear la carta». Es un borrador: se genera su número y se firma como cualquier carta.
3. **Envíela firmada.** Con la carta ya firmada aparece «Escribir el correo», que lo abre con el destinatario, el asunto y el texto.
   Si faltan 3 días o menos para el vuelo, va con copia a la oficina de pasajes. **Adjunte usted el PDF firmado**: el enlace del
   correo no puede llevarlo.

El teléfono, el RUC, los correos y los días para la copia se cambian en «Corregir datos», ahí mismo.

### Si el documento se hizo en Word (sistema caído)

Si el sistema no estuvo disponible y el oficio se redactó y numeró en Word,
no hay que volver a escribirlo: **«Nuevo documento» → «Incorporar documento
elaborado fuera del sistema…»**.

1. Elija el tipo y escriba el **número impreso** en el documento. El
   sistema le dice qué número espera (el siguiente de la serie): si el suyo
   no es ese, es porque falta uno antes —incorpórelo primero— o porque ya
   existe.
2. Si un número **se saltó** (nadie lo usó), marque «Este número NO se
   utilizó» y escriba el motivo: queda reservado y archivado, y la
   numeración sigue sin huecos.
3. Elija el **PDF** (exportado desde Word) y transcriba destinatario, asunto
   y fecha tal como figuran en el papel: son los datos de la bandeja; el PDF
   no se toca.
4. **Incorporar**. El documento entra ya numerado y pendiente de firma:
   desde ahí se carga el firmado, el cargo de recepción y el registro en el
   STD como con cualquier otro.

Su contenido no se edita en la plataforma. Si hay que corregirlo, corríjalo
en Word y use **«Reemplazar PDF»** en el documento (si ya estaba firmado,
habrá que firmarlo de nuevo). Sus datos de bandeja sí se corrigen con
«Guardar datos».

### Guardar, generar y enviar

- **Guardar**: guarda un borrador para seguir después (no le asigna
  número).
- **Generar oficial**: le pone el **número oficial** correlativo y arma
  el PDF definitivo. *Esto no se puede deshacer* (el número queda
  reservado), así que revise bien antes.
- **Descargar**: baja el PDF para imprimir o enviar.

No hace falta que aprenda LaTeX, ni Markdown, ni nada técnico. Todo el
formato (membrete, sello, firma) lo pone el sistema.

**Enviar.** El botón «Enviar» abre la mesa de partes del destinatario (con la extensión, el panel con
los datos aparece dentro) para hacer el envío; el documento pasa a **enviado** cuando se sube el cargo de
recepción. En un documento interno del Congreso, «Enviar» abre la vía del STD (el administrador
fija el enlace en Administración) y pasa a enviado al registrar el n.º del STD; no lleva cargo.

**Enviar o responder por el STD.** También un documento externo puede salir por el STD: elija «STD del Congreso» en
«Enviar». Para responder a un recibido, ábralo en «Documentos Recibidos» del STD y pulse «Responder»; para un envío
nuevo, «Nuevo» en «Documentos Enviados». Después, «Autocompletar el STD» en el panel de Qillqa llena el formulario.
Revise el destinatario, pulse «Agregar», grabe, adjunte el firmado y envíe: eso lo hace siempre usted. «Con copia»
queda vacía; solo va en un pedido de información. Si ya está en el STD, el icono de la extensión abre un menú para
elegir ahí mismo el documento. Si Qillqa no dice a qué documento responde, vincúlelos en la ficha
del recibido, en la Mesa de Partes.

**Enviar a revisión.** Abre una ventana para elegir quién revisa y dejarle una nota; esa persona recibe
el aviso y el documento queda a su cargo.

**Formato.** En «Formato general», si el sistema tuvo que apretar algo para que la firma no quedara sola,
el valor que usó sale en rojo junto al control («En el PDF: 10,5 pt»). Para que mande lo elegido:
«Si la firma queda sola» → «No tocar».

**La extensión aprende.** Al enviar un formulario en una mesa de partes, si llevaba usuario y
clave y no coinciden con lo guardado, en Contraseñas aparece «La extensión vio un ingreso…» con
«Guardar la clave» o «Descartar» (cualquiera del equipo). Lo que se escribió a mano en el
formulario queda aprendido para esa mesa: el siguiente «Autocompletar formulario» lo usa.

**Firmados que vuelven en el USB.** Si el firmador deja «…[R].pdf» junto a los originales en la carpeta
sincronizada, al pulsar «Sincronizar ahora» esos firmados se incorporan solos a sus documentos y se
apartan a la carpeta *.qillqa-importados*; lo que no se pudo identificar queda donde estaba, con el motivo.

**Un firmado que usted eliminó no vuelve.** Al quitar el documento firmado, que es lo normal para corregir el
texto y volver a firmarlo, ese archivo queda anotado como retirado: aunque siga en la carpeta, «Sincronizar» ya no lo
repone (antes reaparecía en cada sincronización y el casillero nunca quedaba vacío). La pantalla lo dice, «N se
habían eliminado», y lo aparta de la carpeta. El firmado nuevo entra como siempre. Si lo quitó por error y quiere
ese mismo PDF de vuelta, súbalo desde la pantalla del documento: así vuelve a admitirse.

**Sincronice antes de firmar.** Si el documento se corrigió después de que usted lo bajó, el PDF de su carpeta ya no es
el vigente. Qillqa compara lo que se firmó con el PDF vigente: el firmado de una versión anterior no entra, ni a mano ni
desde la carpeta, y el mensaje dice de cuándo es cada uno. «Sincronizar» lo aparta a *.qillqa-retirados* y, cuando un
archivo no se pudo copiar o quitar, dice cuál y por qué (lo más común: está abierto en otro programa).

**Firmar en otra laptop, sin USB.** Para la laptop en la que no se puede instalar Qillqa ni dejar la sesión abierta. En
«Sincronizar», «Firmar en otra laptop», pulse «Abrir puerta», elija los documentos que esperan firma y cuánto dura (15
minutos a 2 horas). Qillqa muestra un código, una sola vez. En la otra laptop abra en el navegador el enlace de Qillqa
seguido de `/firma`, escriba el código y, por cada documento, «Descargar PDF», fírmelo y «Subir firmado». La tarjeta
de «Sincronizar» va diciendo qué se descargó y qué firmado llegó. Al pulsar «Terminar», la página lista los archivos
que hay que borrar de esa laptop: eso lo hace usted, Qillqa no puede. La puerta se cierra sola al vencer, o antes con
«Cerrar puerta».

**Varios documentos.** En la bandeja, al marcar varios: «Qué bajar» elige PDF, firmados, cargos o
expedientes, y «Revisar» abre la Mesa de revisión.

**Mesa de revisión.** Para mirar juntos los oficios de un caso antes de firmarlos y enviarlos. Se marcan en la bandeja (o
se filtra por una etiqueta y se marcan todos) y se pulsa «Revisar»; también abre con el enlace
`/documentos/revisar?ids=12,13,14`. En una pantalla ancha van tres o cuatro lado a lado, con la lista de todos a la
izquierda; en una mediana, en pestañas; en el celular, uno a la vez y se pasa con el dedo. Cada columna elige qué mirar:
el documento, el firmado, «Cambios» (qué cambió desde la versión anterior: destinatario, asunto, fecha, texto), los
cargos, el recibido al que responde (su escaneo) y el evento de la agenda (día, hora, lugar; «Traer los otros
documentos del evento»). El botón de dos columnas abre otra pieza del mismo documento al lado, por ejemplo el oficio y su
recibido. Debajo del número, el cotejo: tiene número; la firma es válida, de quién y a qué hora, y cubre todo el
documento; el firmado dice lo mismo que el PDF vigente (si se firmó una versión anterior, un aviso dice qué palabras
cambian); día, hora y lugar como en la agenda; el destinatario es quien envió el recibido; tiene su cargo. Cada punto
dice Bien, Revisar, Falta o No aplica. La Mesa solo lee: lo que haya que corregir se corrige en el documento.

### Si cambia un documento ya firmado o uno de sus adjuntos

- **Editar el texto, la fecha o el formato** de un documento firmado anula
  la firma: el sistema lo avisa antes («Este cambio anula la firma…») y, si
  acepta, el firmado pasa a «anulados», el documento vuelve a «pendiente de
  firma» y hay que volver a firmarlo. Los cargos de recepción y el registro
  en el STD de la versión anulada se conservan como historia, pero **ya no
  cuentan**: hay que volver a entregarlo y a registrarlo.
- **Cambiar el nombre de un adjunto, agregar o quitar uno** también anula la
  firma: ese nombre sale en la línea «Adj.» del documento firmado.
- **Reemplazar el archivo de un adjunto** (otra versión del mismo informe,
  botón «Reemplazar archivo» en Anexos) **no** anula la firma, pero el
  expediente queda «desactualizado»: vuelva a armarlo antes de enviarlo.
- Cargar el archivo de un adjunto que estaba escrito «solo en papel», con el
  mismo nombre, no anula nada.
- Si ve «Expediente desactualizado: vuelva a armarlo», el sistema dice por
  qué (se quitó, se agregó o cambió un adjunto; la firma se anuló). Pulse
  «Volver a armar».

### Qué significa cada cosa en el seguimiento

**La ruta (pasos 1 a 8)** es el orden del trámite y es la única numeración del
sistema: 1 Redactar y guardar · 2 Vista previa (opcional, punteado) · 3 Enviar
a revisión · 4 Generar oficial · 5 Firmar · 6 Enviar · 7 Cargo de recepción ·
8 Registrar en el STD. Los campos del formulario son sub-numerales del paso 1
(1.1 Destinatario, 1.2 Asunto, …, 1.6 Cuerpo, 1.7 Anexos). El círculo relleno
es el paso que toca; el check, lo hecho. «Redactar» se da por hecho solo cuando
el documento GUARDADO tiene asunto y texto.

**El estado** dice en qué punto del ciclo está el documento. Lo mueve el
sistema con las acciones o el botón de estado de la barra:

| Estado | Qué significa | Cómo se llega |
|---|---|---|
| Borrador | Se está redactando | Al crear; o al devolverlo el revisor |
| En revisión | El diputado o un asesor lo revisa | «Enviar a revisión», o solo al abrirlo el revisor |
| Observado | Hay correcciones pendientes (antes de numerar) | Al registrar una observación; vuelve a «En revisión» al atenderlas todas |
| Aprobado | Tiene número y espera firma | «Generar oficial» |
| Firmado | Firmado, listo para salir | Al subir el documento firmado |
| Enviado | Salió del despacho | Solo, con firmado + cargo (o STD si es interno); o a mano |
| Observado posterior | Observación surgida después de enviado | Al registrar una observación; vuelve a «Enviado» al atenderla |
| Archivado | Trámite cerrado | A mano; un documento numerado nunca se borra |

**Responsable** es quién tiene el documento en mano (a quién se le encargó).
«Sin asignar» = nadie lo tiene encargado. No cambia el estado: dice quién debe
dar el siguiente paso.

**Interno / externo**: si va a una oficina del Congreso circula por el STD y
no lleva cargo de recepción; si va a una entidad de fuera, sí.

**Observaciones**: se escriben junto al campo o sección que hay que corregir
(icono de comentario al lado). Una observación pone el documento en
«Observado» y avisa al responsable (campana de la barra). Quien corrige marca
«subsanada»: el documento vuelve a revisión y quien observó recibe el aviso
para revisar la nueva versión y decir «Conforme» o «Sigue pendiente» (esto
último la reabre). Todo queda en el historial.

**Copias**: se ordenan solas según el orden institucional (Oficialía Mayor →
Mesa Directiva → comisión → grupo parlamentario → oficina de enlace →
Defensoría). **Expediente**: el documento principal es el firmado; si aún no
hay, el archivo queda marcado «(SIN FIRMA)».

**Documentos recibidos y relacionados**: *Internos* son otros documentos del
despacho ligados a este (se vinculan solos al citarlos en 1.3 Referencia; el
despacho no se responde a sí mismo). En 1.3 Referencia se busca como en el cuerpo: «Oficio 95», «Ley
27795», «@persona» o palabras del asunto, con la lista de normas, documentos, proyectos y personas; si lo
elegido es un **documento recibido**, aparece «¿Este documento le responde?» y **«Sí, le responde»** lo
vincula como «Responde a» con un clic (nunca se marca solo). *Externos* son los de otras entidades:
«Respondido por» = la entidad contestó este documento; «Responde a» = este
documento contesta a uno recibido.

### Cosas útiles

- La **bandeja** (pantalla principal) lista todos los documentos. Puede
  **buscar** por número, asunto o destinatario, y **filtrar** por tipo y
  por estado.
- El **estado** de cada documento (Borrador, En revisión, Aprobado,
  Firmado, Enviado, Archivado) se cambia con el botón de estado dentro
  del documento.
- El **historial** (icono de reloj) muestra quién hizo qué y cuándo; la columna
  **Procesado por** de la bandeja dice quién creó cada documento (todos los roles la ven,
  salvo el invitado).
- **Seguimiento** es la segunda columna de la bandeja (icono de lista con check): abre
  observaciones, encargo y ruta del trámite sin entrar al documento. Con pendientes se
  enciende y lleva el número.
- **Equipo en línea**: en la barra superior, junto a la campana, las iniciales de quienes
  están trabajando ahora (punto verde = en línea, ámbar = ausente). Un clic muestra a todo el
  equipo, qué documento tiene abierto cada uno y cuándo se le vio por última vez. Dentro de un
  documento, «También aquí: …» avisa que otra persona lo tiene abierto: guarden por turnos.
- **Inicio** reúne lo de cada persona: arriba, **Mis tareas** (las tareas de proyectos a su cargo y
  las partes que redacta y aún no se aprueban, con su plazo; un clic abre el proyecto). La tarjeta
  **Informes de representación** muestra cada semana y la versión vigente de su informe (a dos
  columnas y a una, para el teléfono); la edición interna no se publica por la web.
- **Vista previa de un proyecto de ley**, como en los documentos: en la pestaña «Texto», a la derecha.
  Mientras escribe una parte, «Vista previa» muestra cómo queda con lo que lleva, aunque no lo haya
  guardado; «Guardar» crea la versión y refresca la vista. La vista previa no numera ni queda
  registrada: el PDF que se conserva es el de «Generar PDF», que también se ve ahí mismo. El título
  de la ley sale de su parte «Título de la ley».
- **Informes de representación**: se leen a la derecha de la lista, dentro del sistema.
- **Semana de representación, de punta a punta** (2026-10-02): todo el trabajo de la semana se hace en
  el módulo, en este orden: **Nueva semana** (tema y periodo; el sistema copia la plantilla del
  despacho) → **Datos de la semana** (ámbito, equipo, oficios de convocatoria y los días del
  recorrido) → **Actividades** por día (lugar, horas, participantes, hallazgos) → **Pedidos** (con su
  actividad, entidades del directorio, prioridad, responsable y plazo) → **Fotos** (se suben al banco
  de la semana; la estrella elige las que van al informe) → **Textos del informe** (presentación,
  una crónica por día, compromisos, conclusiones) → **Generar informe**. Las cifras no se escriben:
  el informe las calcula de lo registrado. «Generar borrador» tarda menos de un minuto y deja las
  dos versiones (revista y celular); «Aprobar versión…» (diputado o administrador) genera la versión
  limpia y la registra en la gestión documental como el ISR de la semana, donde se firma, se carga
  el cargo de entrega y se registra en el STD.
- **Vista previa del informe** (en «Textos del informe»): a la derecha, como en los proyectos de ley,
  el informe tal como va —con lo escrito aunque no esté guardado—; tarda menos de un minuto y avisa
  cuando quedó atrás. No numera ni crea versión: el PDF que queda es el de «Generar informe». En el
  celular, «Redactar | Ver el informe». Lo que la semana ya sabe no se vuelve a escribir: días,
  título, periodo y ámbito salen de «Datos de la semana»; el equipo, de la semana anterior.
- **Desde una actividad**, «Pedido de esta actividad» abre el pedido con la actividad puesta.
- **Derivar un pedido**: en el pedido, «Derivar con oficio» crea el oficio en borrador con el pedido
  ya escrito y lo deja enlazado (el pedido pasa a «derivado»); «Oficio existente» enlaza uno que ya se
  emitió (p. ej. OF-0100). El pedido muestra el número del oficio cuando se genera.
- **El ISR ya no está en «Nuevo documento»** de la gestión documental: nunca pudo redactarse allí. Se
  numera y se registra desde su semana; la bandeja lo sigue mostrando para la firma, la entrega y la
  trazabilidad. Las semanas hechas antes con los YAML se traen al sistema con «Traer al sistema»
  (administrador); desde entonces sus YAML se reescriben al generar desde la web.
- **Cómo sale el PDF de un proyecto de ley** (revisión 2026-10-01): letra un punto menor que los
  oficios, párrafos sin sangría, incisos (a), 1., i)) con sangría completa, título en bloque
  justificado como en el proyecto presentado, la exposición de motivos en hoja nueva y numerada
  como la numera el texto (I.17, II, III…), el lugar de las firmas en blanco (sin nombres ni
  rótulos), las tablas repartidas según su contenido y las direcciones web de las notas cortadas
  dentro del margen. En el editor, «Título de artículo, disposición o apartado» (en «⋯») marca
  esos títulos.
- **Al entrar a un proyecto de ley el PDF ya está a la vista** (como en los documentos): el último
  generado si sigue al día con el texto; si no, la vista previa se compone sola. A la derecha, tres
  pestañas: *Vista previa*, *Generado* y *Firmado*.
- **Proyecto firmado**: botón «Firmado» del visor; solo PDF. Cada firmado queda como versión (nunca
  reemplaza al anterior), con su huella SHA-256, y la cabecera avisa si el texto cambió después de
  firmar («Firmado desactualizado»).
- **Ficha del proyecto**: se elige, no se escribe. Autor (viene del perfil del despacho), grupo
  parlamentario, cámara, comisiones (las 16 ordinarias de la Cámara de Diputados) y firmas de
  respaldo (diputados del directorio) son desplegables; los documentos de Qillqa se vinculan con un
  buscador. Si falta una opción, se puede escribir.
- **Edición simultánea**: el interruptor está en la cabecera del proyecto y dice su estado
  («Encendida» en verde / «Apagada»).
- **Encargos con aviso**: al asignar una parte, una fase o una tarea (cada tarea tiene su
  «Responsable»), la persona oye un tono, ve el aviso arriba a la derecha y, al pulsar «Abrir», llega
  directo a esa parte o tarea. «Mis tareas» en Inicio también lleva al lugar exacto.
- **Edición simultánea en un proyecto** (como Google Docs): en la pestaña «Texto», el interruptor
  «Edición simultánea» de arriba a la izquierda. Encendido, varias personas escriben a la vez en la
  misma parte, sin «Escribir» ni candado, y cada una ve el cursor y el nombre de las demás. Lo que se
  escribe se conserva solo (un punto naranja junto a la parte avisa que hay texto sin versionar);
  «Guardar versión» crea la versión con nota, como siempre. La vista previa muestra lo de todos; el
  PDF generado, solo lo guardado como versión. Para apagarlo hay que guardar antes cada parte con
  punto naranja. Restaurar una versión reemplaza el texto de todos (pide confirmación).
- **Edición simultánea en un documento** (oficio, memorando, informe…): botón «Editar en simultáneo»
  arriba del formulario, junto a «Última edición». Guarda lo que haya en la pestaña y, desde ahí,
  quienes abran el documento escriben a la vez el cuerpo y los datos (asunto, destinatario, fecha…),
  con el cursor y el nombre de cada una; la marca «En vivo · con …» dice quién está. «Guardar» guarda
  lo de todos y regenera el PDF. Solo en borradores y numerados sin firmar: al firmar o enviar vuelve
  sola a la edición por turnos. Las figuras y tablas de anexos no se ven en vivo: se comparten al
  guardar. «Apagar» guarda y vuelve a los turnos. Si el servidor compartido no responde, la pestaña
  sigue por turnos sin perder nada y ofrece «Reintentar en simultáneo».
- **Fuentes enlazadas** de un proyecto: **Buscar en Zotero** (título, autor o año; `#etiqueta`;
  `@clave`) llena la referencia con la que formatea Zotero y la enlaza por `zotero:<clave>`; si Zotero
  tiene el archivo en la biblioteca Calibre, la fuente muestra `calibre:N` (dónde está el archivo). En
  «Referencia» también puede escribir una clave — `zotero:ABCD1234` (una obra de Zotero),
  `calibre:10086` (un archivo de la biblioteca), `datafw:estudio@v1#indicador` (un paquete de datos),
  `qillqa:doc:272` (un documento del sistema)— y el proyecto muestra su título real. Zotero debe estar
  abierto en el servidor para que formatee él; cerrado, se lee una copia de su base y el buscador lo
  avisa. Si nada de eso está en el equipo, se ve la clave tal cual.
- **Aviso de llegadas (solo el administrador)**: un tono suave y el mensaje «Entró a Qillqa: …»
  cuando alguien abre el sistema (tarda hasta un minuto). Se apaga o se prueba en la ventana del
  equipo («Avisarme cuando alguien entre» · «Probar»). Nadie más lo oye ni lo ve. El navegador
  solo deja sonar después de un primer clic en la página; con la pestaña oculta y el permiso
  concedido, llega además como notificación del escritorio.
- Un **borrador vacío** (que abrió y no llenó) desaparece solo; no se
  preocupe por dejar basura.

#### El formato: general y de cada parte

**Formato general** (panel encima de la vista previa) es lo que afecta al documento
**completo**. Desplegado es una **cinta como la de Word**: grupos uno al lado del otro, cada
control con su icono, el valor que rige y un rótulo corto (el detalle sale al pasar el ratón;
«PDF: …» en rojo cuando el ajuste automático usó otro valor). Cinco grupos: *Texto* (letra del documento, interlineado, espacio entre
párrafos, sangría, letra de las tablas), *Espacios entre partes* (entre las partes de la
cabecera, del asunto al primer párrafo, del saludo al primer párrafo), *Página y pie*
(márgenes, folio, adjuntos y copias en lista o en una línea) y *Firma y sello*. Plegado, dice
en una línea lo que rige («11 pt · interlineado 1,15 · párrafos 4 pt»).

**Formato de una parte**: junto a destinatario, asunto, copias y cuerpo hay un icono pequeño
de ajustes. Abre un globo con **solo** esa parte (tamaño de letra en puntos, interlineado,
ubicación de las copias, sangría del asunto). Lo que se fija ahí **manda** sobre el formato
general; si no se fija, la parte lo hereda y lo dice («Igual al documento · 11 pt»). Cada
propiedad vive en un solo lugar: el interlineado y la sangría son del documento, no del cuerpo.

**Letra del documento (10 a 12 pt, de medio en medio punto)**: cambia todo en proporción
(cuerpo, asunto, tablas y notas al pie); el pie de página y las partes con tamaño propio, como
las copias, se quedan como están. Por legibilidad no hay nada por debajo de 10 pt. Párrafos y
listas usan el mismo espacio entre párrafos.

**La firma nunca queda sola en una hoja**: si al compilar el cierre («Atentamente» y la firma)
cae solo o casi solo en la última hoja, el sistema prueba —sin tocar lo que usted guardó— a
subir la firma (hasta 2 cm, lo que pide la firma digital), quitar aire de la cabecera y entre
párrafos, poner interlineado 1,0 y bajar la letra hasta 10 pt; si aun así no cabe, acorta un
poco la primera hoja para que la firma vaya acompañada de texto. Un aviso dice qué ajuste usó.

#### Enviar por Mesa de Partes: la extensión de Qillqa

Con la extensión instalada, **«Abrir mesa de partes»** de un documento abre la página de
la entidad y el panel de Qillqa **aparece solo dentro de ella**: «Autocompletar formulario» llena
los campos que reconoce (con borde dorado, sin enviar nada), «Autocompletar ingreso» pone el
usuario y la clave, cada dato se copia con un clic y se puede descargar el firmado para
adjuntarlo. El panel se mueve arrastrando su cabecera, se minimiza con «—» y se cierra con «✕».

**Descargarla o actualizarla, desde cualquier pantalla**: menú de su cuenta (la foto, arriba a la
derecha) o el cajón ☰ → **«Descargar la extensión»**, con la versión vigente debajo. Ese clic la
baja (Chrome y Edge, un `.zip`; Zen y Firefox, un `.xpi`) y abre una ventana con dos líneas:

- **Instalar** (una vez por computadora): descomprimir en una carpeta fija; en `chrome://extensions`
  (o `edge://extensions`), «Modo de desarrollador» → «Cargar descomprimida» sobre `qillqa-mesa-de-partes`.
- **Actualizar**: descomprimir el nuevo encima de esa misma carpeta, pulsar ↻ en la extensión y
  recargar Qillqa (F5). En otra carpeta, Chrome la toma como una segunda extensión.

Cuando sale una versión nueva, un punto aparece en su foto, la opción dice «Actualizar la
extensión» y un aviso breve lo dice una vez. En el celular la opción se ve con su explicación: la
extensión se instala en la computadora. El paquete se arma solo con la versión vigente; también
está en Directorio → Mesas de partes.

#### Enviar por Mesa de Partes: la ventana de apoyo

En «Mesa de partes» de un documento, **Ventana de apoyo** abre una ventana pequeña que queda
**encima de todo** mientras llena el formulario de la entidad (en Chrome y Edge; en otros
navegadores es una ventana aparte). Cada dato se copia con un clic: tipo, número, asunto,
fecha, folios y destinatario del documento; del titular, apellidos y nombres por separado,
DNI, fechas, ubigeo, correo, celular… También abre la mesa de partes, copia su usuario y su
clave (si el administrador los guardó), descarga el firmado o **abre su ubicación** (en la
computadora donde corre el sistema).

**Autocompletar**: la primera vez, arrastre el botón «Autocompletar Qillqa» (en la ventana o en
Directorio → Mesas de partes) a la barra de marcadores. Después, en la ventana pulse
«Preparar autocompletado» y, en la página de la mesa de partes, pulse ese marcador: llena los
campos vacíos que reconoce (con borde dorado) y no envía nada. Revise antes de enviar.

**Datos del titular**: Directorio → Mesas de partes. Todos los ven y copian; solo el
administrador los cambia.

#### La agenda se llena sola con lo que anuncian los documentos

Si un oficio (o cualquier documento) dice, por ejemplo, «una reunión de trabajo el sábado 10 de
octubre de 2026, a las 12:00 m.», al guardarlo el sistema la agrega a la **Agenda** como
**propuesta** (borde punteado, «por confirmar»), vinculada al documento y con el lugar de la
entidad destinataria. Ábrala y pulse **Confirmar** (y Guardar), o bórrela: borrada, no vuelve a
proponerse. Si cambia la fecha en el documento, la propuesta se mueve sola.

#### Contraseñas

El módulo **Contraseñas** (menú principal) guarda el usuario y la clave de cada mesa de partes y
de cualquier otro sitio, como Google Contraseñas: buscador, categorías y favoritas a la
izquierda; a la derecha la ficha, con «ver» (30 segundos) y «copiar» para el usuario y la clave,
y «Abrir» para el sitio. Cualquiera del equipo (no el invitado) agrega cuentas, con un generador de
claves seguras, y las edita; el administrador las elimina, ve «Quién la usó» y puede **importar** de una
vez el archivo CSV que exportan Google Contraseñas o KeePassXC (después hay que borrar ese archivo: tiene las claves sin cifrar). Las claves se
guardan cifradas y cada vez que alguien ve, copia o autocompleta una queda en «Quién la usó».

Una cuenta personal se deja **Solo para mí** (al agregarla, o en su ficha, «Quién la ve»): nadie más la ve ni la usa, tampoco el
administrador. Puede ocultarla quien la agregó o el administrador. Los ingresos que ve la extensión en su navegador nacen
ocultos, salvo en los sitios donde el equipo ya tiene una cuenta; el candado de cada fila los muestra u oculta al equipo, y
«Guardar» uno oculto crea una cuenta solo para usted.

Para subir **varios accesos de una vez**, el administrador usa «Agregar» → **Con ayuda de la IA**: pega los mensajes tal como
llegaron, copia el prompt, lo lleva a su IA y trae el YAML que devuelve (pegado o como archivo). La IA ve esas claves: use una de
confianza y borre la conversación. Sin IA, «Descargar plantilla» trae los accesos que aún no tienen clave: se llenan y se sube el
archivo. En los dos casos se revisa cada acceso antes de guardar; lo que **reemplaza** una clave guardada viene sin marcar. Al
terminar, borre el archivo: tiene las claves sin cifrar.

Un sitio es **una sola cuenta** aunque se entre de varias formas (con DNI, con correo, con
usuario…): cada forma de ingreso lleva su propia clave («Editar» → «Otra forma de ingreso»).
Con la extensión de Qillqa, al abrir la página de ingreso de un sitio guardado aparece
«Autocompletar acceso» con cada forma («Entrar con DNI», «Entrar con Correo»): un clic pone el
usuario y la clave. La extensión se instala en Chrome, Edge, Zen o Firefox (Directorio → Mesas
de partes).

#### El firmado

Solo se acepta como firmado el **PDF que devuelve el firmador** («…[R].pdf») de ese documento:
con firma digital y con el mismo texto y páginas que el generado. Si no cumple, el sistema dice
por qué; el administrador puede subirlo de todos modos (queda anotado).

#### Ver un PDF en grande

El botón de pantalla completa de cualquier vista previa abre el **visor completo**: miniaturas,
zoom, girar, buscar, imprimir y descargar; a la derecha, como en Outlook, la lista de todos los
archivos del documento (firmado, adjuntos, cargos, expediente…) para abrir cada uno ahí mismo.
En el celular, «Abrir PDF» abre este visor y la lista sale con «Archivos».

**Leer como libro.** Todo PDF de tres hojas o más trae el botón del libro abierto, en su sitio y en grande; el informe de la
Semana de representación abre ya así. La portada va sola y después se ven dos páginas juntas que se voltean con las flechas de los lados o del teclado. En el celular se ve una página y se pasa
con el dedo. El mismo botón devuelve la tira de hojas de siempre, en la página donde estaba. Al volver a abrir el archivo se
recuerdan la página y el modo.

**Enlaces.** En cualquier PDF, tocar una línea del índice lleva a su página (si el PDF trae el enlace) y una dirección web se
abre en otra pestaña.

En los dos, al pasar el ratón sobre un control se lee qué cambia en el papel, la opción con ★
es la predeterminada del tipo y la vista previa se actualiza sola. «Restablecer» vuelve a los
predeterminados del tipo; «Usar como predeterminado» / «Predeterminar» guarda los actuales
para los documentos nuevos de ese tipo.

#### La vista previa, en pestañas

Encima del PDF hay **cinco pestañas fijas**, en el orden del trámite:

| pestaña | qué muestra |
|---|---|
| **Documento** | fichas «Vista previa» (el PDF del sistema) y «Firmado» |
| **Adjuntos** | una ficha por adjunto, en el orden de la línea «Adj.» |
| **Referencia** | los documentos citados o relacionados, con su archivo |
| **Cargos** | los cargos (constancias) de recepción |
| **Expediente** | el PDF único del documento con sus adjuntos |

Una pestaña vacía se ve atenuada; al abrirla dice qué falta y dónde se carga. Un adjunto
escrito **solo con su nombre** tiene su ficha con el icono de «sin archivo»: al abrirla se puede
**cargar su PDF ahí mismo** (también con «Cargar archivo» en su fila de Anexos). El archivo de una
referencia se sube con el botón «Archivo» junto a ella en el formulario **o desde su ficha en
Referencia** («Cargar su PDF»), y se ve en Referencia (y en Adjuntos, porque también va en la línea
«Adj.»). «Adjuntos» y «Referencia» muestran un ✓ verde cuando todo lo suyo tiene archivo. A la
derecha, copiar y descargar lo que se ve.

Para **agregar un adjunto**, en Anexos: primero «Elegir archivo para adjuntar» y, al elegirlo,
escribir su nombre (viene propuesto desde el archivo) y «Adjuntar». Un documento que existe solo
en papel se registra con «Es un documento solo en papel». Arriba de la lista se lee si está
completo (✓) o cuántos archivos faltan; un nombre y su archivo nunca salen en dos filas.

#### Adjuntos, copias y expediente en el papel

Tras la firma, **Adj.:** y **c.c.:** salen en lista, uno por línea y alineados (los adjuntos
numerados si son varios); cada copia ocupa una línea: «Nombre, cargo». Si se prefiere todo en
una línea, se elige en Formato general → Página y pie.

**Expediente** es el PDF único con el documento firmado (o sin firma, y así se marca) seguido de
los adjuntos, los cargos de recepción y, si se eligen, las respuestas: lo que se envía o se registra en
el STD. Se arma al **final de la sección Anexos**: «Armar expediente» abre una ventana con cada pieza y
su casilla (lo que no es PDF no puede entrar); se arma en este orden: documento, adjuntos, cargos y respuestas. Ármelo al
final, con el firmado subido; si después cambia un adjunto o el firmado, aparece
«desactualizado»: vuelva a armarlo. El resultado se ve en la pestaña «Expediente».

El sello va siempre fijo abajo a la derecha de la hoja donde cae la firma, apoyado sobre la
línea del pie; si esa hoja tiene **notas al pie, va justo encima de ellas**. Nunca salta solo a
otra hoja. Solo en casos excepcionales se sube o baja un poco con «Posición del sello».

### Herramientas del editor (como en Word)

En la barra de cualquier texto: **deshacer y rehacer**, negrita, cursiva, subrayado, **tachado** (sale tachado en el
PDF: sirve para lo que se suprime en el cuadro comparativo), listas, sangrías, enlace, **nota al pie** (abre un
cuadro para escribirla; con una nota seleccionada, la edita o la quita), tabla y **buscar y reemplazar** (o
Ctrl+F y Ctrl+H dentro del texto). En «⋯», superíndice (m²) y subíndice (CO₂). A la derecha, el número de
palabras. Clic derecho sobre una tabla: insertar filas y columnas a cada lado, **combinar celdas** (seleccione
varias arrastrando) o dividirlas, y **«Título y fuente del cuadro…»**: en el PDF sale «CUADRO — N° n» con el
título encima y la fuente debajo, numerados en orden.

**Texto pegado de Word.** Al pegar varios párrafos de Word, el editor los ordena solo: las notas al pie
quedan como notas y se ven con su número, el mismo del PDF (aunque lleguen como «[1]», como «¹» o con el
número en superíndice), las listas con número o viñeta pasan a ser listas, los
subtítulos numerados («II.1. …») quedan como subtítulos, la «Fuente:» bajo un cuadro pasa a ser su fuente y
se quitan los párrafos vacíos y los espacios de relleno. Si un texto ya pegado sigue desordenado, la barra lo
ofrece arriba («Ordenar ahora»), o en «⋯ → Ordenar texto pegado de Word». Ctrl+Z lo deshace. Las fotos no
viajan al pegar: insértelas con «Fotografía», o use **«Cargar desde Word»** en el proyecto, que trae el
documento entero con sus notas y sus fotos.

### Ortografía y redacción (2026-11-28)

Mientras escribe, el editor subraya en rojo **lo que no está en el diccionario** y, más discreto, **lo que la guía de
redacción del despacho señala**: dos espacios seguidos, un espacio antes de la coma, una raya usada como inciso, una
sigla pluralizada («las UGELs»), «y» antes de palabra que empieza con i-. Lo que solo es probable, como una
concordancia dudosa o un «mas» sin tilde, va punteado y más tenue: ahí la decisión es suya.

**Clic derecho sobre lo subrayado**: salen las correcciones y **«Agregar al diccionario del despacho»**. Lo que
agregue lo ve todo el equipo en el acto, y también LibreOffice, TeXstudio y los programas de KDE la próxima vez que se
pongan al día.

**Todo junto, en una lista.** Qinti avisa cuántas palabras hay por revisar y abre la lista con un toque (o
Herramientas › «Ver la ortografía y la redacción»). Cada palabra aparece una vez, con cuántas veces sale: puede
cambiarlas todas de una o agregarla al diccionario. Debajo, lo que señala la guía y lo que el documento escribe de dos
maneras (por ejemplo, «Ley N°» en un sitio y «Ley Nro.» en otro). En el celular, la lista sube desde abajo.

**En inglés también.** Si el documento está en inglés (Herramientas › Idioma del texto), se revisa con el diccionario
inglés. Una palabra inglesa no se da por buena en un documento en español, y al revés; las siglas y los nombres
propios valen en los dos.

Se apaga y se prende en Herramientas › Ortografía, como antes. El diccionario completo está en **Administración ›
Diccionario**, y ahí también se traen de golpe las siglas y los nombres que el sistema ya conoce, se descargan
vocabularios publicados y se ponen al día los diccionarios de los programas de la computadora: KDE, LibreOffice,
TeXstudio, Zen, Zotero, Obsidian y Calibre. **Zen, Zotero y Obsidian hay que cerrarlos antes**: al salir vuelven a
escribir su diccionario y se perdería lo puesto.

**Los vocabularios se ofrecen en el orden de lo que escribimos** (2026-11-29): primero el vocabulario de la casa
(economía, salud, estadística y derecho en español), después el Tesauro de Economía del ZBW, el de la OIT (trabajo,
protección social, desarrollo económico, salud y seguridad), EuroVoc de la Unión Europea para lo jurídico, el de la
UNESCO y, al final y marcado «poco usada aquí», AGROVOC de la FAO para el agro. De cada uno se ve quién lo publica,
con qué licencia y **qué entraría**, antes de aceptar; y se puede quitar la fuente entera si no convence. De un
vocabulario ajeno no entran siglas: esas se escriben aquí, con su significado.

**El significado de una sigla** (2026-11-29). En la lista, el lápiz de cada palabra abre «¿Qué significa…?». Para una
sigla eso es lo que un documento puede declarar en LaTeX: «UGEL: Unidad de Gestión Educativa Local». Las siglas del
Directorio ya llegan con el nombre de su institución; si está incompleto, se corrige ahí. **Nada de esto sale en
ningún documento mientras no se pida**: la declaración viene apagada.

**Para encenderla en un documento** (2026-11-30): en el documento, Formato › Página y pie › **«Declaración de
siglas»** › «Al final del texto». El documento imprime entonces, después del texto y antes de la firma, la lista de
las siglas que usó con su significado, una sola vez cada una y en orden alfabético; las que no están en el
diccionario con significado no salen. Es por documento: los demás siguen como hoy. En un `.tex` escrito a mano el
interruptor es `\mostrar{siglas=true}` (en LaTeX Studio, la casilla «siglas» de su formulario).

### Otras formas de ver la bandeja

Junto al número de documentos de la bandeja hay cinco botones: **Lista** (la tabla de siempre), **Por
etapa** (un tablero por estado), **Seguimiento** (qué le falta a cada uno: por enviar, esperan cargo de
recepción, por registrar en el STD, completos; cada tarjeta dice además si su expediente está **al día**,
**desactualizado** —con el motivo al pasar el cursor— o **sin armar**), **Instituciones** (a quién se ha escrito y en qué va cada
cosa) y **Cronología** (por mes y semana). La búsqueda, las pestañas de etapa y «A mi cargo» valen en todas;
el equipo recuerda la última elegida.

### Pedidos de la semana: qué hacer con cada uno

Arriba, cinco contadores dicen en qué va cada pedido: **por derivar** (aún sin oficio), **oficio en
preparación** (el oficio existe pero no se ha enviado), **esperando respuesta**, **respondido** y
**cerrado** (ya se comunicó a la población); pulsar uno muestra solo esos. La vista **Por paso** junta los
pedidos de cada paso según la institución a la que va el oficio (la primera entidad del pedido), con los
urgentes primero. Cada tarjeta trae su siguiente acción: **Generar oficio**, **Abrir oficio**,
**Respondido** o **Cerrar**; en «⋯», cambiar el estado o **asignarlo** a alguien del equipo. Un plazo
vencido se ve en rojo y el filtro «Vencidos» los junta.

Con los botones **Institución**, **Actividad**, **Lugar** y **Tabla** se ve lo mismo de otra forma (el
navegador recuerda la elegida). Los filtros de prioridad, responsable, institución y distrito, «Sin oficio»
y el buscador valen en todas.

### Fotos de la semana

Las fotos se ven por **día y actividad**; cada sección se pliega con su flecha (la semana lo recuerda).
Arriba, los filtros con su cuenta: **Por revisar**, **Sin actividad** (no llegan al informe hasta tenerla),
**Sin pie**, **En el informe**, **Reservadas** y **Con pedido**; S, M y L cambian el tamaño.

- **Revisar muchas a la vez**: marque una foto con su casilla (o Mayús + clic para un tramo, o el círculo
  de la actividad para todas); la barra de arriba aplica a las marcadas: al informe, estado, actividad,
  pie, tipo, **Relacionar** (con pedidos e instituciones) y «A la Fototeca». Esc desmarca.
- **Elegir para el informe**: con el botón encendido, cada toque elige o quita una foto. La elegida lleva
  su número en la actividad: la **1** va en la ficha de la actividad; las del día forman su galería (4 al
  cierre del día, hasta 8 en la crónica). Una «por revisar» elegida pasa a pública; una reservada no se
  puede elegir. **Orden** sube o baja las elegidas de cada actividad.
- **Ver una foto**: un clic la abre en grande; ←/→ pasan a la siguiente. Al lado se corrige el pie, la
  actividad, el estado, si va al informe y, en las verticales, la franja que conserva el recorte (lo
  oscurecido no sale en la galería).
- **Subir**: «Subir fotos» pregunta a qué actividad van; el icono junto a cada actividad sube directo a ella.
- **Subir solas desde el teléfono** (solo en la app de Android): se enciende para una Semana y, desde ahí, cada foto que
  tome con la cámara a la hora de una actividad sube sola a ella, aunque no haya señal en ese momento. Las ve todo el
  equipo, también una foto personal tomada a esa hora: para esa, apáguelo antes. No suben las de sábado o domingo, las
  capturas ni las de WhatsApp. Se apaga solo al terminar la Semana y quedan **Por revisar**.

### Pedidos de la semana en .md

En los pedidos de una semana, el botón **«.md»** descarga todos sus pedidos en un archivo de texto con formato
(Markdown), agrupados por actividad y con su estado, entidades, responsable, plazo y oficio: se pega tal cual en
WhatsApp o en un correo y se abre en Obsidian. En «Semanas → Territorio y pedidos», **«Descargar .md»** junta
los de todas las semanas.

### Mapa de relaciones

En el menú principal, **Mapa de relaciones**: cada punto es un documento, proyecto, semana, persona o
institución, y cada línea, una relación (continua: guardada en el sistema; punteada: deducida del
destinatario, las copias o la referencia). Pasar el cursor ilumina lo conectado; pulsar abre su ficha con
sus conexiones, «Abrir» y «Enfocar» (solo su vecindad, a 1 o 2 saltos). El buscador de arriba lleva a
cualquier elemento y el botón de capas elige qué se ve (las copias de rutina y el equipo, apagados al
inicio). Desde un documento: «Más acciones → Ver en el mapa de relaciones». El botón del sol o la luna
cambia entre el fondo oscuro y el claro.

Un punto **arrastrado se queda donde se suelta** (lleva una marca pequeña); doble clic lo suelta y
«Reordenar» suelta todos. Clic derecho sobre un punto: Abrir, Ver PDF, Descargar, Enfocar aquí, Ver en el
mapa completo. En el mapa de un documento aparecen también sus **archivos** (firmado, cargo de recepción,
respuesta, adjuntos, expediente): pulsarlos los abre.

El mapa de un documento o de un proyecto **se actualiza al guardar**, y lo que acaba de citar aparece al
instante, tenue y con línea de puntos, hasta que guarde. Las normas citadas se abren en su fuente oficial
si se conoce; de un libro se copia la referencia APA.

### Citar y relacionar mientras se escribe

En el cuerpo de un documento, en las partes de un proyecto de ley y en los textos del informe de la semana,
escriba **«Ley »**, «Ley N° 277…», «D.S.», «Decreto», «Resolución», «Oficio 95», «Informe», «PL» o **«@»**
seguido de lo que busca («@huanta», «@educación»): aparece una lista con normas, documentos, proyectos,
semanas, pedidos, personas, instituciones y obras de **Zotero**. Muévase con ↑ ↓ y elija con **Enter**,
**Tab** o un clic; **Esc** la cierra. En los textos del informe, **Ctrl+Espacio** busca la palabra que
acaba de escribir.

Lo elegido queda escrito como se cita («Ley N° 27795, Ley de Demarcación y Organización Territorial»), con
un subrayado tenue que en el PDF no sale, y **queda relacionado** al guardar: aparece en el mapa del
documento o del proyecto sin registrarlo otra vez. Si borra la cita, la relación se quita al guardar. Una
obra de Zotero sale con la cita en el texto que da Zotero («(Bobbio, 1985)») y su referencia APA en nota
al pie (con Zotero cerrado, las arma Qillqa desde una copia de su base); en un proyecto de ley, la norma
o la obra citada pasa sola a sus **Fuentes**. «@obra» (o «@cita») seguido
del autor o el título busca solo en Zotero: «@obra cotler».

**El oficio que presenta un informe de la semana**: si el asunto o la referencia hablan del informe de la
Semana de Representación (SR-02, «setiembre de 2026»…), el sistema reconoce el informe y, si no hay duda y
el oficio aún no tiene número, lo adjunta y lo relaciona solo (con **Deshacer**). Si hay dudas, pregunta:
«¿Este documento presenta el Informe SR-02 (setiembre de 2026)?» con **Adjuntar**, **Otro…** y **No**. Desde
la semana, «Generar informe» → **Oficio de presentación** crea ese oficio ya redactado y con el informe
adjunto.

### Contactos (Directorio)

**Directorio** abre los **contactos**, como los de Google o del celular: arriba **Nuevo contacto**, la
búsqueda (nombre, cargo, institución, celular, correo o etiqueta) y «⋮»; debajo, una fila de filtros
—**Todos**, **Favoritos** y las **etiquetas**— y la lista: foto o inicial, nombre y, en gris, cargo ·
institución, con los favoritos arriba y una letra por grupo.

- **La ficha** (toque un contacto): foto, nombre, cargo y la institución (tóquela para ver su ficha y su
  organigrama); los botones **Llamar**, **WhatsApp**, **Correo** y **Mensaje** (si tiene cuenta en el
  chat); cada dato con **Copiar**; sus etiquetas (tóquelas para filtrar) y sus notas. La estrella lo marca
  como favorito suyo (cada cuenta tiene los suyos). En el celular, la flecha de arriba vuelve a la lista;
  en la computadora, la ficha se ve al lado.
- **Nuevo contacto → Llenar el formulario, o Editar**: nombre, celular, correo, institución y cargo; **Ver más** para el resto
  (etiquetas, tratamiento, área, teléfono fijo, anexo, correo alterno, oficina, notas y si se sugiere al
  redactar). Toque el círculo de arriba para poner la **foto**. Si ya hay alguien con ese nombre, celular o
  correo, lo avisa con «Abrir». De quien tiene cuenta en Qillqa, el nombre, cargo, correo y celular se
  cambian en **Mi perfil** o en Administración.
- **Etiquetas** (grupos): escríbalas en «Ver más → Etiquetas» (Enter agrega una nueva): Prensa, Comisión de
  Educación, Gobierno regional… «⋮ → Etiquetas» las renombra o las quita de todos.
- **Con ayuda de la IA** («Nuevo contacto → Con ayuda de la IA»), para una persona o una lista entera: escriba la lista como la
  tenga, o déjela en blanco si está en una foto; copie o descargue el prompt, llévelo a su IA y pegue lo que devuelva. Con
  **Ver su foto o PDF al lado** coteja sin cambiar de ventana (no se guarda). Cada contacto dice si es nuevo o si ya está, y
  **Corregir** abre sus datos ahí mismo; al aplicar se vuelve a revisar toda la lista.
- **Importar un archivo** («Nuevo contacto → Importar un archivo»): en Google Contacts, «Exportar» → vCard o CSV de Google; en el
  celular, Contactos → Exportar (.vcf). Suba el archivo: antes de guardar verá cada contacto y los
  **duplicados** (mismo celular, correo o nombre, también los repetidos dentro del archivo) con
  **Fusionar** (completa lo que falta sin pisar nada), **Crear** u **Omitir**. Puede ponerle una etiqueta a
  todo lo importado. La organización que no está en el directorio queda en las notas.
- **Exportar** («⋮ → Exportar»): un `.vcf` con todos, con la etiqueta elegida o con lo buscado, que
  importan Google Contacts y el celular. Desde una ficha, «⋮ → Exportar» saca solo ese contacto.
- **Repetidos**: cada grupo son fichas que parecen la misma persona. Elija la que queda y **Unir en la elegida**:
  se completa con lo de las otras, que quedan inactivas, y la Agenda, los documentos, los recibidos y el chat pasan
  sus vínculos a ella. **No son la misma persona** ya no las propone juntas. Administración tiene además **Avisar
  uniones anteriores** (lo unido antes del 12 de noviembre de 2026): dice cuántas son y pide confirmar.

Las **instituciones** siguen en «Directorio → Instituciones», con su ficha, sus autoridades (tocar un
nombre abre su contacto), dependencias y organigrama; su formulario también muestra lo de siempre y
«Ver más» para el resto.

### Notas adhesivas (2026-12-13)

Un apunte breve pegado a un contacto, una institución, un recibido, un documento, una hoja o una actividad de la
Agenda, que no cambia sus datos: «prefiere que la llamen por la tarde», «falta el anexo 2».

- **Pegar una nota.** En la ficha, toque **Pegar una nota** (u **Otra nota**), escriba y **Guardar** (o Ctrl + Intro).
  En el recibido y en Hojas las notas están tras el icono de la nota, en la barra, con el número de las que hay.
- **Para quién es.** Nace **Solo para mí**: nadie más la ve, tampoco el administrador. Con **Compartida** la ve todo
  el despacho, firmada con su nombre. La cuenta de invitado no ve notas.
- **El papel.** Seis colores para distinguirlas a su gusto; no significan nada para el sistema.
- **Fijar arriba** la deja primera en la ficha.
- **Recordar el…** Ponga fecha y hora: ese día le llega un aviso a su campana que abre la ficha. El recordatorio es
  solo para quien escribió la nota, aunque sea compartida.
- **Cambiarla.** Toque el texto o «⋯ › Editar». Solo la cambia quien la escribió.
- **Archivar.** «⋯ › Archivar» la quita de la vista. En **Archivadas** se puede **Devolver** o **Eliminar**. Una nota
  compartida también la puede archivar el administrador.
- Al unir dos contactos repetidos, las notas pasan a la ficha que queda.

### Organigramas

En «Directorio → Jerarquía», el icono junto a una entidad abre su organigrama. La vista
**Oficial** trae todos los órganos con la línea que los une (la leyenda dice qué significa cada una); la **Jerárquica**, solo la
línea de mando; la **Funcional**, qué encarga la norma a cada órgano (tóquelo y verá con quién se relaciona); la
**Interinstitucional**, con qué otras entidades se relaciona y qué norma lo dice; la **Histórica**, la estructura de cada documento
cargado y qué cambió frente a otra; y la **Personalizada**, lo que usted elija. En esta, «Qué se muestra» quita clases de órgano, empieza en
uno o escribe bajo cada nombre lo que le encarga la norma; al tocar un órgano se puede ocultar o ver solo su rama. «Guardar» le pone
nombre: solo la ve usted, en todos sus equipos. «+ 5 órganos» abre una rama y «Plegar», al pasar por la caja, la cierra; arriba a la derecha están ver entero,
abrir todo y solo dos niveles, y a la izquierda el buscador (Intro pasa al siguiente). Al tocar un órgano se abre a su lado qué
hace y de quién depende. **Fuera del organigrama** nombra lo que el Directorio guarda bajo la entidad y no es parte de ella.
«Imprimir o guardar» da una hoja A4, A3 u oficio, o un SVG, tal como se ve. Bajo el nombre dice contra qué documento se cotejó.

### Membrete y pie: el nombre del año, el contacto y el logo (2026-12-29)

«Gestión documental → **Membrete y pie**» (lo cambia quien administra):

- **Nombre del año y del decenio**: uno por año. Escriba el de 2027 cuando se publique: los documentos con fecha de 2027 lo llevan
  solos y los de 2026 conservan el suyo. Sin registrar, sale el del año anterior. Un decenio vacío no se imprime.
- **Contacto del pie**: correo, dirección (cada renglón sale en su línea), celular y teléfono. Lo que quede vacío no se imprime.
- **Logo del pie**: «Cambiar logo», «Volver al original» o apagar «Imprimir el logo».

A la derecha, la vista previa de cada año. El contacto y el logo rigen en todo PDF que se genere desde ese momento, también al volver
a generar uno anterior. Vale para oficios, proyectos de ley y el informe de la Semana.

### Vigencias: qué actualizar y cuándo

En «Directorio → **Vigencias**», **Qué actualizar** ordena lo urgente: vencido, por vencer, por revisar, sin fecha y lo que falta.
**Actualizar** da dos caminos: **Con formulario**, o **Con ayuda de IA** (copie el prompt, péguelo en su asistente, traiga el
resultado y verá qué cambia antes de guardar). Si el dato sigue igual, «⋯ → Lo comprobé hoy y sigue igual».

- **Por revisar**: lo hallado en El Peruano y gob.pe, y las oficinas que nombró un documento recibido y no cuadran con el organigrama.
  Nada entra solo: cárguelo, marque **Ya está** o **Descartar**. Una oficina se resuelve con **Agregar**, **Actualizar** o **Con el prompt**.
- **Documentos**: qué pide la norma a cada tipo de entidad, con su artículo.
- **Frecuencias**: cada cuánto se revisa cada dato, y los interruptores de la búsqueda diaria.
- **En la ficha**, «Vigencia de los datos» muestra lo mismo de esa entidad. «⋯ → Ajustar a mano» dice si un documento le toca o no.
- **Clasificar entidades** (Instituciones, ⋮, solo administración) propone nombre, tipo y adscripción con su norma; se aplica lo marcado.
- **Enlazar relaciones** (en el mismo menú) muestra las fichas que un dato nombra sin llevar a ellas. Toque una para leer cada dato y
  desmarque lo que no corresponda. Conviene abrirla después de cargar un documento.

### Distritos y aniversarios

En «Directorio → **Distritos**», los distritos de Ayacucho con su ley y fecha de creación; «Orden → Aniversario
más próximo» muestra los que vienen. En el Inicio aparecen los que cumplen años de creación en las próximas dos
semanas (para preparar el saludo del despacho). La fecha es la de su ley de creación: confirme con la
municipalidad si celebra otro día. Para añadir otro departamento, se agrega su CSV en `../qillqasqa/qillqasqa/catalogos/`.

### Mesa de Partes (antes «Recibidos»)

En el módulo **Mesa de Partes** (en el celular, en la barra de abajo) se registra todo lo que llega al
despacho: cartas de gremios,
pedidos de municipios, invitaciones, citaciones y las respuestas de las entidades a nuestros oficios.

1. **Registrar**: arrastre uno o varios PDF sobre la página (o «Registrar documentos» y elíjalos; en el
   celular, toque para elegirlos). El sistema lee de cada uno su **ficha**: el número de registro STD (del
   nombre con que lo descarga el STD, «2437652-OFICIO-…pdf», o del texto), la fecha, el documento («Oficio
   N° …»), el remitente (si está en el directorio, lo reconoce), el asunto, la referencia, qué pide
   (responder, agendar, emitir opinión, interceder o solo para conocimiento) y un plazo sugerido en días
   hábiles (sin sábados, domingos, feriados ni días no laborables del Perú). Revise
   cada ficha —con el PDF al lado— y corrija lo que haga falta; para varias cartas iguales, ponga la misma
   **campaña** y el mismo responsable a todas con «A todos los marcados». Luego **Registrar**.
   - **Word e imágenes**: también se pueden soltar un `.docx` o una foto (JPG, PNG); el sistema los pasa a
     PDF antes de leerlos.
   - **Partes de un mismo envío** (la citación, su agenda y los proyectos de ley; un oficio en varios
     archivos): márquelas y toque **Unir en un documento**; quedan en un solo PDF, en el orden de la lista.
   - **Pegar resumen**: el botón del portapapeles de cada ficha recibe el mensaje que se escribió en el
     grupo con el prompt de recepción (📌 NUEVO DOCUMENTO RECIBIDO o 🗓️ AGENDA — NUEVA ACTIVIDAD) y llena
     la ficha: documento, remitente, fechas, n.º STD, asunto, contenido, qué pide y plazo. Si es una
     **agenda**, propone además el evento («Crear también en la Agenda»): al registrar se crea en la
     Agenda, vinculado al recibido. Si la actividad ya estaba en la Agenda (mismo día, título parecido),
     ofrece «Vincular al evento que ya está en la Agenda» y no la duplica.
2. **Duplicados**: si el PDF ya estaba registrado (el mismo archivo, o el mismo número STD aunque sea
   otra descarga o una copia «(1)»), lo avisa y no lo registra otra vez; «Ver la registrada» la abre.
3. **Atender**: elija un responsable y un plazo (al asignarlo le llega un aviso). La lista pone primero lo
   que vence antes; los filtros muestran lo nuevo, lo vencido, lo suyo o una campaña.
4. **Responder**: crea el borrador del oficio de respuesta con el destinatario, el asunto y la Referencia
   ya escritos, y lo deja vinculado. También se vincula solo cualquier oficio que cite en su
   **Referencia** el número STD del recibido (en la Referencia, escriba «Oficio …» o «@» y elija el
   recibido del grupo «Mesa de Partes»). Cuando ese oficio se **firma o se envía**, el recibido pasa solo a
   «Respondida».
5. **Agendar** y **Crear tarea** llevan a la Agenda y a Tareas con el recibido. **Archivar** lo saca de la
   lista (se reabre cuando haga falta), por ejemplo lo que era solo para conocimiento.

Si un plazo vence sin respuesta, el responsable recibe el aviso «Sin respuesta» y el recibido se marca en
rojo. En el Inicio, «Mesa de Partes: por atender» resume lo nuevo, lo que vence pronto y lo vencido.

Vence lo que tiene un plazo del documento o puesto a mano, y la reunión o audiencia que espera decisión. La invitación o
citación cuyo evento ya pasó se cierra sola («evento pasado»); si aún hay algo que hacer, marque **Requiere atención: Sí**.
Lo que solo pasó el plazo que sugirió Qillqa queda como **demorado**, aparte.

### Mesa de Partes: casos, análisis y cuadros (2026-11-07)

- **Subir de todo**: PDF, Word, Excel, CSV, PowerPoint, fotos y escaneos. El archivo original se guarda tal como llegó
  (en «Recepción», el botón con su formato, por ejemplo XLSX, lo descarga); el PDF es la copia para leerlo.
- **Duplicados**: solo se detiene el MISMO archivo. Los archivos de un mismo envío del STD (mismo número) no son
  duplicados: se ven como «Del mismo envío». «Mismo contenido» u «otra versión» se avisan y la casilla queda sin marcar;
  si es otro documento, márquela y regístrelo.
- **Ver un anexo**: en «Recepción», el ojo de cada archivo lo abre en el visor y la pestaña «Ficha» muestra **sus** datos
  (se corrigen ahí). «Ver el principal» vuelve al documento principal.
- **Casos**: en «Casos» de un recibido se ven sus códigos (CUI, proyecto de ley…) y sus fichas de caso; si la ficha de su
  CUI ya existe, «Sumar»; si no, «Crear la ficha». En «Casos y CUI» (arriba) se busca un CUI (siete dígitos) o un proyecto
  de ley (123/2026) y se abre su ficha: datos, situación oficial con su fuente, semáforo, documentos, acciones, análisis e
  historial; «Consultar en el MEF» trae lo que dice hoy el MEF del proyecto; «Redactar un oficio del caso» crea el
  borrador en Gestión documental. El cuadro se descarga en Excel desde «⋮».
- **Análisis**: en «Análisis» de un recibido salen primero los análisis **recomendados** para ese documento (por su tipo y
  sus códigos: un expediente técnico trae «Expediente técnico», «Proyecto de inversión», «Ejecución de obra»; un
  documento con un proyecto de ley trae las miradas de Yachay) y, con «Todos», el catálogo entero por
  categorías. Elija uno, «Copiar el prompt con el contexto» (lleva la ficha, los códigos, el caso con su situación
  oficial, sus documentos, los anexos, el pedido original del despacho y lo que sabe Yachay), péguelo en
  su IA con el archivo, y pegue aquí lo que responda. Se ve en simple: qué es, lo nuevo, qué hacer, qué verificar, qué
  concluye la IA. Marque lo que va a la ficha del caso (lo que la IA solo deduce viene sin marcar) y «Guardar y llevar a
  la ficha». Un mismo documento admite varios análisis (otro perfil, otro día): todos quedan abajo, y cada uno se copia
  entero o por secciones (lo nuevo, por verificar, conclusiones, la tabla de datos).
- **Yachay desde la Mesa**: en «Casos» de un recibido, el bloque «En Yachay» dice si el
  documento ya está en el acervo, qué normas cita y con qué vigencia, y, si trae un proyecto de ley, su ficha del Congreso
  con su estado; «Estudiar este documento» abre el laboratorio de Yachay con ese documento puesto. La
  ficha de un caso «Proyecto de ley» enlaza la ficha del Congreso: no se crean dos.
- **PromptLab** (solo para su dueño; no aparece a nadie más): su biblioteca de prompts, sobre los archivos de la carpeta. Se busca por
  contenido, se filtra y se agrupa en colecciones. Cada prompt se llena como un formulario y se copia listo; también se edita, se
  mejora con la IA que use, se relaciona con otros y vuelve a cualquier versión. «Ordenar» muestra lo parecido, lo incompleto y lo
  que cita algo que ya no existe. Lo eliminado va a la Papelera. Si el archivo cambió por fuera mientras lo editaba, ofrece unir las
  dos ediciones. En cada módulo, «Copiar el prompt» sigue igual y toma siempre la última versión guardada.
- **Copiar y exportar tablas**: junto a cada tabla (el cuadro de casos, la tabla dinámica, el seguimiento de enviados, la
  matriz de hallazgos de Yachay) hay un menú para copiarla con columnas (Excel, Calc, Word), copiarla
  en Markdown o descargarla en Excel, CSV o Markdown. Lo que se exporta es lo que se ve, con los filtros puestos.
- **Análisis y cuadros**: filtros combinados, cifras, gráfico (toque una barra para filtrar), tabla dinámica y los
  documentos filtrados; «Excel» o «CSV» descargan lo filtrado.
- **Seguimiento de enviados**: los oficios que esperan respuesta, por situación y por entidad, con las respuestas que
  llegaron. La ruta de cada oficio (recibido por la entidad, registrado, derivado, en atención) se anota en su
  «Seguimiento» con la oficina, el funcionario, el código y el enlace de consulta.
- **Una invitación a la que no se asistirá**: «No podrá asistir» crea el borrador del oficio de agradecimiento y excusa.

### Mesa de partes virtual

Cualquier persona, institución o empresa puede presentar documentos al despacho desde
**`<enlace del sistema>/mesa-de-partes`**, a cualquier hora y **sin cuenta**. Lo que llega aparece en
Mesa de Partes con la marca «Mesa virtual».

**Encenderla o apagarla (Administración → Módulos).** Viene apagada. Apagada, su enlace muestra el mensaje
que se escribe ahí mismo y no recibe documentos nuevos; quien ya presentó sigue su trámite. Al encenderla, revise el horario de atención —de fábrica, **las 24 horas, todos los días** (TUO de la Ley
27444, art. 117.1): lo que llega queda presentado el día y la hora en que llegó—, agregue los
días no hábiles propios del despacho (los feriados nacionales ya se cuentan), el plazo para subsanar
(2 días hábiles, como el TUO de la Ley 27444), los límites de tamaño y los tipos de documento, y
**Guardar**. Si apaga «Las 24 horas, todos los días», elige días y horas de atención y lo que llegue fuera
de ellos se tiene por presentado el día hábil siguiente. Un horario que ya estaba guardado se respeta: la
mesa que se encendió antes de este cambio sigue con lunes a viernes de 08:30 a 17:30 hasta que alguien
encienda «Las 24 horas». En «Enlace público» escriba el enlace permanente seguido de `/mesa-de-partes`
(`./enlace.sh --ver` lo muestra) y use **Copiar enlace** para compartirlo por WhatsApp, en el portal o
en un cartel.

**Por fuera (quien envía).** Dos botones: **Enviar un documento** y **Seguir mi trámite**.
1. Enviar, en cuatro pasos: quién envía (persona con DNI o carné de extranjería, o entidad con RUC y
   quien la representa; un celular o un correo), el documento (tipo, número, folios, asunto y, si
   responde a un documento del despacho, su número), los archivos (el principal en PDF y anexos en PDF,
   JPG o PNG) y revisar, marcar la declaración jurada y la autorización de datos personales, y **Enviar**.
2. Al instante, el **cargo**: expediente, código de seguimiento, fecha y hora de recepción (con la mesa de
   24 horas, es también la de presentación; con horario de atención, el cargo dice además desde cuándo se
   tiene por presentado) y la huella de cada archivo. Se descarga en PDF, se imprime o se copia el código. No se envían correos: el cargo lo dice.
3. Seguir: con el **código** y su **documento de identidad** (o el RUC, o el DNI de quien representa)
   ve el estado en una línea de tiempo y la historia. Si está **Observado**, lee qué falta y hasta
   cuándo, y sube ahí mismo lo que subsana. Si está **Atendido**, descarga la respuesta.

**Por dentro (el equipo, en Mesa de Partes).** El interruptor **Mesa virtual** de la lista deja solo lo que
llegó por la página pública; cada fila dice el estado que ve el remitente. Al abrir uno, la pestaña
**Mesa virtual** muestra expediente y código (con «Copiar», para dictarlos por teléfono), el remitente
con su contacto, los archivos (descargar), la historia y las acciones:
- **En revisión**: el remitente ve que se está revisando (también pasa solo al asignar responsable).
- **Observar**: escriba TODO lo que falta en un solo acto (no se puede volver a observar por otra cosa)
  y elija el plazo en días hábiles; el sistema calcula hasta qué día. La subsanación llega como archivo
  nuevo, con aviso en la campana y en el canal Mesa de Partes; si llegó tarde, queda marcada «fuera de plazo».
- **Derivar**: está en atención (con una nota para el remitente, si hace falta).
- **Atender**: elija el oficio propio que responde (debe estar **firmado o enviado**; vincúlelo antes en
  «Respuestas y relaciones» o créelo con «Responder») o suba el PDF de la respuesta, y un mensaje. El
  remitente la descarga desde su seguimiento.
- **Archivar** (con el motivo que leerá el remitente; por ejemplo, «no se subsanó en el plazo: se tiene
  por no presentado») y **Reabrir**.

**El remitente al directorio.** Debajo de sus datos, el sistema propone guardarlo como contacto: la
persona (nombre, celular, correo) o la entidad (razón social, RUC, correo, teléfono, dirección) y quien la
representa. Si ya hay una ficha con el mismo celular, correo o nombre (la entidad, con el mismo RUC o
nombre), lo dice: **Vincular** la usa y completa lo que le falte, sin pisar nada; si no es la misma,
«No es la misma: crear otro». Si no hay ficha, **Crear contacto**. Nada se crea solo. El recibido queda
vinculado a la ficha (en adelante muestra su nombre y cargo vigentes). El DNI no pasa al directorio.
Quien envía lo autoriza al marcar la casilla de datos personales: para atender el trámite y mantener
contacto con el despacho (Ley 29733). Los registros de seguridad de la página (IP y navegador) se
conservan por el plazo que fija la ley.

Todo lo demás del recibido (ficha, Responder, Agendar, Crear tarea, pegar el resultado del prompt)
funciona igual que con cualquier otro.

### Mediateca (antes Fototeca)

En el menú principal, **Mediateca**: el archivo de fotografías y videos del despacho. «Subir» (o arrastrarlas a
la ventana) guarda el original una sola vez (avisa de las repetidas) y lee la fecha y el lugar de la cámara.
Las fotos se ordenan por día; a la izquierda, álbumes, etiquetas, personas, semanas de representación,
línea de tiempo y papelera. Marcar varias (Mayúsculas para un tramo) permite etiquetarlas, moverlas a un
álbum, cambiar su estado (por revisar, pública, reservada), descargarlas o mandarlas a la papelera. Abrir una
foto muestra sus datos para corregir título, pie, lugar y etiquetas; **«Editar»** gira, endereza, recorta
(3:2 para informes, 4:5 y 1:1 para publicaciones, 9:16 para historias) y ajusta brillo, contraste y
saturación sin tocar el original; **«Exportar»** la baja con esos ajustes. Desde un proyecto de ley,
«Fotografía → Elegir de la Fototeca»; desde las fotos de una semana, «Desde la Fototeca». Lo subido en una
semana entra también a la Fototeca; el administrador trae lo anterior con «Traer fotos de las semanas».

Los **videos** (MP4, MOV, WEBM) se suben igual y se guardan una sola vez; en la cuadrícula llevan ▶ y su
duración, y el selector «Fotos y videos / Solo fotos / Solo videos» los separa. Al abrir uno se reproduce
ahí mismo (se puede adelantar); no se edita en la Fototeca —se edita en Prensa— y el botón de descarga
baja el original. Todo lo que se exporta en Prensa (posts, historias, portadas, videos) se guarda solo en
la Mediateca, con nombre por fecha: se ve en su panel, sección **Prensa**, por formato, con el nombre que se le dio; si salió de una foto, aparece también entre sus versiones.

**Las actividades de un día.** Cada día se reparte en sus actividades, con las fotos y videos de cada una. Un **álbum**
reúne varias actividades, aunque sean de días distintos: el de una Semana de Representación tiene todas las suyas.

- **Las que ya tienen nombre** no hay que crearlas: las de la Semana de Representación aparecen solas en su día. Cuando
  la hora de unas fotos coincide con una de ellas, basta «Agregar las N». Las semanas anteriores ya están repartidas.
- **Lo que propone la Mediateca**: cuando pasan 30 minutos sin fotos, supone que empezó otra actividad y muestra ese
  tramo con sus horas. «Crear actividad» lo acepta y el nombre se cambia pulsando sobre él. En el reloj del día se elige
  15 minutos, 1 hora o no proponer.
- **A mano**: marque las fotos (Mayúsculas para un tramo) y pulse «Crear actividad» o la tecla **G**; en el celular,
  mantenga pulsada una foto y use «Actividad». Ahí mismo se eligen las que ya existen, de ese día o de otro.
- **Agregar y quitar**: con fotos marcadas, el nombre de cada actividad ofrece «Agregar las N». «Quitar de la actividad»
  (en la barra de lo marcado; en el celular, en «Más») las saca sin borrarlas ni sacarlas de su álbum.
- **A un álbum**: en «⋮» de la actividad, «Poner en un álbum…»; o, con el álbum abierto, «Agregar actividades», que deja
  elegir varias a la vez.

A la izquierda, la sección **Actividades** las lista por fecha, con buscador; en el celular están en «Colecciones».
La Semana y la Mediateca muestran lo mismo: si aquí pone una foto en una actividad de la Semana, aparece en ella, y si allá
la cambia de actividad, cambia aquí. La favorita y las etiquetas se ven y se cambian desde los dos lados. Una foto elegida
para el informe conserva su actividad aunque aquí se la quiten.

**Clic derecho en el panel** (o mantener pulsado, en el celular): un álbum se abre, se le cambia el nombre, la fecha y la
descripción, recibe fotos o actividades, se junta con otro o se elimina. Las actividades y las etiquetas tienen el suyo.
Eliminar un álbum no elimina sus fotos.

**Eliminar también en el celular.** Con el celular conectado («Mi celular», en el panel; se conecta desde la app de Android),
al eliminar una foto o un video se pregunta dónde: solo en Qillqa, en Qillqa y en el celular, o solo en el celular. Las
favoritas y los álbumes que ponga aquí van solos a su galería; se apaga en «Mi celular». El celular avisa y Android pide
permiso antes de cambiar nada. Sirve también desde la computadora: el pedido espera hasta 30 días.

**Etiquetas, pocas y las mismas para todos.** Al escribir se ofrecen Reunión, Discurso, Entrega, Visita a obra, Entrevista,
Foto grupal, Documento, las redes y las que el equipo agregue. El nombre de una actividad no se acepta como etiqueta: para eso
está la actividad. En la sección Etiquetas se agrega, se cambia o se quita una, y «Ordenar» propone cuáles sobran; cada cambio
se puede deshacer.

**Compartir.** El botón abre las redes con su logo, aquí y en los tres editores de Prensa. Al elegir una, la foto queda con la
etiqueta de esa red. En el celular se abre el menú de compartir; en la computadora se descarga y se abre la red.

**La etiqueta «Semana de representación» se pone sola** a las fotos tomadas entre las fechas de una Semana programada, y
se corrige si esas fechas cambian. Si la quita de una foto, no vuelve.

**Dónde se publicó cada foto.** Las etiquetas Facebook, Instagram, TikTok, X, YouTube, Flickr, WhatsApp, Telegram,
Threads, LinkedIn y Pinterest se ven en la foto con el logo de la red. En la ficha, «Publicada en» las pone de un toque.

**El original y sus editadas.** Una foto con versiones (recortada, con marco, pieza de Prensa) se ve como una sola, con
la señal «1 editada». Al pulsarla se abre con la tira de sus variantes debajo: el original y cada editada, y en la
computadora «Comparar» las pone lado a lado. Con «Editadas aparte» (en el celular, «⋮ → Ver las editadas aparte») cada una
sale junto a su original, con la señal blanca «Editada».

**Subir a una actividad.** «Subir» no pregunta nada: cada foto queda en su día. En la flecha de al lado se elige «A una
Semana de Representación» (la semana y su actividad: entran a la Mediateca y, además, al banco de trabajo de esa semana,
donde se eligen para el informe) o «A otra actividad» (una que ya existe o el nombre de una nueva, que queda en el día de
cada foto). Conviene subir por actividad; lo elegido se recuerda para la tanda siguiente.

**Copia en su equipo.** Con «Copia local» se elige una vez una carpeta de la laptop (por ejemplo
Imágenes o Pictures); desde entonces las fotos se guardan ahí por **Año/Mes**: las marcadas, la vista
entera o «lo que falta», y también lo que se suba desde ese equipo. Nada se baja solo: en la cuadrícula,
un punto verde dice qué está ya en este equipo y un punto blanco qué solo está en la Mediateca. Solo en
Chrome o Edge. La lista «Por día y actividad» cambia la agrupación: día, mes, álbum, semana o etiqueta.

### Prensa

En el menú principal, **Prensa** (lo ven la cuenta de prensa, el titular y el administrador): el estudio
de piezas gráficas del despacho, con la identidad visual. Arriba, cuatro opciones:

- **«Piezas»** (como Canva): empezar desde un tamaño (post, historia, portada, A4…) o una plantilla de la
  marca; elementos (formas, marcos para fotos, collages, insignias, gráficos, tablas, código QR), panel de
  **Marca** (colores, estilos de texto, logos, firma), varias páginas (carruseles), **«Cambiar tamaño»** a
  otro formato y exportar a imagen, PDF o PDF de imprenta.
- **«Fotos»** (como Photoshop): capas con modos de fusión, selecciones (rectángulo, elipse, lazo, varita
  mágica), pinceles, clonar, curvas y niveles por canal, filtros, texto, tamaños de redes, marcos y logos.
- **«Video»** (como CapCut o Kdenlive): línea de tiempo con varias pistas, cortes, velocidad, transiciones,
  títulos y rótulos de la marca, música y **subtítulos automáticos**; se exporta en la laptop o en el navegador.
- **«Formatos y marcos»**: encuadre rápido de una foto o video con marco y rótulo para una red.

Las fotos que ofrece el estudio son las de la **Fototeca**: las públicas y las del álbum «Prensa» (créelo y
ponga ahí lo que prensa puede usar aunque aún no sea público). Para empezar desde una foto, ábrala en la
Fototeca y pulse **«Usar en Prensa»** (el ícono de periódico): se abre en «Fotos» con sus ajustes.
Lo que se exporta en «Formatos y marcos» queda en la carpeta de su red social **y** en la Fototeca, álbum «Piezas de
prensa»; en «Piezas», el diálogo **Exportar** trae **«Guardar en la Fototeca»** (con el nombre de la edición y la
foto de origen en el pie), porque su exportación normal solo descarga el archivo en la computadora; lo
que se sube al estudio también llega a la Fototeca, por revisar. Los **videos** exportados («Formatos y marcos»
o «Video») entran a la Fototeca cuando el estudio termina de hacerlos, mientras la página sigue abierta. Si la página dice que el estudio no está
encendido, el `.env` necesita `IDENTIDAD_PERFIL` (el perfil de identidad del despacho) y reiniciar con
`./iniciar.sh`. La cuenta de prensa se crea en Administración con el cargo **Prensa**.

### Tareas y Agenda

En el menú principal, **Tareas y Agenda**: los encargos del equipo con responsable, plazo y estado, y la
agenda del despacho. Arriba, sus opciones: **Mis tareas**, **Hoy**, **Tablero**, **Agenda**, **Gestión pública**,
**Todas** y **Nueva tarea**. En el Inicio, «Agenda de hoy» y «Mis tareas de hoy» (con las vencidas) lo resumen.

- **Legislatura y receso** (desde el 2026-12-21). En el receso parlamentario la Agenda omite sola las sesiones ordinarias del
  Pleno y de las comisiones, y sus recordatorios; vuelven con la legislatura siguiente. Una línea sobre el calendario dice
  cuántas se omiten: al tocarla, «Sí hay sesión» devuelve una fecha. Las fechas están en «⋮» → «Legislatura y receso»: si el
  Congreso amplía o adelanta una legislatura, «Corregir»; «Volver a las fechas oficiales» lo deshace. La Comisión Permanente,
  las comisiones investigadoras y las sesiones sueltas no se omiten.
- **Gestión pública** (desde el 2026-12-21). El calendario del Estado: presupuesto, inversiones, abastecimiento, Cuenta
  General, planeamiento, control y Congreso. Arriba, lo próximo; después, doce meses con las fases de cada ciclo (los puntos
  son las fechas principales), y la lista de lo que vence, que se filtra por nivel de gobierno y sistema. Toque un ciclo para
  ver su recorrido y una fecha para ver a quién obliga, su norma y «Crear tarea».
  - **Por entidad** muestra un renglón por ministerio, organismo autónomo, gobierno regional, municipalidad y lo que obliga a
    toda entidad pública. Toque uno para ver sus fechas por proceso (el año escolar, el predial, el Sello Municipal). El filtro
    de la lista también elige una sola entidad.
  - **Estimada** quiere decir que el cronograma de ese año aún no se publica: cuando salga, «Corregir» pone la fecha y la
    norma; «Volver a la fecha calculada» lo deshace. Lo que falte se agrega con «Añadir fecha».
  - Las fechas principales se ven también en la Agenda y en «Hoy». En «⋮» → «Qué se ve en la Agenda» se eligen todas o
    ninguna, y se devuelven las ocultas. No envían avisos.
- **Alta rápida**: escriba la tarea en una línea y pulse Enter. Puede agregar cuándo («mañana 15:00»,
  «el viernes», «7/10», «en 3 días», «próxima semana»), para quién («@cuenta»), la prioridad («!alta»,
  «!urgente») y etiquetas («#comision»). Debajo se ve lo que el sistema entendió antes de crearla. Sin
  «@», la tarea queda a su cargo.
- **Ficha de la tarea** (pulsar su texto): responsable, plazo y hora, prioridad, estado (por hacer, en
  curso, en espera, hecha, cancelada), lista, etiquetas, detalle, **lista de verificación**, **vinculada
  a** (un documento, proyecto de ley, semana, recibido, persona o institución: escriba parte de su número
  o nombre) y la conversación con el historial de cambios. Al marcarla hecha puede indicar el
  **entregable** (el documento que resultó). El círculo de la lista la marca hecha de un toque.
- **Tablero**: las tareas de todo el equipo por estado; arrástrelas entre columnas. En el celular, use
  «⋮ → Mover a…». **Mis tareas**, el Tablero y la **Matriz** muestran solo los días que elija (Día, 3 días, Semana, Mes o Todas; «‹ Hoy ›»
  para moverse). Una tarea sale en el día de su plazo; sin plazo, en el que se creó; hecha, en el que se cerró. Lo vencido
  se ve mientras se vea hoy. Lo demás está en «N más en otros días». Al buscar se ven todas las fechas. El color de cada tarjeta es
  su prioridad (arena: hacer ahora; gris azulado: planificar; verde tenue: delegar; gris: después) y lo que crea el sistema
  va más claro. Al tocarla se abre su tarjeta rápida: **Hecha**, Estado, Prioridad, Plazo y sus pasos, que se marcan ahí.
  Una tarea lleva un círculo, que la marca hecha de un toque; una reunión o un evento, el calendario y su rótulo.
  Una tarea vencida se ve hasta que se haga; una reunión, hasta el final de su día (después, en su fecha o con el filtro
  «Reuniones que ya pasaron»).
- **Mostrar, agrupar, ordenar y filtrar** (Tablero y Matriz): «Mostrar» deja solo tareas o solo reuniones y eventos; «Agrupar»
  parte cada columna (por plazo, responsable, etiqueta, paso del trámite…); «Ordenar» cambia el orden; «Filtros» limita por
  prioridad, plazo o etiqueta. En el celular, todo está en «Vista». «Volver a lo normal» lo quita. Arrastrar una tarjeta para
  ordenarla vale con el orden «A mano».
- **Plantillas** (menú «⋮»): semana de representación, sesión de comisión, proyecto de ley y pedido de
  información. Elija la fecha de referencia (el lunes de la semana, el día de la sesión…) y el sistema
  calcula el plazo de cada paso; puede crear una tarea con su lista o una tarea por paso.
- **Crear tarea desde donde está el trabajo**: el ícono de tarea en el visor de un documento y en la
  tarjeta de una persona del directorio; desde Mesa de Partes, la tarea o el evento nacen vinculados al
  documento recibido.
- **Avisos**: la campana avisa cuando le asignan una tarea, cuando comentan una suya, cuando se cierra
  lo que usted encargó, cuando lo incluyen en un evento y, una vez al día, de lo que vence en 24 horas
  o ya venció.

**Agenda**: mes, semana o día (en el celular la semana se ve como lista). Pulse un hueco para agendar.
Los **feriados del Perú** marcan su día en rojo con su nombre (Jueves y Viernes Santo se calculan cada año);
los días no laborables del sector público y las fechas cívicas (Día de la Madre, del Maestro…) solo llevan su
nombre.
Cada evento tiene tipo (pleno, comisión, reunión en el despacho, externa, semana de representación,
medio, otro), estado, horario o todo el día, lugar y modalidad (con enlace si es virtual), quién va
(del equipo, del directorio o un nombre, con su papel) y vínculos. **Se repite** cada semana o cada dos
en los días elegidos; «Omitir solo esta fecha» quita una sesión sin tocar las demás. Al abrir una fecha, «Estado del
25/11» (suspendido, cancelado, realizado) se aplica solo a ella o, si lo elige, a ella y las siguientes. Mientras lo llena,
el sistema avisa si **choca** con otra cosa (dos comisiones a la misma hora o alguien en dos sitios), y
la agenda marca los cruces del periodo. Las tareas con plazo se ven en su día.

La lista se **oculta** con la flecha de su encabezado (vuelve con la línea «N por confirmar») y, en «Filtrar», **En el
calendario** deja solo las que ya están puestas o solo las que no.

**Por confirmar en el calendario**: lo que se pidió espera en «Por confirmar» (a la derecha; en el celular, la línea «N por
confirmar»). Marque las que quiera considerar (la casilla del encabezado marca todas las que se ven) y pulse **Poner en el
calendario**: salen sin relleno, con contorno y la etiqueta «Por confirmar», junto a lo confirmado, para todo el equipo. La
que ya está dice «En el calendario» y, al tocarlo, lleva a su día. Se deciden en la lista o en el calendario, tocando la
tarjeta: **Confirmar**, **Descartar** y Mover (o arrastrarla); «Estado», en la tarjeta, trae los demás y Quitar del calendario. La lista va por días (la casilla de un día marca las suyas) y, junto al calendario, muestra solo los días que se
ven; «Ver todas» trae el resto. Lo ya confirmado también tiene Descartar, «Estado» y Mover en su tarjeta; una fecha de una
serie, Cancelar o Suspender, solo ella o las siguientes. Lo descartado se recupera en «Descartadas» (60 días). Lo que se filtra en la lista se filtra también
en el calendario. Para mandar el día a quien decide: vista **Día** y «⋮ → Copiar como imagen» (o Descargar), que sale con
lo confirmado y lo por confirmar que se ve.

**Ver la agenda en el celular o en Google Calendar**: «⋮ → Ver en otro calendario» da una dirección
personal para suscribirse (Google Calendar: «Otros calendarios → Desde URL»; Outlook: «Suscribirse
desde la web»; también Super Productivity → Calendarios). Es de solo lectura y se actualiza sola; si se
filtra, «Renovar». **Importar**: un `.ics` («Agendar → Importar un archivo») o, en Tareas, el respaldo de
**Super Productivity** («Nueva tarea → Importar un archivo»: en esa aplicación, Ajustes →
Sincronización y exportación → Exportar datos). Las dos importaciones muestran primero qué traerían y no
repiten lo ya importado.

### Grabar una reunión (2026-12-21)

En el menú, **Reuniones** → **Grabar una reunión**, con el celular en la mesa:

1. Léales a los presentes la frase que aparece y marque **Avisé a los presentes y están de acuerdo**. Sin eso no graba.
2. **Empezar a grabar**. La pantalla se queda encendida sola; si puede, deje el celular cargando.
3. **Pausar** y **Seguir** cuando haga falta; al final, **Terminar**. La transcripción aparece ahí mismo y se lo avisa la
   campana: tarda más cuanto más larga fue la reunión.

- **Sin señal no pasa nada**: lo grabado se guarda en el celular y se envía al volver. No borre los datos del navegador
  mientras diga que falta enviar.
- **Si se cerró la pestaña**, al volver a Reuniones aparece «Una grabación quedó abierta»: puede seguirla o terminarla.
- **Una llamada, bloquear la pantalla o cambiar de aplicación pueden detener la grabación.** Al volver se lo dice, con la
  hora, y ese aviso queda junto al texto.
- **El texto es automático**: revise nombres y cifras con el audio (toque la hora de un párrafo para oírlo desde ahí).
- La lee y la escucha todo el equipo; la cambia y la borra quien la grabó. El audio se borra a los 30 días; el texto
  se queda.

**En la app de Android de Qillqa**, el mismo botón abre la grabadora del teléfono, que sigue con la pantalla apagada:

- La primera vez pide permiso para el micrófono y para los avisos. La frase a los presentes y la marca son las mismas.
- Mientras graba hay un aviso arriba, con **Pausar** o **Seguir** y **Terminar**. Puede apagar la pantalla o usar otra
  aplicación.
- **Si entra una llamada se pausa y sigue sola al terminar.** La llamada no se graba; queda anotado a qué hora fue.
- Lo grabado se envía solo con señal, aun con la app cerrada. No desinstale la app mientras falte enviar.
- **Si se cortó** (se apagó el teléfono, el sistema cerró la app), un aviso lo dice: tóquelo para seguir o terminarla.
- **Los botones «Escanear» y «Grabar» en la barra que se baja desde arriba**: mantenga pulsado el ícono de Qillqa → Favoritas →
  «Atajos en los ajustes rápidos». «Grabar» abre el aviso a los presentes, no empieza a grabar.

### Rendición de cuentas de viáticos

En el menú principal, **Rendición de cuentas** (o, dentro de una semana, la opción **Rendición**). Cada
quien ve las suyas y las que hizo para un compañero; el administrador ve todas, el **Resumen del despacho**
y los **Parámetros**. La lista va **por comisión**: una tarjeta por Semana (o comisión de servicio) con sus
fechas, su avance, su plazo y su estado si es el mismo para todos, y dentro una fila por comisionado —con su
nombre, también la propia— con lo rendido, el saldo, su avance y lo que le falta; un toque abre esa
rendición. Una rendición presentada, observada o cerrada ya no muestra «Vencida». Arriba de cada rendición, una barra dice cómo va cada parte —**Datos, Comprobantes,
Movilidad, Documento**— (gris: pendiente; dorado: registrado, falta revisar; verde: validado); un toque lleva
a esa parte. El ícono de la **calculadora** (arriba a la derecha, y en cada campo de importe) abre una
calculadora en hoja inferior: «Usar S/ …» pone el resultado en el campo que está llenando.

**Dos formas de trabajar.** Cada quien hace la suya, o un **encargado** hace las de todos los de la comisión:
al crearla elija el **Comisionado** (a nombre de quién va). Si hay varias rendiciones de la misma comisión a su
alcance, salen en **pestañas por persona** arriba (pasa de una a otra sin salir y sin perder el paso), y quien
aún no tiene la suya aparece con **+ Nombre** para crearla. En los dos modos, la movilidad es la misma.

1. **Nueva rendición**: viene elegida la última semana que terminó (o elija «Otra comisión de servicio» y
   sus fechas). Las fechas, el lugar y el motivo salen de la semana. Si es la primera de la comisión, la
   movilidad viene propuesta desde las actividades; si un compañero ya la registró, aparece tal cual.
2. **Datos**: su nombre, cargo y DNI salen de **Mi perfil**. Vincule el **memorando** que pidió los viáticos
   (el sistema sugiere los que hablan de viáticos). Debajo, **Relaciones de esta rendición**: el mapa de sus
   vínculos, como en el editor, los recibidos y los proyectos —la Semana, el memorando, el comisionado, la otra
   rendición de la comisión, los comprobantes, los otros sustentos y el PDF—; un toque abre cada uno y
   **Ampliar** lleva al mapa completo. Escriba el SIAF y el comprobante de pago; cada campo se
   guarda al salir de él. En **Importe y topes**:
   - el **importe recibido** dice de dónde sale: anotado en esta rendición, anotado **para toda la
     comisión** (lo mismo para los dos), leído del memorando, o **Pendiente** si no consta (mientras, se
     calcula con viático × días y queda como pendiente). Cambia en cada Semana: anótelo siempre;
   - debajo, lo que rige en una línea cada cosa: **Viático por día: S/ 320** (D.S. 007-2013-EF), **Declaración
     jurada: hasta 30 % de lo recibido** (solo movilidad), **Movilidad por día: hasta S/ 96**, **Plazo: 10 días
     hábiles, hasta el …**, y un ejemplo («si un día gastó S/ 230 con comprobante, la movilidad de ese día
     llega a S/ 90»);
   - **Ver más**: lo raro (pasajes u otros recursos recibidos, un tope distinto solo para esta rendición) y de
     dónde sale cada valor.
3. **Comprobantes**: **Agregar** pregunta cómo empezar: **Uno por uno** abre el formulario; **Con ayuda de la
   IA** muestra en la misma ventana los tres pasos (copiar o descargar el prompt, pegarlo en su IA con las
   fotos, traer la respuesta) y **Pegar la respuesta**. **Subir comprobantes** sube todas las fotos o PDF de
   una vez para completarlos después. En el formulario, la **foto o el PDF se ve a la derecha** (en el
   celular, debajo; un toque la abre completa); el número puede escribirse entero («EB01-1586»). Bajo la
   fecha se ve lo **ya registrado** ese día (concepto e importe) y cada concepto ya registrado lleva un
   **puntito**. Un desayuno, un almuerzo y una cena por día: si ya hay uno, no deja guardar otro (corrija el
   que está); el hospedaje y «otros» pueden ser más de uno y solo avisa. **Guardar y siguiente** (el botón
   principal, también con Enter en el importe) guarda y pasa al siguiente concepto del día —desayuno,
   almuerzo, cena, otros de alimentación, hospedaje— y, al acabar, al día siguiente; **Guardar** es para
   cuando termina. Si los comprobantes se entregaron en papel, active **Entregados en físico (sin foto)**: la
   foto deja de pedirse.
4. **Movilidad** (compartida): los tramos son de la **comisión**. Lo que usted registra o corrige (la ruta, la
   hora, el monto) aparece en la rendición de su compañero, y al revés; **⋮ → Quién cambió qué** muestra cada
   cambio con su autor y su hora. Cada día dice cuánto **alcanza a todos** y por qué, en una línea: «S/ 96: el
   tope de declaración jurada del día» o «S/ 90: Ana ya gastó S/ 230 con comprobante ese día» (la
   movilidad debe ser igual para los dos, así que el día llega solo hasta lo que le falta a quien más gastó con
   comprobante). **Ajustar a lo sugerido** dice primero, en una línea, qué hará («Pondrá lun 24/08 a S/ 96 (hoy
   S/ 90)…»); los días que ya suman lo sugerido no se tocan. **Nunca pasa los topes**: ni los S/ 96 por día
   de declaración jurada ni el viático del día de ninguno de los comisionados, ni el 30 % de lo recibido de
   cada uno; una DJ del día fijada a mano rige solo si es menor. Solo cambia los montos de los tramos (los
   topes y la DJ fijada quedan como están). Después del ajuste, y de cualquier cambio en la
   movilidad, **Deshacer** lo vuelve atrás (en el aviso o en «Último cambio»). Si la ruta real es otra, **⋮ →
   Quitar todos los tramos** (o los del día) y escríbala con **Tramo → Guardar y otro**. Cuando alguien de la
   comisión presenta su rendición, la movilidad queda **fija** (para corregirla, Administración observa esa
   rendición). Abajo, los otros gastos sin comprobante de usted (la declaración jurada vale solo para
   movilidad: lo demás va con comprobante).
5. **Revisión**: recibido (dice «pendiente» si aún no consta), rendido, **saldo a devolver** y el % de
   declaración jurada (máximo 30 % de lo recibido); **Pendientes**: un renglón por cada cosa que falta y no
   consta en ningún papel; los **controles** (rojo: hay que corregir; dorado: conviene revisar) con «Ver» para
   ir al sitio. **Comparar con la comisión**: los comisionados de la misma comisión lado a lado —día por día,
   los comprobantes por concepto (entre paréntesis, cuántos hay), la movilidad (la misma), lo reconocido y el
   saldo; y los totales: rendido, recibido, saldo y % de declaración jurada—, con lo distinto resaltado y
   **Solo lo distinto** para ver únicamente eso; sirve para la última revisión y para levantar las
   observaciones de la oficina. En el celular se alterna entre personas y cada valor distinto dice debajo el
   del otro. Sin rojos, **Marcar como lista** y, cuando la entregue, **Presentada**. Administración la
   **observa** (con el motivo; se subsana en 72 horas) o la **cierra**.
6. **Documento**: **Generar los anexos** compone el Anexo 3 (declaración jurada, con el importe en letras)
   y el Anexo 4 (rendición) listos para imprimir y firmar; en escritorio el documento se ve **a la derecha**
   (botones e información a la izquierda), en el celular debajo. **Excel** baja la liquidación con sus fórmulas.
   Si cambia algo después —también si su compañero corrige un tramo—, el aviso «vuelva a generar» evita
   imprimir uno viejo. En **Otros sustentos** adjunte el boleto aéreo y, si devolvió saldo, el recibo.

El plazo es de **10 días hábiles** desde el fin de la comisión (15 para congresistas; DI 37-2025-DF-DGA-CR); vencido,
Finanzas puede descontar lo recibido de la remuneración, y mientras haya una rendición pendiente no se otorgan
nuevos viáticos. El saldo se devuelve en efectivo en la Caja de Tesorería y la copia del recibo va con la
rendición. En el **Resumen del despacho**, el administrador ve quién aún no tiene rendición («Crear») o no la
necesita porque viajó sin viáticos («No rinde»). En **Parámetros del despacho** (administrador) se fijan el
viático por día, el porcentaje de declaración jurada, el plazo y a nombre de quién van los comprobantes (razón
social y RUC).

**Dónde quedan los archivos**: fuera de la carpeta de la Semana, en la carpeta **`rendiciones/`** del despacho,
por año y comisión: `rendiciones/2026/2026-08_SR-01_<tema>/R-003_<usuario>/` con `comprobantes/` (fotos y PDF),
`anexos/` (boleto, recibo de devolución) y `documento/` (el PDF de los anexos y el Excel). Otra comisión de
servicio: `rendiciones/2026/2026-10-05_<lugar>/…`. La Semana enlaza a sus rendiciones (opción **Rendición**); no
hay copias.

### Pegar el resultado de un prompt (Mesa de Partes, Agenda, Seguimiento, Semana, editor)

Desde el 2026-10-12 no hace falta volver a escribir lo que ya dice un documento. El camino es el
mismo en todos los módulos:

1. Use el prompt institucional que toca (están en el repo de prompts, carpeta `06 legislativo`:
   recibidos → `prompt_13`, agenda → `prompt_14`, seguimiento de un oficio → `prompt_15`, Semana de
   representación → `prompt_11`, comprobantes de la rendición de viáticos → `prompt_19`; para redactar
   un oficio, memorando o solicitud, el skill
   `documentos-administrativos`) con la inteligencia artificial que prefiera (ChatGPT, Claude, Grok,
   DeepSeek…). El sistema no llama a ninguna: solo lee lo que usted pega.
2. Copie el resultado entero (trae un bloque que empieza por `tipo: …`; el mensaje para el grupo
   puede ir debajo, no estorba).
3. En el módulo, pulse **Pegar…** (Mesa de Partes: en la ficha, al subir o en un recibido ya registrado;
   Agenda: menú ⋮ → «Pegar actividades»; seguimiento de un documento: «Pegar seguimiento» junto a
   las actuaciones; Semana: «Pegar el registro de la jornada» en Actividades; editor: ⋮ → «Pegar el
   documento redactado») y pegue. En el botón principal de cada módulo («Nuevo…», «Agendar», «Nueva
   tarea»…), la ventana **¿Cómo quiere empezar?** ofrece **Con ayuda de la IA**: abre en la misma ventana los
   tres pasos con **Copiar el prompt** y **Descargar .md**, y al final **Pegar la respuesta**; la otra opción
   va directo al formulario.
4. **Lea la tabla**: cada fila dice qué hay ahora, qué propone lo pegado y si es nuevo, cambia o
   hay que elegir (un valor que no está en la lista del sistema). Desmarque lo que no quiera.
5. **Aplicar** solo llena el formulario; nada se guarda hasta que pulse **Guardar** (o Registrar,
   Agendar) como siempre. Lo que el pegado propone además (crear el evento en la Agenda, vincular
   el recibido que responde, la tarea de revisión) va con su casilla.

**Agendar con el documento a la vista** (desde el 2026-12-31): en la Agenda, **Agendar → Con ayuda de la IA → Pegar la
respuesta** permite adjuntar el oficio, la invitación o la citación (PDF, Word o foto; es opcional). Al pulsar **Leer** se abre
**Revisar antes de agendar**:

- A la izquierda, el documento; a la derecha, las actividades. En el celular se alternan con **Datos** y **Documento**.
- **Corregir** abre el formulario de cada actividad: qué, tipo, estado, fechas (con **Hasta el** si dura varios días), lugar, notas,
  responsable y quién va. Desmarque la que no quiera agendar.
- Si la actividad ya está en la Agenda, se actualiza y no se duplica: se ve el antes y el después, con una casilla por cambio.
- El documento queda registrado en la Mesa de Partes y unido a la actividad. Revise ahí mismo su número, asunto, remitente y
  fecha, o apague **Registrar en la Mesa de Partes al agendar**. Si ya estaba registrado, solo se vincula.

**Enviar a las copias** (desde el 2026-11-12): en «Enviar», la lista «A quién se envía» trae el destinatario y cada copia,
y «Mesa de partes» muestra la de cada uno. Con cada entrega (un cargo o un envío marcado) el grupo recibe el aviso
«Documento enviado a 1 de 2», que se actualiza con las siguientes hasta «Entregado a todos». El documento pasa a «Enviado»
cuando le llegó a todos sus destinatarios; las copias se siguen aparte y no lo frenan.

**Después del envío** (desde el 2026-11-12): en la pestaña Seguimiento, una línea con cuántos destinos recibieron y
respondieron, y **«Abrir laboratorio»**: una ventana con cada destinatario y copia, su n.º de expediente (Copiar, Corregir,
Consultar), su ruta dibujada en la entidad (cada etapa con su fecha, su oficina y los días que duró) y sus movimientos; abajo,
todas las actuaciones y «Pegar seguimiento». El mismo laboratorio está en la pestaña «Seguimiento» de la ventana del
destinatario (Ficha de la institución, Organigrama…). Al subir un cargo, la ventana pregunta
**¿De quién es este cargo?** (el destinatario o una copia) y pide el n.º de expediente si se entregó por mesa de partes;
si el sello nombra la entidad de otro destino, lo elige y lo avisa.

**Pegar el seguimiento desde la bandeja** (desde el 2026-11-12): «Pegar seguimiento», junto a «Nuevo documento», recibe
la respuesta de la IA de uno o varios documentos. Cada bloque dice a qué documento va (por su número, el código que dio la
entidad o su asunto) o deja elegirlo; «Revisar» abre la ventana de siempre del documento con ese bloque, y nada se guarda
hasta «Aplicar». El prompt sin documento está en la misma ventana («¿Aún sin el prompt?»).

**Seguimiento de un documento enviado** (prompt_15, desde el 2026-11-12): pegue en la IA todos los avisos juntos, tal como
llegaron (correos, constancias, el historial de la página de la entidad); ella separa cada movimiento por destinatario y
por copia, deja fuera lo repetido o ajeno («No entró: …» en la ventana) y devuelve un bloque por documento. En
«Pegar seguimiento» de un documento se lee el bloque de ese documento, aunque traiga el número o solo el código que dio
la entidad; los bloques de otros documentos se avisan para pegarlos en el suyo.

Qué no hace: no cambia el estado de un documento ni le pone número; una actuación que viene del
prompt se ve en gris «por confirmar» hasta que alguien la confirma; si el texto no es ningún
formato conocido, avisa y no llena nada. En la ficha del recibido, «Origen de los datos» dice
cuántos campos salieron del PDF, del prompt o se escribieron a mano; el administrador ve el
historial de pegados por entidad.

### Reglas: lo que el sistema hace solo

Administración → **Reglas** lista lo que el sistema hace cuando pasa algo (llega un recibido, se
numera un documento, se agenda un evento): avisar en la campana, crear una tarea, publicar en un
canal del chat o mandar al grupo de Telegram. Cada regla tiene su interruptor; el administrador
crea y cambia. Los avisos de siempre de cada módulo no pasan por aquí.

### Chat

El módulo **Chat** reúne al equipo dentro del sistema: directos, grupos y temas (General, Mesa de Partes,
Documentos, Agenda, Proyectos de ley, Semana de representación, Prensa). En los temas publican las
reglas: cada mensaje automático lleva el enlace a lo que lo originó. Se puede responder en hilo,
mencionar con `@cuenta` (la persona recibe un aviso), adjuntar lo que ya está en el sistema
(un recibido, un documento, una foto) y buscar en todo lo dicho. La cuenta de invitado no entra.

El **+** junto a la caja manda además: foto o archivo, **encuesta** (pregunta y de 2 a 10 opciones;
se vota tocando una opción y se quita tocándola otra vez), **tarea** y **actividad de agenda** (a mano
o con el resultado del prompt; el chat deja la tarjeta de lo creado). Con la caja vacía, el botón
de enviar es un **micrófono**: un toque graba la nota de voz, la papelera la descarta y la flecha la
envía. El **resultado de un prompt** basta pegarlo en la caja: antes de enviar se ve
«Reconocido: …» y, al enviar, el chat ofrece «Registrar» o «Abrir y revisar».

Los **temas** van en secciones plegables (Equipo, Documentos, Agenda, Legislativo, Prensa y medios,
Representación); una sección plegada muestra cuánto tiene sin leer. Lo que publica el sistema se ve
como tarjeta: qué pasó, el número en negrita, el asunto (con «ver más») y un solo botón. Quien
administra crea un tema con «Nuevo» → Tema y elige su sección (o escribe una nueva); el ⋮ del tema
permite cambiarla. Cada mañana, «Programación del día» trae las actividades de hoy.

En lo que usted envía, **✓** es enviado, **✓✓** recibido y **✓✓ en azul** leído; mantenga pulsado un
mensaje suyo → «Info» para ver quién lo leyó. **Avisos en el celular**: Mi perfil → «Avisos en este
dispositivo» → Activar (o «Activar» en la franja del chat, la primera vez); funciona con el enlace
https de Qillqa y, en iPhone, con Qillqa instalado en la pantalla de inicio. Qillqa suena con sus
propios sonidos al enviar y al llegar un mensaje (se apagan en Mi perfil); el sonido del aviso en el
celular lo pone el teléfono, pero la vibración (dos toques cortos y uno largo) es la de Qillqa.

**Elegir qué avisos le llegan** (desde el 2026-12-21): Mi perfil → «Qué avisos le llegan» → encienda o apague cada clase.
Vale en todos sus dispositivos y solo cambia el aviso del teléfono: la campana los guarda todos. «Por firmar y enviar»
avisa de cada documento numerado que espera firma o envío, y viene apagada. En Android y en la computadora el aviso trae
«Abrir» y «Marcar visto» (lo marca leído sin abrir Qillqa); los mensajes del chat solo «Abrir». En iPhone no hay botones:
se toca el aviso.

### Los temas del chat y del grupo de Telegram (2026-11-10)

Cada tema de Qillqa es también un tema del grupo de Telegram del despacho: lo que se escribe en uno aparece en el otro,
y lo que publica el sistema sale en los dos, con sus archivos debajo (como documentos sueltos), el botón «Abrir» y, si el
aviso es corto, «Copiar» (solo el texto). En Telegram, lo que va en letra de máquina (el número del documento, el registro
STD, el expediente) se copia con un toque. Los temas no tienen un orden fijo en Telegram (los ordena la actividad); un
administrador puede fijar arriba los más usados. Hay tres clases de temas:

- **Automáticos**: los publica el sistema cuando pasa algo (una regla de Administración → Reglas, que se puede apagar).
- **Por bloque pegado**: se pasa el texto por su prompt, se pega el resultado en el chat y «Registrar» lo publica en su
  tema. Noticias, notas y entrevistas: prompt 16. Lo que llega por redes, WhatsApp, una llamada o una visita (denuncias,
  pedidos ciudadanos, solicitudes de reunión, inversión, presupuesto, bancada): prompt 27.
- **De conversación o de órdenes**: los escribe el equipo; Tools y Consultas responden solos.

Lo que se le puede pedir al asistente en cada tema, y cómo se confirma un cambio, va en la sección siguiente.

**Equipo**

| tema | qué llega y cómo funciona |
|---|---|
| General | Lo de todos. El «Aviso a todos» llega aquí solo si quien lo publica lo pide (`--chat` o el interruptor). |
| Coordinación del equipo | Conversación del día a día: quién hace qué, turnos, pedidos rápidos. |
| Directorio y contactos | Contactos de autoridades e instituciones; `/contacto nombre` busca en el Directorio. |
| Qillqa · Novedades y tutoriales | Con un aviso de actualización que va al chat, lo nuevo de Qillqa que aún no se anunció, y las guías de uso. |

**Mesa de Partes** (automáticos; cada recibido trae su PDF y anexos con el nombre del registro, `REC202600039_OF-11-CGGP.pdf`)

| tema | qué llega y cómo funciona |
|---|---|
| Recibidos · Entidades nacionales | Lo que registra la Mesa de Partes de entidades nacionales. |
| Recibidos · Región Ayacucho | Lo de las entidades de la región. |
| Recibidos · Documentos en físico | Lo entregado en mano o en papel. |
| Recibidos · Congreso | Todo lo que llega del Congreso. |
| Atendidos · Respondidos con documento | El recibido que se respondió con un documento propio. |
| Notificaciones · Plazos | Los recibidos que vencieron sin respuesta, en un resumen por pasada (antes «Atendidos · Agendados»; lo agendado va a «Agenda»). |
| Atendidos · Para conocimiento | Lo que se leyó y se archivó sin respuesta. |

**Documentos** (automáticos; un aviso vivo por documento, que cambia de tema según su estado)

| tema | qué llega y cómo funciona |
|---|---|
| Documents · En revisión | El documento en revisión u observado. |
| Documents · Por firmar y enviar | El aprobado o firmado, con su PDF. |
| Documents · Enviados | El enviado, con su PDF. |
| Documents · En seguimiento | Lo enviado que espera respuesta: estado del trámite y actuaciones. |
| Respuestas · Del Congreso | Lo que responden las oficinas del Congreso a lo que enviamos. |
| Respuestas · De entidades externas | Lo que responden las entidades a nuestros documentos. |
| Respuestas · Pedidos de información | La respuesta a un pedido de información, con a qué responde. |

**Agenda**

| tema | qué llega y cómo funciona |
|---|---|
| Programación del día | Cada mañana, las actividades de hoy (automático). |
| Agenda | Cada actividad confirmada, con su ficha en imagen (automático). |
| Solicitudes de reunión | Quién pide reunirse: la solicitud por confirmar de la Agenda (automático) o la que llega por el prompt 27. |
| Reuniones y acuerdos | Cada acta numerada (automático); sus acuerdos, como tareas (prompt 18). |
| Tareas del equipo | Cada tarea asignada (automático). |
| Plazos por vencer | Cada mañana, lo que vence en los próximos 7 días: recibidos y tareas (automático). |

**Legislativo**

| tema | qué llega y cómo funciona |
|---|---|
| Pleno | Cada sesión del Pleno de la Agenda (automático). |
| Comisiones · General y una por comisión | Cada sesión de comisión (automático); las comisiones de las que el despacho es parte tienen su propio tema. |
| Proyectos de ley · Del despacho | Cada parte aprobada u observada de un proyecto propio (automático). |
| Análisis de proposiciones legislativas | El proyecto que llega para firma, adhesión u opinión, con su ficha (prompt 25 en la Mesa de Partes). |
| Bancada Regional | Conversación de la bancada; posiciones y acuerdos públicos, por el prompt 27. |
| Grupo parlamentario | Conversación del grupo; convocatorias, por el prompt 27. |

**Inteligencia Legislativa** (automáticos, de Yachay)

| tema | qué llega y cómo funciona |
|---|---|
| Inteligencia · Alertas normativas | Cuando cambia una norma que cita un documento del despacho, agrupado por gravedad. |
| Inteligencia · Normas del día | Lo de El Peruano que toca al despacho. |
| Inteligencia · Proyectos en el Congreso | Cada cambio de estado de un proyecto que se sigue. |
| Inteligencia · Cuadernos de investigación | Cada nota que se publica en un cuaderno. |

**Presupuesto y datos**

| tema | qué llega y cómo funciona |
|---|---|
| Análisis presupuestal | Los recibidos de presupuesto o ejecución (automático) y los pedidos por el prompt 27. |
| Inversión pública y CUI | Los recibidos de proyectos de inversión u obras (automático) y los pedidos por el prompt 27; `/cui` consulta un CUI. |
| Observatorio | Los datos del Observatorio cuando se actualizan, con su gráfico (automático). |

**Representación**

| tema | qué llega y cómo funciona |
|---|---|
| Semana de representación | Actividades, pedidos y oficios de la Semana, y las actividades confirmadas de la Agenda de ese tipo (automático). |
| Atención ciudadana y acceso a la información | Lo que llega por la mesa virtual o como solicitud (automático) y lo que llega por redes o WhatsApp (prompt 27). |
| Denuncias y fiscalización | Los recibidos de denuncia o control (automático) y las denuncias por redes o WhatsApp (prompt 27). |

**Prensa y medios**

| tema | qué llega y cómo funciona |
|---|---|
| Noticias · Locales y regionales | La noticia de la región, pasada por el prompt 16. |
| Noticias · Nacionales | La noticia nacional, por el prompt 16. |
| Noticias · Internacionales | La noticia de afuera, por el prompt 16. |
| Prensa · Notas y comunicados | La nota de prensa o el comunicado del despacho, por el prompt 16. |
| Prensa · Diseños y piezas gráficas | Las piezas terminadas en el editor de piezas, compartidas aquí. |
| Prensa · Videos editados | Los videos terminados en el editor de video, compartidos aquí. |
| Prensa · Transmisiones en vivo | El aviso de cada transmisión; el kit, en Qillqa → Prensa → Transmisiones. |
| Prensa · Entrevistas y agenda de medios | La entrevista o la cita con medios, por el prompt 16. |
| Fotos y videos · Oficiales | Cada foto que pasa a pública en la Mediateca, con la foto (automático). |
| Fotos y videos · Del equipo | Las fotos de cada actividad; desde el mensaje se guardan en la Mediateca. |
| Programa de radio | Temas, invitados, guion y transmisión del programa. |

**Tools y consultas** (responden solos; los archivos aquí no se registran en la Mesa de Partes)

| tema | qué llega y cómo funciona |
|---|---|
| Tools · PDF | Mande uno o varios PDF (o Word, Excel, imágenes) y escriba qué hacer: comprimir, ocr, word, texto, unir o pdf. Sin palabra, el bot pregunta con botones. El resultado vuelve aquí. |
| Tools · Descargar video y audio | Pegue el enlace de Facebook, YouTube o TikTok (con «audio», solo el audio). Vuelve el archivo. |
| Tools · Transcribir | Mande el audio, la nota de voz o el video (hasta 20 MB por Telegram). Vuelve la transcripción. |
| Tools · Imágenes | Mande la imagen y escriba: redes (1080 de ancho), comprimir, png, jpg o webp. |
| Consultas rápidas | Para preguntarle al asistente: aquí toda frase se lee sin «/» («¿qué hay hoy en la agenda?», «documentos por firmar») y sirve cualquier orden. |

### El asistente en cada tema: consultar y gestionar (2026-11-10)

El asistente responde igual en el chat de Qillqa y en el grupo de Telegram: las mismas órdenes, los mismos permisos y la
misma confirmación. Cada orden sirve en ciertos temas. Dentro de un tema, `/ayuda` empieza por «En este tema puede…»,
`/menu` pone esas órdenes en botones y `/comandos` lista todas, por módulo, marcando las que cambian algo.

#### Cómo se le pide algo al asistente

- **Con una orden**: `/recibido 128`, `/hoy`, `/nueva_tarea Llamar al gremio @rosa mañana`.
- **Con palabras, sin «/»**: en «Consultas rápidas» se lee toda frase («¿qué hay hoy en la agenda?»). En los demás temas,
  solo la que empieza con «bot,» o «qillqa,», la que nombra al bot con su @ o, en Telegram, la que contesta a un mensaje
  del bot. Lo demás es conversación y el asistente no lo toca.
- Entiende solo las frases que cada orden tiene declaradas (no usa inteligencia artificial). Si una frase puede ser dos
  cosas, ofrece las dos en botones; si no la entiende, muestra las órdenes del tema.
- **La respuesta queda donde se pidió.** En Telegram, en el mismo tema, sin pasar al chat de Qillqa. En Qillqa, la orden
  y la respuesta (firmada «Asistente») quedan en el tema, sin copia a Telegram. Lo que un cambio produce (el aviso de una
  tarea nueva, por ejemplo) sí llega a los dos lados, como cualquier cambio hecho en la web.

#### Gestionar: nada cambia sin «Confirmar»

- Consultar es directo. Una orden que cambia algo primero muestra **qué va a hacer**, con «Confirmar» y «Cancelar»;
  hasta ese toque no se escribe nada.
- **Confirma quien la pidió** o un administrador; nadie más. Vence a los **10 minutos**: después hay que pedirla de
  nuevo. Corre una sola vez (un segundo toque dice «Esa operación ya se aplicó.»).
- `/cancelar` cancela todo lo que usted tiene pendiente de confirmar.
- **Quién puede gestionar**: una cuenta de Qillqa del equipo, activa y que no sea de invitado. En Telegram, además, su
  usuario debe estar vinculado a esa cuenta en `TELEGRAM_CUENTAS` (lo hace el administrador); sin eso, solo consulta.
  Las órdenes de administración (`/aviso`, `/operaciones`, `/admin_…`) piden ser administrador y solo a él se le muestran
  en la ayuda.
- Cada cambio pedido desde el chat queda anotado con quién, dónde, qué, cuándo y cómo terminó (hecho, cancelado,
  vencido, rechazado o fallido). El administrador lo ve con `/operaciones`.

#### Si falta un dato: el formulario

Una orden que cambia algo, escrita sola (`/nueva_tarea`), contesta qué datos lleva y termina con «↩️ Responda a este
mensaje con los datos…». Se responde a ese mensaje (en Telegram, citándolo; en Qillqa, con «Responder») dentro de 10
minutos, y el asistente prepara la confirmación. «cancelar» o «no» lo cierra sin preparar nada. Si la orden se escribió
dentro de un hilo de Qillqa, ahí no se puede citar: escriba la orden con sus datos.

#### Lo que nunca se hace desde el chat

Firmar, numerar o aprobar una revisión que numera, el envío oficial, eliminar (un documento o un recibido), aprobar la
parte de un proyecto, generar el informe de la Semana y publicar contenido oficial. Se hacen en Qillqa: el asistente lo
dice y da el enlace (`/doc_solicitar_firma 245`, `/doc_aprobar_revision 245`, `/doc_enviar 245`, `/doc_eliminar 245`,
`/aprobar_parte`, `/sr_informe`).

#### En cualquier tema

- **Consultar**: `/resumen` (el día del despacho), `/buscar presupuesto` (en todo Qillqa), `/perfil`, `/permisos`,
  `/estado`, `/menu`, `/abrir recibido 128`, `/contacto …`, `/feriados`, `/habiles 15`, `/obra …`, `/rendiciones`.
- **Ayuda**: `/ayuda`, `/ayuda <módulo>`, `/comandos`, `/tutorial <tema>` (la sección de este manual que lo explica).

#### Órdenes de Equipo

Temas General, Coordinación del equipo, Directorio y contactos, Qillqa · Novedades.

- **Consultar**: `/equipo`, `/resumen_equipo` (lo abierto de cada persona), `/avisos`, `/novedades`, `/version`,
  `/tutorial mesa de partes`; en Directorio, `/contacto`, `/entidad MEF`, `/persona 12`, `/responsable`, `/contactos`.
- **Gestionar** (administrador): `/aviso Mañana no hay atención presencial.` publica el aviso a todos en las pantallas y
  en General.

#### Órdenes de Mesa de Partes

Temas Recibidos y Atendidos. En un tema de recibidos, las listas traen los de ese tema.

- **Consultar**: `/pendientes`, `/vencimientos`, `/vencidos`, `/recibidos entidad=Municipalidad`, `/misrecibidos`,
  `/sinresponsable`, `/recientes`, `/recibido 128`, `/std 2026-0123456`, `/casos`, `/acciones mías`, `/cui 2345678`;
  `/pdf 128` manda el documento y `/recibidos_csv` el listado para Excel.
- **Gestionar** (con confirmación): `/asignar_recibido 128 Rosa`, `/clasificar 128 conocimiento`,
  `/plazo_recibido 128 15/11/2026`, `/materia 128 obra pública`, `/nota_recibido 128 Se llamó a la entidad`,
  `/archivar_recibido 128 Duplicado` (no borra; `/reabrir_recibido 128` lo devuelve), `/accion_caso 12 Reiterar el pedido
  plazo=20/11/2026`.
- Registrar lo que llegó se hace mandando el archivo al grupo o en Qillqa (`/registrar_recibido` lo explica).

#### Órdenes de Documentos

Temas En revisión, Por firmar y enviar, Enviados, En seguimiento y Respuestas.

- **Consultar**: `/documentos` (el tablero), `/enrevision`, `/porfirmar`, `/porenviar`, `/enviados`, `/enseguimiento`,
  `/seguimiento_vencido`, `/respuestas`, `/misdocumentos`, `/documentos_de <entidad>`, `/documento 245`,
  `/documento_historial 245`, `/expediente …`; `/pdf_documento 245`, `/documento_anexos 245` y `/documentos_csv` mandan
  archivos.
- **Gestionar** (con confirmación): `/actuacion 245 llamada: confirmaron la recepción`, `/observar 245 falta el anexo`,
  `/a_revision 245 @usuario`, `/reasignar 245 @usuario: revise el anexo`.

#### Órdenes de Agenda y tareas

Temas Programación del día, Agenda, Solicitudes de reunión, Reuniones y acuerdos, Tareas del equipo y Plazos por vencer.

- **Consultar**: `/hoy`, `/manana`, `/dia 12/11`, `/semana`, `/programacion`, `/reuniones`, `/porconfirmar`,
  `/evento 57`; `/mistareas`, `/tareas @rosa`, `/tarea 312`, `/vencidas`, `/enespera`, `/plazos 7`.
- **Gestionar** (con confirmación): `/nueva_tarea Llamar al gremio @rosa mañana`, `/completar 312`,
  `/avance 312 Se llamó a la municipalidad`, `/asignar 312 @rosa`, `/plazo_tarea 312 viernes`;
  `/solicitar_reunion lunes 10:00 Reunión con la junta vecinal`, `/confirmar_reunion 57`, `/rechazar_reunion 57`,
  `/reprogramar 57 jueves 15:00`, `/cancelar_actividad 57`. Una serie se cambia en la Agenda de Qillqa.

#### Órdenes de Legislativo

Temas Pleno, Comisiones, Proyectos de ley, Análisis de proposiciones, Bancada y Grupo parlamentario.

- **Consultar**: `/pleno`, `/comisiones salud`, `/sesiones`; `/proyectos`, `/proyecto PL-2026-001`,
  `/proyectos_pendientes`, `/proyectos_tema …`, `/partes PL-2026-001`; del Congreso, `/pls agua potable`,
  `/pl 1234/2025-CR`, `/antecedentes Ley 27444`, `/parecidos …`.
- **Gestionar** (con confirmación): `/observar_parte PL-2026-001 2 Falta citar la norma que se modifica`.

#### Órdenes de Yachay

Temas Alertas normativas, Normas del día, Proyectos en el Congreso y Cuadernos de investigación.

- **Consultar**: `/norma Ley 27444`, `/acervo agua potable rural`, `/elperuano`, `/normas 10/11`, `/normas_entidad …`,
  `/normas_tema …`, `/alertas`, `/alerta_normativa 12`, `/seguidas`, `/cuadernos`, `/cuaderno 4`, `/cuaderno_nota …`,
  `/cuaderno_buscar …`.
- **Gestionar** (con confirmación): `/seguir Ley 27444`, `/dejar_de_seguir Ley 27444`,
  `/cerrar_alerta 12 no aplica Se revisó el oficio`, `/nota 4 …` (en borrador), `/cuaderno_agregar 4 Ley 27444`,
  `/cuaderno_crear Agua potable rural`.

#### Órdenes de Presupuesto y datos

Temas Análisis presupuestal, Inversión pública y CUI, y Observatorio. Solo consultan.

- **Observatorio**: `/observatorio Cusco`, `/indicadores pobreza`, `/indicador anemia cusco`, `/serie …`,
  `/comparar …`, `/grafico anemia cusco` (llega como imagen).
- **Inversión y presupuesto**: `/cui 2345678`, `/cui_buscar …`, `/cui_documentos …`, `/cui_distrito …`,
  `/cui_provincia …`, `/cui_entidad …`, `/inversiones Santa Rosa`, `/presupuesto <entidad>`, `/presupuesto_pendientes`,
  `/presupuesto_pedidos`.

#### Órdenes de Representación

Temas Semana de representación, Atención ciudadana y Denuncias.

- **Consultar**: `/semanasr`, `/sr_actividades <distrito>`, `/sr_actividad …`, `/pedidos SR-02`, `/sr_oficios`,
  `/actas_sr`, `/atenciones pendientes`, `/solicitud …`, `/denuncias pendientes`, `/denuncia …`.
- **Gestionar** (con confirmación): `/derivar_pedido SR-02 P-003` crea el oficio del pedido en borrador, sin número.

#### Órdenes de Prensa y medios

Temas de Noticias, Prensa y Fotos y videos.

- **Consultar**: `/piezas en trabajo`, `/pieza 7`, `/noticias`, `/notas`, `/entrevistas`; de la Mediateca, `/fotos …`,
  `/fotos_oficiales`, `/videos`, `/albumes`, `/medio …`.
- **Gestionar** (con confirmación): `/pieza_estado 7 en trabajo` (registrada, en trabajo, publicada o archivada;
  solo anota el estado, no publica nada).

#### Órdenes de Tools y Consultas

- En un tema de Tools se manda el archivo o el enlace y, con él o después, la palabra o la orden: `/pdf_comprimir a 2 MB`,
  `/pdf_unir`, `/pdf_separar`, `/pdf_extraer 3-7`, `/pdf_ocr`, `/pdf_word`, `/pdf_imagenes`, `/pdf_info`, `/a_pdf`;
  `/imagen recortar 4:5`, `/imagen_redes`, `/imagen_convertir webp`; `/descargar <enlace>`, `/descargar_audio`;
  `/transcribir`, `/subtitulos`, `/traducir_audio`. Cada orden obra sobre su último archivo del tema.
- `/trabajos` muestra lo que usted pidió y cómo terminó; `/resultado …` vuelve a mandar los archivos.
- En «Consultas rápidas» sirve cualquier orden y cualquier frase.

### La vista: celular, tableta o escritorio

La pantalla se adapta sola al ancho de la ventana. Para verla como en otro aparato: menú de la cuenta
(su foto, arriba a la derecha) → **Vista** → Celular, Tableta o Escritorio. El sistema se muestra en un
marco de ese ancho, con una barra arriba para cambiar de vista; **Automática** lo quita. Se recuerda en
cada dispositivo.

### La vista dividida: varios módulos a la vez

En una pantalla ancha (una laptop, un monitor), el botón **Vista dividida** de la barra de arriba, junto a «en línea»,
reparte la ventana en paneles: **Dividir a la derecha**, **Dividir abajo**, **Tres paneles** o **Cuatro paneles**. La
pantalla en la que estaba queda en el primer panel; los demás abren el Inicio para que elija el módulo. Cada panel es
el sistema completo: se navega, se escribe y se guarda en cada uno sin afectar a los otros.

Arriba queda una barra delgada: el nombre de cada panel lleva a él y su equis lo cierra; **+** añade otro (hasta
cuatro); los dibujos de la derecha cambian la disposición sin recargar nada (lado a lado, una sobre otra y, con tres
o más paneles, el primero grande a la izquierda, a lo ancho arriba, a la derecha o abajo; con cuatro, la cuadrícula),
y **Salir de la vista dividida** deja la ventana en el panel con el que trabajaba. Los bordes entre paneles se
arrastran para dar más sitio a uno; un doble clic los iguala. Al recargar o volver otro día, la división sigue como la
dejó, con cada panel en su página. Un panel angosto se ve como en el celular, y en una ventana de menos de 900 px se
muestra solo el panel activo. Un enlace que abra en esa ventana (un aviso, un marcador) entra al panel activo.

**Sin las barras del navegador.** En el menú de la cuenta (su foto, arriba a la derecha), **Pantalla completa** deja
solo Qillqa en la pantalla; se sale con Esc. En la vista dividida el mismo botón está en la barra de arriba. En Chrome,
Edge o Brave el menú ofrece además **Instalar Qillqa como aplicación**, que la abre en su propia ventana; Zen y Firefox
no instalan aplicaciones web.

**Trabajar solo con lo que le toca.** En la bandeja de Gestión documental, **A mi cargo** abre un menú: todo lo suyo,
**Por revisar** y **Por firmar**, cada uno con su número. Elija uno y la lista muestra solo eso; lo que revisa o firma
sale solo de la lista. **Trabajar enfocado** parte la pantalla: sus tareas a un lado y esos documentos al otro. Para
encargar la firma, abra el documento aprobado y en el seguimiento pulse **Asignar quien firma**: esa persona recibe la
tarea «Firmar y subir el firmado», que se cierra sola cuando sube el firmado.

**Una sola barra.** En la vista dividida el menú, el inicio, la flecha de atrás, el equipo en línea, el chat, los
avisos y su cuenta están una sola vez, en la barra de arriba, no en cada panel. Lo que elija ahí (un módulo, un aviso,
su perfil) se abre en el panel activo, el que tiene el nombre resaltado; pulse antes el nombre de otro panel para
dirigirlo a ese. La flecha **Atrás** vuelve un paso en el panel activo (del documento a la bandeja, por ejemplo) y se
ve apagada cuando ese panel ya está en la pantalla principal de su módulo. Para saber quién tiene abierto un documento,
abra «en línea»: la lista dice en qué está cada persona.

**El menú de un panel.** Con clic derecho sobre su nombre: **Maximizar** (ocupa toda la ventana; los demás esperan
detrás y sus nombres hacen de pestañas; «Ver todos» los devuelve), ponerlo **grande** a la izquierda, arriba, a la
derecha o abajo de un toque, moverlo un lugar, recargarlo, abrirlo en otra pestaña del navegador o cerrarlo. El doble
clic sobre el nombre también maximiza.

**Trabajar entre los paneles.** Sirve en todos los módulos:

- **Intercambiar**: la flecha que hay en medio de cada borde cambia de lugar los dos paneles que separa.
- **Arrastrar**: una tarjeta de la bandeja, un módulo del Inicio o del menú, o cualquier enlace se arrastra a otro
  panel y se abre allí, en lugar de lo que había. En la tabla de la bandeja se arrastra por el tipo o el número. Sin
  dividir la ventana también sirve: al empezar a arrastrar aparece a la derecha «Soltar aquí para abrir al lado».
- **Abrir al lado**: **Alt + clic** sobre lo que lleva a otra pantalla lo abre en el otro panel (con más de dos, en
  el último con el que trabajó). En la bandeja está también en el menú de la fila.
- **Enlazar**: con **Enlazar** puesto, arriba a la derecha, lo que elija en una lista se abre en el panel de al lado
  y la lista se queda donde estaba; así se recorre la bandeja en un panel mientras el documento cambia en el otro.
  Las barras, los menús y las pestañas siguen moviéndose dentro de su panel. Se quita con el mismo botón.

Qinti acompaña solo al panel activo.

**Ocultar y mostrar paneles.** Las columnas laterales que acompañan al trabajo (listas, filtros, reglas, visor, PDF)
llevan una flecha en su encabezado que las recoge; otra flecha, donde estaban o en la barra de la pantalla, las
devuelve. Se recuerda en cada equipo. Sirve sobre todo en la vista dividida, donde cada panel es más angosto.

En **Hojas**, con la pantalla ancha, el PDF de la hoja se ve a la derecha del papel y se arma solo al guardar; la
equis lo oculta y vuelve en Archivo › «Vista PDF a la derecha».

En una hoja, la cita enlazada a un documento (la que se inserta con `#`) dice lo que el documento es hoy: el # del
borrador, su número cuando lo recibe y, cuando ya se **envió**, sale en verde y con un visto, en el papel y en el PDF.
Un número escrito a mano no cambia solo.

En la ficha de un documento, la **lupa junto al título** lleva a otro por su número («281») o por el # de un
borrador («#623»), sin volver a la bandeja.

El visor rápido muestra junto al contador qué documento es («3/367 · N.° 283», o «#624» si es borrador). El cuadrito **Ir a N.° o #** salta de frente a un documento: escriba su número, o
`#` y el número de un borrador, y pulse Intro.

### Mi perfil y la tarjeta de contacto

**Mi perfil** (menú de la cuenta, arriba a la derecha, o su foto en la lista del Chat) es como los
ajustes de WhatsApp: el botón de cámara cambia o quita la foto; cada fila (Nombre, Celular, Correo,
DNI, Cargo, «Info») se toca para corregirla. El rol solo lo cambia quien administra, y el cargo, solo
entre los de su mismo rol. «Cambiar contraseña» lleva a la pantalla de siempre.
“Entrar con la huella” la activa en ese equipo y muestra los que ya la tienen.
**App para Android** descarga la app de Qillqa y explica cómo instalarla: en un Samsung hay que apagar antes el Bloqueador
automático, y se vuelve a encender al terminar. Se hace desde el propio teléfono. La app no se actualiza sola: cuando hay una
versión nueva, ella misma lo avisa al abrir, y se instala encima sin perder la sesión ni los ajustes. Si ya tenía en la pantalla de
inicio el ícono de Qillqa que pone el navegador, puede quitarlo.
**Widget «Hoy»** (solo en la app de Android) pone en la pantalla de inicio cuántos documentos esperan firma y envío, la
agenda de hoy y cuántos recibidos tiene a cargo; se toca una línea para abrirla. La hora de arriba es la de la última
lectura, y la flecha circular lee de nuevo. Lo ve cualquiera que mire el teléfono: por eso no trae asuntos ni remitentes, y
lo reservado no aparece, tampoco lo suyo.
**Saber quién llama** (solo en la app de Android) hace que la pantalla de llamadas diga el nombre, el cargo y la institución de
quien está en el Directorio, también sin internet. Quien ya está en los contactos del teléfono sale como lo guardó. La copia no
entra en los contactos ni la leen otras aplicaciones; se pone al día una vez al día y se borra entera al apagarlo, en esa misma
pantalla o quitando la cuenta «Directorio de Qillqa» en los ajustes del teléfono. El nombre se ve también con el teléfono
bloqueado. Si no aparece alguien, falta su celular en el Directorio, o su fijo no tiene el código de la ciudad.
**El Directorio en sus contactos** y **La Agenda en su calendario** (solo en la app de Android) ponen el Directorio entero en los
contactos del teléfono, en la cuenta «Qillqa» (WhatsApp y las demás aplicaciones lo ven), y la Agenda en un calendario «Qillqa».
Funcionan en los dos sentidos y solos, cada hora y al abrir la app. Cada contacto lleva todo lo que tiene casilla en el teléfono:
tratamiento, cargo, institución, área y oficina, celulares, el fijo con su anexo (se marca solo), los dos correos, la dirección, las
notas, las etiquetas (como grupos), la foto y la estrella, que es su favorito. El DNI no viaja. Lo que agregue o corrija en esa cuenta
**entra al Directorio** con su bitácora. Lo que parezca repetido o no valga queda **por revisar**: en Contactos aparece «N contactos
del teléfono esperan revisión», y «Revisar» dice por qué y qué cambiaría. **Borrar un contacto lo desactiva** en el Directorio (no lo
borra; se reactiva en la web). Si quien borra no es administrador, o borra más de diez en una hora, el borrado queda por revisar; más
de cincuenta a la vez solo salen de ese teléfono. Una actividad creada en el calendario «Qillqa» llega a la Agenda como reservada;
cambiada, se cambia; borrada, queda cancelada (de una serie, solo esa fecha). El calendario muestra el color de cada tipo, lo por
confirmar como provisional, los avisos, quiénes van y, al final de las notas, la modalidad y el enlace. Si alguien cambió el mismo dato
en Qillqa antes, gana Qillqa en ese dato y el teléfono avisa; lo demás que cambió entra. Apagarlos borra del teléfono la cuenta
«Qillqa»; en Qillqa no se borra nada.
Con los contactos encendidos, «Saber quién llama» no hace falta y se apaga.

Tocar la foto o el nombre de alguien en el Chat (cabecera de un directo, integrantes de un grupo,
autor de un mensaje) o en «en línea» abre su **tarjeta**: Mensaje, Llamar, WhatsApp, Correo y
«Copiar» en cada dato. El DNI solo lo ven la persona y quien administra; el invitado no ve celular ni
correo.

### Sin conexión: qué se ve y qué se puede hacer

Cada equipo **guarda solo una copia de Qillqa**: la aplicación entera y los datos de sus pantallas (bandeja, documentos, Mesa de
Partes, agenda, tareas, chat, Directorio, proyectos, hojas, semanas y rendiciones), aunque no se hayan abierto. Empieza unos segundos
después de entrar, sigue mientras Qillqa está a la vista y se pone al día cada veinte minutos con lo que cambió. Los PDF se guardan
al final, los de documentos y los más recientes primero, hasta donde alcance el espacio; en el celular, solo con wifi.

En **Mi perfil → Trabajar sin conexión** se ve cómo va: «Este equipo está listo» y a qué hora se guardó. Al tocarlo se guarda todo
en ese momento, también con los datos del celular. Conviene hacerlo antes de un viaje.

Debajo, **Qué se guarda sin conexión** deja elegir los módulos de ese equipo y si se bajan los PDF. Al apagar uno, su copia se
borra de ahí; en el servidor no cambia nada.

Si se va la señal o la laptop que hace de servidor, Qillqa **abre igual** y muestra lo guardado, incluso si la sesión ya venció (hasta
treinta días después). Al volver el servidor pide ingresar y regresa a la misma pantalla. Quien **cerró su sesión** sí necesita el
servidor para entrar. No sale ningún aviso mientras solo se mira: la franja «Sin conexión · mostrando lo guardado a las 09:41» la ve
**solo el administrador**. A los demás, si algo suyo espera para enviarse, un ícono discreto de nube con flecha en la barra de arriba.

- **Se puede**, y se envía solo al volver: escribir y guardar en el editor, escribir en el chat, **crear, marcar y editar tareas**
  (también moverlas en el tablero y la matriz), **crear y editar actividades de la Agenda**, **escribir en las Hojas**, comentar una
  tarea, observar un documento, anotar una actuación y marcar si un recibido requiere atención. Se ve ya hecho en la pantalla.
- **Ver los PDF** guardados y, si el equipo tiene una **carpeta sincronizada** (opción Sincronizar), todos los que hay en ella. Si
  Chrome pide permiso, sale «Abrir carpeta»; con «Permitir siempre» no vuelve a preguntar.
- **Necesita el servidor**: numerar, cambiar de estado un documento, compilar el PDF, subir el firmado o cualquier archivo, y lo que
  avisa a otros. El sistema lo dice en una línea y ofrece **«Hacerlo al volver»**: cuando haya conexión aparece arriba «Ya hay
  conexión · Numerar Oficio…» con **Hacer ahora** (abre el documento y empieza la numeración, que pide la revisión de siempre).
- **Nada se pierde**: si alguien guardó el mismo documento entretanto, sus cambios quedan apartados en el documento («Cargar mis
  cambios»); si el servidor no aceptó otra cosa, porque alguien la cambió antes o ya no existe, queda en «No enviados» (botón **Ver**)
  con su texto para copiarlo.
- **Cerrar sesión no borra lo guardado**, y lo de una cuenta nunca se muestra a otra. En un equipo prestado, bórrelo con «Borrar los
  datos de este equipo» en Mi perfil. En el teléfono, lo guardado está en Chrome, que es quien abre la aplicación: borrar los datos
  de Chrome también lo borra, y se vuelve a guardar al entrar.

### Si algo no funciona

- Si la página no carga o dice "error", avise a la persona encargada
  (puede que haya que reiniciar el sistema en la laptop).
- Si el PDF se demora, espere: es normal, está armando el documento.
