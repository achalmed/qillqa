/**
 * ADMINISTRACIÓN → FONDO (2026-11-25): los fondos de Qillqa, con su muestra, y si los ven todos o solo quien los prueba.
 * `GET|PUT /api/admin/fondo` (servicios/fondo.py). Elegir uno se aplica en el acto en esta pantalla.
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined'
import { api, ErrorApi } from '../../api'
import { MODO, PALETA } from '../../paleta'
import { TEMA } from '../../paleta'
import { cielo, GRUPOS, leerFondo, nombreFondo, ponerFondo, sanearFondo, type ColorFondo } from '../../fondo'
import { confirmar } from '../Dialogos'
import Tarjeta from './Tarjeta'

interface Config { fondo: string; todos: boolean }

/** Una página en pequeño: su barra y tres tarjetas, para ver el fondo como se verá. */
function Muestra({ fondo }: { fondo: ColorFondo }) {
  const hoja = { bgcolor: PALETA.superficie, border: `1px solid ${PALETA.borde}`, borderRadius: '4px' }
  return (
    <Box aria-hidden sx={{ position: 'relative', aspectRatio: '16 / 10', borderRadius: 1.5, overflow: 'hidden', background: fondo === 'ninguno' ? PALETA.fondo : `${cielo(fondo, MODO, undefined, true)}, ${PALETA.fondo}` }}>
      <Box sx={{ height: '12%', bgcolor: PALETA.barra, borderBottom: `1px solid ${PALETA.borde}` }} />
      <Box sx={{ position: 'absolute', inset: '30% 10% 14%', display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '6%' }}>
        <Box sx={hoja} />
        <Box sx={{ display: 'grid', gap: '12%' }}><Box sx={hoja} /><Box sx={hoja} /></Box>
      </Box>
    </Box>
  )
}

export default function FondoQillqa({ alAvisar }: { alAvisar: (tipo: 'success' | 'error', texto: string) => void }) {
  const [actual, setActual] = useState<ColorFondo>(leerFondo)
  const [todos, setTodos] = useState(false)
  // El servidor aún no conoce este ajuste (la web se publica antes de reiniciar la API): se elige para este equipo.
  const [soloAqui, setSoloAqui] = useState(false)
  useEffect(() => {
    api<Config>('/api/admin/fondo')
      .then((c) => { const f = sanearFondo(c.fondo); setActual(f); setTodos(c.todos); ponerFondo(f) })
      .catch((e) => setSoloAqui(e instanceof ErrorApi && e.estado === 404))
  }, [])
  const guardar = async (cambio: Partial<{ fondo: ColorFondo; todos: boolean }>) => {
    const antes = { actual, todos }
    if (cambio.fondo) { setActual(cambio.fondo); ponerFondo(cambio.fondo) }
    if (cambio.todos !== undefined) setTodos(cambio.todos)
    if (soloAqui) return
    try {
      await api<Config>('/api/admin/fondo', { method: 'PUT', body: JSON.stringify(cambio) })
    } catch (e) {
      setActual(antes.actual); setTodos(antes.todos); ponerFondo(antes.actual)
      alAvisar('error', e instanceof Error ? e.message : 'No se pudo guardar.')
    }
  }
  const alternarTodos = async (si: boolean) => {
    if (si && !(await confirmar(`Todo el equipo verá «${nombreFondo(actual)}» en Qillqa.`, { titulo: 'Mostrar a todos', aceptar: 'Mostrar a todos' }))) return
    void guardar({ todos: si })
  }
  return (
    <>
      {/* En el tema de color el fondo lo pone cada módulo, con su matiz (color.ts): se dice aquí para que elegir uno y
          no verlo cambiar no parezca una falla. */}
      {TEMA === 'color' && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5, px: 0.5 }}>
          Con el tema de color, cada módulo lleva su propio fondo, del mismo matiz que su color. El fondo que elija aquí se ve con el tema monocromático (menú de la cuenta, «Tema»).
        </Typography>
      )}
      {GRUPOS.map((g) => (
        <Tarjeta key={g.titulo} titulo={g.titulo} texto={g.texto}>
          <Box role="radiogroup" aria-label={g.titulo} sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, minmax(0, 1fr))', lg: g.titulo === 'Sobrios' ? 'repeat(3, minmax(0, 1fr))' : 'repeat(6, minmax(0, 1fr))' } }}>
            {g.fondos.map(([k, nombre, texto]) => (
              <ButtonBase key={k} role="radio" aria-checked={k === actual} aria-label={nombre} onClick={() => void guardar({ fondo: k })}
                sx={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start', textAlign: 'left', borderRadius: 2, p: 0.75, boxShadow: k === actual ? `inset 0 0 0 2px ${PALETA.texto}` : `inset 0 0 0 1px ${PALETA.borde}` }}>
                <Muestra fondo={k} />
                <Typography variant="body2" sx={{ fontWeight: 600, mt: 0.75, px: 0.5 }}>{nombre}</Typography>
                {texto && <Typography variant="caption" color="text.secondary" component="div" sx={{ px: 0.5, pb: 0.25 }}>{texto}</Typography>}
              </ButtonBase>
            ))}
          </Box>
        </Tarjeta>
      ))}
      <Tarjeta
        icono={<GroupsOutlinedIcon />}
        titulo="Mostrar a todos"
        accion={<Switch checked={todos} disabled={soloAqui} onChange={(e) => void alternarTodos(e.target.checked)} inputProps={{ 'aria-label': 'Mostrar el fondo a todos' }} />}
        texto={soloAqui ? 'Disponible cuando se reinicie el servidor. Por ahora lo elegido vale en este equipo.' : todos ? 'Todo el equipo ve este fondo.' : 'Apagado: solo usted lo ve. Los demás siguen con el de siempre.'}
      />
    </>
  )
}
