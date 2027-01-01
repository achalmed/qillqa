/**
 * ANFITRIÓN WEB — Qillqa atiende los marcadores de Tiqsi web (fase 10.2b de docs/plataforma/propuesta-repositorios.md,
 * 2026-10-20). Los módulos aislados (la Mediateca) importan `api`, `Marco`, `PALETA`, `confirmar`… de
 * `@qillqa/tiqsi`, no de Qillqa; aquí se conectan con lo de Qillqa: su petición con sesión y caché, sus subidas y
 * descargas (a la carpeta recordada), su marco con el menú, su barra de módulo, su ayuda, su visor de PDF, sus
 * diálogos, su paleta (clara u oscura) y su almacén; y lo que solo Qillqa tiene: el mapa de relaciones, elegir cómo
 * llenar con la IA (el prompt de cada formato) y sus servicios por nombre (buscar personas y referencias, los
 * distritos, la ficha de un recibido, el pegado, la cola sin conexión, el aviso breve, si un módulo está encendido;
 * para el chat, los archivos sin red, la actividad, el aviso push, la ficha de una persona y las referencias) y sus
 * piezas por nombre (el avatar con foto, la invitación a los avisos push, los diálogos de Tareas y Agenda; para la Mesa
 * de Partes, la tabla del pegado, las actuaciones del seguimiento y el autocompletado del directorio; para Gestión documental,
 * los accesos al directorio del destinatario; para todos, «Raphi ▸»).
 * Se activa antes de pintar (main.tsx).
 */
import { createElement, lazy, type ComponentType } from 'react'
import { activarAnfitrionWeb, type AnfitrionWeb } from '@qillqa/tiqsi'
import { publicarCuenta, registrarApertura } from './actividad'
import { EVENTO_CACHE, api, apiPdf, cerrarSesion, descargarArchivo, descargarBlob, lecturasEnVivo, leyendoDeCache, subirArchivo, traerArchivo } from './api'
import { cerrarAvisosDe, pushActivoAqui, resincronizarAvisos } from './avisosPush'
import { avisoBreve } from './avisoBreve'
import { normalizarCuenta, olvidarArchivos } from './cachelecturas'
import { EVENTO_AVISOS } from './componentes/CampanaNotificaciones'
import { avisar, confirmar, pedirTexto } from './componentes/Dialogos'
import { EstadoVacio } from './componentes/Estilo'
import Marco from './componentes/Marco'
import { abrirTarjeta } from './componentes/perfil/fotos'
import { NOMBRE_PREFIJO, PREFIJO_REFERENCIA, rutaVinculo } from '@qillqa/minka/referencias'
import { avisoSiCorresponde, carpetaGuardada, conPermiso, elegirCarpeta, escribirEn, guardarEn, puedeElegirCarpeta } from './descargas'
import { EVENTO_RELACIONES } from './extensiones/consultaReferencias'
import { configOP } from './openproject'
import { configuracionAUrl, type Configuracion } from './consolidados'
import { moduloActivo } from './modulos'
import { llevarAHojas } from './llevarAHojas'
import { escanearConElTelefono, galeriaDelTelefono, recorridoEnElTelefono } from './abrirTelefono'
import { elTelefonoPuede } from './telefono'
import { ANCHO_MINIMO, dividir, enPanel, guardarDivision } from './division'
import { enMarco } from './vista'
import { esInstanciaPrueba } from './entornoPrueba'
import { esSuDueno } from './fondo'
import { DESDE_MENU } from './navegacion'
import { MODO, PALETA, PALETA_OSCURA, TEMA, moduloEnPantalla, paletaDe } from './paleta'
import { tema, temaDe, temaOscuro } from './theme'
import { guardarPreferencia, leerPreferencias, preferenciasInmediatas } from './preferencias'
import { alCambiarCola, cuerpoDe, encolar, encolarEscritura, enEspera, pendientes, sincronizar } from './sinconexion'
import { guardarHandle, guardarMapa, leerHandle, olvidarHandle } from './sync/almacen'
import { construirMapa, olvidarMapaEnMemoria } from './sync/carpetaLocal'

// Diferidos, como cuando cada página los importaba: nada de esto entra al arranque. La barra y la ayuda también: un
// import estático aquí (lo primero que carga main.tsx) evaluaba Box de MUI antes que su tema en el servidor de
// desarrollo (esbuild arma MUI en trozos con inicialización diferida) y la página no abría.
const BarraModulo = lazy(() => import('./componentes/BarraModulo'))
const BotonAyuda = lazy(() => import('./componentes/BotonAyuda'))
const VisorPdf = lazy(() => import('./componentes/VisorPdf'))
const MapaLocal = lazy(() => import('./componentes/grafo/MapaLocal'))
const ElegirEntrada = lazy(() => import('./componentes/ElegirEntrada'))
// Piezas para los módulos aislados (Rimay R4): el avatar con foto, la invitación a los avisos push y los diálogos de
// Tareas y Agenda (su superficie pública), también diferidos.
const AvatarPersona = lazy(() => import('./componentes/perfil/AvatarPersona'))
const InvitacionAvisos = lazy(() => import('./componentes/InvitacionAvisos'))
// Para la Mesa de Partes (Punku P4): la tabla de lo pegado, las actuaciones y el autocompletado del directorio.
const PegarResultado = lazy(() => import('./componentes/PegarResultado'))
const Actuaciones = lazy(() => import('./componentes/seguimiento/Actuaciones'))
const AutocompletadoDirectorio = lazy(() => import('./componentes/AutocompletadoDirectorio'))
// Para Gestión documental, Proyectos de ley y la Semana (Qillqasqa Q6b-2e): agregar al directorio, los botones del
// prompt, quién más está, la mesa de partes virtual, OpenProject, el visor completo y la Mediateca.
const nombrada = <M extends Record<string, unknown>>(cargar: () => Promise<M>, k: keyof M) =>
  lazy(() => cargar().then((m) => ({ default: m[k] as unknown as ComponentType<any> })))
const DialogoAgregarDirectorio = nombrada(() => import('./componentes/AutocompletadoDirectorio'), 'DialogoAgregarDirectorio')
const BotonesPrompt = lazy(() => import('./componentes/BotonesPrompt'))
const EquipoEnLinea = lazy(() => import('./componentes/EquipoEnLinea'))
const DialogoMesaDePartes = nombrada(() => import('./componentes/MesaDePartes'), 'DialogoMesaDePartes')
const BotonOpenProject = nombrada(() => import('./componentes/OpenProject'), 'BotonOpenProject')
const VisorAvanzado = lazy(() => import('./componentes/VisorAvanzado'))
// El mismo visor dentro de una ficha, con una sola barra (2026-12-11).
const VisorIncrustado = lazy(() => import('./componentes/VisorAvanzado').then((m) => ({ default: m.VisorIncrustado })))
const PanelTablaVinculada = lazy(() => import('./componentes/consolidados/PanelTablaVinculada'))
const AccesosDirectorio = lazy(() => import('./componentes/directorio/Vistazo'))
// «Copiar a prueba» en el menú del documento (2026-11-28): solo para el dueño del sistema y nunca en la instancia de
// prueba. La guarda va antes del componente diferido: a nadie más le llega ni su código.
const CopiarDocumentoAPrueba = lazy(() => import('./componentes/CopiarDocumentoAPrueba'))
const CopiarAPruebaSiEsSuDueno = (props: Record<string, unknown>) =>
  !esInstanciaPrueba && esSuDueno() ? createElement(CopiarDocumentoAPrueba, props as never) : null
const SelectorMediateca = nombrada(() => import('@qillqa/rikchay/publico'), 'Selector')
// Una norma de Inteligencia Legislativa en una ventana sobre otra página (Gestión documental, 2026-11-14).
const VistazoNorma = nombrada(() => import('@qillqa/yachay/publico'), 'VistazoNorma')
// «Raphi ▸» junto a un archivo de cualquier módulo (Raphi R6): con Raphi apagada en Administración, no se pinta.
const AccionesRaphi = nombrada(() => import('@qillqa/raphi/publico'), 'Acciones')
const RaphiSiEncendida = (props: Record<string, unknown>) => (moduloActivo('raphi') ? createElement(AccionesRaphi, props) : null)
const deTareas = <K extends 'DialogoTarea' | 'DialogoEvento' | 'DialogoPegarTareas' | 'DialogoPegarAgenda' | 'BotonAgendaDocumento'>(k: K) =>
  lazy(() => import('@qillqa/minka/publico').then((m) => ({ default: m[k] as unknown as ComponentType<any> })))

activarAnfitrionWeb({
  nombre: 'Qillqa',
  api,
  lecturasEnVivo,
  token: () => localStorage.getItem('qillqa_token'),
  rol: () => localStorage.getItem('qillqa_rol') ?? '',
  cerrarSesion,
  confirmar,
  avisar,
  pedirTexto,
  subirArchivo,
  descargarBlob,
  descargarArchivo,
  // El Marco de Qillqa tipa `modulo` con sus ids (IdModulo); el contrato, con texto: el módulo pasa el suyo.
  Marco: Marco as unknown as AnfitrionWeb['Marco'],
  EstadoVacio,
  BarraModulo,
  BotonAyuda,
  VisorPdf: VisorPdf as unknown as AnfitrionWeb['VisorPdf'],
  opcionales: {
    MapaLocal,
    ElegirEntrada: ElegirEntrada as unknown as NonNullable<AnfitrionWeb['opcionales']>['ElegirEntrada'],
    relacionesCambiaron: (foco) => window.dispatchEvent(new CustomEvent(EVENTO_RELACIONES, { detail: { foco } })),
  },
  // Por nombre, como las capacidades del backend: el módulo pide lo que aprovecha y, sin él (solo), no lo ofrece.
  servicios: {
    // Solo dentro de la app de Android que lo sabe hacer (telefono.ts): sin el servicio, el módulo no ofrece el botón.
    ...(elTelefonoPuede('escaner') ? { 'telefono.escanear': escanearConElTelefono } : {}),
    ...(elTelefonoPuede('recorrido') ? { 'telefono.recorrido': recorridoEnElTelefono } : {}),
    ...(elTelefonoPuede('galeria') ? { 'telefono.galeria': galeriaDelTelefono } : {}),
    'personas.buscar': (q: string, limite = 20) =>
      api(`/api/directorio/personas?q=${encodeURIComponent(q)}&limite=${limite}`),
    'referencias.buscar': (q: string, contexto = '') =>
      api(`/api/referencias/buscar?q=${encodeURIComponent(q)}&contexto=${encodeURIComponent(contexto)}`),
    'territorio.distritos': () => api('/api/territorio/distritos'),
    // Las consultas guardadas del panel común de filtros (FiltrosFacetados de Tiqsi; backend/app/api/consultas.py).
    'consultas.listar': (vista: string) => api(`/api/consultas?vista=${encodeURIComponent(vista)}`),
    'consultas.guardar': ({ id, ...c }: { id?: number; vista: string; nombre: string; seleccion: unknown; compartido: boolean }) =>
      api(id ? `/api/consultas/${id}` : '/api/consultas', { method: id ? 'PUT' : 'POST', body: JSON.stringify(c) }),
    'consultas.quitar': (id: number) => api(`/api/consultas/${id}`, { method: 'DELETE' }),
    // Las notas adhesivas de cualquier registro (`<NotasAdhesivas entidad="persona:5" />` de Tiqsi; backend/app/api/adhesivas.py).
    'adhesivas.listar': (entidad: string, archivadas = false) =>
      api(`/api/adhesivas?entidad=${encodeURIComponent(entidad)}${archivadas ? '&archivadas=true' : ''}`),
    'adhesivas.guardar': ({ id, ...n }: { id?: number } & Record<string, unknown>) =>
      api(id ? `/api/adhesivas/${id}` : '/api/adhesivas', { method: id ? 'PATCH' : 'POST', body: JSON.stringify(n) }),
    'adhesivas.archivar': (id: number, devolver = false) => api(`/api/adhesivas/${id}/${devolver ? 'desarchivar' : 'archivar'}`, { method: 'POST' }),
    'adhesivas.eliminar': (id: number) => api(`/api/adhesivas/${id}`, { method: 'DELETE' }),
    'adhesivas.conteos': (entidades: string[]) => api('/api/adhesivas/conteos', { method: 'POST', body: JSON.stringify({ entidades }) }),
    'adhesivas.mias': (archivadas = false) => api(`/api/adhesivas/mias${archivadas ? '?archivadas=true' : ''}`),
    // La ruta del Generador de consolidados para una configuración (2026-11-10, fase 4): la Mesa de Partes abre ahí lo que
    // filtró (sus facetas tienen las claves de la fuente «recibidos»). Sin este servicio, el módulo no ofrece el botón.
    'consolidados.ruta': (c: Partial<Configuracion> & { fuente: string }, nombre = '') =>
      `/consolidados?${new URLSearchParams({ vista: 'generador', c: configuracionAUrl(c as Configuracion), ...(nombre ? { n: nombre } : {}) })}`,
    // Las TABLAS VINCULADAS de un documento (2026-11-12; api/consolidados.py, «/documentos»): el editor de Gestión documental
    // pregunta qué versión tiene cada consolidado del documento, trae la tabla nueva y crea una desde una plantilla.
    'consolidados.vinculados': (documento: string) => api(`/api/consolidados/documentos?documento=${encodeURIComponent(documento)}`),
    'consolidados.tabla': (id: string | number) => api(`/api/consolidados/documentos/${id}`),
    // Lo que se hace en la tabla del documento (quitar columnas, numerar, total) llega a su consolidado (2026-11-12).
    'consolidados.operar': (id: string | number, op: Record<string, unknown>) =>
      api(`/api/consolidados/documentos/${id}/operar`, { method: 'POST', body: JSON.stringify(op) }),
    'consolidados.plantillas': async () => {
      const [p, g] = await Promise.all([api<{ predefinidos: { clave: string; nombre: string; caso: number | string; configuracion: unknown; disponible: boolean }[] }>('/api/consolidados/predefinidos'),
        api<{ guardados: { id: number; nombre: string; configuracion: unknown; predefinido: string }[] }>('/api/consolidados/guardados')])
      return [...g.guardados.map((x) => ({ origen: `guardado:${x.id}`, nombre: x.nombre, configuracion: x.configuracion, tema: '' })),
        ...p.predefinidos.filter((x) => x.disponible).map((x) => ({ origen: `predefinido:${x.clave}`, nombre: x.nombre, configuracion: x.configuracion, tema: String(x.caso) }))]
    },
    'consolidados.vincular': (datos: { documento: string; nombre: string; configuracion: unknown; origen: string; tema: string; tabla?: unknown }) =>
      api('/api/consolidados/documentos', { method: 'POST', body: JSON.stringify(datos) }),
    // «Llevar a Hojas» (2026-12-07, Edison: «el mejor lugar para el formato de tablas y figuras, del Observatorio y de
    // Consolidados, va a ser el módulo Hojas»): una figura o un cuadro, con sus datos, nace como hoja (la figura se edita
    // con todas sus herramientas). Devuelve la ruta; quien llama navega con su enrutador.
    'hojas.llevar': llevarAHojas,
    // TRABAJO ENFOCADO (2026-12-11, Edison: «que le salga una opción de partir en dos su Qillqa, uno para tareas y otro
    // de gestión documental solo con los documentos asignados»): la ventana en dos paneles, `izquierda` y `derecha`.
    // Ya dividida, `izquierda` se abre en el panel de al lado y devuelve «lado» (quien llama se queda con `derecha`).
    'pantalla.sePuedePartir': () => enPanel() || (!enMarco() && window.innerWidth >= ANCHO_MINIMO),
    'pantalla.partir': (izquierda: string, derecha: string): 'partida' | 'lado' | null => {
      if (enPanel()) {
        window.parent.postMessage({ qillqa: 'abrir-al-lado', ruta: izquierda }, window.location.origin)
        return 'lado'
      }
      if (enMarco() || window.innerWidth < ANCHO_MINIMO) return null
      guardarDivision(dividir(izquierda, 'columnas', 2, derecha))
      window.location.assign(izquierda)
      return 'partida'
    },
    'recibidos.ficha': (id: number | string) => api(`/api/entradas/${id}`),
    // El documento que convoca una actividad (2026-12-31): la Agenda lo lee, muestra su PDF y lo registra al agendar.
    'recibidos.analizar': async (archivo: File) => (await import('@qillqa/punku/publico')).analizarDocumento(archivo),
    'recibidos.registrar': async (...a: Parameters<typeof import('@qillqa/punku/publico').registrarDocumento>) =>
      (await import('@qillqa/punku/publico')).registrarDocumento(...a),
    'pegado.registrar': async (datos: Parameters<typeof import('./pegar').registrarPegado>[0]) =>
      (await import('./pegar')).registrarPegado(datos),
    'chat.texto_de_mensaje': async (mid: number | string) => (await import('./pegar')).textoDeMensaje(mid),
    // El texto del prompt que produce un formato, o una de sus variantes (los estudios normativos de Inteligencia
    // Legislativa: una variante por mirada, 2026-10-29).
    'pegado.prompt': (tipo: string, variante = '') =>
      api(`/api/pegar/prompt/${encodeURIComponent(tipo)}${variante ? `?variante=${encodeURIComponent(variante)}` : ''}`),
    'sinconexion.encolar': encolarEscritura,
    'sinconexion.en_espera': enEspera,
    'sinconexion.al_cambiar': alCambiarCola,
    'sinconexion.cuerpo': cuerpoDe,
    'avisos.breve': avisoBreve,
    'modulos.activo': moduloActivo,
    // Lo que pide el chat (Rimay R4): sus archivos guardados para verlos sin red, la actividad del encabezado, cómo
    // navegar «desde el menú», recargar la campana, el aviso push de este dispositivo, la ficha de una persona y a
    // dónde lleva una referencia (el vocabulario de Tareas y Agenda).
    'archivos.traer': traerArchivo,
    'actividad.publicar_cuenta': publicarCuenta,
    'actividad.registrar_apertura': registrarApertura,
    'navegacion.desde_menu': () => DESDE_MENU,
    'avisos.recargar': () => window.dispatchEvent(new Event(EVENTO_AVISOS)),
    'push.activo_aqui': pushActivoAqui,
    'push.resincronizar': resincronizarAvisos,
    'push.cerrar_de': cerrarAvisosDe,
    'personas.abrir_tarjeta': abrirTarjeta,
    'referencias.ruta': rutaVinculo,
    'referencias.prefijos': () => ({ PREFIJO_REFERENCIA, NOMBRE_PREFIJO }),
    // Lo que pide la Mesa de Partes (Punku P4): proponer en la Agenda el evento que anuncia un recibido, o vincular el
    // que ya existe (la API de Tareas y Agenda, que Qillqa monta). Entra por confirmar, salvo que la Mesa de Partes diga
    // que la entidad concedió lo que el despacho pidió (2026-12-11, `estado: 'confirmado'`): eso no es una solicitud.
    'agenda.proponer_evento': (ev: Record<string, unknown>, destino: string) =>
      api('/api/agenda/eventos', { method: 'POST', body: JSON.stringify({ ...ev, estado: ev.estado === 'confirmado' ? 'confirmado' : 'propuesto', participantes: [], vinculos: [destino], participa: undefined, recordatorio_minutos: undefined }) }),
    'documentos.buscar_vinculo': (q: string) => api(`/api/documentos/buscar-vinculo?q=${encodeURIComponent(q)}`),
    'agenda.vincular_evento': (id: number, destino: string) =>
      api(`/api/agenda/eventos/${id}/vincular`, { method: 'POST', body: JSON.stringify({ destino }) }),
    // Lo que un recibido cambia en una actividad que ya está (2026-11-11): la reprograma, la suspende, la cancela o le
    // cambia el lugar o los temas, en vez de crear otra (Tareas y Agenda, minka/agenda_cambios.py).
    'agenda.aplicar_cambio': (actividad: Record<string, unknown>, destino: string, eleccion: string | null) =>
      api('/api/agenda/cambios/aplicar', { method: 'POST', body: JSON.stringify({ actividad, destino, eleccion }) }),
    // Lo que pide Gestión documental (Qillqasqa Q6b-2d): el PDF también sin red, la cola sin conexión entera, la
    // carpeta recordada para exportar en lote, «hacerlo al volver», la carpeta sincronizada (el mapa con que se abre sin
    // red), las preferencias de la cuenta y copiar una hoja del PDF como imagen (pdf.js, diferido).
    'archivos.pdf': apiPdf,
    'sinconexion.leyendo_de_cache': leyendoDeCache,
    'sinconexion.al_cambiar_cache': (fn: () => void) => {
      window.addEventListener(EVENTO_CACHE, fn)
      return () => window.removeEventListener(EVENTO_CACHE, fn)
    },
    'sinconexion.encolar_documento': encolar,
    'sinconexion.pendientes': pendientes,
    'sinconexion.sincronizar': sincronizar,
    'descargas.aviso': avisoSiCorresponde,
    'descargas.puede_elegir_carpeta': puedeElegirCarpeta,
    'descargas.carpeta_guardada': carpetaGuardada,
    'descargas.elegir_carpeta': elegirCarpeta,
    'descargas.escribir_en': escribirEn,
    'descargas.permiso': (dir: FileSystemDirectoryHandle) => conPermiso(dir),
    'descargas.guardar_en': guardarEn,
    // Diferido: AvisoAlVolver trae MUI y, estático aquí, se evaluaba antes que su tema (la página no abría).
    'alvolver.ofrecer': async (tipo: Parameters<typeof import('./componentes/AvisoAlVolver').ofrecerAlVolver>[0], rotulo: string, ruta: string) =>
      (await import('./componentes/AvisoAlVolver')).ofrecerAlVolver(tipo, rotulo, ruta),
    'carpeta_local.recordar': async (carpeta: string, items: { ruta: string; version: string; url: string }[], presentes: Set<string>) => {
      const archivos = construirMapa(items, presentes)
      await guardarMapa({ cuenta: normalizarCuenta(localStorage.getItem('qillqa_usuario')), carpeta, hecho_en: Date.now(), archivos })
      olvidarMapaEnMemoria()
      await olvidarArchivos(Object.keys(archivos))
    },
    'carpeta_local.olvidar': olvidarMapaEnMemoria,
    'preferencias.leer': leerPreferencias,
    'preferencias.inmediatas': preferenciasInmediatas,
    'preferencias.guardar': guardarPreferencia,
    'copiar.pagina_imagen': async (ruta: string) => (await import('./copiar')).copiarPaginaComoImagen(ruta),
    'copiar.archivo_imagen': async (ruta: string) => (await import('./copiar')).copiarArchivoImagen(ruta),
    'copiar.traer_pagina_imagen': async (ruta: string) => (await import('./copiar')).traerPaginaComoImagen(ruta),
    'copiar.texto_con_formato': async (html: string, texto: string) => (await import('./copiar')).copiarTextoConFormato(html, texto),
    // Q6b-2e: el directorio (buscar un nombre exacto, corregir un registro), el latido de la presencia (adopta el rol
    // si el administrador lo cambió), el enlace de OpenProject y las imágenes protegidas de la Mediateca (con su caché).
    'directorio.buscar_exacto': async (nombre: string) => (await import('./componentes/AutocompletadoDirectorio')).buscarExacto(nombre),
    'directorio.actualizar': async (...a: Parameters<typeof import('./componentes/AutocompletadoDirectorio').actualizarEnDirectorio>) =>
      (await import('./componentes/AutocompletadoDirectorio')).actualizarEnDirectorio(...a),
    'presencia.latir': async (datos: Record<string, unknown>) => {
      const lista = await api<{ yo: boolean; rol: string }[]>('/api/presencia', { method: 'POST', body: JSON.stringify(datos) })
      const yo = lista.find((x) => x.yo)
      if (yo?.rol && localStorage.getItem('qillqa_rol') !== yo.rol) localStorage.setItem('qillqa_rol', yo.rol)
      return lista
    },
    'openproject.enlace': async (clave: string) => {
      if (!(await configOP()).activa) return ''
      return (await api<{ url: string }>(`/api/openproject/enlace?clave=${encodeURIComponent(clave)}`)).url
    },
    // Qillqa tiene servidor de edición simultánea (/colab, web/colab/servidor.ts de Qillqasqa).
    'colab.disponible': () => true,
    'mediateca.traer_imagen': async (ruta: string) => (await import('@qillqa/rikchay/publico')).traerImagen(ruta),
    // Subir a la Mediateca por la cola del equipo (2026-12-19, «Fotos de esta actividad» de la Semana): no se pierde sin
    // señal; App.tsx (RetomarSubidas) sube lo pendiente al abrir y al volver la red.
    'mediateca.subir_en_cola': async (...a: Parameters<typeof import('@qillqa/rikchay/publico').subirEnCola>) =>
      (await import('@qillqa/rikchay/publico')).subirEnCola(...a),
    // El corazón y las etiquetas de las fotos de la Semana (2026-12-21): son los de la Mediateca, no una copia.
    'mediateca.fichas': async (ids: number[]) => (await import('@qillqa/rikchay/publico')).fichasDe(ids),
    'mediateca.cambiar': async (...a: Parameters<typeof import('@qillqa/rikchay/publico').cambiarFichas>) =>
      (await import('@qillqa/rikchay/publico')).cambiarFichas(...a),
  },
  piezas: {
    'personas.Avatar': AvatarPersona,
    'push.Invitacion': InvitacionAvisos,
    'tareas.DialogoTarea': deTareas('DialogoTarea'),
    'tareas.DialogoEvento': deTareas('DialogoEvento'),
    'tareas.DialogoPegarTareas': deTareas('DialogoPegarTareas'),
    'tareas.DialogoPegarAgenda': deTareas('DialogoPegarAgenda'),
    'pegado.Resultado': PegarResultado,
    'seguimiento.Actuaciones': Actuaciones,
    'directorio.Autocompletado': AutocompletadoDirectorio,
    'directorio.DialogoAgregar': DialogoAgregarDirectorio,
    // La ficha, el organigrama y la persona del destinatario en una ventana sobre el documento (2026-10-28).
    'directorio.Accesos': AccesosDirectorio,
    'pegado.BotonesPrompt': BotonesPrompt,
    'presencia.Equipo': EquipoEnLinea,
    'mesa.Dialogo': DialogoMesaDePartes,
    'openproject.Boton': BotonOpenProject,
    'visor.Avanzado': VisorAvanzado,
    'visor.Incrustado': VisorIncrustado,
    'mediateca.Selector': SelectorMediateca,
    'mediateca.Marcas': nombrada(() => import('@qillqa/rikchay/publico'), 'MarcasFoto'),
    'mediateca.Ficha': nombrada(() => import('@qillqa/rikchay/publico'), 'FichaMediateca'),
    'mediateca.Etiquetar': nombrada(() => import('@qillqa/rikchay/publico'), 'DialogoEtiquetar'),
    'tareas.BotonAgendaDocumento': deTareas('BotonAgendaDocumento'),
    'raphi.Acciones': RaphiSiEncendida,
    // El panel de una tabla vinculada a un consolidado (2026-11-12): agregar por CUI, quitar, mover y columnas desde el documento.
    'consolidados.PanelTabla': PanelTablaVinculada,
    // La norma citada en un documento: su vigencia, sus estudios, cuadernos y análisis, y «Armar un estudio» (2026-11-14).
    'normas.Vistazo': VistazoNorma,
    // Copiar el documento abierto a Qillqa de prueba (2026-11-28; servicios/pasar_a_prueba.py del backend).
    'prueba.CopiarDocumento': CopiarAPruebaSiEsSuDueno,
    // Cualquier pantalla de Qillqa montada dentro de otra, con su propio historial (2026-11-29; el banco del Taller).
    'pantalla.Embebida': lazy(() => import('./componentes/PantallaEmbebida')),
  },
  paleta: PALETA as unknown as Record<string, string>,
  modo: MODO,
  // Los editores de Prensa (marcos de HTML suelto) se pintan siempre oscuros, con la oscura de Qillqa y su letra
  // (Edison 2026-10-27: «editores siempre oscuros»); la leen de `window.tiqsiTema`.
  // En el tema de color, lo siempre oscuro lleva el matiz del módulo en pantalla: se lee al pintar.
  get paletaOscura() { return (TEMA === 'color' ? paletaDe(moduloEnPantalla(), true) : PALETA_OSCURA) as unknown as Record<string, string> },
  fuente: String(tema.typography.fontFamily),
  // Lo que se muestra oscuro en los dos modos (Edison 2026-10-27: la Mediateca y el kit de transmisiones), con
  // `SiempreOscuro` de Tiqsi.
  get temaOscuro() { return TEMA === 'color' ? temaDe(moduloEnPantalla(), true) : temaOscuro },
  almacen: { guardarHandle, leerHandle, olvidarHandle },
})
