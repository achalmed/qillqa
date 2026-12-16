/**
 * La ruta de un módulo que se puede apagar (2026-10-18). Encendido, muestra la página; apagado, el
 * mensaje que eligió quien administra, dentro del marco de siempre. El servidor también lo cierra
 * (403 `modulo_apagado`): esto evita llegar a una pantalla que no puede cargar nada.
 */
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import { useNavigate } from 'react-router'
import Marco from './Marco'
import PantallaAviso from './PantallaAviso'
import { useModulos } from './usarModulos'
import { mensajeModulo, moduloActivo } from '../modulos'
import { DESDE_MENU, esAdmin, modulo as moduloDe, type IdModulo } from '../navegacion'
import { PALETA } from '../paleta'

const SIN_MENSAJE = 'Este módulo no está disponible por el momento.'

export function ModuloApagado({ id }: { id: IdModulo }) {
  const navegar = useNavigate()
  const m = moduloDe(id)
  const Icono = m.icono
  return (
    <PantallaAviso
      ilustracion={(
        <Box sx={{ width: 88, height: 88, borderRadius: '50%', bgcolor: PALETA.superficieMedia, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icono sx={{ fontSize: 40, color: PALETA.apagado }} />
        </Box>
      )}
      titulo={`${m.nombre} no está disponible`}
      texto={mensajeModulo(id) === SIN_MENSAJE ? 'Está apagado en Administración. Lo que guardó ahí sigue en su sitio.' : mensajeModulo(id)}
      acciones={(
        <>
          <Button variant="contained" disableElevation onClick={() => navegar('/', DESDE_MENU)}>Ir al inicio</Button>
          {esAdmin() && <Button onClick={() => navegar('/admin?seccion=modulos')}>Encender</Button>}
        </>
      )}
    />
  )
}

export default function ConModulo({ id, children }: { id: IdModulo; children: React.ReactElement }) {
  useModulos()
  if (moduloActivo(id)) return children
  return (
    <Marco modulo={id} opciones={[]}>
      <ModuloApagado id={id} />
    </Marco>
  )
}
