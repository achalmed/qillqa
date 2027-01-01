/**
 * ¿QUIÉN VE ESTO? (2026-12-24): busca en las funciones, competencias, normas y procedimientos cargados y responde con
 * el órgano que lo tiene a cargo y la cita que lo sustenta. Sirve para saber a quién dirigir un oficio o un pedido de
 * información. Solo encuentra lo que está cargado: lo dice cuando no hay nada.
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import CloseIcon from '@mui/icons-material/Close'
import { Buscador, Segmentado } from '@qillqa/tiqsi/estilo'
import { api } from '../../../api'
import { citaDe, marcaDe, type Hecho } from './conocimiento'

type Resultado = Hecho & { institucion: string; entidad: string; entidad_id: number | null; fuente: string }
type Ambito = 'todo' | 'funciones' | 'normas' | 'procedimientos'
const CLASES: Record<Ambito, string> = {
  todo: '', funciones: 'funcion,competencia,atribucion,sistema', normas: 'norma', procedimientos: 'procedimiento,servicio,proceso,documento',
}

export default function BuscarCompetencias({ abierto, alCerrar, alAbrir }: {
  abierto: boolean
  alCerrar: () => void
  alAbrir: (institucionId: number) => void
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [q, setQ] = useState('')
  const [ambito, setAmbito] = useState<Ambito>('todo')
  // Con lo que se buscó: mientras llega lo nuevo no se enseña lo anterior, que un toque abriría otro órgano.
  const [hallado, setHallado] = useState<{ de: string; lista: Resultado[]; total: number } | null>(null)
  const [buscando, setBuscando] = useState(false)

  const pedido = q.trim().length < 3 ? '' : `${ambito}|${q.trim()}`
  const res = hallado?.de === pedido ? hallado.lista : null
  const total = hallado?.de === pedido ? hallado.total : 0

  useEffect(() => {
    if (!abierto) return
    const texto = q.trim()
    if (!pedido) return
    let vivo = true
    const t = window.setTimeout(() => {
      setBuscando(true)
      api<{ resultados: Resultado[]; total?: number }>(`/api/directorio/conocimiento/buscar?q=${encodeURIComponent(texto)}${CLASES[ambito] ? `&clase=${CLASES[ambito]}` : ''}`)
        .then((r) => { if (vivo) { setHallado({ de: pedido, lista: r.resultados, total: r.total ?? 0 }) } })
        .catch(() => { if (vivo) setHallado({ de: pedido, lista: [], total: 0 }) })
        .finally(() => { if (vivo) setBuscando(false) })
    }, 300)
    return () => { vivo = false; window.clearTimeout(t) }
  }, [q, ambito, abierto, pedido])

  return (
    <Dialog open={abierto} onClose={alCerrar} maxWidth="md" fullWidth fullScreen={celular} PaperProps={{ sx: celular ? {} : { height: '80vh' } }}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', pb: 1 }}>
        <Box sx={{ flex: 1 }}>¿Quién ve esto?</Box>
        <IconButton onClick={alCerrar} aria-label="Cerrar"><CloseIcon /></IconButton>
      </DialogTitle>
      <Box sx={{ px: 3, pb: 1.5, display: 'grid', gap: 1 }}>
        <Buscador valor={q} alCambiar={setQ} placeholder="Un tema, una función o una norma: viáticos, deuda pública, Ley 27444" autoFocus />
        <Segmentado etiqueta="Dónde buscar" valor={ambito} alElegir={setAmbito}
          opciones={[{ v: 'todo', t: 'Todo' }, { v: 'funciones', t: 'Funciones' }, { v: 'normas', t: 'Base legal' }, { v: 'procedimientos', t: 'Procedimientos' }]} />
      </Box>
      {buscando && <LinearProgress />}
      <DialogContent dividers sx={{ pt: 1 }}>
        {!!res?.length && total > res.length && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 1, pb: 0.5 }}>Lo más cercano de cada órgano: {res.length} de {total}. Con otra palabra se afina.</Typography>
        )}
        {res === null && pedido ? (
          <Typography variant="body2" color="text.secondary">Buscando…</Typography>
        ) : res === null ? (
          <Typography variant="body2" color="text.secondary">Busca en lo que está cargado de cada institución. La respuesta trae el órgano y el artículo que lo dice.</Typography>
        ) : res.length === 0 ? (
          <Typography variant="body2" color="text.secondary">Nada de lo cargado dice «{q.trim()}». Puede que la institución competente aún no tenga su reglamento cargado.</Typography>
        ) : res.map((h) => (
            <ButtonBase key={h.id} onClick={() => { alAbrir(h.institucion_id); alCerrar() }}
              sx={{ display: 'block', width: '100%', textAlign: 'left', py: 1, px: 1, borderRadius: '10px', borderTop: '1px solid', borderColor: 'divider', '&:first-of-type': { borderTop: 'none' }, '&:hover': { bgcolor: 'action.hover' } }}>
              <Box sx={{ fontSize: 14, fontWeight: 600, overflowWrap: 'anywhere' }}>
                {h.institucion}
                {h.entidad && h.entidad_id !== h.institucion_id && <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary' }}> · {h.entidad}</Box>}
              </Box>
              <Box sx={{ fontSize: 13, lineHeight: 1.45, mt: 0.25, overflowWrap: 'anywhere' }}>{marcaDe(h.clave)} {h.titulo && h.texto ? `${h.titulo}: ` : ''}{h.texto || h.titulo}</Box>
              <Box sx={{ fontSize: 12, color: 'text.secondary', mt: 0.25 }}>
                {citaDe(h)}{h.fuente ? ` · ${h.fuente}` : ''}
                {h.calidad !== 'extraido' && <Box component="span" sx={{ fontWeight: 600, color: 'warning.dark' }}> · {h.calidad === 'inferido' ? 'Inferido' : 'Por verificar'}</Box>}
              </Box>
            </ButtonBase>
        ))}
      </DialogContent>
    </Dialog>
  )
}
