/**
 * ADMINISTRACIÓN → MOTORES (2026-12-25): los programas, paquetes y modelos que hacen el trabajo de Qillqa.
 *
 *   1. Arriba, las cifras: cuántos funcionan, cuántos piden atención y qué memoria y disco quedan libres ahora.
 *   2. La lista por grupos (primero, lo que pide atención). «Funciona» solo lo dice una prueba real de esa versión; lo
 *      instalado que nadie probó dice «Sin probar».
 *   3. Cada motor abre su ficha: quién lo usa, su licencia, su última prueba con tiempo y memoria medidos, y sus acciones
 *      (probar, apagar en Raphi, descargar el modelo que falta).
 *   4. Cuántos trabajos corren a la vez y lo evaluado que espera algo para entrar.
 * API: `/api/admin/motores` (backend/app/servicios/motores.py). Actualizar un programa no se hace desde aquí.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { FilaTeselas, ListaCatalogo, Tesela } from '@qillqa/tiqsi'
import { api } from '../../api'
import { ESCALA, OBJETIVO, PESO } from '../../diseno'
import { PALETA } from '../../paleta'
import { confirmar } from '../Dialogos'
import Tarjeta from './Tarjeta'
import { legible } from './tamanos'

type Avisar = (tipo: 'success' | 'error', texto: string) => void
type EstadoMotor = 'ok' | 'sin_probar' | 'instalado' | 'fallo' | 'falta' | 'apagado'
interface Prueba { ok: boolean; detalle: string; ms: number; pico: number; en?: string }
interface Motor {
  id: string; nombre: string; grupo: string; que: string; licencia: string; sitio: string; modulos: string[]
  nota: string | null; alternativa: string | null; esencial: boolean; apagable: boolean; apagado: boolean
  se_prueba: boolean; se_descarga: boolean; descarga_bytes: number | null; descarga: { estado: 'bajando' | 'listo' | 'fallo'; bytes?: number; error?: string } | null
  version: string; bytes: number | null; aviso: string; herramientas: { id: string; titulo: string }[]; prueba: Prueba | null; estado: EstadoMotor
}
interface Panorama {
  motores: Motor[]; pendientes: { nombre: string; para: string; falta: string }[]
  equipo: { nucleos: number; carga: number; ram: number | null; ram_libre: number | null; disco_libre: number; disco: number }
  trabajos: number; trabajos_tope: number
  errores: { operacion: string; titulo: string; motivo: string; en: string | null }[]
}
type Nuevas = Record<string, { nueva: string; avisos: string[] }>

const RUTA = '/api/admin/motores'
const ESTADOS: Record<EstadoMotor, { texto: string; color: string }> = {
  ok: { texto: 'Funciona', color: PALETA.exito }, sin_probar: { texto: 'Sin probar', color: PALETA.textoSecundario },
  fallo: { texto: 'Falló su prueba', color: PALETA.error }, falta: { texto: 'No está', color: PALETA.error },
  apagado: { texto: 'Apagado', color: PALETA.textoSecundario }, instalado: { texto: 'Instalado', color: PALETA.textoSecundario },
}
const pideAtencion = (m: Motor, n?: Nuevas) => m.estado === 'fallo' || m.estado === 'falta' || Boolean(n?.[m.id]?.avisos.length)
const mensaje = (e: unknown, otro: string) => (e instanceof Error ? e.message : otro)
const segundos = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1).replace('.', ',')} s`)
const cuando = (iso?: string) => (iso ? new Date(iso).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')

function Dato({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <Box sx={{ py: 0.75 }}>
      <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario }}>{rotulo}</Typography>
      <Typography component="div" sx={{ fontSize: ESCALA.base, overflowWrap: 'anywhere' }}>{children}</Typography>
    </Box>
  )
}

export default function Motores({ alAvisar }: { alAvisar: Avisar }) {
  const ancho = useMediaQuery('(min-width:600px)')
  const [p, setP] = useState<Panorama | null>(null)
  const [sinLeer, setSinLeer] = useState(false)
  const [nuevas, setNuevas] = useState<Nuevas>()
  const [abierto, setAbierto] = useState('')
  const [ocupado, setOcupado] = useState('')           // el id que se prueba, «mirar», «versiones» o «cambiar»
  const [avance, setAvance] = useState<{ hechos: number; total: number } | null>(null)
  const parar = useRef(false)
  // El panel crea `alAvisar` en cada pintado: por referencia, para no releer (ni cortar «Probar todos») con cada aviso.
  const avisa = useRef(alAvisar)
  avisa.current = alAvisar

  // Con `signal`, la lectura no sale de la copia local: el estado de los motores se muestra siempre recién leído.
  const leer = useCallback((actualizar = false) =>
    api<Panorama>(`${RUTA}${actualizar ? '?actualizar=true' : ''}`, { signal: new AbortController().signal }).then((x) => { setP(x); setSinLeer(false) })
      .catch((e) => { setSinLeer(true); avisa.current('error', mensaje(e, 'No se pudo leer el estado de los motores.')) }), [])
  useEffect(() => { parar.current = false; void leer(); return () => { parar.current = true } }, [leer])

  const bajando = p?.motores.some((m) => m.descarga?.estado === 'bajando')
  useEffect(() => {
    if (!bajando) return
    const t = setInterval(() => void leer(), 2000)
    return () => clearInterval(t)
  }, [bajando, leer])

  const probar = async (m: Motor) => {
    setOcupado(m.id)
    try {
      return await api<Prueba>(`${RUTA}/${m.id}/probar`, { method: 'POST' })
    } catch (e) {
      alAvisar('error', mensaje(e, 'No se pudo probar.'))
      return null
    } finally {
      setOcupado('')
    }
  }
  const probarTodos = async () => {
    const lista = (p?.motores ?? []).filter((m) => m.se_prueba && m.estado !== 'falta' && m.estado !== 'apagado')
    parar.current = false
    let fallos = 0, hechos = 0
    for (const m of lista) {                            // de a uno: cada prueba lanza un programa de verdad
      if (parar.current) break
      setAvance({ hechos, total: lista.length })
      const r = await probar(m)
      if (!r) break
      hechos += 1
      if (!r.ok) fallos += 1
    }
    setAvance(null)
    await leer(true)
    if (hechos) alAvisar(fallos ? 'error' : 'success', fallos ? `${fallos} de ${hechos} motores fallaron su prueba.` : `Los ${hechos} motores probados funcionan.`)
  }
  const cambiar = async (cuerpo: object, aviso: string) => {
    setOcupado('cambiar')
    try {
      setP(await api<Panorama>(RUTA, { method: 'PUT', body: JSON.stringify(cuerpo) }))
      alAvisar('success', aviso)
    } catch (e) {
      alAvisar('error', mensaje(e, 'No se pudo cambiar.'))
    } finally {
      setOcupado('')
    }
  }
  const alternar = async (m: Motor) => {
    const usan = m.herramientas.length === 1 ? 'una herramienta deja' : `${m.herramientas.length} herramientas dejan`
    if (!m.apagado && !(await confirmar(`¿Apagar ${m.nombre} en Raphi? ${usan[0].toUpperCase()}${usan.slice(1)} de estar disponible. No se desinstala nada.`, { aceptar: 'Apagar', peligro: true }))) return
    await cambiar({ motor: m.id, encendido: m.apagado }, `${m.nombre}: ${m.apagado ? 'encendido' : 'apagado'}.`)
  }
  const buscarVersiones = async () => {
    setOcupado('versiones')
    try {
      const n = await api<Nuevas>(`${RUTA}/versiones`, { signal: new AbortController().signal })
      setNuevas(n)
      const v = Object.values(n), graves = v.filter((x) => x.avisos.length).length, otras = v.filter((x) => x.nueva).length
      alAvisar(graves ? 'error' : 'success', graves ? `${graves} con avisos de seguridad.` : otras ? `${otras} con versión nueva; ningún aviso de seguridad.` : 'Todo al día.')
    } catch (e) {
      alAvisar('error', mensaje(e, 'No se pudo consultar.'))
    } finally {
      setOcupado('')
    }
  }
  const descargar = async (m: Motor) => {
    try {
      await api(`${RUTA}/${m.id}/descargar`, { method: 'POST' })
      await leer()
    } catch (e) {
      alAvisar('error', mensaje(e, 'No se pudo descargar.'))
    }
  }

  const items = useMemo(() => {
    const orden = [...(p?.motores ?? [])].sort((a, b) => Number(pideAtencion(b, nuevas)) - Number(pideAtencion(a, nuevas)))
    return orden.map((m) => ({
      clave: m.id, titulo: m.version ? `${m.nombre} ${m.version}` : m.nombre, descripcion: m.que,
      grupo: pideAtencion(m, nuevas) ? 'Piden atención' : m.grupo,
      meta: nuevas?.[m.id]?.avisos.length ? 'Aviso de seguridad' : ESTADOS[m.estado].texto + (nuevas?.[m.id]?.nueva ? ` · hay ${nuevas[m.id].nueva}` : ''),
    }))
  }, [p, nuevas])

  if (!p && sinLeer) return (
    <Tarjeta titulo="No se pudo leer el estado de los motores"
      accion={<Button size="small" variant="outlined" onClick={() => { setSinLeer(false); void leer() }}>Reintentar</Button>} />
  )
  if (!p) return <LinearProgress sx={{ my: 2 }} />
  const funcionan = p.motores.filter((m) => m.estado === 'ok').length
  const atencion = p.motores.filter((m) => pideAtencion(m, nuevas)).length
  const m = p.motores.find((x) => x.id === abierto)
  const e = p.equipo
  return (
    <>
      <FilaTeselas etiqueta="Resumen de los motores" minimo={160} sx={{ mb: { xs: 2, md: 2 } }}>
        <Tesela etiqueta="Funcionan" valor={`${funcionan} de ${p.motores.length}`} nota="Comprobado con una prueba real" orden={0} />
        <Tesela etiqueta="Piden atención" n={atencion} alerta={atencion > 0} nota={atencion ? 'Están al comienzo de la lista' : 'Nada pendiente'} orden={1} />
        <Tesela etiqueta="Memoria libre" valor={e.ram_libre ? legible(e.ram_libre) : 'Sin dato'} nota={e.ram ? `de ${legible(e.ram)}` : undefined}
          aviso={Boolean(e.ram_libre && e.ram_libre < 3 * 1024 ** 3)} orden={2} />
        <Tesela etiqueta="Disco libre" valor={legible(e.disco_libre)} nota={`de ${legible(e.disco)}`} aviso={e.disco_libre < 10 * 1024 ** 3} orden={3} />
        <Tesela etiqueta="Carga ahora" valor={String(e.carga).replace('.', ',')} nota={`Con ${e.nucleos} núcleos, más de ${e.nucleos} es mucha`} aviso={e.carga > e.nucleos} orden={4} />
      </FilaTeselas>

      <Tarjeta titulo="Quién hace cada trabajo" texto="Toque uno para ver quién lo usa, probarlo o apagarlo."
        sx={{ '& h3': { flex: '1 1 auto' } }}   /* en el celular los dos botones bajan de línea y el título no se aplasta */
        accion={<>
          <Button size="small" onClick={() => void buscarVersiones()} disabled={Boolean(ocupado)}>{ocupado === 'versiones' ? 'Buscando…' : 'Buscar versiones nuevas'}</Button>
          {avance
            ? <Button size="small" variant="outlined" onClick={() => { parar.current = true }}>Detener</Button>
            : <Button size="small" variant="outlined" onClick={() => void probarTodos()} disabled={Boolean(ocupado)}>Probar todos</Button>}
        </>}>
        {avance && (
          <Box sx={{ mb: 1.5 }} role="status">
            <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario, mb: 0.5 }}>
              {`Probando ${p.motores.find((x) => x.id === ocupado)?.nombre ?? ''} (${avance.hechos + 1} de ${avance.total})`}
            </Typography>
            <LinearProgress variant="determinate" value={(avance.hechos / avance.total) * 100} />
          </Box>
        )}
        <ListaCatalogo items={items} alElegir={(i) => setAbierto(i.clave)} buscar placeholder="Buscar un motor" />
      </Tarjeta>

      <Tarjeta titulo="Trabajos a la vez" texto="Cuántas conversiones de Raphi corren juntas; las demás esperan su turno. Con 1, la computadora queda libre para el resto."
        accion={
          <TextField select size="small" value={p.trabajos} disabled={Boolean(ocupado)} inputProps={{ 'aria-label': 'Trabajos a la vez' }}
            onChange={(ev) => void cambiar({ trabajos: Number(ev.target.value) }, `Raphi: ${ev.target.value} a la vez.`)}>
            {Array.from({ length: Math.max(p.trabajos_tope, p.trabajos) }, (_, k) => <MenuItem key={k + 1} value={k + 1}>{k + 1}</MenuItem>)}
          </TextField>
        } />

      <Tarjeta titulo="Errores recientes" texto={p.errores.length ? 'Los últimos trabajos de Raphi que no terminaron bien.' : 'Ningún trabajo de Raphi ha fallado.'}>
        {p.errores.length > 0 && (
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {p.errores.map((x, k) => (
              <Box component="li" key={k} sx={{ py: 1, borderTop: `1px solid ${PALETA.borde}`, '&:first-of-type': { borderTop: 0 } }}>
                <Typography sx={{ fontSize: ESCALA.base, overflowWrap: 'anywhere' }}>{x.motivo}</Typography>
                <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario }}>{[x.titulo, cuando(x.en ?? undefined)].filter(Boolean).join(' · ')}</Typography>
              </Box>
            ))}
          </Box>
        )}
      </Tarjeta>

      <Tarjeta titulo="En espera" texto="Se evaluaron y convienen, pero a cada uno le falta algo para entrar.">
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {p.pendientes.map((x) => (
            <Box component="li" key={x.nombre} sx={{ py: 1, borderTop: `1px solid ${PALETA.borde}`, '&:first-of-type': { borderTop: 0 } }}>
              <Typography sx={{ fontSize: ESCALA.base }}><Box component="span" sx={{ fontWeight: PESO.destacado }}>{x.nombre}</Box>{`: ${x.para[0].toLowerCase()}${x.para.slice(1)}`}</Typography>
              <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario }}>{x.falta}</Typography>
            </Box>
          ))}
        </Box>
      </Tarjeta>

      <Dialog open={Boolean(m)} onClose={() => setAbierto('')} fullWidth maxWidth="sm" fullScreen={!ancho}>
        {m && (
          <>
            <DialogTitle sx={{ pb: 0.5 }}>{m.nombre}
              <Typography sx={{ fontSize: ESCALA.nota, color: ESTADOS[m.estado].color, fontWeight: PESO.destacado }}>
                {ESTADOS[m.estado].texto}{m.version && <Box component="span" sx={{ fontWeight: PESO.normal, color: PALETA.textoSecundario }}>{` · versión ${m.version}`}</Box>}
              </Typography>
            </DialogTitle>
            <DialogContent>
              <Typography sx={{ mb: 1 }}>{m.que}</Typography>
              {ocupado === m.id && <LinearProgress sx={{ my: 1 }} />}
              {m.prueba && (
                <Dato rotulo={`Última prueba, ${cuando(m.prueba.en)}`}>
                  <Box component="span" sx={{ color: m.prueba.ok ? undefined : PALETA.error }}>{m.prueba.detalle}</Box>
                  <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario }}>
                    {segundos(m.prueba.ms)}{m.prueba.pico > 0 && ` · hasta ${legible(m.prueba.pico)} de memoria`}
                  </Typography>
                </Dato>
              )}
              {nuevas?.[m.id]?.nueva && <Dato rotulo="Versión nueva">{nuevas[m.id].nueva}</Dato>}
              {Boolean(nuevas?.[m.id]?.avisos.length) && <Dato rotulo="Avisos de seguridad de esta versión">{nuevas?.[m.id].avisos.join(', ')}</Dato>}
              <Dato rotulo="Lo usan">{m.modulos.join(', ')}</Dato>
              {m.herramientas.length > 0 && <Dato rotulo="Herramientas de Raphi">{m.herramientas.map((h) => h.titulo).join(', ')}</Dato>}
              {m.bytes !== null && <Dato rotulo="Ocupa">{legible(m.bytes)}</Dato>}
              <Dato rotulo="Licencia y origen">{m.licencia} · <Link href={m.sitio} target="_blank" rel="noreferrer">{m.sitio.replace('https://', '')}</Link></Dato>
              {(m.nota || m.alternativa || m.aviso) && <Dato rotulo="Conviene saber">{[m.aviso, m.nota, m.alternativa].filter(Boolean).join(' ')}</Dato>}
              {m.descarga?.estado === 'bajando' && (
                <Dato rotulo={`Descargando: ${legible(m.descarga.bytes ?? 0)} de ${legible(m.descarga_bytes ?? 0)}`}>
                  <LinearProgress variant="determinate" value={((m.descarga.bytes ?? 0) / (m.descarga_bytes || 1)) * 100} />
                </Dato>
              )}
              {m.descarga?.estado === 'fallo' && <Dato rotulo="La descarga no terminó"><Box component="span" sx={{ color: PALETA.error }}>{m.descarga.error}</Box></Dato>}
              {m.apagable && m.estado !== 'falta' && (
                <FormControlLabel sx={{ mt: 1 }} label="Encendido en Raphi" control={<Switch checked={!m.apagado} disabled={Boolean(ocupado)} onChange={() => void alternar(m)} />} />
              )}
            </DialogContent>
            <DialogActions>
              {m.estado === 'falta' && m.se_descarga && m.descarga?.estado !== 'bajando' && (
                <Button variant="contained" sx={{ minHeight: OBJETIVO.tactil }} onClick={() => void descargar(m)}>Descargar ({legible(m.descarga_bytes ?? 0)})</Button>
              )}
              {m.se_prueba && m.estado !== 'falta' && !m.apagado && (
                <Button variant="contained" disabled={Boolean(ocupado)} sx={{ minHeight: OBJETIVO.tactil }} onClick={() => void probar(m).then((r) => r && leer())}>
                  {ocupado === m.id ? 'Probando…' : 'Probar ahora'}
                </Button>
              )}
              <Button onClick={() => setAbierto('')} sx={{ minHeight: OBJETIVO.tactil }}>Cerrar</Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </>
  )
}
