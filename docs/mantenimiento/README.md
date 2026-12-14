---
tipo: readme
estado: activo
---
# mantenimiento/ — cómo mantener, corregir y mejorar la plataforma a mano, para quien no es ingeniero

Esta carpeta es para la persona que cuida Qillqa y sus módulos sin ayuda de una IA: encenderlo y publicarlo, saber
qué falló, y hacer los cambios más comunes de punta a punta. Las órdenes se probaron en esta laptop el 2026-11-14, en
la instancia de prueba, en copias desechables o en simulación, y cada documento dice qué responden cuando todo va bien.
Las pocas que no se pueden ensayar sin tocar producción (publicar, restaurar encima de la base viva, el aviso a todos)
lo dicen en su lugar.

No repite lo que ya está escrito: el uso diario y la operación básica están en `../manual-de-uso.md`; cómo es el
sistema por dentro, en `../arquitectura.md`; el entorno de desarrollo, en `../desarrollo.md`; por qué se decidió cada
cosa, en `../decisiones.md`. El índice completo de `docs/` es `../README.md`.

## Por dónde empezar

| si usted… | lea |
|---|---|
| nunca usó una terminal ni git | `01-terminal-y-git.md`, después `02-python-node-docker.md` |
| quiere entender de qué piezas está hecho el sistema | `mapa-del-sistema.md`, y para cada módulo `modulos.md` |
| tiene que publicar un cambio o mirar si todo anda | `operar.md` |
| va a tocar algo y quiere poder volver atrás | `respaldar-y-restaurar.md` |
| quiere probar un cambio sin que lo vea el equipo | `instancia-de-prueba.md` |
| tiene un error delante | `diagnostico.md` |
| no sabe si su cambio rompió algo | `pruebas.md` |
| encontró una palabra que no entiende | `glosario.md` |
| va a renombrar la carpeta que el sincronizador USB usa en los USB y las laptops | `migrar-la-carpeta-del-usb.md` (en espera de la decisión) |

## Recetas

Cada receta es un cambio completo, con un ejemplo real:

| quiero | receta |
|---|---|
| cambiar un texto de la web, de un aviso o del bot | `receta-cambiar-un-texto.md` |
| agregar un campo a un formulario | `receta-agregar-un-campo.md` |
| agregar un tipo documental, un tipo de caso o un tipo de documento propio | `receta-tipo-documental-o-de-caso.md` |
| cambiar un prompt institucional | `receta-cambiar-un-prompt.md` |
| un aviso nuevo en el chat o en Telegram | `receta-aviso-o-regla.md` |
| un indicador nuevo en el Observatorio | `receta-indicador-del-observatorio.md` |
| corregir un dato mal cargado en producción | `receta-corregir-un-dato-en-produccion.md` |
| traer una norma nueva a la biblioteca (Calibre y Zotero) y sumarla a la colección | `receta-traer-una-norma-a-la-biblioteca.md` |

## Tres reglas que valen para todo

- **Producción corre desde las carpetas de `~/Documents`.** Lo que esté en `main` de Qillqa o de un módulo es lo que
  la API carga. Se prueba en la instancia de prueba y se fusiona en `main` solo para publicar en seguida.
- **Primero simular y respaldar.** Toda orden que escribe tiene su simulación (`--simular`, o sin `--aplicar`); antes de
  cambiar datos, un respaldo de la base.
- **Los datos se cambian por el sistema**, por la web o por la API, nunca con SQL directo.
