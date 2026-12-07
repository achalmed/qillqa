// Las fuentes del Directorio y de las notas de sustento en APA 7 (2026-11-16; src/fuentesApa.ts). Desde frontend/:
// node --test --experimental-strip-types pruebas/fuentesApa.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { citaConLocalizador, llano, partesFuente, referenciaDato, referenciaFuente, referenciaNormaTexto } from '../src/fuentesApa.ts'

const MEF = { nombre: 'Ministerio de Economía y Finanzas', siglas: 'MEF', fuente: 'gob.pe — MEF: Organigrama oficial',
  url_fuente: 'https://www.gob.pe/rails/active_storage/blobs/redirect/eyJfcmFpbHMiOnsiZGF0YSI6MjE5MDY5fQ==--a57f/Organigrama_MEF_27092023.pdf',
  fecha_consulta: '2026-08-24' }

test('la fuente de una institución es una página consultada, con la URL entera', () => {
  assert.deepEqual(partesFuente(MEF.fuente), { sitio: 'gob.pe', autor: 'MEF', titulo: 'Organigrama oficial' })
  assert.equal(llano(referenciaFuente(MEF)), 'Ministerio de Economía y Finanzas. (s. f.). Organigrama oficial. gob.pe. '
    + `Recuperado el 24 de agosto de 2026, de ${MEF.url_fuente}`)
  assert.ok(referenciaFuente(MEF).includes('\u0001Organigrama oficial\u0002'))   // el título, en cursiva
  // Sin la forma «sitio — autor: título»: el texto es el título, a nombre de la institución.
  assert.equal(llano(referenciaFuente({ ...MEF, fuente: 'Portal de transparencia', url_fuente: '', fecha_consulta: '' })),
    'Ministerio de Economía y Finanzas. (s. f.). Portal de transparencia.')
  assert.equal(referenciaFuente({ ...MEF, fuente: '', url_fuente: '' }), '')
})

test('la procedencia de un dato lleva su URL entera y el día de la consulta', () => {
  const url = 'https://www.gob.pe/institucion/mef/informes-publicaciones/123456-directorio-de-funcionarios-y-servidores'
  assert.equal(referenciaDato(MEF, url, '2026-10-28'), `Ministerio de Economía y Finanzas. (s. f.). [Página web]. Recuperado el 28 de octubre de 2026, de ${url}`)
  assert.equal(referenciaDato(MEF, '', '2026-10-28'), '')
})

test('la norma escrita a mano sale como norma peruana', () => {
  assert.equal(llano(referenciaNormaTexto('D.S. N.° 043-2001-PCM (21/04/2001), modificado por D.S. N.° 066-2003-PCM')),
    'Decreto Supremo N.° 043-2001-PCM, modificado por D.S. N.° 066-2003-PCM. (2001). Diario Oficial El Peruano, 21 de abril de 2001.')
  assert.equal(llano(referenciaNormaTexto('Acuerdo de Mesa N.° 059-2023-2024/MESA-CR (17 de noviembre de 2023)')),
    'Acuerdo de Mesa N.° 059-2023-2024/MESA-CR. (2023). Diario Oficial El Peruano, 17 de noviembre de 2023.')
  assert.equal(llano(referenciaNormaTexto('D.S. N.° 001-2015-MINEDU (Reglamento de Organización y Funciones del MINEDU)')),
    'Decreto Supremo N.° 001-2015-MINEDU, Reglamento de Organización y Funciones del MINEDU. (2015). Diario Oficial El Peruano.')
  assert.equal(llano(referenciaNormaTexto('RM 1050-2019-IN (Sección Segunda del ROF), modif. RM 0429-2026-IN')),
    'Resolución Ministerial N.° 1050-2019-IN, Sección Segunda del ROF, modif. RM 0429-2026-IN. (2019). Diario Oficial El Peruano.')
  assert.equal(llano(referenciaNormaTexto('Reglamento de Organización y Funciones del MEF')),
    'Reglamento de Organización y Funciones del MEF. (s. f.). Diario Oficial El Peruano.')
  const apa = 'Ley N.° 27506, Ley de Canon. (2001). Diario Oficial El Peruano, 10 de julio de 2001.'
  assert.equal(referenciaNormaTexto(apa), apa)   // ya en APA: tal cual
})

test('la cita de una nota de sustento lleva su lugar exacto', () => {
  assert.equal(citaConLocalizador('Congreso de la República, 2026',
    'Reglamento de la Cámara de Diputados (edición oficial 2026), artículo 159, literal e), segundo párrafo',
    'Reglamento de la Cámara de Diputados (edición oficial 2026)'), '(Congreso de la República, 2026, art. 159, lit. e, párr. 2)')
})
