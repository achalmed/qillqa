// Pruebas de la lista de contactos del directorio (2026-10-13). Correr desde frontend/:
//   node --test pruebas/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TRATAMIENTOS } from '../src/directorio.ts'
import {
  agrupar, celularPeruano, colorDe, COLORES_AVATAR, enlaceLlamada, enlaceWhatsapp, etiquetasEnUso, filtrar, inicial, letraDe,
  lineaSecundaria, numeroDeLista, claveCierre, cerradosDeFabrica, UMBRAL_ABIERTO, lugaresEnUso, mesDe, organizacionesEnUso, problemaTelefono, recortar, telefonoLegible, enUso, siglasDeOrganizacion, organizacionPorSiglas, separarTratamiento, esEtiquetaDeLugar, colorEtiqueta, ETIQUETAS_PROPUESTAS, partirNombre, nivelesSinLugar, type ContactoLista,
} from '../src/componentes/directorio/contactos.ts'

const c = (id: number, nombre: string, extra: Partial<ContactoLista> = {}): ContactoLista => ({
  id, nombre, cargo: '', institucion_id: null, celular: '', telefono: '', email: '', email_alterno: '', activo: true, ...extra,
})

test('letras y orden del español: Á con la A, Ñ aparte, # al final', () => {
  assert.equal(letraDe('Álvaro Ruiz'), 'A')
  assert.equal(letraDe('Ñahui Quispe'), 'Ñ')
  assert.equal(letraDe('3er piso'), '#')
  assert.equal(inicial('ángel'), 'Á')
  const grupos = agrupar([c(1, 'Ñahui'), c(2, 'Nora'), c(3, 'Álvaro'), c(4, '#ayuda'), c(5, 'Oscar'), c(6, 'Beto', { favorito: true })])
  assert.deepEqual(grupos.map((g) => g.titulo), ['Favoritos', 'A', 'B', 'N', 'Ñ', 'O', '#'])
  assert.deepEqual(grupos[0].contactos.map((x) => x.id), [6])
  // El favorito también sale en su letra.
  assert.deepEqual(grupos[2].contactos.map((x) => x.id), [6])
  assert.deepEqual(agrupar([c(1, 'Beto', { favorito: true })], false).map((g) => g.titulo), ['B'])
})

test('búsqueda sin tildes, por palabras, por institución, por número y por etiqueta', () => {
  const lista = [
    c(1, 'José Pérez', { cargo: 'Gerente', institucion_id: 10, celular: '987654321', etiquetas: ['Prensa'] }),
    c(2, 'Ana Torres', { email: 'ana@correo.test', favorito: true }),
  ]
  const inst = (id: number | null) => (id === 10 ? 'Gobierno Regional de Prueba GRP' : '')
  assert.deepEqual(filtrar(lista, { q: 'jose gerente' }, inst).map((x) => x.id), [1])
  assert.deepEqual(filtrar(lista, { q: 'grp' }, inst).map((x) => x.id), [1])
  assert.deepEqual(filtrar(lista, { q: '654' }, inst).map((x) => x.id), [1])
  assert.deepEqual(filtrar(lista, { etiqueta: 'prensa' }).map((x) => x.id), [1])
  assert.deepEqual(filtrar(lista, { soloFavoritos: true }).map((x) => x.id), [2])
  assert.deepEqual(filtrar(lista, { q: 'nadie' }).map((x) => x.id), [])
})

test('la búsqueda no halla una palabra dentro de otra (2026-12-09)', () => {
  const lista = [
    c(1, 'Ana Torres', { cargo: 'Secretaria' }),
    c(2, 'Juana Mariana Santana', { cargo: 'Determinación de predios' }),
    c(3, 'Rosa Manrique Paz', { institucion_id: 10, celular: '987111222' }),
  ]
  const inst = (id: number | null) => (id === 10 ? 'Gobierno Regional de Ayacucho' : '')
  // «ana» es Ana, no Juana ni Mariana ni Santana: con 1012 contactos, lo contrario es una lista inservible.
  assert.deepEqual(filtrar(lista, { q: 'ana' }, inst).map((x) => x.id), [1])
  assert.deepEqual(filtrar(lista, { q: 'mina' }, inst).map((x) => x.id), [], 'tampoco dentro de «determinación»')
  // Pero sigue siendo PREFIJO: un nombre o una institución a medias encuentran.
  assert.deepEqual(filtrar(lista, { q: 'manri' }, inst).map((x) => x.id), [3])
  assert.deepEqual(filtrar(lista, { q: 'gob reg aya' }, inst).map((x) => x.id), [3])
  assert.deepEqual(filtrar(lista, { q: 'determinacion' }, inst).map((x) => x.id), [2])
  // Y un número de tres cifras o más se sigue buscando dentro del teléfono pegado.
  assert.deepEqual(filtrar(lista, { q: '711' }, inst).map((x) => x.id), [3])
})

test('enlaces de llamar y WhatsApp', () => {
  assert.equal(celularPeruano('+51 987 654 321'), '987654321')
  assert.equal(celularPeruano('066 312233'), '')
  assert.equal(telefonoLegible('987654321'), '987 654 321')
  assert.equal(enlaceLlamada('987654321'), 'tel:+51987654321')
  assert.equal(enlaceLlamada('(066) 31-2233'), 'tel:066312233')
  assert.equal(enlaceWhatsapp('987 654 321'), 'https://wa.me/51987654321')
  assert.equal(enlaceWhatsapp('+1 555 123 4567'), 'https://wa.me/15551234567')
  assert.equal(enlaceWhatsapp('066 312233'), '')
})

test('etiquetas en uso, color estable y línea secundaria', () => {
  const lista = [c(1, 'A', { etiquetas: ['Prensa', 'GORE'] }), c(2, 'B', { etiquetas: ['prensa'] }), c(3, 'C', { etiquetas: ['Prensa'], activo: false })]
  assert.deepEqual(etiquetasEnUso(lista), [{ nombre: 'GORE', n: 1 }, { nombre: 'Prensa', n: 2 }])
  assert.equal(colorDe(3), colorDe(3 + COLORES_AVATAR.length))
  assert.ok(!COLORES_AVATAR.some((x) => /^#(F|E)[0-9A-F]/i.test(x)), 'sin colores claros ni naranjas')
  assert.equal(lineaSecundaria(c(1, 'X', { cargo: 'Director' }), { nombre: 'Ministerio', siglas: 'MIN' }), 'Director · MIN')
  assert.equal(lineaSecundaria(c(1, 'X'), null), '')
})


test('registro de visitas y gremios (2026-10-22): agrupar por lugar, organización y visita', () => {
  const lista = [
    c(1, 'Ana Quispe', { lugar: 'Puquio', organizacion: 'Consejo de estudiantes', visitas: 2, ultima_visita: '2026-10-16' }),
    c(2, 'Beto Ramos', { lugar: 'Coracora', visitas: 1, ultima_visita: '2026-09-30' }),
    c(3, 'Carla Soto', { lugar: 'puquio', organizacion: 'Sindicato de docentes' }),
    c(4, 'Dante Vera', { institucion_id: 9 }),
  ]
  assert.deepEqual(agrupar(lista, false, 'lugar').map((g) => [g.titulo, g.contactos.length]), [['Coracora', 1], ['Puquio', 2], ['Sin lugar', 1]])
  const porOrg = agrupar(lista, false, 'organizacion')
  assert.deepEqual(porOrg.map((g) => g.titulo), ['Consejo de estudiantes', 'Sindicato de docentes', 'Sin organización'])
  const porInst = agrupar(lista, false, 'institucion', (id) => (id === 9 ? 'UGEL Lucanas' : ''))
  assert.deepEqual(porInst.map((g) => [g.titulo, g.contactos.length]), [['UGEL Lucanas', 1], ['Sin institución', 3]])
  const porEtiqueta = agrupar([c(1, 'Ana', { etiquetas: ['Prensa', 'Salud'] }), c(2, 'Beto', { etiquetas: ['Salud'] }), c(3, 'Ciro')], false, 'etiqueta')
  assert.deepEqual(porEtiqueta.map((g) => [g.titulo, g.contactos.map((x) => x.id)]), [['Prensa', [1]], ['Salud', [1, 2]], ['Sin etiqueta', [3]]])
  assert.deepEqual(agrupar([c(1, 'Ana', { formacion: 'Economía' })], false, 'formacion').map((g) => g.titulo), ['Economía'])
  assert.deepEqual(agrupar(lista, false, 'visita').map((g) => g.titulo), ['Octubre de 2026', 'Septiembre de 2026', 'Sin visitas registradas'])
  assert.equal(mesDe('2026-01-05'), 'Enero de 2026')
  assert.deepEqual(filtrar(lista, { soloVisitas: true }).map((x) => x.id), [1, 2])
  assert.deepEqual(filtrar(lista, { lugar: 'Púquio' }).map((x) => x.id), [1, 3])
  assert.deepEqual(filtrar(lista, { q: 'sindicato' }).map((x) => x.id), [3])
  assert.deepEqual(lugaresEnUso(lista), [{ clave: 'coracora', nombre: 'Coracora', titulo: 'Coracora', nivel: 0, n: 1 }, { clave: 'puquio', nombre: 'Puquio', titulo: 'Puquio', nivel: 0, n: 2 }])
  assert.deepEqual(organizacionesEnUso(lista), ['Consejo de estudiantes', 'Sindicato de docentes'])
  assert.equal(lineaSecundaria(lista[0]), 'Consejo de estudiantes · Puquio')
  assert.equal(colorEtiqueta('visita al despacho'), ETIQUETAS_PROPUESTAS[0].color)
  assert.equal(colorEtiqueta('Otra'), '#8A8A8E')
})


test('nombres y apellidos desde el nombre de siempre (2026-10-23)', () => {
  assert.deepEqual(partirNombre('Lourdes del Carmen Vigil Mamani'), { nombres: 'Lourdes del Carmen', apellidos: 'Vigil Mamani' })
  assert.deepEqual(partirNombre('Edwin Castro'), { nombres: 'Edwin', apellidos: 'Castro' })
  assert.deepEqual(partirNombre('Dr. Emilio Ramírez Roca'), { nombres: 'Dr. Emilio', apellidos: 'Ramírez Roca' })
  assert.deepEqual(partirNombre('Dr. Tulio Soto'), { nombres: 'Dr. Tulio', apellidos: 'Soto' })
  assert.deepEqual(partirNombre('Pérez Quispe, Juan'), { nombres: 'Juan', apellidos: 'Pérez Quispe' })
  assert.deepEqual(partirNombre('Hugo'), { nombres: 'Hugo', apellidos: '' })
  assert.deepEqual(partirNombre('Centro de Estudiantes de Derecho'), { nombres: 'Centro de Estudiantes de Derecho', apellidos: '' })
  assert.deepEqual(partirNombre('966 555 444'), { nombres: '966 555 444', apellidos: '' })
})

test('dos niveles (2026-10-27): lugares por organización y viceversa; «Sin …» al final de cada nivel', () => {
  const ayna = { departamento: 'Ayacucho', provincia: 'La Mar', distrito: 'Ayna' }
  const quinua = { departamento: 'Ayacucho', provincia: 'Huamanga', distrito: 'Quinua' }
  const lista = [
    c(1, 'Ana', { ...ayna, organizacion: 'Sindicato' }), c(2, 'Beto', { ...ayna, organizacion: 'Junta vecinal' }),
    c(3, 'Carla', { ...ayna, organizacion: 'Sindicato' }), c(4, 'Dante', { ...quinua }), c(5, 'Eva', { organizacion: 'Sindicato' }),
  ]
  const porLugar = agrupar(lista, false, 'lugar', () => '', 'organizacion')
  assert.deepEqual(porLugar.map((g) => [g.titulo, g.contactos.length, g.subgrupos!.map((s) => [s.titulo, s.contactos.map((x) => x.nombre)])]), [
    ['Ayacucho, Huamanga, Quinua', 1, [['Sin organización', ['Dante']]]],
    ['Ayacucho, La Mar, Ayna', 3, [['Junta vecinal', ['Beto']], ['Sindicato', ['Ana', 'Carla']]]],
    ['Sin lugar', 1, [['Sindicato', ['Eva']]]],
  ])
  assert.equal(porLugar[1].subgrupos![1].clave, 'lugar-ayacucho, la mar, ayna/organizacion-sindicato')
  const porOrg = agrupar(lista, false, 'organizacion', () => '', 'distrito')
  assert.deepEqual(porOrg.map((g) => [g.titulo, g.subgrupos!.map((s) => s.titulo)]), [
    ['Junta vecinal', ['Ayna, La Mar']], ['Sindicato', ['Ayna, La Mar', 'Sin distrito']], ['Sin organización', ['Quinua, Huamanga']],
  ])
  // El mismo modo o A–Z como segundo nivel no subagrupan; por etiqueta, un contacto sale en cada subgrupo.
  assert.equal(agrupar(lista, false, 'lugar', () => '', 'lugar')[0].subgrupos, undefined)
  assert.equal(agrupar(lista, false, 'lugar', () => '', 'letra')[0].subgrupos, undefined)
  const porEtiqueta = agrupar([c(1, 'Ana', { ...ayna, etiquetas: ['Prensa', 'Salud'] })], false, 'distrito', () => '', 'etiqueta')
  assert.deepEqual(porEtiqueta[0].subgrupos!.map((s) => s.titulo), ['Prensa', 'Salud'])
})

test('por departamento, provincia, distrito, sector y tipo de institución (de la institución, por su id)', () => {
  const inst = (id: number | null) => (id === 9 ? { nombre: 'UGEL Huamanga', siglas: 'UGEL-H', sector: 'Educación', tipo: 'direccion' } : id === 8 ? 'Radio' : null)
  const lista = [
    c(1, 'Ana', { departamento: 'Ayacucho', provincia: 'Huamanga', distrito: 'Quinua', institucion_id: 9 }),
    c(2, 'Beto', { departamento: 'Lima', provincia: 'Lima', distrito: 'Lima', institucion_id: 8 }),
    c(3, 'Ciro', { lugar: 'Comunidad de Occollo' }),
  ]
  assert.deepEqual(agrupar(lista, false, 'departamento', inst).map((g) => g.titulo), ['Ayacucho', 'Lima', 'Sin departamento'])
  assert.deepEqual(agrupar(lista, false, 'provincia', inst).map((g) => g.titulo), ['Huamanga, Ayacucho', 'Lima, Lima', 'Sin provincia'])
  assert.deepEqual(agrupar(lista, false, 'distrito', inst).map((g) => g.titulo), ['Lima, Lima', 'Quinua, Huamanga', 'Sin distrito'])
  assert.deepEqual(agrupar(lista, false, 'sector', inst).map((g) => [g.titulo, g.contactos.length]), [['Educación', 1], ['Sin sector', 2]])
  assert.deepEqual(agrupar(lista, false, 'tipo', inst).map((g) => g.titulo), ['Dirección', 'Sin tipo de institución'])
  assert.deepEqual(agrupar(lista, false, 'institucion', inst).map((g) => g.titulo), ['Radio', 'UGEL-H', 'Sin institución'])
})

test('la página cuenta filas de contactos, no encabezados; un grupo sin filas no sale', () => {
  const lista = [c(1, 'Ana', { organizacion: 'A' }), c(2, 'Beto', { organizacion: 'A' }), c(3, 'Ciro', { organizacion: 'B' })]
  const grupos = agrupar(lista, false, 'organizacion', () => '', 'formacion')
  const r = recortar(grupos, 2)
  assert.deepEqual([r.pintadas, r.total], [2, 3])
  assert.deepEqual(r.visibles.map((g) => [g.titulo, g.subgrupos!.map((s) => s.contactos.map((x) => x.nombre))]), [['A', [['Ana', 'Beto']]]])
  const sin = recortar(agrupar(lista, false, 'organizacion'), 2)
  assert.deepEqual(sin.visibles.map((g) => g.contactos.map((x) => x.nombre)), [['Ana', 'Beto']])
  assert.deepEqual([sin.pintadas, sin.total, recortar(grupos, 50).pintadas], [2, 3, 3])
})

test('un teléfono pegado o truncado no se guarda (2026-10-27)', () => {
  assert.match(problemaTelefono('987111222955444333'), /varios números pegados/)
  assert.match(problemaTelefono('12345'), /al menos 6/)
  assert.equal(problemaTelefono('+51 987 654 321'), '')
  assert.equal(problemaTelefono(''), '')
})

test('sugerencias (2026-10-27): valores en uso y la organización con sus siglas', () => {
  const lista = [
    c(1, 'Ana', { cargo: 'Presidenta', organizacion: 'Sindicato de docentes', organizacion_siglas: 'SUTEP', centro_poblado: 'Paccha' }),
    c(2, 'Beto', { cargo: 'presidenta', organizacion: 'Junta vecinal' }), c(3, 'Ciro', { cargo: 'Secretario' }),
  ]
  assert.deepEqual(enUso(lista, (x) => x.cargo), ['Presidenta', 'Secretario'])
  assert.deepEqual(enUso(lista, (x) => x.centro_poblado), ['Paccha'])
  assert.equal(siglasDeOrganizacion(lista, 'sindicato de docentes'), 'SUTEP')
  assert.equal(siglasDeOrganizacion(lista, 'Junta vecinal'), '')
  assert.equal(organizacionPorSiglas(lista, 'sutep'), 'Sindicato de docentes')
})

test('el tratamiento escrito delante del nombre pasa a su campo (2026-10-27)', () => {
  assert.deepEqual(separarTratamiento('Señora Ana Quispe'), { tratamiento: 'Señora:', nombre: 'Ana Quispe' })
  assert.deepEqual(separarTratamiento('Sr. Beto'), { tratamiento: 'Señor:', nombre: 'Beto' })
  assert.deepEqual(separarTratamiento('Srta Carla'), { tratamiento: 'Señorita:', nombre: 'Carla' })
  assert.deepEqual(separarTratamiento('Señores Sindicato'), { tratamiento: 'Señores:', nombre: 'Sindicato' })
  assert.deepEqual(separarTratamiento('Daniel'), { tratamiento: '', nombre: 'Daniel' })
  assert.deepEqual(separarTratamiento('Señor'), { tratamiento: '', nombre: 'Señor' })
})

test('favoritos siempre arriba, en cualquier modo, y sin subagrupar (2026-10-27)', () => {
  const lista = [c(1, 'Ana', { organizacion: 'A', favorito: true }), c(2, 'Beto', { organizacion: 'B' })]
  const porOrg = agrupar(lista, true, 'organizacion', () => '', 'lugar')
  assert.deepEqual(porOrg.map((g) => [g.titulo, g.contactos.map((x) => x.nombre), Boolean(g.subgrupos)]), [
    ['Favoritos', ['Ana'], false], ['A', ['Ana'], true], ['B', ['Beto'], true],
  ])
  assert.equal(agrupar(lista, true, 'visita')[0].titulo, 'Favoritos')
  assert.equal(agrupar(lista, false, 'organizacion')[0].titulo, 'A')
  assert.ok(esEtiquetaDeLugar('Distrito Carmen Alto') && esEtiquetaDeLugar('Provincia Huamanga') && esEtiquetaDeLugar('Región Ayacucho'))
  assert.ok(!esEtiquetaDeLugar('Prensa'))
  assert.equal(ETIQUETAS_PROPUESTAS.length, 10)
})

test('los títulos delante del nombre pasan al tratamiento (2026-10-27)', () => {
  assert.deepEqual(separarTratamiento('Mg. Emiliana Meza'), { tratamiento: 'Magíster:', nombre: 'Emiliana Meza' })
  assert.deepEqual(separarTratamiento('Dra. Lourdes Vigil'), { tratamiento: 'Doctora:', nombre: 'Lourdes Vigil' })
  assert.deepEqual(separarTratamiento('Ing. Esaú Villantoy'), { tratamiento: 'Ingeniero:', nombre: 'Esaú Villantoy' })
  assert.equal(TRATAMIENTOS.length, 25)
})

test('el destacado solo filtra; no sube a Favoritos ni cambia el orden A–Z', () => {
  const lista = [c(1, 'Zoila', { destacado: true }), c(2, 'Ana'), c(3, 'Beto', { favorito: true })]
  assert.deepEqual(filtrar(lista, { soloDestacados: true }).map((x) => x.id), [1])
  const grupos = agrupar(lista, true, 'letra')
  assert.deepEqual(grupos.map((g) => g.titulo), ['Favoritos', 'A', 'B', 'Z'])
  assert.deepEqual(grupos[0].contactos.map((x) => x.id), [3])
})

test('la fila no repite lo que dicen los encabezados y muestra el número aparte', () => {
  const muni = { nombre: 'Municipalidad Distrital de Andrés Avelino Cáceres Dorregaray', siglas: '' }
  const alberto = c(1, 'Alberto', {
    organizacion_cargo: 'Secretario general', organizacion: 'Sindicato de Obreros de la Municipalidad Distrital de Andrés Avelino Cáceres Dorregaray',
    organizacion_siglas: 'SOMUN-AACD', departamento: 'Ayacucho', provincia: 'Huamanga', distrito: 'Andrés Avelino Cáceres Dorregaray', celular: '987654321',
  })
  // Sin agrupar: todo.
  assert.equal(lineaSecundaria(alberto, muni), 'Secretario general · Sindicato de Obreros de la Municipalidad Distrital de Andrés Avelino Cáceres Dorregaray · Municipalidad Distrital de Andrés Avelino Cáceres Dorregaray · Andrés Avelino Cáceres Dorregaray')
  // Por lugar y luego por organización (lo de fábrica): solo el cargo; la municipalidad ya está en el nombre del sindicato.
  assert.equal(lineaSecundaria(alberto, muni, ['lugar', 'organizacion']), 'Secretario general')
  // Por organización, una institución distinta sí se dice (en siglas si las tiene).
  assert.equal(lineaSecundaria(c(2, 'Ana', { cargo: 'Presidenta', organizacion: 'SUTEP Huamanga' }), { nombre: 'UGEL Huamanga', siglas: 'UGEL-H' }, ['organizacion']), 'Presidenta · UGEL-H')
  // Por institución, la institución sale; la organización se queda.
  assert.equal(lineaSecundaria(c(3, 'Eva', { cargo: 'Delegada', organizacion: 'SUTEP Huamanga' }), { nombre: 'UGEL Huamanga', siglas: 'UGEL-H' }, ['institucion']), 'Delegada · SUTEP Huamanga')
  // La institución que es la misma organización no se repite nunca.
  assert.equal(lineaSecundaria(c(4, 'Leo', { cargo: 'Secretario', organizacion: 'FREDEPA', organizacion_siglas: '' }), { nombre: 'FREDEPA', siglas: '' }), 'Secretario · FREDEPA')
  // Por distrito queda el centro poblado.
  assert.equal(lineaSecundaria(c(5, 'Rosa', { cargo: 'Teniente gobernadora', departamento: 'Ayacucho', provincia: 'La Mar', distrito: 'Ayna', centro_poblado: 'San Francisco' }), null, ['distrito']), 'Teniente gobernadora · San Francisco')
  // Dos cargos (2026-10-27): cada uno junto a su entidad, el de la organización primero.
  const ana = c(8, 'Ana', { cargo: 'Docente', organizacion_cargo: 'Delegada', organizacion: 'SUTEP Huamanga' })
  assert.equal(lineaSecundaria(ana, { nombre: 'UGEL Huamanga', siglas: 'UGEL-H' }), 'Delegada · SUTEP Huamanga · Docente · UGEL-H')
  assert.equal(lineaSecundaria(ana, { nombre: 'UGEL Huamanga', siglas: 'UGEL-H' }, ['organizacion']), 'Delegada · Docente · UGEL-H')
  // Solo el de la institución: va con su institución, y la organización detrás.
  assert.equal(lineaSecundaria(c(9, 'Leo', { cargo: 'Director', organizacion: 'Club de Leones' }), { nombre: 'UGEL Huamanga', siglas: 'UGEL-H' }), 'Director · UGEL-H · Club de Leones')
  assert.equal(numeroDeLista(alberto), '987 654 321')
  assert.equal(numeroDeLista(c(6, 'Sin', { celular: '', celular2: '', telefono: '066 312345' })), '066 312345')
  assert.equal(numeroDeLista(c(7, 'Nada')), '')
})

test('un grupo o subgrupo cerrado sale solo con su encabezado y su cuenta, y no gasta filas', () => {
  const lista = [
    c(1, 'Ana', { organizacion: 'SUTEP' }), c(2, 'Beto', { organizacion: 'SUTEP' }), c(3, 'Ciro', { organizacion: 'FREDEPA' }),
    c(4, 'Dina', { organizacion: 'FREDEPA' }), c(5, 'Eva'),
  ]
  const grupos = agrupar(lista, false, 'organizacion')
  const claves = grupos.map((g) => g.clave)
  const fredepa = grupos.find((g) => g.titulo === 'FREDEPA')!
  const r = recortar(grupos, 2, (k) => k === claveCierre(fredepa.clave))
  // FREDEPA cerrado: su encabezado y su cuenta, sin filas; las dos filas de la página van al resto.
  const f = r.visibles.find((g) => g.titulo === 'FREDEPA')!
  assert.equal(f.cerrado, true)
  assert.equal(f.n, 2)
  assert.equal(r.total, 3)
  assert.equal(r.pintadas, 2)
  assert.ok(claves.length === 3)
  // Con subgrupos: el subgrupo cerrado no gasta filas y el grupo cuenta a todos.
  const dos = agrupar(lista, false, 'organizacion', () => ({ nombre: '' }), 'letra')
  const sutep = agrupar([c(1, 'Ana', { organizacion: 'SUTEP', etiquetas: ['Prensa'] }), c(2, 'Beto', { organizacion: 'SUTEP' })], false, 'organizacion', () => ({ nombre: '' }), 'etiqueta')
  const g0 = sutep[0]
  const sub = g0.subgrupos![0]
  const r2 = recortar(sutep, 10, (k) => k === claveCierre(g0.clave, sub.clave))
  assert.equal(r2.visibles[0].n, 2)
  assert.equal(r2.visibles[0].subgrupos![0].cerrado, true)
  assert.equal(r2.pintadas, 1)
  assert.ok(dos.length > 0)
  // Un encabezado cerrado sale aunque ya no queden filas.
  const r3 = recortar(grupos, 1, (k) => k === claveCierre(fredepa.clave))
  assert.ok(r3.visibles.some((g) => g.titulo === 'FREDEPA' && g.cerrado))
})

test('sin organización, el grupo es su institución; «Sin organización» solo para quien no tiene ninguna', () => {
  const insts: Record<number, { nombre: string; siglas?: string }> = { 1: { nombre: 'Gobierno Regional de Amazonas', siglas: 'GRA' }, 2: { nombre: 'FREDEPA' } }
  const info = (id: number | null) => (id ? insts[id] ?? null : null)
  const lista = [c(1, 'Gilmer', { institucion_id: 1, cargo: 'Gobernador regional' }), c(2, 'Ana', { organizacion: 'FREDEPA', institucion_id: 2 }),
    c(3, 'Beto', { institucion_id: 2 }), c(4, 'Ciro')]
  const grupos = agrupar(lista, false, 'organizacion', info)
  assert.deepEqual(grupos.map((g) => [g.titulo, g.contactos.map((x) => x.id)]), [
    ['FREDEPA', [2, 3]], ['Gobierno Regional de Amazonas', [1]], ['Sin organización', [4]],
  ])
  // La fila no repite la institución que ya es el título.
  assert.equal(lineaSecundaria(lista[0], insts[1], ['lugar', 'organizacion']), 'Gobernador regional')
})

test('de fábrica: abiertos si son pocos, cerrados si son muchos; Favoritos siempre abierto', () => {
  const muchos = Array.from({ length: UMBRAL_ABIERTO + 1 }, (_, i) => c(i + 1, `P${i}`, { organizacion: i % 2 ? 'SUTEP' : 'FREDEPA', favorito: i === 0 }))
  const g = agrupar(muchos, true, 'organizacion')
  const f = cerradosDeFabrica(g)
  assert.ok(!f.has('favoritos'))
  assert.ok(g.filter((x) => x.clave !== 'favoritos').every((x) => f.has(claveCierre(x.clave))))
  // Pocos: todo abierto.
  assert.equal(cerradosDeFabrica(agrupar(muchos.slice(0, 10), true, 'organizacion')).size, 0)
  // Un solo grupo (un lugar elegido) no se cierra; sus subgrupos sí, si el grupo pasa del umbral y tiene varios.
  const uno = agrupar(muchos.map((x) => ({ ...x, departamento: 'Ayacucho', provincia: 'Huamanga', distrito: 'Ayacucho' })), false, 'lugar', () => null, 'organizacion')
  const f2 = cerradosDeFabrica(uno)
  assert.ok(!f2.has(claveCierre(uno[0].clave)))
  assert.equal(f2.size, uno[0].subgrupos!.length)
})

// «Lugar y grupos» con cuatro niveles (2026-11-14, Edison: «al elegir Ayacucho deja Luego por: Departamento»).
import { corregirNiveles, modoPermitido, nivelDeLugar } from '../src/componentes/directorio/contactos.ts'

test('un tercer nivel («Y por») subdivide cada subgrupo y se recorta y cierra como los demás', () => {
  const lista = [
    c(1, 'Ana', { departamento: 'Ayacucho', provincia: 'Huamanga', distrito: 'Ayacucho', organizacion: 'SUTEP' }),
    c(2, 'Beto', { departamento: 'Ayacucho', provincia: 'Huamanga', distrito: 'Ayacucho', organizacion: 'FADA' }),
    c(3, 'Ciro', { departamento: 'Ayacucho', provincia: 'Huanta', distrito: 'Huanta', organizacion: 'SUTEP', institucion_id: 9 }),
  ]
  const inst = (id: number | null) => (id === 9 ? 'UGEL Huanta' : '')
  const g = agrupar(lista, false, 'provincia', inst, 'institucion', 'organizacion')
  assert.deepEqual(g.map((x) => x.titulo), ['Huamanga, Ayacucho', 'Huanta, Ayacucho'])
  assert.deepEqual(g[0].subgrupos!.map((x) => x.titulo), ['Sin institución'])
  assert.deepEqual(g[0].subgrupos![0].subgrupos!.map((x) => [x.titulo, x.contactos.length]), [['FADA', 1], ['SUTEP', 1]])
  // Un nivel que repite otro no se aplica.
  assert.equal(agrupar(lista, false, 'provincia', inst, 'organizacion', 'organizacion')[0].subgrupos![0].subgrupos, undefined)
  // Cerrar un subgrupo de tercer nivel esconde sus filas, no las de al lado.
  const k = claveCierre(g[0].clave, g[0].subgrupos![0].clave, g[0].subgrupos![0].subgrupos![0].clave)
  const r = recortar(g, 200, (x) => x === k)
  assert.equal(r.total, 2)
  assert.equal(r.visibles[0].subgrupos![0].subgrupos![0].cerrado, true)
  // El límite de filas corta en el tercer nivel.
  assert.equal(recortar(g, 1).pintadas, 1)
})

test('con un lugar elegido no se ofrece su nivel ni uno más grueso, y los niveles se corrigen sin repetirse', () => {
  const lugares = lugaresEnUso([c(1, 'Ana', { departamento: 'Ayacucho', provincia: 'Huamanga', distrito: 'Ayacucho' })])
  assert.equal(nivelDeLugar('', lugares), -1)
  assert.equal(nivelDeLugar('ayacucho', lugares), 0)
  assert.equal(nivelDeLugar('ayacucho, huamanga', lugares), 1)
  assert.equal(nivelDeLugar('ayacucho, huamanga, ayacucho', lugares), 2)
  assert.equal(modoPermitido('departamento', 0), false)
  assert.equal(modoPermitido('provincia', 0), true)
  assert.equal(modoPermitido('provincia', 1), false)
  assert.equal(modoPermitido('lugar', 1), true)
  assert.equal(modoPermitido('lugar', 2), false)
  assert.equal(modoPermitido('organizacion', 2), true)
  // Lo de fábrica no cambia dentro de un departamento.
  assert.deepEqual(corregirNiveles(['provincia', 'institucion', 'organizacion'], 0), ['provincia', 'institucion', 'organizacion'])
  // Dentro de Ayacucho, «Luego por: Departamento» pasa a lo siguiente más fino que no esté ya.
  assert.deepEqual(corregirNiveles(['provincia', 'departamento', 'organizacion'], 0), ['provincia', 'organizacion', ''])
  assert.deepEqual(corregirNiveles(['departamento', 'organizacion', ''], 0), ['provincia', 'organizacion', ''])
  // Dentro de un distrito ya no hay lugar que agrupar: suben los demás; sin nada, A–Z.
  assert.deepEqual(corregirNiveles(['provincia', 'distrito', 'organizacion'], 2), ['organizacion', '', ''])
  assert.deepEqual(corregirNiveles(['distrito', '', ''], 2), ['letra', '', ''])
  // Ningún nivel repite otro, y A–Z solo vale arriba.
  assert.deepEqual(corregirNiveles(['institucion', 'institucion', 'organizacion'], -1), ['institucion', 'organizacion', ''])
  assert.deepEqual(corregirNiveles(['institucion', 'letra', 'organizacion'], -1), ['institucion', 'organizacion', ''])
  assert.deepEqual(corregirNiveles(['departamento', 'provincia', ''], -1), ['departamento', 'provincia', ''])
})

test('en los cargos vale el otro género; en los nombres, no (2026-12-22)', () => {
  const lista = [
    c(1, 'Mario Prueba', { cargo: 'Coordinador Parlamentario', institucion_id: 10 }),
    c(2, 'Elena Prueba', { cargo: 'Coordinador(a) parlamentario(a)', institucion_id: 10 }),
    c(3, 'Mariano Coordino', { cargo: 'Ministro de Prueba' }),
    c(4, 'Rosa Prueba', { cargo: 'Coordinadora', institucion_id: 11 }),
  ]
  const inst = (id: number | null) => (id === 10 ? 'Ministerio de Economía y Finanzas MEF' : id === 11 ? 'Otra' : '')
  assert.deepEqual(filtrar(lista, { q: 'coordinadora mef' }, inst).map((x) => x.id), [1, 2])
  assert.deepEqual(filtrar(lista, { q: 'coordinadora' }, inst).map((x) => x.id), [1, 2, 4])
  assert.deepEqual(filtrar(lista, { q: 'ministra' }, inst).map((x) => x.id), [3])
  assert.deepEqual(filtrar(lista, { q: 'mariana' }, inst).map((x) => x.id), [])
  assert.deepEqual(nivelesSinLugar(['provincia', 'institucion', 'organizacion']), ['institucion', '', ''])
  assert.deepEqual(nivelesSinLugar(['organizacion', 'provincia', '']), ['organizacion', '', ''])
  assert.deepEqual(nivelesSinLugar(['distrito', '', '']), ['institucion', '', ''])
})
