---
tipo: readme
estado: activo
---
# sistema/ — plantillas de las unidades systemd de usuario: `qillqa.service` (arranque y publicación al encender) y el vigilante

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

`ExecStart` llama a `arranque_automatico.sh`, que espera hasta 20 minutos a internet, Docker y
Tailscale y reintenta `enlace.sh`; `ExecStop` llama a `detener.sh`. Las rutas van entre comillas
por si la carpeta tuviera espacios. `TimeoutStartSec=3600` porque la espera es deliberada.

## Límite honesto

- Es una unidad de **usuario**: si otra cuenta enciende la laptop, no arranca (de ahí el *linger*).
- El servicio no tiene el PATH del terminal: `iniciar.sh` resuelve `npm` por su cuenta.
