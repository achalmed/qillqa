// Primero: los módulos aislados (Tiqsi web) piden su anfitrión al importarse (fase 10.2b).
import './anfitrionWeb'
// El emisor activo (2026-11-28): toda petición a la API dice desde quién se la hace (contextoEmisor.ts).
import { instalarCabecera } from './contextoEmisor.ts'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from '@mui/material/styles'
import CssBaseline from '@mui/material/CssBaseline'
import App from './App'
import { DialogosSistema } from './componentes/Dialogos'
import { tema } from './theme'
import { registrarServiceWorker } from './sinconexion'
import { iniciarAtrasCierra } from './atras'
import { iniciarHistorialDePanel } from './historialPanel'
import { iniciarMismoLugar } from './mismoLugar'
import { marcarMontada, vigilarTrozos } from './arranque'
import { comprobarServidor, convieneComprobar } from './sesion.ts'
import { iniciarCopiaEquipo } from './copia/copiaEquipo.ts'
import { enTelegram, ingresar, prepararWebView } from './miniAppTelegram'
import MarcoVista from './componentes/MarcoVista'
import MarcoDividido from './componentes/MarcoDividido'
import './mesaExtension' // la ventana de afuera atiende a sus paneles cuando piden hablar con la extensión
import { enMarco, leerVista } from './vista'

// Modo sin conexión: guarda la aplicación en el equipo para que abra aunque
// el servidor no responda. Solo en el build; con el servidor de desarrollo se
// omite (ver sinconexion.ts).
registrarServiceWorker()
// En un panel de la vista dividida, volver es volver en ESE panel y no en el que navegó por último (historialPanel.ts).
iniciarHistorialDePanel()
// Y al maximizarlo o devolverlo, se queda en lo que se estaba leyendo (mismoLugar.ts).
iniciarMismoLugar()
// Atrás del celular cierra primero el diálogo, menú u hoja abierta (atras.ts).
iniciarAtrasCierra()
// Un trozo que ya no existe (otra publicación) recarga una vez en vez de dejar la página en blanco.
vigilarTrozos()

instalarCabecera()

// Dentro de la MINI APP de Telegram (2026-12-09) se entra ANTES de pintar: la persona no debe ver pasar la pantalla
// de ingreso, porque ya se identificó al abrir Telegram. Si el canje no sale (cuenta sin vincular, clave temporal,
// servidor caído), se pinta lo de siempre y el ingreso explica por qué. Fuera de Telegram, nada de esto corre.
async function sesionDeTelegram(): Promise<void> {
  if (!enTelegram()) return
  // El canje y el script de Telegram van a la vez, y el fragmento se quita cuando los DOS terminaron: el script lee
  // de él la versión del cliente (ver `prepararWebView`).
  const [destino] = await Promise.all([ingresar(), prepararWebView()])
  if (destino) {
    // El fragmento con el `initData` no tiene por qué quedar en la barra: se reemplaza por el destino.
    window.history.replaceState({}, '', destino)
  }
}

// Con la sesión vencida se pregunta primero si el servidor está: si no está, se abre con lo guardado (sesion.ts).
void sesionDeTelegram().then(() => (convieneComprobar() ? comprobarServidor() : undefined)).finally(pintar)
// La copia del equipo: solo en la ventana de afuera y nunca dentro de Telegram (copia/copiaEquipo.ts).
if (!enMarco() && !enTelegram()) iniciarCopiaEquipo()

function pintar(): void {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ThemeProvider theme={tema}>
        {/* enableColorScheme: el navegador pinta sus controles y barras según el modo (apariencia.ts). */}
        <CssBaseline enableColorScheme />
        {/* Vista elegida (2026-10-18): la ventana de afuera pone el marco y el sistema va dentro; la
            página pública de la mesa de partes y la puerta de firma nunca van enmarcadas. */}
        {!enMarco() && leerVista() !== 'auto' && !/^\/(mesa-de-partes|firma)(\/|$)/.test(window.location.pathname) ? (
          <MarcoVista sinMarco={<><App /><DialogosSistema /></>} />
        ) : !enMarco() ? (
          // Vista dividida (2026-12-11): si hay una división guardada, la ventana de afuera reparte la pantalla en
          // paneles y el sistema va dentro de cada uno; sin ella, devuelve la aplicación de siempre (division.ts).
          <MarcoDividido sinMarco={<><App /><DialogosSistema /></>} />
        ) : (
          <>
            <App />
            <DialogosSistema />
          </>
        )}
      </ThemeProvider>
    </StrictMode>,
  )
  // El vigía de index.html deja de esperar: el JS llegó y React ya tiene la página.
  marcarMontada()
}
