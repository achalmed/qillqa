---
tipo: doc
titulo: "Receta: cambiar un texto que se ve en la web, en un aviso o en el bot"
estado: activo
creado: 2026-11-14
genero: guia
---
# Receta: cambiar un texto que se ve en la web, en un aviso o en el bot

El cambio más chico y el mejor para empezar. Ejemplo: el título «Aviso a todos» de Administración.

## 1. Encontrar dónde está escrito

Copie el texto **tal como se ve** (con sus tildes y mayúsculas) y búsquelo en la web del anfitrión y en la de cada
módulo:

```bash
cd ~/Documents
grep -rn --include='*.ts' --include='*.tsx' "Aviso a todos" qillqa/frontend/src */web/src
```

Respuesta del 2026-11-14 (una línea por aparición: archivo, número de línea, la línea):

```text
qillqa/frontend/src/navegacion.ts:219:      { etiqueta: 'Aviso a todos', ruta: '/admin?seccion=avisos', … },
qillqa/frontend/src/paginas/PanelAdmin.tsx:47:  avisos: { titulo: 'Aviso a todos', texto: 'Un mensaje en la pantalla …' },
qillqa/frontend/src/componentes/AdminAnuncio.tsx:55:    <Tarjeta … titulo="Aviso a todos" texto="Sale en el centro …">
```

Cómo elegir: `navegacion.ts` es el menú; un archivo de `paginas/` es el encabezado de una pantalla; uno de
`componentes/`, una tarjeta o un diálogo dentro de ella. Las líneas que empiezan con `//` o `*` son comentarios: no se
ven. Si el texto aparece en varias pantallas que deben decir lo mismo, cámbielo en todas.

Si no aparece:

- Puede estar armado por partes (`` `Vence en ${dias} días` ``): busque un trozo fijo, «Vence en».
- Puede venir del **servidor** (un mensaje de error, un aviso del chat): busque en Python,
  `grep -rn --include='*.py' "el texto" qillqa/backend/app */<módulo>`, con el nombre del módulo, p. ej. `punku/punku`.
- Los mensajes del **bot de Telegram** y de las órdenes viven en `../rimay/rimay/` (`grep -rn "el texto" rimay/rimay`).
- Las ayudas de un formato pegado viven en `qillqa/backend/app/esquemas/pegado/<tipo>.yml`.

## 2. Cambiarlo

Abra el archivo en la línea indicada (`positron -g ~/Documents/qillqa/frontend/src/navegacion.ts:219` o
`kate --line 219 ~/Documents/qillqa/frontend/src/navegacion.ts`) y cambie **solo lo que va entre comillas**. Respete el tipo de comilla del código: si el texto va
entre `'…'` y usted necesita un apóstrofo dentro, use `’` (tipográfico) en vez de `'`. Las reglas de cómo se escribe
cada texto (breve, sin rayas, comillas « ») están en `docs/redaccion-administrativa.md` y en el `CLAUDE.md` del
ecosistema; un aviso, en una o dos líneas.

## 3. Verlo en la prueba

Con la web de prueba encendida (`instancia-de-prueba.md` §Abrir la web de prueba), un cambio en
`qillqa/frontend/src` se ve solo al guardar. Uno en `<módulo>/web/src` exige reiniciar ese servidor (`Ctrl+C` y la
misma orden). Mire la pantalla a lo ancho de una computadora y de un celular (en el navegador, `F12` y el ícono del
teléfono, 375 px de ancho): un texto más largo puede partir una fila.

## 4. Revisar y guardar

```bash
( cd ~/Documents/qillqa/frontend && ./node_modules/.bin/tsc --noEmit -p . ; echo "salida=$?" )
cd ~/Documents/qillqa && git diff                      # solo debe verse su línea
git add frontend/src/navegacion.ts && git commit -m "Menú: «Aviso a todos» pasa a «…»"
```

Un texto suelto rara vez rompe los tipos, pero una comilla sin cerrar sí: `tsc` lo dice con el archivo y la línea
(`error TS1002: Unterminated string literal`).

Si el texto está en una prueba (`grep -rn "Aviso a todos" qillqa/frontend/pruebas qillqa/backend/tests`), la prueba
fallará hasta que la actualice también: es a propósito, para que nadie cambie un texto de la interfaz sin querer.

## 5. Publicarlo

`operar.md` §Publicar un cambio. Un cambio solo de la web no necesita reiniciar la API, pero `iniciar.sh` igual la
reinicia: publíquelo cuando nadie esté trabajando o con el aviso.
