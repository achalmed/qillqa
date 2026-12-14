/**
 * RECIENTES de Prensa (2026-11-21, Edison: «quiero una sección de recientes aquí»): lo último trabajado en el estudio
 * (piezas, fotos, formatos y marcos, videos) en una cuadrícula, de lo más nuevo a lo más viejo; un toque lo abre en su
 * editor. Los datos los da Ruray (`GET /api/piezas/editor/api/recientes`, bajo la cookie del editor de piezas, que se
 * pide antes) y la mezcla vive en ../recientesPrensa.ts. Las piezas muestran la miniatura que el editor guarda al
 * trabajar; lo que aún no la tiene, el icono de su editor.
 */
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Alert, Box, Button, ButtonBase, CircularProgress, Tab, Tabs, Typography } from '@mui/material'
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined'
import { FICHA_MENOR, FranjaTitulo, VacioFicha, aTinta, entrada } from '@qillqa/tiqsi'
import DashboardCustomizeOutlinedIcon from '@mui/icons-material/DashboardCustomizeOutlined'
import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined'
import CropOutlinedIcon from '@mui/icons-material/CropOutlined'
import MovieFilterOutlinedIcon from '@mui/icons-material/MovieFilterOutlined'
import { api } from '../api'
import { PALETA } from '../paleta'
import { ESCALA, PESO } from '../diseno'
import { haceCuanto } from './EquipoEnLinea'
import { NOMBRE_TIPO, PREFIJO_PIEZAS, recientes, type DatosRecientes, type TipoReciente } from '../recientesPrensa'

const ICONO = { pieza: DashboardCustomizeOutlinedIcon, foto: AutoFixHighOutlinedIcon, medio: CropOutlinedIcon, video: MovieFilterOutlinedIcon }

const FILTROS: { valor: TipoReciente | 'todo'; etiqueta: string }[] = [
  { valor: 'todo', etiqueta: 'Todo' },
  { valor: 'pieza', etiqueta: 'Piezas' },
  { valor: 'foto', etiqueta: 'Fotos' },
  { valor: 'medio', etiqueta: 'Formatos y marcos' },
  { valor: 'video', etiqueta: 'Videos' },
]

export default function RecientesPrensa() {
  const navegar = useNavigate()
  const [datos, setDatos] = useState<DatosRecientes | null>(null)
  const [error, setError] = useState('')
  const [filtro, setFiltro] = useState<TipoReciente | 'todo'>('todo')
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        // La lista vive bajo la cookie del editor de piezas: primero su sesión (la misma que abre su pantalla).
        await api(PREFIJO_PIEZAS + 'sesion', { method: 'POST', body: '{}' })
        const r = await fetch(PREFIJO_PIEZAS + 'api/recientes', { credentials: 'same-origin', cache: 'no-store' })
        if (!r.ok) throw new Error(r.status === 404 ? 'Esta lista llega con la próxima actualización del servidor.' : `No se pudo leer lo reciente (${r.status}).`)
        const d = await r.json()
        if (vivo) setDatos({ ediciones: d.ediciones ?? [], fotos: d.fotos ?? [], medios: d.medios ?? [], videos: d.videos ?? [] })
      } catch (e) {
        if (vivo) setError(e instanceof Error ? e.message : 'No se pudo leer lo reciente.')
      }
    })()
    return () => { vivo = false }
  }, [intento])

  const lista = useMemo(() => (datos ? recientes(datos, filtro === 'todo' ? null : filtro) : []), [datos, filtro])
  // Las cifras de la franja son las de la propia lista: tocar una deja la cuadrícula con ese mismo número.
  const cuenta = (n: number, texto: string, uno: string, tipo: TipoReciente) => ({ n, texto, uno, alPulsar: () => setFiltro(tipo) })

  return (
    <Box sx={{ p: { xs: 2, sm: 3 }, width: '100%', maxWidth: 1280, mx: 'auto' }}>
      <FranjaTitulo titulo="Recientes" nota="Lo último trabajado en el estudio; toca una para seguir donde la dejaste"
        contexto={datos ? [
          cuenta(datos.ediciones.length, 'piezas', 'pieza', 'pieza'),
          cuenta(datos.fotos.length, 'fotos', 'foto', 'foto'),
          cuenta(datos.medios.length, 'formatos y marcos', 'formato y marco', 'medio'),
          cuenta(datos.videos.length, 'videos', 'video', 'video'),
        ] : undefined} />
      <Tabs value={filtro} onChange={(_, v) => setFiltro(v)} variant="scrollable" allowScrollButtonsMobile
        sx={{ mt: 1, mb: 2, minHeight: 40, '& .MuiTab-root': { minHeight: 40, fontSize: ESCALA.base, textTransform: 'none' } }}>
        {FILTROS.map((f) => <Tab key={f.valor} value={f.valor} label={f.etiqueta} />)}
      </Tabs>

      {!datos && !error && <Box sx={{ display: 'grid', placeItems: 'center', py: 6 }}><CircularProgress size={28} /></Box>}
      {error && (
        <Alert severity="warning" action={
          <Button color="inherit" size="small" onClick={() => { setError(''); setDatos(null); setIntento((n) => n + 1) }}>Reintentar</Button>}>
          {error}
        </Alert>
      )}
      {datos && !lista.length && (
        <VacioFicha icono={<HistoryOutlinedIcon />} titulo={filtro === 'todo' ? 'Todavía no hay nada guardado en el estudio.' : 'Todavía no hay nada de este tipo.'}
          accion={filtro === 'todo' ? undefined : <Button size="small" onClick={() => setFiltro('todo')}>Ver todo</Button>} />
      )}

      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(150px, 100%), 1fr))', gap: 1.5 }}>
        {lista.map((r, i) => {
          const Icono = ICONO[r.tipo]
          return (
            <ButtonBase key={r.clave} onClick={() => navegar(r.ruta)} focusRipple
              sx={{
                display: 'flex', flexDirection: 'column', alignItems: 'stretch', textAlign: 'left', overflow: 'hidden',
                ...FICHA_MENOR, ...entrada(Math.min(i, 9)), ...aTinta,
                '@media (prefers-reduced-motion: reduce)': { animation: 'none', transition: 'none', '&:hover, &:focus-within': { transform: 'none' } },
                '&.Mui-focusVisible': { outline: `2px solid ${PALETA.primario}`, outlineOffset: 2 },
              }}>
              <Box sx={{ aspectRatio: '4 / 5', bgcolor: PALETA.superficieMedia, display: 'grid', placeItems: 'center' }}>
                {r.mini
                  ? <Box component="img" src={r.mini} alt="" loading="lazy" sx={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                  : <Icono sx={{ fontSize: 40, color: PALETA.textoTenue }} />}
              </Box>
              <Box sx={{ p: 1.5, minWidth: 0 }}>
                <Typography sx={{
                  fontSize: ESCALA.base, fontWeight: PESO.destacado, color: 'inherit', lineHeight: 1.3,
                  display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                }}>{r.nombre}</Typography>
                <Typography className="ficha-nota" sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoTenue, mt: 0.5 }}>
                  {[NOMBRE_TIPO[r.tipo], r.detalle, haceCuanto(new Date(r.fecha).toISOString())].filter(Boolean).join(' · ')}
                </Typography>
              </Box>
            </ButtonBase>
          )
        })}
      </Box>
    </Box>
  )
}
