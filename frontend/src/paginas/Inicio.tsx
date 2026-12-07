/**
 * INICIO — el MENÚ PRINCIPAL: la entrada al sistema (Edison 2026-10-01: «lo
 * primero que deben visualizar debe ser el menú principal, no directamente
 * Gestión Documental»). Antes era una página aparte (/inicio) y la entrada
 * era la bandeja.
 *
 * En la columna lateral, lo que le toca a la persona hoy (agenda, tareas, recibidos) y las próximas fechas; en la
 * principal, cada módulo con
 * sus accesos directos (las opciones marcadas como acción en
 * `navegacion.ts`), y al final los otros sistemas de la entidad, que se abren
 * en pestaña nueva con la dirección del `.env` (nada de la entidad en el
 * código). En el celular los módulos van uno bajo otro, con los accesos a la
 * mano del pulgar.
 */
import { PerchaQinti } from '../componentes/qinti/Qinti'
import FechasProximas from '../componentes/FechasProximas'
import { ResumenRecibidos, type ResumenEntradas } from '@qillqa/punku/publico'
import { PanelHoy } from '@qillqa/minka/publico'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import Container from '@mui/material/Container'
import ButtonBase from '@mui/material/ButtonBase'
import Chip from '@mui/material/Chip'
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

function TarjetaModulo({ m, dato }: { m: Modulo; dato?: string }) {
  const navegar = useNavigate()
  const Icono = m.icono
  const accesos = (ACCESOS[m.id] ?? []).map((r) => m.opciones.find((o) => o.ruta === r)).filter(Boolean) as Modulo['opciones']
  return (
    // Subrejilla (Edison 2026-11-14, «alinear por favor»): cada tarjeta ocupa dos filas de la rejilla de módulos, el texto
    // y los accesos; así los accesos de toda una fila empiezan a la misma altura aunque una descripción sea más larga o
    // una tarjeta lleve su dato («152 por atender…»). Sin accesos, la segunda fila queda vacía.
    <Box
      sx={{
        display: 'grid', gridTemplateRows: 'subgrid', gridRow: 'span 2', rowGap: 0, borderRadius: 2.5, border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', overflow: 'hidden',
        transition: 'border-color .15s, box-shadow .15s', '&:hover': { borderColor: PALETA.bordeFuerte, boxShadow: PALETA.sombra },
      }}
    >
      <ButtonBase onClick={() => navegar(m.ruta, DESDE_MENU)} sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-start', textAlign: 'left', gap: 1.5, p: 2 }}>
        <Box sx={{ width: 44, height: 44, borderRadius: 2.5, flexShrink: 0, display: 'grid', placeItems: 'center', bgcolor: PALETA.superficieMedia, color: 'text.primary' }}>
          <Icono sx={{ fontSize: 26 }} />
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography sx={{ fontWeight: 600, fontSize: 16, flex: 1 }}>{m.nombre}</Typography>
            <ChevronRightIcon sx={{ color: 'text.disabled' }} />
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, lineHeight: 1.45 }}>{m.descripcion}</Typography>
          {/* El dato de la tarjeta, en una línea tenue (2026-11-14: nada de pastillas para los datos). */}
          {dato && <Typography sx={{ mt: 0.75, fontSize: 13, fontWeight: 600, color: 'text.secondary' }}>{dato}</Typography>}
        </Box>
      </ButtonBase>
      {accesos.length > 0 ? (
        // Los accesos empiezan donde empieza el título, no bajo el ícono (Edison 2026-10-06): 16 px de
        // margen + 44 del ícono + 12 de separación.
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, alignContent: 'start', pl: '72px', pr: 2, pb: 1.5, pt: 0 }}>
          {accesos.map((o) => {
            const I = o.icono
            return (
              <Chip
                key={o.ruta}
                size="small"
                icon={<I sx={{ fontSize: '17px !important' }} />}
                label={o.etiqueta}
                // Todos delineados (2026-11-14, Von Restorff): en el Inicio no hay una acción principal, y diez
                // botones rellenos competían entre sí; la acción se distingue por su texto, no por el relleno.
                variant="outlined"
                onClick={() => navegar(o.ruta, DESDE_MENU)}
                sx={{ height: 30, fontSize: 13, px: 0.25 }}
              />
            )
          })}
        </Box>
      ) : <Box />}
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
      sx={{ border: '1px solid', borderColor: PALETA.borde, borderRadius: '10px', bgcolor: 'background.paper', overflow: 'hidden', pb: 0.5 }}>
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
    if (moduloActivo('chat')) api<{ total: number }>('/api/chat/no-leidos').then((r) => setChatSinLeer(r.total)).catch(() => {})
    if (moduloActivo('recibidos')) api<ResumenEntradas>('/api/entradas/resumen').then(setRecibidos).catch(() => {})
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
  const modulos = modulosVisibles().filter((m) => m.id !== 'inicio')

  return (
    <Marco modulo="inicio" fondo={PALETA.fondo}>
      {/* Desde el 2026-11-14 (Edison: «llevar esas tres cajas a la parte derecha y organizarlas»): la columna principal
          es del saludo y los módulos; la lateral (360 px fija desde 900 px) junta lo que informa, por urgencia: lo de
          hoy arriba (Agenda, Mis tareas, lo de los proyectos, la Mesa de Partes con sus vencidos) y abajo las Próximas
          fechas. En la tableta y el celular la lateral baja ANTES de los módulos, en una sola columna: lo de hoy, primero. */}
      <Container maxWidth={false} sx={{ maxWidth: 1480, py: { xs: 2, sm: 3 }, px: { xs: 2, sm: 3 },
        display: 'grid', alignItems: 'start', columnGap: 4, rowGap: { xs: 2, sm: 2.5, md: 0 },
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 340px', lg: 'minmax(0, 1fr) 360px' },
        // La columna de hoy empieza a ras de las tarjetas de los módulos (2026-11-24, Edison): el saludo y el rótulo van aparte.
        gridTemplateAreas: { xs: '"saludo" "hoy" "rotulo" "modulos"', md: '"saludo saludo" "rotulo rotulo" "modulos hoy"' } }}>
        {/* 2026-10-06: sin subtítulo «Elija un módulo…»: la página lo muestra sola. */}
        <Box sx={{ gridArea: 'saludo', display: 'flex', alignItems: 'center', gap: 1.5, mb: { md: 1.5 } }}>
          <Typography component="h2" sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 600, lineHeight: 1.3, minWidth: 0 }}>
            {nombre ? `${saludo}, ${nombre}` : saludo}
          </Typography>
          <PerchaQinti />
        </Box>
        <Typography variant="subtitle2" component="h3" sx={{ gridArea: 'rotulo', mb: { xs: -1, sm: -1.5, md: 1 } }}>Módulos</Typography>
        <Box component="aside" aria-label="Lo de hoy" sx={{ gridArea: 'hoy', minWidth: 0, display: 'grid', gap: 1.5 }}>
          {/* Tareas y Agenda (2026-10-06): la agenda de hoy y mis tareas de hoy y vencidas. */}
          <PanelHoy compacto />
          <MisTareas tareas={mias.tareas} partes={mias.partes} />
          <ResumenRecibidos />
          {/* Feriados, fechas cívicas y aniversarios (2026-10-08): lo que viene, al final de la columna. */}
          <FechasProximas />
        </Box>
        <Box sx={{ gridArea: 'modulos', minWidth: 0 }}>
          {/* Fluida: cuantas tarjetas de 280 px quepan (una en el celular, dos en la tableta, tres en pantalla ancha). */}
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', gap: 1.5, mb: 3 }}>
            {modulos.map((m) => <TarjetaModulo key={m.id} m={m} dato={datos[m.id]} />)}
          </Box>
          <AgendaYTareasOP />
          <Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>Otros sistemas de la entidad</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', gap: 1.25 }}>
            {SISTEMAS_EXTERNOS.map((x) => {
              const t = x.clave === 'tareas' && !x.url ? { ...x, url: urlOP || undefined } : x
              const I = ICONO_EXTERNO[t.clave]
              return (
                <ButtonBase
                  key={t.clave}
                  onClick={() => t.url && window.open(t.url, '_blank', 'noopener')}
                  disabled={!t.url}
                  sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start', textAlign: 'left', gap: 1.25, p: 1.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', opacity: t.url ? 1 : 0.55, '&:hover': { borderColor: PALETA.bordeFuerte, boxShadow: PALETA.sombra } }}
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
      </Container>
    </Marco>
  )
}
