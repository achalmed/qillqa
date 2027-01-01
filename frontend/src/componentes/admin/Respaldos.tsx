/**
 * ADMINISTRACIÓN → DATOS Y ALMACENAMIENTO → RESPALDOS (2026-11-23, Edison). Tres tarjetas:
 *   - Programa: si el SSD está conectado y cuánto le queda, cuándo fue el último respaldo programado y cómo terminó, y la
 *     política (hora, frecuencia, cuántos diarios, semanales y mensuales) que se guarda y se aplica al temporizador real.
 *   - Respaldos: la lista (fecha, programado o a mano, tamaño, si se verificó), con «Verificar», descargar cada archivo,
 *     los pasos para restaurarlo en la instancia de prueba y «Borrar» (escribiendo su nombre; nunca el último válido).
 *     «Respaldar ahora» y «Probar sin escribir» lanzan respaldar.sh en segundo plano y muestran su registro.
 * Restaurar producción no es un botón: se hace a mano, con la API detenida (docs/decisiones.md, 2026-11-23).
 * API: `/api/admin/almacenamiento/respaldos*` (servicios/respaldos.py).
 */
import { useCallback, useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import LinearProgress from '@mui/material/LinearProgress'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import BackupOutlinedIcon from '@mui/icons-material/BackupOutlined'
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined'
import { api, descargarArchivo } from '../../api'
import { ESCALA, PESO } from '../../diseno'
import { PALETA } from '../../paleta'
import { confirmar, pedirTexto } from '../Dialogos'
import Tarjeta from './Tarjeta'
import { legible } from './tamanos'

type Avisar = (tipo: 'success' | 'error', texto: string) => void
interface Respaldo {
  nombre: string; fecha: string | null; etiqueta: string; clase: string; tipo: string; bytes: number; archivos: string[]
  donde: string; completo: boolean; verificacion: { ok: boolean; en: string; por?: string } | null
}
interface Politica { hora: string; frecuencia: string; diarios: number; semanales: number; mensuales: number }
interface Trabajo { estado: string; inicio: string; fin: string; codigo: number | null; simular: boolean; lineas: string[] }
interface Programador { disponible: boolean; activo: boolean; habilitado: boolean; proxima: string; ultima: string; ultimo_codigo: string; politica_aplicada: boolean }
interface Datos {
  respaldos: Respaldo[]; disco: { montado: boolean; libre: number; total: number }; programador: Programador
  politica: Politica; frecuencias: string[]; trabajo: Trabajo; ultimo_valido: string[]; sobran: string[]
}
const FRECUENCIA: Record<string, string> = { diaria: 'Cada día', cada_12_horas: 'Cada 12 horas', semanal: 'Cada domingo', apagada: 'Apagado' }
const fecha = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'sin fecha')
const mensaje = (e: unknown, otro: string) => (e instanceof Error ? e.message : otro)

export default function Respaldos({ alAvisar }: { alAvisar: Avisar }) {
  const [d, setD] = useState<Datos | null>(null)
  const [pol, setPol] = useState<Politica | null>(null)
  const [pasos, setPasos] = useState<{ nombre: string; pasos: string[] } | null>(null)
  const [ocupado, setOcupado] = useState('')
  const leer = useCallback(() => {
    api<Datos>('/api/admin/almacenamiento/respaldos').then((r) => { setD(r); setPol((p) => p ?? r.politica) })
      .catch((e) => alAvisar('error', mensaje(e, 'No se pudieron leer los respaldos.')))
  }, [alAvisar])
  useEffect(leer, [leer])
  // Mientras corre uno, su registro se pone al día cada 2 s.
  useEffect(() => {
    if (d?.trabajo.estado !== 'corriendo') return
    const t = window.setInterval(() => {
      api<Trabajo>('/api/admin/almacenamiento/respaldos-trabajo').then((tr) => {
        setD((x) => (x ? { ...x, trabajo: tr } : x))
        if (tr.estado !== 'corriendo') leer()
      }).catch(() => {})
    }, 2000)
    return () => window.clearInterval(t)
  }, [d?.trabajo.estado, leer])

  const crear = async (simular: boolean) => {
    if (!simular && !(await confirmar('¿Respaldar ahora todas las bases en el SSD? Tarda menos de un minuto y no detiene Qillqa.', { aceptar: 'Respaldar ahora' }))) return
    try {
      const tr = await api<Trabajo>('/api/admin/almacenamiento/respaldos', { method: 'POST', body: JSON.stringify({ simular }) })
      setD((x) => (x ? { ...x, trabajo: tr } : x))
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo lanzar el respaldo.')) }
  }
  const verificar = async (r: Respaldo) => {
    setOcupado(r.nombre)
    try {
      const v = await api<{ ok: boolean; detalle: { archivo: string; ok: boolean; motivo: string }[] }>(`/api/admin/almacenamiento/respaldos/${encodeURIComponent(r.nombre)}/verificar`, { method: 'POST' })
      const malos = v.detalle.filter((x) => !x.ok)
      alAvisar(v.ok ? 'success' : 'error', v.ok ? `${r.nombre}: entero (${v.detalle.length} archivos).` : `${r.nombre}: ${malos.map((x) => `${x.archivo}: ${x.motivo}`).join('; ')}`)
      leer()
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo verificar.')) } finally { setOcupado('') }
  }
  const borrar = async (r: Respaldo) => {
    const escrito = await pedirTexto(`Para borrar para siempre «${r.nombre}» (${legible(r.bytes)}), escriba su nombre:`, { aceptar: 'Borrar' })
    if (escrito === null) return
    try {
      await api(`/api/admin/almacenamiento/respaldos/${encodeURIComponent(r.nombre)}/borrar`, { method: 'POST', body: JSON.stringify({ escrito }) })
      alAvisar('success', `Borrado: ${r.nombre}.`)
      leer()
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo borrar.')) }
  }
  const verPasos = async (r: Respaldo) => {
    try {
      const p = await api<{ pasos: string[] }>(`/api/admin/almacenamiento/respaldos/${encodeURIComponent(r.nombre)}/restaurar`)
      setPasos({ nombre: r.nombre, pasos: p.pasos })
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudieron armar los pasos.')) }
  }
  const descargar = async (r: Respaldo, archivo: string) => {
    try {
      await descargarArchivo(`/api/admin/almacenamiento/respaldos/${encodeURIComponent(r.nombre)}/archivos/${encodeURIComponent(archivo)}`, `${r.nombre}_${archivo}`)
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo descargar.')) }
  }
  const guardarPolitica = async (aplicar: boolean) => {
    if (!pol) return
    if (aplicar && !(await confirmar(`¿Aplicar al programador? ${FRECUENCIA[pol.frecuencia]}${pol.frecuencia === 'apagada' ? '' : ` a las ${pol.hora}`}; se guardan ${pol.diarios} diarios, ${pol.semanales} semanales y ${pol.mensuales} mensuales. Lo que sobre se borra después de cada respaldo programado.`, { aceptar: 'Aplicar' }))) return
    try {
      const r = await api<{ mensaje: string; aplicado: boolean }>('/api/admin/almacenamiento/respaldos-politica', { method: 'PUT', body: JSON.stringify({ ...pol, aplicar }) })
      alAvisar(r.aplicado || !aplicar ? 'success' : 'error', r.mensaje)
      leer()
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo guardar.')) }
  }

  if (!d || !pol) return <LinearProgress sx={{ my: 2 }} />
  const t = d.trabajo
  const numero = (k: 'diarios' | 'semanales' | 'mensuales', etiqueta: string, max: number) => (
    <TextField size="small" type="number" label={etiqueta} value={pol[k]} inputProps={{ min: 0, max }}
      onChange={(e) => setPol({ ...pol, [k]: Math.max(0, Math.min(max, Number(e.target.value) || 0)) })} />
  )
  return (
    <>
      <Tarjeta icono={<ScheduleOutlinedIcon />} titulo="Programa de los respaldos"
        texto={d.disco.montado ? `SSD conectado: quedan ${legible(d.disco.libre)} libres de ${legible(d.disco.total)}.` : 'El SSD de respaldos no está conectado: no se puede respaldar (nunca se respalda en la laptop).'}>
        {d.programador.disponible && (
          <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario, mb: 1.5 }}>
            {d.programador.activo ? `Próximo: ${d.programador.proxima || 'sin fecha'}.` : 'El programador está apagado.'}
            {d.programador.ultima ? ` Último: ${d.programador.ultima}, ${d.programador.ultimo_codigo === '0' ? 'terminó bien' : `falló (código ${d.programador.ultimo_codigo})`}.` : ''}
            {d.programador.politica_aplicada ? ' Rige la política de aquí.' : ' La hora y los días que se guardan rigen desde Waqaychay.'}
          </Typography>
        )}
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 1.25 }}>
          <TextField select size="small" label="Frecuencia" value={pol.frecuencia} onChange={(e) => setPol({ ...pol, frecuencia: e.target.value })}>
            {d.frecuencias.map((f) => <MenuItem key={f} value={f}>{FRECUENCIA[f] ?? f}</MenuItem>)}
          </TextField>
          <TextField size="small" type="time" label="Hora" value={pol.hora} disabled={pol.frecuencia === 'apagada'} onChange={(e) => setPol({ ...pol, hora: e.target.value })} InputLabelProps={{ shrink: true }} />
          {numero('diarios', 'Diarios', 90)}
          {numero('semanales', 'Semanales', 52)}
          {numero('mensuales', 'Mensuales', 36)}
        </Box>
        <Box sx={{ display: 'flex', gap: 1, mt: 1.5, flexWrap: 'wrap' }}>
          <Button size="small" variant="contained" onClick={() => void guardarPolitica(true)}>Aplicar al programador</Button>
          <Button size="small" onClick={() => void guardarPolitica(false)}>Solo guardar</Button>
        </Box>
        {d.sobran.length > 0 && (
          <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, mt: 1 }}>
            Con la política guardada sobrarían {d.sobran.length}: {d.sobran.join(', ')}. Se borran solos después del próximo respaldo programado, si la política rige.
          </Typography>
        )}
      </Tarjeta>

      <Tarjeta icono={<BackupOutlinedIcon />} titulo="Respaldos" texto="Las bases de datos de Qillqa y de cada módulo, con sus sumas de comprobación."
        accion={<>
          <Button size="small" disabled={t.estado === 'corriendo' || !d.disco.montado} onClick={() => void crear(true)}>Probar sin escribir</Button>
          <Button size="small" variant="contained" disabled={t.estado === 'corriendo' || !d.disco.montado} onClick={() => void crear(false)}>Respaldar ahora</Button>
        </>}>
        {t.estado && (
          <Alert severity={t.estado === 'falló' ? 'error' : t.estado === 'listo' ? 'success' : 'info'} sx={{ mb: 1.5 }}>
            {t.estado === 'corriendo' ? `${t.simular ? 'Probando' : 'Respaldando'}… ` : t.estado === 'listo' ? `${t.simular ? 'Prueba terminada' : 'Respaldo terminado'}. ` : `Falló (código ${t.codigo}). `}
            {t.lineas.length > 0 && <Box component="pre" sx={{ m: 0, mt: 0.5, fontSize: ESCALA.pequeno, whiteSpace: 'pre-wrap' }}>{t.lineas.join('\n')}</Box>}
          </Alert>
        )}
        {d.respaldos.length === 0 && <Typography variant="body2" color="text.secondary">{d.disco.montado ? 'Aún no hay respaldos.' : 'Sin el SSD no se ven los respaldos.'}</Typography>}
        {d.respaldos.map((r) => {
          const ultimo = d.ultimo_valido.includes(r.nombre)
          return (
            <Box key={r.nombre} sx={{ py: 1, borderTop: '1px solid', borderColor: PALETA.borde }}>
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'baseline', flexWrap: 'wrap' }}>
                <Typography sx={{ fontSize: ESCALA.base, fontWeight: PESO.destacado, flex: 1, minWidth: 0 }}>{fecha(r.fecha)}</Typography>
                <Typography sx={{ fontSize: ESCALA.base }}>{legible(r.bytes)}</Typography>
              </Box>
              <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario }}>
                {r.clase === 'a mano' ? `A mano: ${r.etiqueta}` : 'Programado'} · {r.tipo} · {r.donde}
                {' · '}{!r.completo ? 'incompleto (sin sumas)' : r.verificacion ? (r.verificacion.ok ? `verificado el ${fecha(r.verificacion.en)}` : 'con fallas en su verificación') : 'sin verificar'}
                {ultimo ? ' · el último válido' : ''}
              </Typography>
              <Box sx={{ display: 'flex', gap: 0.5, mt: 0.5, flexWrap: 'wrap' }}>
                <Button size="small" disabled={ocupado === r.nombre} onClick={() => void verificar(r)}>Verificar</Button>
                <Button size="small" onClick={() => void verPasos(r)}>Restaurar en prueba</Button>
                {r.archivos.filter((a) => a.endsWith('.sql') || a.endsWith('.gz')).map((a) => (
                  <Button key={a} size="small" color="inherit" sx={{ color: 'text.secondary' }} onClick={() => void descargar(r, a)}>{a.replace('base_de_datos', 'base').replace('.sql', '')}</Button>
                ))}
                {!ultimo && <Button size="small" color="error" sx={{ ml: 'auto' }} onClick={() => void borrar(r)}>Borrar</Button>}
              </Box>
              {pasos?.nombre === r.nombre && (
                <Alert severity="info" sx={{ mt: 1 }} onClose={() => setPasos(null)}>
                  Restaurar no es un botón: estos pasos lo cargan en la instancia de PRUEBA (qillqa_prueba) para revisarlo. Producción se restaura a mano, con la API detenida.
                  <Box component="pre" sx={{ m: 0, mt: 1, fontSize: ESCALA.pequeno, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{pasos.pasos.join('\n')}</Box>
                </Alert>
              )}
            </Box>
          )
        })}
      </Tarjeta>
    </>
  )
}
