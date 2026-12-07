/**
 * AGREGAR A MANO registros a la tabla de un consolidado (2026-11-10; un asesor: «una opción para agregar más CUI con solo
 * poner el código del CUI; se agrega a la tabla con todos sus datos y se ordena automáticamente»). Una sola línea: el
 * código y «Agregar». Lo resuelve el módulo dueño de la fuente (`POST /api/consolidados/agregar`): si hace falta algo más
 * (crear la ficha con los datos del MEF y revisar su lugar, su monto y su Presupuesto, o marcar de interés uno de otra
 * región) lo dice aquí mismo y espera el «Agregar» de la persona. El id que vuelve va a `agregados` de la configuración.
 *
 * VARIOS A LA VEZ (2026-11-10, con la relación del asesor en un Word): se escriben separados por comas o se pegan, también
 * filas copiadas de un cuadro, con su monto (`codigosPegados`). Se agregan uno tras otro; los que piden confirmación se
 * muestran de a uno («Agregar» u «Omitir»), el año del Presupuesto escrito en uno pasa a los siguientes y al final queda
 * el resumen, con lo que no se pudo agregar y por qué.
 */
import { useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import AddIcon from '@mui/icons-material/Add'
import { api } from '../../api'
import { codigosPegados, type CodigoPegado } from '../../consolidados'

interface Respuesta { estado: 'listo' | 'confirmar' | 'error'; id?: string; mensaje: string; pedir?: { clave: string; etiqueta: string; valor: string }[] }
interface Pendiente { item: CodigoPegado; respuesta: Respuesta; resto: CodigoPegado[] }
interface Resumen { agregados: number; yaEstaban: number; total: number; errores: string[]; omitidos: string[] }

/** «De 27: 12 agregados, 14 ya estaban en la tabla, 1 con error.» */
function textoResumen(t: Resumen): string {
  const partes = [t.agregados ? `${t.agregados} ${t.agregados === 1 ? 'agregado' : 'agregados'}` : 'ninguno agregado',
    t.yaEstaban ? `${t.yaEstaban} ya ${t.yaEstaban === 1 ? 'estaba' : 'estaban'} en la tabla` : '',
    t.errores.length ? `${t.errores.length} con error` : ''].filter(Boolean)
  return `De ${t.total}: ${partes.join(', ')}.`
}

/** Lo que se escribe una vez y vale para los siguientes de la misma tanda. */
const FIJOS = ['presupuesto_propuesto']

export default function Agregar({ fuente, etiqueta, presentes, alAgregar, alAvisar }: {
  fuente: string
  /** Qué se escribe («CUI»). */
  etiqueta: string
  /** Los ids que la tabla ya tiene (para decir que ya estaba). */
  presentes: string[]
  alAgregar: (id: string) => void
  alAvisar: (texto: string, error?: boolean) => void
}) {
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [pendiente, setPendiente] = useState<Pendiente | null>(null)
  const [extra, setExtra] = useState<Record<string, string>>({})
  const [avance, setAvance] = useState<{ hecho: number; total: number } | null>(null)
  const [resumen, setResumen] = useState<Resumen | null>(null)
  // La última versión de lo que llega del anfitrión (la configuración cambia con cada agregado de la tanda).
  const agregarRef = useRef(alAgregar)
  agregarRef.current = alAgregar
  const presentesRef = useRef(presentes)
  presentesRef.current = presentes
  const tanda = useRef<Resumen>({ agregados: 0, yaEstaban: 0, total: 0, errores: [], omitidos: [] })
  const fijos = useRef<Record<string, string>>({})

  const pedir = (item: CodigoPegado, confirmar: boolean, datos: Record<string, string>) =>
    api<Respuesta>('/api/consolidados/agregar', { method: 'POST', body: JSON.stringify({ fuente, texto: item.codigo, confirmar, extra: datos }) })

  const terminar = () => {
    const t = tanda.current
    setAvance(null); setPendiente(null); setExtra({})
    if (t.total === 1) return      // uno solo: su aviso o su error ya se dijeron
    setResumen({ ...t })
    alAvisar(textoResumen(t))
  }

  /** Agrega uno tras otro hasta el primero que pide confirmación (o hasta el final). */
  const seguir = async (cola: CodigoPegado[]) => {
    setOcupado(true)
    try {
      for (let i = 0; i < cola.length; i++) {
        const item = cola[i]
        setAvance({ hecho: tanda.current.total - cola.length + i + 1, total: tanda.current.total })
        let r: Respuesta
        try {
          r = await pedir(item, false, { ...fijos.current, ...item.extra })
        } catch (e) {
          r = { estado: 'error', mensaje: e instanceof Error ? e.message : 'No se pudo agregar.' }
        }
        if (r.estado === 'listo' && r.id) {
          // Lo que ya está en la tabla no se marca como agregado a mano (no hace falta y llenaría la tabla de «quitar»).
          if (presentesRef.current.includes(r.id)) tanda.current.yaEstaban++
          else { agregarRef.current(r.id); tanda.current.agregados++ }
          if (tanda.current.total === 1) alAvisar(presentesRef.current.includes(r.id) ? `Ya estaba en la tabla: ${r.mensaje.replace(/ agregad[oa].*$/, '')}` : r.mensaje)
        } else if (r.estado === 'confirmar') {
          setPendiente({ item, respuesta: r, resto: cola.slice(i + 1) })
          setExtra(Object.fromEntries((r.pedir ?? []).map((p) => [p.clave, p.valor])))
          return
        } else {
          tanda.current.errores.push(`${item.codigo}: ${r.mensaje || 'no se pudo agregar'}`)
          if (tanda.current.total === 1) setError(r.mensaje || 'No se pudo agregar.')
        }
      }
      terminar()
    } finally {
      setOcupado(false)
    }
  }

  const empezar = (fuenteTexto: string) => {
    const cola = codigosPegados(fuenteTexto)
    if (!cola.length) { setError(`No hay ningún código de ${etiqueta} en lo escrito.`); return }
    tanda.current = { agregados: 0, yaEstaban: 0, total: cola.length, errores: [], omitidos: [] }
    fijos.current = {}
    setError(''); setResumen(null); setTexto('')
    void seguir(cola)
  }

  const confirmar = async () => {
    if (!pendiente) return
    setOcupado(true)
    try {
      const r = await pedir(pendiente.item, true, extra)
      if (r.estado === 'listo' && r.id) {
        agregarRef.current(r.id)
        tanda.current.agregados++
        for (const k of FIJOS) if (extra[k]) fijos.current[k] = extra[k]
        if (tanda.current.total === 1) alAvisar(r.mensaje)
      } else if (r.estado === 'confirmar') {
        // Falta algo (el departamento): sigue a la vista con el aviso.
        setPendiente({ ...pendiente, respuesta: r })
        return
      } else {
        tanda.current.errores.push(`${pendiente.item.codigo}: ${r.mensaje || 'no se pudo agregar'}`)
        if (tanda.current.total === 1) setError(r.mensaje || 'No se pudo agregar.')
      }
    } catch (e) {
      tanda.current.errores.push(`${pendiente.item.codigo}: ${e instanceof Error ? e.message : 'no se pudo agregar'}`)
    } finally {
      setOcupado(false)
    }
    const resto = pendiente.resto
    setPendiente(null)
    void seguir(resto)
  }
  const omitir = () => {
    if (!pendiente) return
    tanda.current.omitidos.push(pendiente.item.codigo)
    const resto = pendiente.resto
    setPendiente(null)
    void seguir(resto)
  }
  const cancelarTodo = () => {
    if (pendiente) tanda.current.omitidos.push(pendiente.item.codigo, ...pendiente.resto.map((x) => x.codigo))
    terminar()
  }

  const enCurso = Boolean(pendiente || avance)
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Box component="form" onSubmit={(e) => { e.preventDefault(); empezar(texto) }} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
        <TextField size="small" value={texto} onChange={(e) => { setTexto(e.target.value); setError('') }}
          // Pegar filas de un cuadro: el campo de una línea perdería los saltos y los tabuladores; se leen del portapapeles.
          onPaste={(e) => {
            const pegado = e.clipboardData.getData('text')
            if (/[\n\t]/.test(pegado.trim())) { e.preventDefault(); empezar(pegado) }
          }}
          placeholder={`Agregar ${etiqueta}: escriba o pegue uno o varios códigos`} error={Boolean(error)} helperText={error || undefined}
          disabled={enCurso}
          inputProps={{ 'aria-label': `Códigos de ${etiqueta} que se agregan a la tabla`, maxLength: 4000 }}
          sx={{ flex: '1 1 auto', maxWidth: { sm: 420 } }} />
        <Button type="submit" variant="outlined" disabled={!texto.trim() || ocupado || enCurso} sx={{ flexShrink: 0, minHeight: 40 }}
          startIcon={ocupado && !pendiente ? <CircularProgress size={16} /> : <AddIcon />}>Agregar</Button>
      </Box>
      {avance && avance.total > 1 && (
        <Typography variant="caption" color="text.secondary">{pendiente ? `${avance.hecho} de ${avance.total}: falta su confirmación` : `Agregando ${avance.hecho} de ${avance.total}…`}</Typography>
      )}
      {/* Lo que falta para agregarlo: el porqué en una línea y, si hace falta, los datos que la persona completa. */}
      {pendiente && (
        <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1.5, p: 1.5, display: 'flex', flexDirection: 'column', gap: 1.25, bgcolor: 'background.paper' }}>
          <Typography variant="body2">{pendiente.respuesta.mensaje}</Typography>
          {(pendiente.respuesta.pedir ?? []).length > 0 && (
            <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' } }}>
              {(pendiente.respuesta.pedir ?? []).map((p, i) => (
                <TextField key={p.clave} size="small" label={p.etiqueta} value={extra[p.clave] ?? ''} autoFocus={i === 0 && !p.valor}
                  onChange={(e) => setExtra({ ...extra, [p.clave]: e.target.value })} />
              ))}
            </Box>
          )}
          <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            {pendiente.resto.length > 0 && <Button color="inherit" onClick={cancelarTodo} disabled={ocupado} sx={{ mr: 'auto' }}>Parar aquí</Button>}
            <Button onClick={tanda.current.total > 1 ? omitir : cancelarTodo} disabled={ocupado}>{tanda.current.total > 1 ? 'Omitir' : 'Cancelar'}</Button>
            <Button variant="contained" onClick={() => void confirmar()} disabled={ocupado}
              startIcon={ocupado ? <CircularProgress size={16} color="inherit" /> : undefined}>Agregar</Button>
          </Box>
        </Box>
      )}
      {resumen && (resumen.errores.length > 0 || resumen.omitidos.length > 0) && (
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="caption" color="text.secondary" component="div">
              {textoResumen(resumen)}{resumen.omitidos.length ? ` Omitidos: ${resumen.omitidos.join(', ')}.` : ''}
            </Typography>
            {resumen.errores.map((e) => <Typography key={e} variant="caption" color="error" component="div">{e}</Typography>)}
          </Box>
          <Button size="small" color="inherit" onClick={() => setResumen(null)}>Cerrar</Button>
        </Box>
      )}
    </Box>
  )
}
