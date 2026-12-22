---
tipo: readme
estado: activo
---
# sistema/ — plantillas de las unidades systemd: `qillqa.service` (arranque y publicación al encender), el vigilante y el vigía de Tailscale

La unidad real (`qillqa.service`, en la carpeta de unidades de usuario de systemd) la escribe `instalar_enlace_fijo.sh`
(paso 4) con la ruta del repo; `qillqa.service.ejemplo` es la misma unidad con `%h/Documents/qillqa`
(systemd expande `%h` al *home* del usuario) para instalarla a mano o comprobar la existente. Las unidades nunca
llevan la carpeta de inicio escrita (N 5.2): el `sed` de abajo cambia solo lo que sigue a `%h/`, y desde
`~/Documents/qillqa` deja la plantilla tal cual.

## Uso

```bash
sed "s#%h/Documents/qillqa#%h/${PWD#"$HOME"/}#g" sistema/qillqa.service.ejemplo > ~/.config/systemd/user/qillqa.service
systemctl --user daemon-reload && systemctl --user enable --now qillqa.service
sudo loginctl enable-linger "$USER"        # arranca al encender, sin sesión gráfica
systemctl --user status qillqa.service        # active (exited) = arrancó y publicó
journalctl --user -u qillqa.service -n 50     # y arranque.log en la raíz del repo
```

### El vigilante (2026-10-24)

`vigilante-qillqa.timer` corre `scripts/vigilante.sh` cada minuto: si la API, la web o la edición simultánea no
responden dos minutos seguidos, cierra la API por su PID, relanza `iniciar.sh` y avisa por push a los administradores
(al reiniciar, al volver o si no vuelve). No interviene mientras corre `iniciar.sh` ni con `.vigilante-pausa` en la raíz
(mantenimiento), ni reinicia más de una vez cada diez minutos.

```bash
for u in vigilante-qillqa.service vigilante-qillqa.timer; do sed "s#%h/Documents/qillqa#%h/${PWD#"$HOME"/}#g" "sistema/$u.ejemplo" > ~/.config/systemd/user/$u; done
systemctl --user daemon-reload && systemctl --user enable --now vigilante-qillqa.timer
scripts/vigilante.sh --estado                  # qué ve ahora, sin tocar nada
touch .vigilante-pausa                         # pausa para mantenimiento (rm para reanudar)
```

Cada aviso dice «Qué hacer» y llega de dos maneras: una notificación en la laptop, que no depende de la API ni de
internet, y un push a los administradores que encendieron los avisos de Qillqa en su teléfono. En cada pasada el
vigilante también mira el enlace público (`scripts/vigilante_enlace.sh`) y avisa si Tailscale se cae, si alguien lo
apaga o si la laptop se queda sin internet. Un aviso por caída, repetido cada hora mientras siga, y otro al volver.

### El vigía de Tailscale (2026-12-21)

En el punto de acceso del celular, `tailscaled` se quedaba sin su servidor de coordinación («map response long-poll
timed out!» cada dos minutos) y el enlace público se caía. Solo lo arreglaba reiniciar el servicio, y eso pide root.
`qillqa-vigia-tailscale.timer` es una unidad **del sistema**: cada minuto corre `sistema/vigia-tailscale.sh` desde una
copia de root en `/usr/local/sbin`, nunca desde esta carpeta, que el usuario puede cambiar. Si el enlace pasa tres
minutos sin coordinación **con** internet, reinicia `tailscaled`, como mucho una vez cada diez minutos. Sin internet,
o con Tailscale apagado a propósito o pidiendo entrar, no toca nada. Su estado queda en `/var/lib/qillqa-vigia-tailscale/`.
Lo lee el vigilante, que avisa si el reinicio no bastó o si hubo tres en una hora.

```bash
sudo sistema/instalar_vigia_tailscale.sh            # simula: dice qué haría
sudo sistema/instalar_vigia_tailscale.sh --aplicar  # una sola vez; volver a correrlo actualiza la copia
/usr/local/sbin/qillqa-vigia-tailscale --estado     # qué ve ahora
journalctl -u qillqa-vigia-tailscale -n 20          # qué hizo
sudo sistema/instalar_vigia_tailscale.sh --quitar   # lo apaga y lo borra
```

`ExecStart` llama a `arranque_automatico.sh`, que espera hasta 20 minutos a internet, Docker y
Tailscale y reintenta `enlace.sh`; `ExecStop` llama a `detener.sh`. Las rutas van entre comillas
por si la carpeta tuviera espacios. `TimeoutStartSec=3600` porque la espera es deliberada.

## Límite honesto

- Es una unidad de **usuario**: si otra cuenta enciende la laptop, no arranca (de ahí el *linger*).
- El servicio no tiene el PATH del terminal: `iniciar.sh` resuelve `npm` por su cuenta.
