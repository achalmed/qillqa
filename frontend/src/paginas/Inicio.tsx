/**
 * INICIO — el MENÚ PRINCIPAL: la entrada al sistema (Edison 2026-10-01: «lo
 * primero que deben visualizar debe ser el menú principal, no directamente
 * Gestión Documental»). Antes era una página aparte (/inicio) y la entrada
 * era la bandeja.
 *
 * Desde el 2026-12-13 (Edison: «quiero un cambio radical», con un panel de ejemplo a la vista) es un MOSAICO del día:
 * arriba, el saludo en su franja con el buscador; debajo, tres piezas de distinto peso (el pulso de la entidad con sus
 * cifras en cápsulas de tinta y sus anillos, la Mesa de Partes en una tarjeta de tinta con su cifra grande, y lo de
 * hoy); y luego los módulos como fichas compactas que pasan a tinta al acercar el cursor, con lo que le toca a la
 * persona y las próximas fechas al costado. En neutros: el contraste lo ponen las tarjetas claras y las de tinta. Al
 * final, los otros sistemas de la entidad, que se abren en pestaña nueva con la dirección del `.env` (nada de la entidad
 * en el código). En el celular todo va en una columna y los módulos de dos en dos.
 */
import { PerchaQinti } from '../componentes/qinti/Qinti'
import FechasProximas from '../componentes/FechasProximas'
import { ResumenRecibidos, desdeNuevas, type ResumenEntradas } from '@qillqa/punku/publico'
import { PanelHoy } from '@qillqa/minka/publico'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Anillo, Cuenta, FICHA, FranjaTitulo, TINTA, TarjetaTinta, entrada } from '@qillqa/tiqsi'
import InputBase from '@mui/material/InputBase'
import SearchIcon from '@mui/icons-material/Search'
import { useNavigate } from 'react-router'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import Container from '@mui/material/Container'
import ButtonBase from '@mui/material/ButtonBase'
import ChecklistOutlinedIcon from '@mui/icons-material/ChecklistOutlined'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import PaletteOutlinedIcon from '@mui/icons-material/PaletteOutlined'
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { api } from '../api'
import Marco from '../componentes/Marco'
import { AgendaYTareasOP } from '../componentes/OpenProject'
import { configOP } from '../openproject'
import { DESDE_MENU, SISTEMAS_EXTERNOS, modulosVisibles, type IdModulo, type Modulo } from '../navegacion'
import { moduloActivo } from '../modulos'
import { useModulos } from '../componentes/usarModulos'
import { PALETA } from '../paleta'

/** Accesos directos de cada módulo en el menú principal (las rutas existen en navegacion.ts). */
const ACCESOS: Partial<Record<IdModulo, string[]>> = {
  documentos: ['/documentos?nuevo=1', '/documentos?incorporar=1', '/documentos?avanzada=1'],
  recibidos: ['/recibidos?subir=1', '/recibidos?vencidas=1'],
  prensa: ['/prensa?ver=piezas&nueva=1'],
  proyectos: ['/proyectos?ver=mias', '/proyectos?nuevo=1'],
  // 2026-10-06: sin «hoy» ni «agenda»: ya los enlaza el panel de hoy (PanelHoy).
  tareas: ['/tareas?nueva=1'],
  chat: ['/chat?nuevo=1'],
  representacion: ['/informes?ver=territorio'],
  rendicion: ['/rendiciones?nueva=1'],
  directorio: ['/directorio?nuevo=1'],
  observatorio: ['/observatorio?vista=catalogo', '/observatorio?vista=comparar'],
}

// La entrada escalonada de las tarjetas y las cifras que cuentan son las piezas comunes de Tiqsi (`movimiento.tsx`).
const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

// Las superficies (`FICHA`, `TINTA`), el `Anillo`, la franja y la tarjeta en tinta son las piezas comunes de Tiqsi (`mosaico.tsx`).
const QUIETO = '@media (prefers-reduced-motion: reduce)'

/** Un módulo en el mosaico: ficha compacta con su ícono, su nombre y su dato (o qué hace, en dos líneas). Al pasar el
 *  cursor la ficha pasa a tinta y asoman sus accesos directos como botones redondos; con el dedo están siempre. */
function TarjetaModulo({ m, dato, orden = 0 }: { m: Modulo; dato?: string; orden?: number }) {
  const navegar = useNavigate()
  const Icono = m.icono
  const accesos = (ACCESOS[m.id] ?? []).map((r) => m.opciones.find((o) => o.ruta === r)).filter(Boolean) as Modulo['opciones']
  return (
    <Box
      sx={{
        ...FICHA, position: 'relative', minHeight: { xs: 128, sm: 148 }, display: 'flex',
        ...entrada(orden),
        transition: 'background-color .2s, color .2s, border-color .2s, box-shadow .2s, transform .2s',
        '& .ficha-icono': { transition: 'background-color .2s, color .2s' },
        '& .ficha-nota': { transition: 'color .2s' },
        '@media (hover: hover)': {
          '& .ficha-accesos': { opacity: 0, transform: 'translateY(4px)', transition: 'opacity .18s, transform .18s' },
          '&:hover, &:focus-within': { bgcolor: 'text.primary', color: 'background.paper', borderColor: 'transparent', boxShadow: PALETA.sombraFlotante, transform: 'translateY(-3px)' },
          '&:hover .ficha-icono, &:focus-within .ficha-icono': { bgcolor: 'background.paper', color: 'text.primary' },
          '&:hover .ficha-nota, &:focus-within .ficha-nota': { color: 'inherit', opacity: 0.72 },
          '&:hover .ficha-accesos, &:focus-within .ficha-accesos': { opacity: 1, transform: 'none' },
          '&:hover .ficha-acceso, &:focus-within .ficha-acceso': { borderColor: 'currentColor' },
        },
        [QUIETO]: { animation: 'none', transition: 'none', '&:hover': { transform: 'none' } },
      }}
    >
      {/* `data-ruta`: el módulo se arrastra a otro panel de la vista dividida (src/entrePaneles.ts). */}
      <ButtonBase data-ruta={m.ruta} title={m.descripcion} onClick={() => navegar(m.ruta, DESDE_MENU)}
        sx={{ flex: 1, minWidth: 0, borderRadius: 'inherit', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'space-between', textAlign: 'left', gap: 1.5, p: 2, color: 'inherit' }}>
        <Box className="ficha-icono" sx={{ width: 40, height: 40, borderRadius: '12px', display: 'grid', placeItems: 'center', bgcolor: PALETA.superficieMedia, color: 'text.primary' }}>
          <Icono sx={{ fontSize: 22 }} />
        </Box>
        <Box sx={{ minWidth: 0, width: '100%' }}>
          <Typography sx={{ fontWeight: 600, fontSize: 16, lineHeight: 1.25, letterSpacing: '-0.01em' }}>{m.nombre}</Typography>
          <Typography className="ficha-nota" sx={{ mt: 0.25, fontSize: 12, lineHeight: 1.4, color: 'text.secondary', fontWeight: dato ? 600 : 400,
            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{dato ?? m.descripcion}</Typography>
        </Box>
      </ButtonBase>
      {accesos.length > 0 && (
        <Box className="ficha-accesos" sx={{ position: 'absolute', top: 16, right: 16, display: 'flex', gap: 0.5 }}>
          {accesos.map((o) => {
            const I = o.icono
            return (
              <ButtonBase key={o.ruta} className="ficha-acceso" data-ruta={o.ruta} title={o.etiqueta} aria-label={o.etiqueta} onClick={() => navegar(o.ruta, DESDE_MENU)}
                sx={{ width: 32, height: 32, borderRadius: '50%', border: '1px solid', borderColor: 'divider', color: 'inherit', transition: 'background-color .15s, color .15s',
                  '&:hover': { bgcolor: 'background.paper', color: 'text.primary' } }}>
                <I sx={{ fontSize: 17 }} />
              </ButtonBase>
            )
          })}
        </Box>
      )}
    </Box>
  )
}

const ICONO_EXTERNO = { tareas: EventNoteOutlinedIcon, identidad: PaletteOutlinedIcon }

interface MiTarea {
  id?: number
  proyecto_id: number
  proyecto: string
  titulo: string
  estado_texto: string
  limite?: string
  clave?: string
}

/** Lo que le toca a la persona en los proyectos (tareas y partes a su cargo). Desde el 2026-11-14, una tarjeta más de
 *  la columna lateral, con su gramática (ver FechasProximas): el límite en la columna fija y el título en una línea. */
function MisTareas({ tareas, partes }: { tareas: MiTarea[]; partes: MiTarea[] }) {
  const navegar = useNavigate()
  // La fecha de AQUÍ, no la de UTC (2026-11-14): `toISOString` daba «mañana» desde las 19:00 de Lima.
  const hoy = new Date().toLocaleDateString('en-CA')
  const filas = [
    ...tareas.map((t) => ({ ...t, tipo: 'Tarea' })),
    ...partes.map((p) => ({ ...p, tipo: 'Parte a su cargo' })),
  ]
  if (filas.length === 0) return null
  const unaLinea = { minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const
  const altoFila = { minHeight: 36, '@media (pointer: coarse)': { minHeight: 44 } }
  return (
    <Box component="section" aria-label="Lo que le toca en los proyectos"
      sx={{ border: '1px solid', borderColor: PALETA.borde, borderRadius: '20px', bgcolor: 'background.paper', overflow: 'hidden', pb: 0.5 }}>
      <Box component="h3" sx={{ m: 0 }}>
        <ButtonBase onClick={() => navegar('/proyectos?ver=mias')}
          sx={{ display: 'flex', width: '100%', justifyContent: 'flex-start', alignItems: 'center', gap: 1, px: 2, minHeight: 44, '&:hover': { bgcolor: 'action.hover' } }}>
          <ChecklistOutlinedIcon sx={{ fontSize: 20, color: 'text.secondary' }} />
          <Typography component="span" sx={{ ...unaLinea, fontSize: 14, fontWeight: 600, textAlign: 'left' }}>Lo que le toca en los proyectos</Typography>
          <Typography component="span" sx={{ fontSize: 12, color: 'text.secondary', fontVariantNumeric: 'tabular-nums', minWidth: 20, textAlign: 'right' }}>{filas.length}</Typography>
          <ChevronRightIcon sx={{ color: 'text.disabled', fontSize: 20 }} />
        </ButtonBase>
      </Box>
      {filas.slice(0, 5).map((t) => (
        <ButtonBase
          key={`${t.tipo}-${t.id ?? t.clave}-${t.proyecto_id}`}
          // Directo al trabajo: la tarea (en Fases) o la parte (en Texto).
          onClick={() => navegar(`/proyectos/${t.proyecto_id}?ir=${encodeURIComponent('clave' in t && t.clave ? `parte:${t.clave}` : `tarea:${t.id}`)}`)}
          title={`${t.titulo} · ${t.tipo} · ${t.proyecto} · ${t.estado_texto}`}
          sx={{ display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'flex-start', textAlign: 'left', gap: 1.5, px: 2, py: 0.5, ...altoFila, '&:hover': { bgcolor: 'action.hover' } }}
        >
          <Box component="span" sx={{ width: 76, flexShrink: 0, fontSize: 13, fontWeight: 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: t.limite && t.limite < hoy ? PALETA.error : 'text.primary' }}>
            {t.limite ? `Hasta ${t.limite.slice(8, 10)}/${t.limite.slice(5, 7)}` : 'Sin límite'}
          </Box>
          <Box component="span" sx={{ ...unaLinea, fontSize: 14 }}>{t.titulo}</Box>
        </ButtonBase>
      ))}
      {filas.length > 5 && (
        <ButtonBase onClick={() => navegar('/proyectos?ver=mias')} sx={{ display: 'flex', width: '100%', justifyContent: 'flex-start', px: 2, ...altoFila, fontSize: 13, fontWeight: 600, color: 'primary.main', '&:hover': { textDecoration: 'underline' } }}>
          Ver las {filas.length}
        </ButtonBase>
      )}
    </Box>
  )
}

export default function Inicio() {
  // Los módulos apagados en Administración no salen en el menú (2026-10-18).
  useModulos()
  const [docsPend, setDocsPend] = useState<number | null>(null)
  const [proyectos, setProyectos] = useState<number | null>(null)
  const [informes, setInformes] = useState<number | null>(null)
  const [chatSinLeer, setChatSinLeer] = useState(0)
  const [recibidos, setRecibidos] = useState<ResumenEntradas | null>(null)
  const [nuevas, setNuevas] = useState<number | null>(null)
  const [tareasAbiertas, setTareasAbiertas] = useState<number | null>(null)
  const [mias, setMias] = useState<{ tareas: MiTarea[]; partes: MiTarea[] }>({ tareas: [], partes: [] })
  // «Tareas y agenda» abre OpenProject con la dirección que da la API si el .env
  // de la web no trae VITE_URL_TAREAS (una sola configuración: la del servidor).
  const [urlOP, setUrlOP] = useState('')
  useEffect(() => { configOP().then((c) => setUrlOP(c.url)) }, [])
  useEffect(() => {
    api<{ pendientes: number }>('/api/notificaciones').then((r) => setDocsPend(r.pendientes)).catch(() => {})
    // Solo de los módulos encendidos (2026-10-18): de uno apagado no hay nada que contar.
    if (moduloActivo('proyectos')) {
      api<unknown[]>('/api/proyectos').then((l) => setProyectos(l.length)).catch(() => {})
      api<{ tareas: MiTarea[]; partes: MiTarea[] }>('/api/proyectos/mis-tareas').then(setMias).catch(() => {})
    }
    if (moduloActivo('representacion')) api<unknown[]>('/api/informes-sr').then((l) => setInformes(l.length)).catch(() => {})
    // Las tareas abiertas a cargo de la persona (todas, no solo las de hoy, que ya están en «Mis tareas de hoy»).
    if (moduloActivo('tareas')) api<{ abiertas: number }>('/api/tareas/resumen').then((r) => setTareasAbiertas(r.abiertas)).catch(() => {})
    if (moduloActivo('chat')) api<{ total: number }>('/api/chat/no-leidos').then((r) => setChatSinLeer(r.total)).catch(() => {})
    if (moduloActivo('recibidos')) {
      api<ResumenEntradas>('/api/entradas/resumen').then(setRecibidos).catch(() => {})
      // «Nuevas», como en la Mesa de Partes (2026-12-13, Edison: «no es 195»): sin tomar Y llegadas en los últimos días, con
      // la misma consulta de su lista. El resumen cuenta el estado a secas, que arrastra lo viejo que nadie tomó.
      api<{ total: number }>(`/api/entradas?estado=nueva&desde=${desdeNuevas()}&limite=1`).then((x) => setNuevas(x.total)).catch(() => {})
    }
  }, [])
  const nombre = (localStorage.getItem('qillqa_nombre') ?? '').split(' ')[0]
  const hora = new Date().getHours()
  const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches'
  const datos: Partial<Record<IdModulo, string | undefined>> = {
    documentos: docsPend ? `${docsPend} aviso(s) sin leer` : undefined,
    recibidos: recibidos && recibidos.nuevas + recibidos.en_atencion
      ? `${recibidos.nuevas + recibidos.en_atencion} por atender${recibidos.vencidas ? ` · ${recibidos.vencidas} vencido(s)` : ''}`
      : undefined,
    proyectos: proyectos ? `${proyectos} proyecto(s)` : undefined,
    representacion: informes ? `${informes} semana(s)` : undefined,
    chat: chatSinLeer ? `${chatSinLeer} mensaje${chatSinLeer === 1 ? '' : 's'} sin leer` : undefined,
  }
  const todos = modulosVisibles().filter((m) => m.id !== 'inicio')
  // Ir a un módulo escribiendo: su nombre, lo que hace o una de sus secciones («incorporar», «viáticos», «fotos»).
  // «/» lleva el cursor al buscador desde cualquier parte de la página; Intro abre el primero que queda.
  const [q, setQ] = useState('')
  const buscador = useRef<HTMLInputElement | null>(null)
  const modulos = useMemo(() => {
    const t = sinTildes(q.trim())
    if (!t) return todos
    return todos.filter((m) => sinTildes(`${m.nombre} ${m.descripcion} ${m.opciones.map((o) => o.etiqueta).join(' ')}`).includes(t))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, todos.length])
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      const en = e.target as HTMLElement | null
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || en?.closest('input, textarea, [contenteditable="true"]')) return
      e.preventDefault()
      buscador.current?.focus()
    }
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [])
  const navegar = useNavigate()
  // Lo de hoy, en una línea bajo el saludo: la fecha y lo que espera, con cifras que llevan a su lugar.
  const fecha = new Date().toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })
  const porAtender = recibidos ? recibidos.nuevas + recibidos.en_atencion : 0
  const resumen: { n: number; texto: string; ruta?: string; alerta?: boolean }[] = [
    // Solo lo que apura (2026-12-13, Edison: «hay información duplicada»): los avisos, lo por atender y los mensajes ya
    // tienen su pieza abajo, cada cifra una sola vez.
    { n: recibidos?.vencidas ?? 0, texto: recibidos?.vencidas === 1 ? 'recibido vencido en la Mesa de Partes' : 'recibidos vencidos en la Mesa de Partes', ruta: '/recibidos?vencidas=1', alerta: true },
    { n: recibidos?.por_vencer ?? 0, texto: 'por vencer' },
  ].filter((x) => x.n > 0)

  const pulso: { n: number; texto: string; ruta: string }[] = [
    { n: docsPend ?? 0, texto: 'avisos sin leer', ruta: '/documentos' },
    // La tercera cifra del pulso (2026-12-13, Edison: «hubieras cambiado con otro pulso»): las tareas abiertas a su cargo,
    // que no salen en ninguna otra pieza del Inicio. Lo por atender de la Mesa vive solo en su tarjeta.
    ...(tareasAbiertas != null ? [{ n: tareasAbiertas, texto: tareasAbiertas === 1 ? 'tarea a su cargo' : 'tareas a su cargo', ruta: '/tareas' }] : []),
    ...(moduloActivo('chat') ? [{ n: chatSinLeer, texto: 'mensajes sin leer', ruta: '/chat' }] : []),
  ]
  const vencidas = recibidos?.vencidas ?? 0
  const demoradas = recibidos?.demoradas ?? 0
  // Los anillos solo salen cuando hay sobre qué medir y las partes caben en el total (las cifras cuadran o no se muestran).
  const anillos = porAtender > 0 ? [
    ...(vencidas <= porAtender ? [{ parte: 1 - vencidas / porAtender, titulo: 'Dentro de plazo', nota: `${porAtender - vencidas} de ${porAtender} por atender` }] : []),
    ...(recibidos?.demoradas != null && demoradas <= porAtender ? [{ parte: 1 - demoradas / porAtender, titulo: 'Sin demora', nota: `${demoradas} demorada${demoradas === 1 ? '' : 's'}` }] : []),
  ] : []
  const filasMesa = recibidos ? [
    ...(nuevas != null ? [{ texto: 'Nuevas', n: nuevas, ruta: `/recibidos?estado=nueva&desde=${desdeNuevas()}` }] : []),
    { texto: 'Por vencer', n: recibidos.por_vencer, ruta: '/recibidos' },
    { texto: 'Vencidas', n: recibidos.vencidas, ruta: '/recibidos?vencidas=1' },
    { texto: 'A mi cargo', n: recibidos.mias, ruta: '/recibidos?estado=abiertas&responsable=yo' },
  ] : []
  const conMesa = moduloActivo('recibidos')

  return (
    <Marco modulo="inicio" fondo={PALETA.fondo}>
      <Container maxWidth={false} sx={{ maxWidth: 1480, py: { xs: 2, sm: 3 }, px: { xs: 2, sm: 3 }, display: 'grid', gap: { xs: 1.5, sm: 2 } }}>
        {/* LA FRANJA DEL SALUDO: una cápsula ancha, con la fecha arriba, el saludo grande y lo que espera en una línea. */}
        <FranjaTitulo portada rotulo={fecha} titulo={nombre ? `${saludo}, ${nombre}` : saludo} tras={<PerchaQinti />}
          vacio="Nada vencido ni por vencer."
          contexto={resumen.map((x) => ({ n: x.n, texto: x.texto, alerta: x.alerta, alPulsar: x.ruta ? () => navegar(x.ruta!, DESDE_MENU) : undefined }))}>
          <Box component="form" role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim() && modulos[0]) navegar(modulos[0].ruta, DESDE_MENU) }}
            sx={{ display: 'flex', alignItems: 'center', gap: 1, width: { xs: '100%', md: 340 }, flexShrink: 0, height: 48, px: 2, borderRadius: '24px', bgcolor: PALETA.fondo, border: '1px solid', borderColor: 'transparent',
              transition: 'border-color .15s, box-shadow .15s, background-color .15s', '&:focus-within': { borderColor: 'text.primary', bgcolor: 'background.paper', boxShadow: PALETA.sombra } }}>
            <SearchIcon sx={{ fontSize: 20, color: 'text.secondary' }} />
            <InputBase inputRef={buscador} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ir a un módulo…" fullWidth
              onKeyDown={(e) => { if (e.key === 'Escape') { setQ(''); e.currentTarget.querySelector('input')?.blur() } }}
              inputProps={{ 'aria-label': 'Buscar un módulo', autoComplete: 'off', spellCheck: false }} sx={{ fontSize: 14 }} />
            <Box component="kbd" aria-hidden sx={{ display: { xs: 'none', md: 'block' }, fontFamily: 'inherit', fontSize: 12, color: 'text.secondary', px: 0.75, borderRadius: '6px', border: '1px solid', borderColor: 'divider', lineHeight: '20px' }}>/</Box>
          </Box>
        </FranjaTitulo>

        {/* EL MOSAICO DEL DÍA: el pulso, la Mesa de Partes en tinta y lo de hoy. Se esconde mientras se busca un módulo. */}
        {!q.trim() && (
          <Box sx={{ display: 'grid', gap: { xs: 1.5, sm: 2 }, alignItems: 'stretch',
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))', lg: conMesa ? 'minmax(0, 1.15fr) minmax(0, .85fr) minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))' } }}>
            <Box component="section" aria-label="Pulso de la entidad" sx={{ ...FICHA, p: { xs: 2, sm: 3 }, display: 'flex', flexDirection: 'column', gap: 2.5, ...entrada(1) }}>
              <Box>
                <Typography component="h3" sx={{ m: 0, fontSize: 16, fontWeight: 600 }}>Pulso de la entidad</Typography>
                <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>Lo que espera ahora mismo</Typography>
              </Box>
              <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${pulso.length}, minmax(0, 1fr))`, gap: 1 }}>
                {pulso.map((x) => (
                  <ButtonBase key={x.texto} data-ruta={x.ruta} onClick={() => navegar(x.ruta, DESDE_MENU)}
                    sx={{ ...TINTA, borderRadius: '16px', display: 'block', textAlign: 'left', px: 1.75, py: 1.5, transition: 'transform .18s, box-shadow .18s',
                      '&:hover': { transform: 'translateY(-2px)', boxShadow: PALETA.sombraFlotante }, [QUIETO]: { transition: 'none', '&:hover': { transform: 'none' } } }}>
                    <Box sx={{ fontSize: { xs: 22, sm: 26 }, fontWeight: 600, lineHeight: 1.1, letterSpacing: '-0.02em' }}><Cuenta n={x.n} /></Box>
                    <Box sx={{ fontSize: 12, opacity: 0.72, mt: 0.25, lineHeight: 1.3 }}>{x.texto}</Box>
                  </ButtonBase>
                ))}
              </Box>
              {anillos.length > 0 && (
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: `repeat(${anillos.length}, minmax(0, 1fr))` }, gap: 2, mt: 'auto' }}>
                  {anillos.map((a) => (
                    <Box key={a.titulo} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
                      <Anillo parte={a.parte} />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3 }}>{a.titulo}</Typography>
                        <Typography sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.4 }}>{a.nota}</Typography>
                      </Box>
                    </Box>
                  ))}
                </Box>
              )}
            </Box>

            {conMesa && (
              <TarjetaTinta titulo="Mesa de Partes" nota="Lo que llegó y espera respuesta" cifra={porAtender} unidad="por atender" orden={2}
                alAbrir={() => navegar('/recibidos', DESDE_MENU)} etiquetaAbrir="Abrir la Mesa de Partes" rutaAbrir="/recibidos"
                filas={filasMesa.map((f) => ({ texto: f.texto, n: f.n, ruta: f.ruta, alPulsar: () => navegar(f.ruta, DESDE_MENU) }))} />
            )}

            {/* Lo de hoy: la agenda y mis tareas de hoy y vencidas (Tareas y Agenda), con el radio del mosaico. */}
            <Box sx={{ minWidth: 0, display: 'grid', gap: { xs: 1.5, sm: 2 }, alignContent: 'start', gridColumn: { md: conMesa ? '1 / -1' : 'auto', lg: 'auto' },
              '& > *': { borderRadius: '20px !important' }, ...entrada(3) }}>
              <PanelHoy compacto />
            </Box>
          </Box>
        )}

        {/* LOS MÓDULOS, en fichas compactas, y al costado lo que le toca a la persona y lo que viene. */}
        <Box sx={{ display: 'grid', alignItems: 'start', gap: { xs: 1.5, sm: 2 }, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: q.trim() ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) 360px' } }}>
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mb: 1.5, mt: { xs: 1, sm: 1.5 } }}>
              <Typography component="h3" sx={{ m: 0, fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em' }}>
                {q.trim() ? (modulos.length ? `${modulos.length} de ${todos.length} módulos` : 'Ningún módulo coincide') : 'Módulos'}
              </Typography>
              {!q.trim() && <Typography component="span" sx={{ fontSize: 13, color: 'text.secondary' }}>{todos.length} para trabajar</Typography>}
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(auto-fill, minmax(188px, 1fr))' }, gap: { xs: 1.5, sm: 2 }, mb: 3 }}>
              {modulos.map((m, i) => <TarjetaModulo key={m.id} m={m} dato={datos[m.id]} orden={i + 2} />)}
            </Box>
            <AgendaYTareasOP />
            <Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>Otros sistemas de la entidad</Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', gap: 1.5 }}>
              {SISTEMAS_EXTERNOS.map((x) => {
                const t = x.clave === 'tareas' && !x.url ? { ...x, url: urlOP || undefined } : x
                const I = ICONO_EXTERNO[t.clave]
                return (
                  <ButtonBase
                    key={t.clave}
                    onClick={() => t.url && window.open(t.url, '_blank', 'noopener')}
                    disabled={!t.url}
                    sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start', textAlign: 'left', gap: 1.25, p: 1.5, borderRadius: '16px', border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', opacity: t.url ? 1 : 0.55, '&:hover': { borderColor: PALETA.bordeFuerte, boxShadow: PALETA.sombra } }}
                  >
                    <I sx={{ color: 'text.secondary' }} />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{t.titulo}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.35 }}>{t.url ? t.texto : 'Por configurar'}</Typography>
                    </Box>
                    {t.url && <OpenInNewIcon sx={{ fontSize: 15, color: 'text.disabled' }} />}
                  </ButtonBase>
                )
              })}
            </Box>
          </Box>
          {!q.trim() && (
            <Box component="aside" aria-label="Lo que le toca y lo que viene" sx={{ minWidth: 0, display: 'grid', gap: { xs: 1.5, sm: 2 }, mt: { lg: '52px' }, '& > *': { borderRadius: '20px !important' }, ...entrada(4) }}>
              <MisTareas tareas={mias.tareas} partes={mias.partes} />
              <ResumenRecibidos />
              {/* Feriados, fechas cívicas y aniversarios (2026-10-08): lo que viene, al final de la columna. */}
              <FechasProximas />
            </Box>
          )}
        </Box>
      </Container>
    </Marco>
  )
}
