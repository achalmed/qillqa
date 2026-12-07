/**
 * AGREGAR O CAMBIAR UN PROMPT DEL EQUIPO (2026-11-10; fase 6 del plan de los filtros). Edison eligió guardarlo en la base de
 * Qillqa (tabla `prompts_propios`, `POST/PUT /api/pegar/propios`): la categoría, el nombre, la finalidad, el texto y la
 * pantalla donde se usa. Mientras se escribe, avisa si ya hay uno parecido en el catálogo (`POST /api/pegar/propios/parecidos`)
 * para no duplicar; si lo hay, el botón dice «Guardar de todos modos». Celular primero: a pantalla completa en el celular.
 */
import { useEffect, useState } from 'react'
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField, Typography, useMediaQuery } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { api, ErrorApi } from '../../api'
import { PALETA } from '../../paleta'
import { BORRADOR_VACIO, MODULO, PANTALLAS, faltaEnBorrador, type BorradorPrompt } from './facetasPrompts'

interface Parecido { clave: string; nombre: string; categoria: string; modulo: string; motivo: string }

export default function EditorPrompt({ abierto, propioId, categorias, alCerrar, alGuardar }: {
  abierto: boolean
  /** El id del prompt del equipo que se cambia; sin él, se agrega uno nuevo. */
  propioId?: number
  categorias: { clave: string; nombre: string }[]
  alCerrar: () => void
  alGuardar: (nombre: string, nuevo: boolean) => void
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [b, setB] = useState<BorradorPrompt>(BORRADOR_VACIO)
  const [parecidos, setParecidos] = useState<Parecido[]>([])
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [intento, setIntento] = useState(false)
  const nombreCat = Object.fromEntries(categorias.map((c) => [c.clave, c.nombre]))

  // Al abrir: vacío, o lo guardado del que se cambia.
  useEffect(() => {
    if (!abierto) return
    setError(''); setParecidos([]); setIntento(false)
    if (!propioId) { setB(BORRADOR_VACIO); return }
    // `titulo` es el nombre del prompt; `nombre`, el del archivo que se descarga (la forma de `GET /api/pegar/prompt/{tipo}`).
    api<BorradorPrompt & { titulo: string }>(`/api/pegar/propios/${propioId}`)
      .then((p) => setB({ categoria: p.categoria, nombre: p.titulo ?? '', finalidad: p.finalidad ?? '', texto: p.texto ?? '', ruta: p.ruta ?? '' }))
      .catch((e) => setError(e instanceof Error ? e.message : 'No se pudo abrir el prompt.'))
  }, [abierto, propioId])

  // Los parecidos, medio segundo después de dejar de escribir.
  useEffect(() => {
    if (!abierto || !(b.nombre.trim() || b.finalidad.trim() || b.texto.trim())) { setParecidos([]); return }
    const t = setTimeout(() => {
      api<{ parecidos: Parecido[] }>('/api/pegar/propios/parecidos', {
        method: 'POST', body: JSON.stringify({ nombre: b.nombre, finalidad: b.finalidad, texto: b.texto, excepto: propioId ? `propio:${propioId}` : '' }),
      }).then((r) => setParecidos(r.parecidos)).catch(() => undefined)
    }, 500)
    return () => clearTimeout(t)
  }, [abierto, b.nombre, b.finalidad, b.texto, propioId])

  const falta = faltaEnBorrador(b)
  const poner = (k: keyof BorradorPrompt) => (e: { target: { value: string } }) => setB((x) => ({ ...x, [k]: e.target.value }))
  const guardar = async () => {
    setIntento(true)
    if (falta.length) return
    setGuardando(true); setError('')
    try {
      await api(propioId ? `/api/pegar/propios/${propioId}` : '/api/pegar/propios', {
        method: propioId ? 'PUT' : 'POST', body: JSON.stringify({ ...b, aun_asi: parecidos.length > 0 }),
      })
      alGuardar(b.nombre.trim(), !propioId)
    } catch (e) {
      const d = e instanceof ErrorApi ? (e.detalle as { codigo?: string; parecidos?: Parecido[] } | undefined) : undefined
      if (d?.codigo === 'parecidos' && d.parecidos) setParecidos(d.parecidos)
      else setError(e instanceof Error ? e.message : 'No se pudo guardar.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Dialog open={abierto} onClose={guardando ? undefined : alCerrar} fullScreen={celular} fullWidth maxWidth="md"
      PaperProps={{ sx: { borderRadius: celular ? 0 : 3 } }}>
      <DialogTitle sx={{ pb: 0.5 }}>{propioId ? 'Cambiar el prompt' : 'Agregar un prompt del equipo'}</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.75, pt: '8px !important' }}>
        <Typography variant="body2" color="text.secondary">Se guarda en Qillqa y aparece en el catálogo como «Del equipo».</Typography>
        <Box sx={{ display: 'grid', gap: 1.75, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
          <TextField select label="Categoría" value={b.categoria} onChange={poner('categoria')} required
            error={intento && !b.categoria} helperText={intento && !b.categoria ? 'Elija una categoría.' : undefined}>
            {categorias.map((c) => <MenuItem key={c.clave} value={c.clave}>{c.nombre}</MenuItem>)}
          </TextField>
          <TextField select label="Dónde se usa" value={b.ruta} onChange={poner('ruta')}>
            <MenuItem value=""><em>En ninguna pantalla en particular</em></MenuItem>
            {PANTALLAS.map((p) => <MenuItem key={p.ruta} value={p.ruta}>{p.nombre}</MenuItem>)}
          </TextField>
        </Box>
        <TextField label="Nombre" value={b.nombre} onChange={poner('nombre')} required inputProps={{ maxLength: 200 }}
          error={intento && !b.nombre.trim()} helperText={intento && !b.nombre.trim() ? 'Póngale un nombre.' : undefined} />
        <TextField label="Finalidad" value={b.finalidad} onChange={poner('finalidad')} inputProps={{ maxLength: 1000 }}
          placeholder="Qué hace, en una línea" />
        <TextField label="Texto del prompt" value={b.texto} onChange={poner('texto')} required multiline minRows={celular ? 10 : 12} maxRows={24}
          error={intento && !b.texto.trim()} helperText={intento && !b.texto.trim() ? 'Pegue o escriba el prompt.' : undefined}
          InputProps={{ sx: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13 } }} />
        {parecidos.length > 0 && (
          <Box role="status" sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 1.25 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {parecidos.length === 1 ? 'Ya hay uno parecido; vea si sirve antes de agregar otro:' : 'Ya hay prompts parecidos; vea si sirven antes de agregar otro:'}
            </Typography>
            {parecidos.map((p) => (
              <Typography key={p.clave} variant="body2" sx={{ py: 0.25 }}>
                {p.nombre}
                <Box component="span" sx={{ color: PALETA.textoTenue }}> · {[nombreCat[p.categoria] ?? p.categoria, MODULO[p.modulo] ?? p.modulo, p.motivo].filter(Boolean).join(' · ')}</Box>
              </Typography>
            ))}
          </Box>
        )}
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button color="inherit" onClick={alCerrar} disabled={guardando}>Cancelar</Button>
        <Button variant="contained" disableElevation onClick={() => void guardar()} disabled={guardando}>
          {guardando ? 'Guardando…' : parecidos.length ? 'Guardar de todos modos' : 'Guardar'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
