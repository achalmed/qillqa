// AvisoAppNueva — dentro de la app de Android, dice que hay una más nueva para instalar (2026-12-21, src/appAndroid.ts).
// Android no actualiza sola una app que no viene de su tienda. Se mira una vez al abrir; «Luego» la calla un día.
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import Button from '@mui/material/Button'
import Snackbar from '@mui/material/Snackbar'
import { leerApp, posponer, seOfrece, situacion } from '../appAndroid'
import { sesionVigente } from '../sesion'
import { versionDeLaApp } from '../telefono'

export default function AvisoAppNueva() {
  const { pathname } = useLocation()
  const navegar = useNavigate()
  const [codigo, setCodigo] = useState(0)
  const [mirado, setMirado] = useState(false)

  useEffect(() => {
    // Al ingresar cambia la dirección: es cuando se vuelve a preguntar si ya hay sesión.
    if (mirado || versionDeLaApp() === null || window.top !== window || !sesionVigente()) return
    setMirado(true)
    void leerApp()
      .then((a) => { if (a && situacion(a.codigo, versionDeLaApp()) === 'nueva' && seOfrece(a.codigo)) setCodigo(a.codigo) })
      .catch(() => undefined)   // sin señal no se puede descargar: se mirará al volver a abrir
  }, [mirado, pathname])

  const cerrar = () => { posponer(codigo); setCodigo(0) }
  return (
    <Snackbar open={codigo > 0 && pathname !== '/instalar-app'} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      message="Hay una versión nueva de la app"
      action={(
        <>
          <Button size="small" color="inherit" onClick={cerrar} sx={{ opacity: 0.75 }}>Luego</Button>
          <Button size="small" color="inherit" onClick={() => { cerrar(); navegar('/instalar-app') }} sx={{ fontWeight: 700 }}>Ver</Button>
        </>
      )} />
  )
}
