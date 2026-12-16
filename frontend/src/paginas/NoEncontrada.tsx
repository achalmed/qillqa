/**
 * LA PÁGINA QUE NO EXISTE, el 404 de Qillqa (2026-12-14, Edison: «implemente nuestra página de 404»). Antes una
 * dirección equivocada llevaba al Inicio sin decir nada, y quien seguía un enlace roto no sabía qué había pasado.
 * Ahora se dice, con la dirección que se pidió, y se ofrecen las pantallas que se le parecen (noEncontrada.ts).
 * Va dentro del marco: el menú y la búsqueda siguen a la mano. Qinti se posa en la hoja (su percha).
 */
import { useEffect, useMemo } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import Marco from '../componentes/Marco'
import PantallaAviso, { Hoja, RotuloAviso } from '../componentes/PantallaAviso'
import { PerchaQinti } from '../componentes/qinti/Qinti'
import { sesionVigente } from '../api'
import { ESCALA, RADIO } from '../diseno'
import { DESDE_MENU, modulosVisibles } from '../navegacion'
import { parecidos, rutaLegible } from '../noEncontrada'
import { PALETA } from '../paleta'

export default function NoEncontrada() {
  const { pathname, search } = useLocation()
  const navegar = useNavigate()
  const destinos = useMemo(() => {
    const visibles = modulosVisibles()
    return parecidos(pathname, visibles).map((d) => visibles.find((m) => m.ruta === d.ruta)!)
  }, [pathname])
  useEffect(() => {
    const antes = document.title
    document.title = 'Página no encontrada · Qillqa'
    return () => { document.title = antes }
  }, [])
  // Sin sesión no hay nada que ofrecer: al ingreso, como cualquier otra pantalla.
  if (!sesionVigente()) return <Navigate to="/login" replace />

  return (
    <Marco modulo="inicio" titulo="Página no encontrada" opciones={[]} fondo={PALETA.fondo}>
      <PantallaAviso
        ilustracion={(
          <Box sx={{ position: 'relative' }}>
            <Hoja sena="404" punteada />
            <Box sx={{ position: 'absolute', left: '62%', bottom: '78%' }}><PerchaQinti /></Box>
          </Box>
        )}
        titulo="Esta página no existe"
        texto={(
          <>
            La dirección <Box component="span" sx={{ color: 'text.primary', fontFamily: 'ui-monospace, monospace', fontSize: ESCALA.nota }}>{rutaLegible(pathname + search)}</Box> no
            lleva a ninguna pantalla. Puede que el enlace esté mal escrito o que la pantalla se haya movido.
          </>
        )}
        acciones={(
          <>
            <Button variant="contained" disableElevation onClick={() => navegar('/', DESDE_MENU)}>Ir al inicio</Button>
            <Button onClick={() => navegar(-1)}>Volver</Button>
          </>
        )}
      >
        {destinos.length > 0 && (
          <>
            <RotuloAviso>Quizá buscaba</RotuloAviso>
            <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: `${RADIO.tarjeta}px`, bgcolor: 'background.paper', overflow: 'hidden' }}>
              {destinos.map((m) => {
                const Icono = m.icono
                return (
                  <ButtonBase key={m.id} onClick={() => navegar(m.ruta, DESDE_MENU)}
                    sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1.5, px: 1.5, py: 1.25, minHeight: 48, textAlign: 'left',
                      '& + &': { borderTop: '1px solid', borderColor: 'divider' }, '&:hover, &:focus-visible': { bgcolor: 'action.hover' } }}>
                    <Icono sx={{ fontSize: 24, color: 'text.secondary' }} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontSize: ESCALA.base }} noWrap>{m.nombre}</Typography>
                      <Typography sx={{ fontSize: ESCALA.pequeno, color: 'text.secondary' }} noWrap>{m.descripcion}</Typography>
                    </Box>
                    <ChevronRightIcon sx={{ fontSize: 24, color: 'text.disabled' }} />
                  </ButtonBase>
                )
              })}
            </Box>
          </>
        )}
      </PantallaAviso>
    </Marco>
  )
}
