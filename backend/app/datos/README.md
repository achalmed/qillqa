---
tipo: readme
estado: activo
---
# `backend/app/datos/` — catálogos públicos que la API lleva consigo

Datos de referencia que no son de la entidad ni cambian con el uso: la API los lee al arrancar y la web los
recibe por su ruta. Nada de aquí se edita a mano; cada archivo dice con qué herramienta se regenera.

| archivo | qué es | se regenera con |
|---|---|---|
| `ubigeo.csv` | los 1892 distritos del Perú con su código INEI (ubigeo), departamento, provincia y capital; nombres con tildes | `python3 scripts/ubigeo_catalogo.py` (fuente: `achalmed/ubigeo-peru`, MIT; los nombres de Ayacucho, del catálogo de Qillqasqa) |

Quién lo lee: `app/servicios/ubigeo.py` (el catálogo en memoria, resolver nombres a código, reconocer un lugar
escrito y armar el texto «Departamento, Provincia, Distrito[, Centro poblado][, dirección]») y
`GET /api/directorio/ubigeos` (la web, para los selectores encadenados del Directorio).
