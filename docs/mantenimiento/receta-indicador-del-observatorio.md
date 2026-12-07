---
tipo: doc
titulo: "Receta: un indicador nuevo en el Observatorio"
estado: activo
creado: 2026-11-14
genero: guia
---
# Receta: un indicador nuevo en el Observatorio

El Observatorio no calcula nada: muestra lo que `datafw` ya publicó. Un indicador nuevo recorre tres tramos, y solo el
último es de Qillqa:

| tramo | repositorio | qué pasa |
|---|---|---|
| el dato | `datafw` | un conector baja la fuente, el pipeline la procesa y un **estudio** la publica como paquete versionado en `resultados/estudios/<estudio>/publicado/<vN>/` |
| la exportación | `datafw` → `qhawana` | `../datafw/tools/observatorio_datos.py` reúne las variables de los paquetes publicados en `indice.json` y un `tema-<clave>.json` por tema |
| la pantalla | `qhawana` en Qillqa | `python -m qhawana.generar` deja esos archivos en `QHAWANA_DIR/datos`, y la pantalla del Observatorio los lee |

El contrato entre los dos repositorios está en `../datafw/docs/integracion-ecosistema.md` §2 («`datafw` → `qhawana`»).

## 1. El dato, en datafw

Es trabajo de análisis de datos y tiene su propia guía: `../datafw/README.md` y sus `docs/`
(`fuentes-de-datos.md`, `estructura-de-datos.md`, `escollos.md`). Lo que el Observatorio exige del paquete: que esté
**publicado** (no en borrador), con su variable, su unidad, su territorio y su periodo. Una cifra que no esté en un
paquete no se escribe a mano en ninguna parte (normativa documental 3.8).

## 2. Comprobar que la exportación lo ve

Desde `~/Documents/datafw`, sin escribir nada:

```bash
python3 tools/observatorio_datos.py --salida /tmp/observatorio-ensayo --resumen
```

Tarda unos 25 segundos. Responde una línea de calidad (`243 variables con faltantes · …`) y una por tema, con cuántas
variables y series trae. Compare con la misma orden antes de su cambio: el tema de su indicador debe tener una variable
más. Si no cambió, el paquete no está publicado o su variable no tiene el tema.

## 3. Ensayar la pantalla con la instancia de prueba

La instancia de prueba tiene su propia carpeta del Observatorio (`~/.local/state/qillqa-prueba/qhawana`), que al
arrancar copia de producción (`instancia-de-prueba.md`). Primero, simular:

```bash
cd ~/Documents/qhawana
QHAWANA_DIR=~/.local/state/qillqa-prueba/qhawana DATAFW_DIR=~/Documents/datafw UNANCHA_DIR=~/Documents/unancha \
  .venv/bin/python -m qhawana.generar
```

Responde el mismo resumen por tema y termina con `(simulación: con --aplicar se escriben …)`. Si es lo esperado,
la misma orden con `--aplicar` al final escribe `indice.json`, `datos/tema-*.json` y `estado.json` en la carpeta de
prueba. Abra el Observatorio en la web de prueba (5198), busque el indicador y mire su gráfico y su ficha.

## 4. Llevarlo a producción

Con el paquete publicado en `main` de `datafw`, el Observatorio de producción se pone al día de dos maneras:

- **sola**, si el `.env` trae `QHAWANA_REGENERAR=1`: la tarea del módulo regenera los datos en su pasada cuando datafw
  publicó algo más nuevo que su `indice.json`;
- **a mano**, con la orden del paso 3 apuntando a la carpeta de producción, `QHAWANA_DIR` del `.env` (cómo verla:
  `mapa-del-sistema.md` §Los proyectos), y `--aplicar`. Antes, una copia de la carpeta `datos/` (`cp -a` a
  `$RESPALDOS_DIR/qillqa/`) para poder volver atrás.

Si además cambió la **forma** de los archivos (un campo nuevo en `tema-*.json`), hay que cambiar
`../qhawana/web/src/componentes/observatorio/datos.ts`, que los lee, y publicar Qhawana antes que datafw (así se hizo
con la coyuntura el 2026-11-14). Eso sí exige reiniciar la API y compilar la web (`operar.md` §Publicar un cambio).

## 5. Los avisos del Observatorio

Que el indicador salga en el tema «Observatorio» del chat es aparte: lo deciden `../qhawana/qhawana/avisos.py` (el presupuesto) y
`../qhawana/qhawana/coyuntura.py` (los datos de publicación frecuente), con su envío **apagado de fábrica**. Se ensayan sin
publicar nada:

```bash
cd ~/Documents/qhawana
QHAWANA_DIR=~/.local/state/qillqa-prueba/qhawana .venv/bin/python -m qhawana.coyuntura \
  --coyuntura ~/.local/state/qillqa-prueba/qhawana/datos/coyuntura.json --solo gasto-gr-ayacucho --salida /tmp/coyuntura
```

Responde el texto del aviso con su cita de la fuente, la ruta del video (`→ /tmp/coyuntura/videos/….mp4`) y
`(simulación: el envío está apagado; nada se publicó)`. `--solo` toma las claves de los indicadores separadas por coma.
Sin `--coyuntura`, la orden primero **pone al día** el `coyuntura.json` de la carpeta que le dé: para ensayar, siempre
con la carpeta de prueba, nunca con la de producción.

Qué datos entran en la coyuntura y con qué frecuencia, en `../datafw/docs/coyuntura.md`; las reglas del envío, en
`../qhawana/docs/envios-del-observatorio.md`.
