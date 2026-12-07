/**
 * ADMINISTRACIÓN → CENTRO DE CONTROL (2026-11-14, Edison: «no quiero ver resúmenes simples… algo más pro, interactivo,
 * intuitivo… un centro de control de todo el sistema Qillqa»). Reemplaza las cinco cifras del Resumen (2026-10-18).
 *
 *   Estado general   una línea con el peor semáforo y «Actualizar»; se refresca solo cada 30 s con la pestaña a la vista.
 *   Salud            API, base, edición simultánea, bot, disco y la web, cada uno con su semáforo y su detalle
 *                    (`GET /api/admin/salud`, servicios/salud.py; el bot, `GET /api/admin/bot`; la web, el uso).
 *   Pide atención    cada pendiente con su acción directa: atender una clave, reanudar el bot, retirar el aviso…
 *   Módulos          su interruptor aquí mismo (el mismo de la sección Módulos: useCambioModulo).
 *   Ahora            quién está en línea y en qué módulo (`GET /api/uso/cuentas`, el estado real).
 *   Actividad        vistas de los últimos 7 días, los últimos eventos del sistema y los últimos errores de la web.
 *
 * Nada se calcula dos veces: cada bloque lee la API que ya sirve a su sección y lleva a ella en un toque.
 */
import { useCallback, useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import RefreshIcon from '@mui/icons-material/Refresh'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { api } from '../../api'
import type { EstadoModulo } from '../../modulos'
import { MODULOS } from '../../navegacion'
import { ESCALA, OBJETIVO, PESO, RADIO } from '../../diseno'
import { PALETA } from '../../paleta'
import { confirmar } from '../Dialogos'
import type { SolicitudClave, UsuarioAdmin } from './Cuentas'
import { useCambioModulo } from './Modulos'

type Avisar = (tipo: 'success' | 'error', texto: string) => void
type Semaforo = 'ok' | 'aviso' | 'fallo'

interface Salud {
  estado: Semaforo
  api: { estado: Semaforo; version: string; commit: string | null; arranque: string }
  base: { estado: Semaforo; responde: boolean; ms: number | null; tamano_mb: number | null; conexiones: number | null; postgres: string | null }
  colab: { estado: Semaforo; puerto: number; ms: number | null }
  disco: { estado: Semaforo; libre_gb: number | null; total_gb: number | null; usado_pct: number | null }
}
interface Bot {
  disponible: boolean
  motivo: string
  estado: { activo: boolean; lee_el_grupo: boolean; pausado: boolean; pausado_en: string; errores: { en: string; descripcion: string }[]; cola: number; ultimo_envio: { en?: string } } | null
}
interface Cuenta { id: number; nombre: string; estado: 'en_linea' | 'ausente' | 'desconectado'; ultimo_modulo: string; aparato: string; errores_hoy: number; vistas_hoy: number }
interface UsoResumen { por_dia: { dia: string; vistas: number; personas: number }[]; errores_total: number; errores: { momento: string; usuario: string; modulo: string; detalle: string }[] }
interface Evento { id: number; que: string; acciones: unknown[] | null; creado_en: string | null }

/** Lectura fresca: el centro de control nunca se sirve de la caché de lecturas. */
const leer = <T,>(ruta: string) => api<T>(ruta, { signal: new AbortController().signal })
const COLOR: Record<Semaforo, string> = { ok: PALETA.exito, aviso: PALETA.aviso, fallo: PALETA.error }
const nombreModulo = (id: string) => MODULOS.find((m) => m.id === id)?.nombre ?? (id === 'inicio' ? 'Inicio' : id)

/** «hace 5 min», «hace 3 h», «ayer», o la fecha. */
function hace(iso?: string | null): string {
  if (!iso) return ''
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const s = Math.max(0, (Date.now() - t) / 1000)
  if (s < 60) return 'hace un momento'
  if (s < 3600) return `hace ${Math.round(s / 60)} min`
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`
  if (s < 172800) return 'ayer'
  return new Date(iso).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })
}

function Punto({ estado, tam = 8 }: { estado: Semaforo; tam?: number }) {
  return <Box component="span" aria-hidden sx={{ width: tam, height: tam, borderRadius: '50%', bgcolor: COLOR[estado], flexShrink: 0, display: 'inline-block' }} />
}

/** Un bloque del centro: título, una acción de texto a la derecha que lleva a su sección, y su contenido. */
function Panel({ titulo, ir, rotuloIr = 'Abrir', children, sx }: { titulo: string; ir?: () => void; rotuloIr?: string; children: React.ReactNode; sx?: object }) {
  return (
    <Box component="section" aria-label={titulo} sx={{ border: `1px solid ${PALETA.borde}`, borderRadius: `${RADIO.tarjeta}px`, bgcolor: PALETA.superficie, p: { xs: 1.5, sm: 2 }, minWidth: 0, ...sx }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, minHeight: OBJETIVO.minimo }}>
        <Typography component="h3" sx={{ fontSize: ESCALA.destacado, fontWeight: PESO.destacado, flex: 1, minWidth: 0 }}>{titulo}</Typography>
        {ir && (
          <Button size="small" onClick={ir} endIcon={<ChevronRightIcon />} sx={{ minHeight: OBJETIVO.minimo, color: PALETA.textoSecundario, textTransform: 'none' }}>{rotuloIr}</Button>
        )}
      </Box>
      {children}
    </Box>
  )
}

/** Un indicador de salud: semáforo, nombre, valor y detalle; si lleva a algo, es un botón. */
function Indicador({ estado, nombre, valor, detalle, alTocar }: { estado: Semaforo | null; nombre: string; valor: string; detalle?: string; alTocar?: () => void }) {
  const cuerpo = (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, width: '100%' }}>
        {estado ? <Punto estado={estado} /> : <Punto estado="ok" tam={0} />}
        <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario, flex: 1, minWidth: 0 }} noWrap>{nombre}</Typography>
        {alTocar && <ChevronRightIcon sx={{ fontSize: 18, color: PALETA.textoTenue }} />}
      </Box>
      <Typography sx={{ fontSize: ESCALA.destacado, fontWeight: PESO.destacado, color: PALETA.texto, mt: 0.5, overflowWrap: 'anywhere' }}>{valor}</Typography>
      {detalle && <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, overflowWrap: 'anywhere' }}>{detalle}</Typography>}
    </>
  )
  const sx = {
    display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-start', textAlign: 'left', minWidth: 0,
    p: 1.5, borderRadius: `${RADIO.control}px`, border: `1px solid ${PALETA.borde}`, bgcolor: PALETA.superficie, minHeight: 88,
  } as const
  if (!alTocar) return <Box sx={sx}>{cuerpo}</Box>
  return <ButtonBase onClick={alTocar} sx={{ ...sx, '&:hover': { borderColor: PALETA.bordeFuerte, bgcolor: PALETA.velo } }}>{cuerpo}</ButtonBase>
}

interface Pendiente { clave: string; estado: Semaforo; texto: string; detalle?: string; accion?: { rotulo: string; hacer: () => void } }

function FilaPendiente({ p }: { p: Pendiente }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minHeight: OBJETIVO.tactil, py: 0.75, borderTop: `1px solid ${PALETA.borde}`, '&:first-of-type': { borderTop: 0 } }}>
      <Punto estado={p.estado} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: ESCALA.base, fontWeight: PESO.destacado, overflowWrap: 'anywhere' }}>{p.texto}</Typography>
        {p.detalle && <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, overflowWrap: 'anywhere' }}>{p.detalle}</Typography>}
      </Box>
      {p.accion && (
        <Button size="small" variant="outlined" onClick={p.accion.hacer} sx={{ flexShrink: 0, minHeight: OBJETIVO.minimo, textTransform: 'none' }}>{p.accion.rotulo}</Button>
      )}
    </Box>
  )
}

/** Las vistas de cada día en barras tenues, con el día debajo. */
function Barras({ dias }: { dias: UsoResumen['por_dia'] }) {
  const ultimos = dias.slice(-7)
  const maximo = Math.max(1, ...ultimos.map((d) => d.vistas))
  if (ultimos.length === 0) return <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario }}>Sin uso registrado esta semana.</Typography>
  return (
    <Box role="img" aria-label={`Vistas por día: ${ultimos.map((d) => `${d.dia} ${d.vistas}`).join(', ')}`}
      sx={{ display: 'grid', gridTemplateColumns: `repeat(${ultimos.length}, minmax(0, 1fr))`, gap: 0.75, alignItems: 'end', height: 96 }}>
      {ultimos.map((d) => {
        const fecha = new Date(`${d.dia}T12:00:00`)
        return (
          <Box key={d.dia} title={`${d.vistas} vistas, ${d.personas} persona(s)`} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5, height: '100%', justifyContent: 'flex-end', minWidth: 0 }}>
            <Typography sx={{ fontSize: ESCALA.mini, color: PALETA.textoSecundario }}>{d.vistas}</Typography>
            <Box sx={{ width: '100%', maxWidth: 28, height: `${Math.max(4, (d.vistas / maximo) * 56)}px`, bgcolor: PALETA.veloFuerte, borderRadius: `${RADIO.pequeno / 2}px` }} />
            <Typography sx={{ fontSize: ESCALA.mini, color: PALETA.textoSecundario }}>{fecha.toLocaleDateString('es-PE', { weekday: 'short' }).replace('.', '')}</Typography>
          </Box>
        )
      })}
    </Box>
  )
}

export default function Resumen({ usuarios, solicitudes, modulos, alCambiarModulos, alIr, alAvisar }: {
  usuarios: UsuarioAdmin[]
  solicitudes: SolicitudClave[]
  modulos: EstadoModulo[] | null
  alCambiarModulos: (l: EstadoModulo[]) => void
  alIr: (seccion: string) => void
  alAvisar: Avisar
}) {
  const [salud, setSalud] = useState<Salud | null>(null)
  const [bot, setBot] = useState<Bot | null>(null)
  const [cuentas, setCuentas] = useState<Cuenta[]>([])
  const [uso, setUso] = useState<UsoResumen | null>(null)
  const [eventos, setEventos] = useState<Evento[]>([])
  const [aviso, setAviso] = useState<string | null>(null)
  const [reglas, setReglas] = useState<{ activas: number; total: number } | null>(null)
  const [leido, setLeido] = useState<Date | null>(null)
  const [leyendo, setLeyendo] = useState(false)
  const { alternar } = useCambioModulo(alCambiarModulos, alAvisar)

  const cargar = useCallback(async () => {
    setLeyendo(true)
    await Promise.allSettled([
      leer<Salud>('/api/admin/salud').then(setSalud).catch(() => setSalud(null)),
      leer<Bot>('/api/admin/bot').then(setBot).catch(() => setBot(null)),
      leer<Cuenta[]>('/api/uso/cuentas').then(setCuentas).catch(() => setCuentas([])),
      leer<UsoResumen>('/api/uso/resumen?dias=7').then(setUso).catch(() => setUso(null)),
      leer<{ eventos: Evento[] }>('/api/reglas/historial?limite=6').then((r) => setEventos(r.eventos)).catch(() => setEventos([])),
      leer<{ anuncio: { texto: string } | null }>('/api/anuncios/vigente').then((r) => setAviso(r.anuncio?.texto ?? null)).catch(() => setAviso(null)),
      leer<{ reglas: { activa: boolean }[] }>('/api/reglas').then((r) => setReglas({ activas: r.reglas.filter((x) => x.activa).length, total: r.reglas.length })).catch(() => setReglas(null)),
    ])
    setLeido(new Date())
    setLeyendo(false)
  }, [])

  useEffect(() => {
    void cargar()
    // Cada 30 s mientras la pestaña está a la vista: un centro de control que no se mueve no controla nada.
    const reloj = window.setInterval(() => { if (document.visibilityState === 'visible') void cargar() }, 30_000)
    return () => window.clearInterval(reloj)
  }, [cargar])

  const reanudarBot = async () => {
    try {
      await api('/api/admin/bot/pausa', { method: 'POST', body: JSON.stringify({ pausado: false }) })
      alAvisar('success', 'Bot reanudado.')
      void cargar()
    } catch (e) { alAvisar('error', e instanceof Error ? e.message : 'No se pudo reanudar.') }
  }
  const retirarAviso = async () => {
    if (!(await confirmar('¿Retirar el aviso de la pantalla de todos?', { aceptar: 'Retirar' }))) return
    try {
      await api('/api/anuncios/retirar', { method: 'POST' })
      setAviso(null)
      alAvisar('success', 'Aviso retirado.')
    } catch (e) { alAvisar('error', e instanceof Error ? e.message : 'No se pudo retirar.') }
  }

  // --- indicadores -----------------------------------------------------------------------------------------------------
  const b = bot?.estado
  const botSemaforo: Semaforo | null = !bot ? null : !bot.disponible || !b || !b.activo ? 'aviso' : b.pausado || b.errores.length || b.cola ? 'aviso' : 'ok'
  const enLinea = cuentas.filter((c) => c.estado === 'en_linea')
  const ausentes = cuentas.filter((c) => c.estado === 'ausente')
  const erroresHoy = cuentas.reduce((n, c) => n + c.errores_hoy, 0)
  const webSemaforo: Semaforo = erroresHoy > 5 ? 'fallo' : erroresHoy > 0 ? 'aviso' : 'ok'

  // --- pendientes, cada uno con su acción ------------------------------------------------------------------------------
  const activas = usuarios.filter((u) => u.activo)
  const temporales = activas.filter((u) => u.debe_cambiar_clave)
  const datos = activas.filter((u) => u.datos_pendientes)
  const apagados = (modulos ?? []).filter((m) => !m.efectivo)
  const pendientes: Pendiente[] = [
    ...(salud === null && leido ? [{ clave: 'salud', estado: 'aviso' as Semaforo, texto: 'No se pudo leer la salud del servidor', detalle: 'La API respondió sin el centro de control: puede estar sin reiniciar tras una actualización.' }] : []),
    ...(salud && !salud.base.responde ? [{ clave: 'base', estado: 'fallo' as Semaforo, texto: 'La base de datos no responde', detalle: 'Nada se guarda hasta que vuelva; mirar qillqa-db-1.' }] : []),
    ...(salud?.colab.estado === 'fallo' ? [{ clave: 'colab', estado: 'fallo' as Semaforo, texto: 'La edición simultánea está caída', detalle: `Nadie escribe a la vez en Proyectos de ley hasta relanzarla (puerto ${salud.colab.puerto}, iniciar.sh).` }] : []),
    ...(salud && salud.disco.estado !== 'ok' ? [{ clave: 'disco', estado: salud.disco.estado, texto: `Quedan ${salud.disco.libre_gb ?? '?'} GB libres en el disco`, detalle: 'Vaciar la papelera o mover respaldos antes de que falte espacio para compilar.' }] : []),
    ...(solicitudes.length ? [{ clave: 'olvido', estado: 'aviso' as Semaforo, texto: `${solicitudes.length} ${solicitudes.length === 1 ? 'persona olvidó' : 'personas olvidaron'} su contraseña`, detalle: solicitudes.map((s) => s.nombre_usuario).join(', '), accion: { rotulo: 'Atender', hacer: () => alIr('cuentas') } }] : []),
    ...(salud?.base.responde && salud.base.estado === 'aviso' ? [{ clave: 'lenta', estado: 'aviso' as Semaforo, texto: `La base tarda ${salud.base.ms} ms en responder`, detalle: 'Puede haber consultas trabadas; si sigue, reiniciar la API fuera de horario.' }] : []),
    ...(bot && (!bot.disponible || (b && !b.activo)) ? [{ clave: 'bot-apagado', estado: 'aviso' as Semaforo, texto: 'El bot de Telegram está apagado', detalle: bot.motivo || 'Falta su token en el .env del servidor.', accion: { rotulo: 'Ver', hacer: () => alIr('bot') } }] : []),
    ...(b?.pausado ? [{ clave: 'pausa', estado: 'aviso' as Semaforo, texto: 'El bot de Telegram está en pausa', detalle: `Desde ${hace(b.pausado_en)}; no sale nada al grupo.`, accion: { rotulo: 'Reanudar', hacer: () => void reanudarBot() } }] : []),
    ...(b && b.errores.length ? [{ clave: 'bot-errores', estado: 'aviso' as Semaforo, texto: `El bot tuvo ${b.errores.length} error(es) al enviar`, detalle: b.errores[0]?.descripcion, accion: { rotulo: 'Ver', hacer: () => alIr('bot') } }] : []),
    ...(b && b.cola ? [{ clave: 'cola', estado: 'aviso' as Semaforo, texto: `${b.cola} mensaje(s) esperan salir a Telegram`, accion: { rotulo: 'Ver', hacer: () => alIr('bot') } }] : []),
    ...(erroresHoy ? [{ clave: 'web', estado: webSemaforo, texto: `${erroresHoy} error(es) de la web hoy`, detalle: uso?.errores[0]?.detalle, accion: { rotulo: 'Ver', hacer: () => alIr('uso') } }] : []),
    ...(datos.length ? [{ clave: 'datos', estado: 'aviso' as Semaforo, texto: `${datos.length} cuenta(s) con datos por confirmar`, detalle: datos.map((u) => u.nombre_completo).join(', '), accion: { rotulo: 'Ver', hacer: () => alIr('cuentas') } }] : []),
    ...(temporales.length ? [{ clave: 'temporal', estado: 'aviso' as Semaforo, texto: `${temporales.length} cuenta(s) con clave temporal`, detalle: temporales.map((u) => u.nombre_completo).join(', '), accion: { rotulo: 'Ver', hacer: () => alIr('cuentas') } }] : []),
    ...(aviso ? [{ clave: 'aviso', estado: 'ok' as Semaforo, texto: 'Hay un aviso en la pantalla de todos', detalle: `«${aviso}»`, accion: { rotulo: 'Retirar', hacer: () => void retirarAviso() } }] : []),
  ]
  // El estado general sale de lo que pide atención: un semáforo que no está en verde siempre tiene su fila y su acción.
  const general: Semaforo = pendientes.some((p) => p.estado === 'fallo') ? 'fallo' : pendientes.some((p) => p.estado === 'aviso') ? 'aviso' : 'ok'

  return (
    <Box sx={{ display: 'grid', gap: { xs: 1.5, sm: 2 } }}>
      {/* Estado general: una frase, el semáforo y «Actualizar». */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, flexWrap: 'wrap' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, flex: { xs: '1 1 100%', sm: '1 1 auto' }, minWidth: 0 }}>
          <Punto estado={general} tam={10} />
          <Typography component="p" sx={{ fontSize: { xs: ESCALA.destacado, sm: ESCALA.titulo }, fontWeight: PESO.destacado, minWidth: 0 }}>
            {general === 'ok' ? 'Todo funciona' : general === 'aviso' ? 'Funciona, con algo que mirar' : 'Algo no funciona'}
          </Typography>
        </Box>
        <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, ml: { xs: 'auto', sm: 0 } }}>{leido ? `Leído ${leido.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Leyendo…'}</Typography>
        <Button size="small" startIcon={<RefreshIcon />} onClick={() => void cargar()} disabled={leyendo} sx={{ minHeight: OBJETIVO.minimo, textTransform: 'none' }}>Actualizar</Button>
      </Box>

      {/* Salud: seis indicadores. */}
      <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))', lg: 'repeat(6, minmax(0, 1fr))' } }}>
        <Indicador estado={salud?.api.estado ?? null} nombre="API" valor={salud ? `v${salud.api.version}` : '…'}
          detalle={salud ? `Arrancó ${hace(salud.api.arranque)}${salud.api.commit ? ` · ${salud.api.commit}` : ''}` : undefined} />
        <Indicador estado={salud?.base.estado ?? null} nombre="Base de datos" valor={salud ? (salud.base.responde ? `${salud.base.ms} ms` : 'No responde') : '…'}
          detalle={salud?.base.responde ? `${salud.base.tamano_mb} MB · ${salud.base.conexiones} conexiones` : undefined} />
        <Indicador estado={salud?.colab.estado ?? null} nombre="Edición simultánea" valor={salud ? (salud.colab.estado === 'ok' ? 'Activa' : 'Caída') : '…'}
          detalle={salud ? `Puerto ${salud.colab.puerto}` : undefined} />
        <Indicador estado={botSemaforo} nombre="Bot de Telegram" alTocar={() => alIr('bot')}
          valor={!bot ? '…' : !b ? 'Sin datos' : b.pausado ? 'En pausa' : b.activo ? 'Encendido' : 'Apagado'}
          detalle={b ? (b.ultimo_envio?.en ? `Último envío ${hace(b.ultimo_envio.en)}` : 'Sin envíos desde el reinicio') : bot?.motivo} />
        <Indicador estado={salud?.disco.estado ?? null} nombre="Disco" valor={salud?.disco.libre_gb != null ? `${salud.disco.libre_gb} GB libres` : '…'}
          detalle={salud?.disco.usado_pct != null ? `${salud.disco.usado_pct} % usado de ${salud.disco.total_gb} GB` : undefined} />
        <Indicador estado={webSemaforo} nombre="Web" alTocar={() => alIr('uso')} valor={`${enLinea.length} en línea`}
          detalle={erroresHoy ? `${erroresHoy} error(es) hoy` : 'Sin errores hoy'} />
      </Box>

      <Box sx={{ display: 'grid', gap: { xs: 1.5, sm: 2 }, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 3fr) minmax(0, 2fr)' }, alignItems: 'start' }}>
        <Box sx={{ display: 'grid', gap: { xs: 1.5, sm: 2 }, minWidth: 0 }}>
          <Panel titulo="Pide atención">
            {pendientes.length === 0 ? (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minHeight: OBJETIVO.tactil }}>
                <Punto estado="ok" />
                <Typography sx={{ fontSize: ESCALA.base, color: PALETA.textoSecundario }}>Nada pendiente.</Typography>
              </Box>
            ) : pendientes.map((p) => <FilaPendiente key={p.clave} p={p} />)}
          </Panel>

          <Panel titulo="Actividad de la semana" ir={() => alIr('uso')} rotuloIr="Uso">
            <Barras dias={uso?.por_dia ?? []} />
            <Typography component="h4" sx={{ fontSize: ESCALA.nota, fontWeight: PESO.destacado, color: PALETA.textoSecundario, mt: 2, mb: 0.5 }}>Lo último que hizo el sistema solo</Typography>
            {eventos.length === 0 && <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario }}>Sin eventos.</Typography>}
            {eventos.map((e) => (
              <Box key={e.id} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 1, alignItems: 'baseline', py: 0.5, borderTop: `1px solid ${PALETA.borde}` }}>
                <Typography sx={{ fontSize: ESCALA.nota, overflowWrap: 'anywhere' }}>{e.que}{e.acciones?.length ? <Box component="span" sx={{ color: PALETA.textoSecundario }}>{` · ${e.acciones.length} acción(es)`}</Box> : null}</Typography>
                <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, whiteSpace: 'nowrap' }}>{hace(e.creado_en)}</Typography>
              </Box>
            ))}
            {reglas && (
              <Button size="small" onClick={() => alIr('reglas')} endIcon={<ChevronRightIcon />} sx={{ mt: 1, minHeight: OBJETIVO.minimo, textTransform: 'none', color: PALETA.textoSecundario }}>
                {reglas.activas} de {reglas.total} reglas encendidas
              </Button>
            )}
          </Panel>
        </Box>

        <Box sx={{ display: 'grid', gap: { xs: 1.5, sm: 2 }, minWidth: 0 }}>
          <Panel titulo={`Ahora en Qillqa · ${enLinea.length}`} ir={() => alIr('uso')} rotuloIr="Cuentas">
            {enLinea.length + ausentes.length === 0 && <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario }}>Nadie conectado.</Typography>}
            {[...enLinea, ...ausentes].slice(0, 8).map((c) => (
              <Box key={c.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 36, borderTop: `1px solid ${PALETA.borde}`, '&:first-of-type': { borderTop: 0 } }}>
                <Box component="span" aria-hidden sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: c.estado === 'en_linea' ? PALETA.exito : PALETA.apagado, flexShrink: 0 }} />
                <Typography sx={{ fontSize: ESCALA.base, flex: 1, minWidth: 0 }} noWrap>{c.nombre}</Typography>
                <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, flexShrink: 0 }} noWrap>{c.estado === 'ausente' ? 'Ausente' : c.ultimo_modulo ? nombreModulo(c.ultimo_modulo) : ''}</Typography>
              </Box>
            ))}
          </Panel>

          <Panel titulo={modulos ? `Módulos · ${modulos.length - apagados.length} de ${modulos.length}` : 'Módulos'} ir={() => alIr('modulos')} rotuloIr="Mensajes">
            {(modulos ?? []).map((m) => (
              <Box key={m.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: OBJETIVO.tactil, borderTop: `1px solid ${PALETA.borde}`, '&:first-of-type': { borderTop: 0 } }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontSize: ESCALA.base, color: m.efectivo ? PALETA.texto : PALETA.textoSecundario }} noWrap>{m.nombre}</Typography>
                  {m.activo && !m.efectivo && <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.aviso }}>Necesita {modulos?.find((x) => x.id === m.requiere)?.nombre ?? m.requiere}</Typography>}
                </Box>
                <Switch size="small" checked={m.activo} onChange={() => void alternar(m)} inputProps={{ 'aria-label': `${m.activo ? 'Apagar' : 'Encender'} ${m.nombre}` }} />
              </Box>
            ))}
          </Panel>
        </Box>
      </Box>
    </Box>
  )
}
