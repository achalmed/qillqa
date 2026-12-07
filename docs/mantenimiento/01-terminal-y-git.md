---
tipo: doc
titulo: "Herramientas desde cero (1 de 2): la terminal y git"
estado: activo
creado: 2026-11-14
genero: tutorial
---
# Herramientas desde cero (1 de 2): la terminal y git

Al terminar este tutorial habrá abierto una terminal, se habrá movido por las carpetas de Qillqa, habrá creado una
rama, guardado un cambio con un commit, lo habrá fusionado y lo habrá deshecho. Todo se hace en una carpeta de
práctica, así que nada de lo que pruebe aquí llega a producción. Tiempo: unos 40 minutos.

## 1. Abrir la terminal

La terminal es una ventana donde se escriben órdenes en vez de hacer clic. En KDE se abre con **Konsole** (menú de
aplicaciones → Konsole) o con `Ctrl+Alt+T`. Verá una línea que termina en `%` o `$`: es el **prompt**, el lugar
donde se escribe. Cada orden se ejecuta al pulsar `Intro`.

Escriba esto y pulse `Intro`:

```bash
pwd
```

Responde la carpeta donde está parado, por ejemplo `/home/<usuario>`. Esa es su **carpeta de inicio** (también se
escribe `~`).

## 2. Moverse entre carpetas

```bash
cd ~/Documents/qillqa      # entrar a la carpeta de Qillqa
ls                         # ver qué hay dentro
ls docs                    # ver qué hay en docs/, sin entrar
cd ..                      # subir un nivel (a ~/Documents)
cd -                       # volver a la carpeta anterior
```

Lo que va después de `#` es un comentario: la terminal lo ignora. Puede copiar las líneas tal cual.

Tres atajos que ahorran tiempo:

- `Tab` completa el nombre de una carpeta o archivo: escriba `cd ~/Docu` y pulse `Tab`.
- Flecha arriba repite la orden anterior; `Ctrl+R` busca en las órdenes que ya escribió.
- `Ctrl+C` corta una orden que se quedó corriendo. Si la orden era un servidor, lo apaga.

Una ruta con espacios va entre comillas, y la `~` queda fuera de ellas: `cd ~/"Documents/09 trabajo"`. Con la `~`
dentro de las comillas la terminal no la entiende y responde `no such file or directory`.

## 3. Mirar un archivo sin abrir un editor

```bash
head -20 README.md         # las primeras 20 líneas
tail -20 logs/api.log      # las últimas 20 (útil para registros)
grep -n "iniciar.sh" README.md   # qué líneas mencionan «iniciar.sh», con su número
```

`grep` busca un texto. Con `-r` busca en toda una carpeta: `grep -rn "puede_numerar" ../qillqasqa/qillqasqa` dice en
qué archivo y en qué línea aparece una función.

## 4. Qué es git, en una frase

git guarda fotos sucesivas de una carpeta. Cada foto es un **commit**, con su autor, su fecha y un mensaje que dice
qué cambió. Una **rama** es una línea de fotos que avanza por su cuenta; `main` es la rama de producción. Si algo sale
mal, se vuelve a una foto anterior.

Cada proyecto de la plataforma (qillqa, punku, tiqsi…) es un **repositorio** git distinto, con su propio `main`.

## 5. Preparar la carpeta de práctica

Para no tocar Qillqa, se practica en una copia descartable:

```bash
mkdir -p ~/practica-git && cd ~/practica-git
git init -b main
git config user.name "Su nombre"        # solo en esta carpeta; Qillqa ya tiene el suyo
git config user.email "practica@ejemplo.invalid"
echo "Primera línea" > notas.txt
git add notas.txt
git commit -m "Primer commit: el archivo de notas"
```

Qué esperar: la última orden responde algo como `[main (root-commit) 1a2b3c4] Primer commit: el archivo de notas` y
`1 file changed, 1 insertion(+)`. Los siete caracteres (`1a2b3c4`) son el nombre corto del commit; el suyo será otro.

## 6. Ver el estado y la historia

```bash
git status        # qué cambió desde el último commit
git log --oneline # la historia, un commit por línea
```

En esta máquina `git status` responde en forma corta (`status.short` en la configuración global): sin cambios, solo
la línea `## main`; con cambios, una línea por archivo, `M` modificado, `??` nuevo sin seguimiento, `A` añadido. Es
la orden que más usará: córrala antes y después de todo.

## 7. Trabajar en una rama

En Qillqa nunca se trabaja directo en `main`: se abre una rama `wip/<fecha>-<tema>` (regla del ecosistema; dura como
mucho siete días).

```bash
git switch -c wip/2026-11-14-practica     # crear la rama y pasar a ella
echo "Segunda línea" >> notas.txt         # >> añade al final; > reemplazaría todo el archivo
git diff                                   # ver el cambio antes de guardarlo
git add notas.txt
git commit -m "Notas: la segunda línea"
```

`git diff` muestra en verde lo que se añade (`+`) y en rojo lo que se quita (`-`). Si la pantalla se queda con `:` al
final, pulse `q` para salir.

## 8. Fusionar la rama en main

```bash
git switch main
git merge --no-ff wip/2026-11-14-practica -m "Fusiona la práctica"
git log --oneline --graph
```

`--graph` dibuja la rama y su unión con `main`. En Qillqa, fusionar en `main` equivale a tocar producción: la API carga
el código de `main` (guía «Publicar un cambio»). Por eso allí se fusiona solo cuando se va a publicar en seguida.

## 9. Deshacer

Hay tres casos, del más común al más delicado:

```bash
echo "Error" >> notas.txt
git restore notas.txt              # 1. tirar un cambio que aún no se guardó con commit
git revert -m 1 --no-edit HEAD     # 2. deshacer la fusión con un commit nuevo que la invierte
git log --oneline                  #    arriba aparece «Revert "Fusiona la práctica"»: la historia no se pierde
```

`git revert` es la forma segura: no borra nada, añade la foto contraria. Para un commit común basta
`git revert --no-edit <commit>`; para una **fusión** hay que decir cuál de sus dos padres se conserva, y `-m 1` es
`main`. Sin `-m 1`, git responde `commit … is a merge but no -m option was given` y no hace nada.

El tercer caso, `git reset --hard`, borra commits y cambios sin vuelta atrás: no lo use en un repositorio de la
plataforma. Tampoco el atajo `git undo` de esta máquina (`reset --soft HEAD~1`) en una rama que otra sesión comparte.

Antes de una operación riesgosa, una **etiqueta** marca el punto al que volver: `git tag antes-practica-2026-11-14`.

## 10. Cuando dos cambios chocan (conflicto)

```bash
git switch -c wip/2026-11-14-a && echo "Versión A" > notas.txt && git commit -am "A"
git switch main && echo "Versión B" > notas.txt && git commit -am "B"
git merge wip/2026-11-14-a
```

git responde `CONFLICT (content): Merge conflict in notas.txt` y `Automatic merge failed`. Abra el archivo: verá

```text
<<<<<<< HEAD
Versión B
||||||| f17841b
Primera línea
Segunda línea
=======
Versión A
>>>>>>> wip/2026-11-14-a
```

Arriba, lo de `main` (`HEAD`); en medio, entre `|||||||` y `=======`, cómo era antes de que las dos ramas lo
cambiaran (esta máquina usa `merge.conflictstyle diff3`); abajo, lo de la rama. Deje el texto que debe quedar, borre
las líneas de marcas y termine con `git add notas.txt && git commit --no-edit`. Para abandonar la fusión,
`git merge --abort` deja todo como estaba.

Cuidado: esta máquina tiene `rerere` encendido, que recuerda cómo se resolvió un conflicto y lo repite solo la próxima
vez (`Recorded preimage` en la salida). Como los worktrees comparten esa memoria, una fusión puede salir resuelta con
la decisión de otra sesión: revise siempre `git diff HEAD~1` después de fusionar.

En Qillqa los conflictos más frecuentes están en `CHANGELOG.md` y `docs/decisiones.md`, donde cada sesión añade
líneas. Ahí se conservan las dos partes con `git merge-file --union` (receta en «Unir dos ramas que tocan las
bitácoras», `docs/mantenimiento/diagnostico.md`).

## 11. Borrar la práctica

```bash
cd ~ && gio trash ~/practica-git
```

`gio trash` manda a la papelera (se puede recuperar); en este ecosistema no se usa `rm -rf`.

## Lo que aprendió

Abrir la terminal, moverse, buscar, y el ciclo de git: rama → cambio → `diff` → `commit` → fusión → `revert`. El
siguiente tutorial, `02-python-node-docker.md`, levanta las piezas que mueven a Qillqa.
