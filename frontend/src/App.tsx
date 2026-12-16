import { Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router'
import { iniciarUso, registrarVista } from './uso'
import Fondo from './componentes/Fondo'
import PantallaCarga from './componentes/PantallaCarga'
import Qinti from './componentes/qinti/Qinti'
import AvisoVersion from './componentes/AvisoVersion'
import { cargarPagina } from './arranque'
import { MEDIATECA } from '@qillqa/rikchay/modulo'
import { RENDICION } from '@qillqa/yupay/modulo'
import { MINKA } from '@qillqa/minka/modulo'
import { RIMAY } from '@qillqa/rimay/modulo'
import { PUNKU } from '@qillqa/punku/modulo'
import { QHAWANA } from '@qillqa/qhawana/modulo'
import { WAYRA } from '@qillqa/wayra/modulo'
import { RAPHI } from '@qillqa/raphi/modulo'
import { YACHAY } from '@qillqa/yachay/modulo'
import { DOCUMENTOS, HOJAS, PROYECTOS, REPRESENTACION } from '@qillqa/qillqasqa/modulo'
import ConModulo from './componentes/ConModulo'
import LimitePantalla from './componentes/LimitePantalla'
import Ir from './paginas/Ir'
import { veGeneradorPrompts, type IdModulo } from './navegacion'
import { api, sesionVigente } from './api'
import { enMarco } from './vista'
import { enPanel } from './division'
import { instalarEntrePaneles } from './entrePaneles'
import { instalarBuscar } from './buscarModulo'
import { recordarVisible, veEspacioPersonal } from './contextoEmisor.ts'

// Cada página es un trozo propio (2026-10-13, «carga muy lento»): el primer acceso baja solo lo
// común (React, MUI, el marco) y la página que se abre; el resto llega al entrar en ella, y el
// service worker lo guarda todo por detrás para abrir sin red (vite.publicacion.ts, public/sw.js).
/** Los módulos que entran por su manifiesto web (Tiqsi). La pantalla se carga con el cargador de Qillqa. */
const MODULOS_WEB = [DOCUMENTOS, HOJAS, PROYECTOS, REPRESENTACION, MEDIATECA, RENDICION, MINKA, RIMAY, PUNKU, QHAWANA, WAYRA, RAPHI, YACHAY]
// Cada pantalla de cada módulo (la principal y las de su lista `pantallas`), con la ruta que declara.
export const PANTALLAS_WEB = MODULOS_WEB.flatMap((modulo) => [
  { modulo, ruta: modulo.ruta, Pantalla: cargarPagina(modulo.cargar) },
  ...(modulo.pantallas ?? []).map((p) => ({ modulo, ruta: p.ruta, Pantalla: cargarPagina(p.cargar) })),
])
// Sus pantallas públicas (sin sesión ni marco: la mesa de partes virtual de la Mesa de Partes).
const PUBLICAS_WEB = MODULOS_WEB.flatMap((modulo) => (modulo.publicas ?? []).map((p) => ({ ruta: p.ruta, Pantalla: cargarPagina(p.cargar) })))

const Login = cargarPagina(() => import('./paginas/Login'))
const CambiarClave = cargarPagina(() => import('./paginas/CambiarClave'))
const PanelAdmin = cargarPagina(() => import('./paginas/PanelAdmin'))
const Directorio = cargarPagina(() => import('./paginas/Directorio'))
const MesasDePartes = cargarPagina(() => import('./paginas/MesasDePartes'))
const Prompts = cargarPagina(() => import('./paginas/Prompts'))
const Consolidados = cargarPagina(() => import('./paginas/Consolidados'))
const Contrasenas = cargarPagina(() => import('./paginas/Contrasenas'))
const Inicio = cargarPagina(() => import('./paginas/Inicio'))
const Mapa = cargarPagina(() => import('./paginas/Mapa'))
const Prensa = cargarPagina(() => import('./paginas/Prensa'))
const Perfil = cargarPagina(() => import('./paginas/Perfil'))
const Bienvenida = cargarPagina(() => import('./paginas/Bienvenida'))
// El Drive (2026-11-28): el archivo personal de una sola cuenta, en su propio módulo.
const Drive = cargarPagina(() => import('./paginas/Drive'))
const NoEncontrada = cargarPagina(() => import('./paginas/NoEncontrada'))

// Las guardas son COMPONENTES y leen la sesión al renderizarse, en cada
// navegación. Antes la ruta /clave decidía con una expresión evaluada al
// montar <App>: tras el primer inicio de sesión, `navegar('/clave')` encontraba
// la decisión tomada SIN token y devolvía al login; solo un refresco la
// recalculaba (Edison 2026-10-01: «a veces hay que refrescar la página para
// que aparezca el cambio de contraseña»).
// Vencido cuenta como SIN sesión: así se va al ingreso antes de que nada pregunte al servidor (2026-11-28,
// `api.ts::sesionVigente`), en vez de arrancar la aplicación a medias y descubrirlo con un 401.
const conToken = () => sesionVigente()
const claveTemporal = () => localStorage.getItem('qillqa_clave_temporal') === 'si'
// Datos al primer ingreso (2026-10-18): después de la contraseña, el paso de bienvenida.
const datosPendientes = () => localStorage.getItem('qillqa_datos_pendientes') === 'si'

function ConSesion({ children }: { children: React.ReactElement }) {
  if (!conToken()) return <Navigate to="/login" replace />
  // Con clave temporal no hay nada que hacer fuera del cambio de contraseña:
  // se va directo, sin cargar la bandeja para que el servidor responda 428.
  if (claveTemporal()) return <Navigate to="/clave" replace />
  if (datosPendientes()) return <Navigate to="/bienvenida" replace />
  return children
}

/** La página «Generador de prompts», solo para su dueño (2026-11-16, Edison: «visible solo para mí»; los prompts siguen
 *  abiertos en los demás módulos). Pregunta al servidor cada vez: una sesión abierta antes del cambio no traía el dato. */
function SoloDuenoPrompts({ children }: { children: React.ReactElement }) {
  const [ve, setVe] = useState<boolean | null>(veGeneradorPrompts() ? true : null)
  useEffect(() => {
    let vivo = true
    api<{ visible: boolean }>('/api/pegar/generador')
      .then((r) => { localStorage.setItem('qillqa_generador_prompts', r.visible ? 'si' : 'no'); if (vivo) setVe(r.visible) })
      .catch(() => { if (vivo) setVe(veGeneradorPrompts()) })
    return () => { vivo = false }
  }, [])
  if (ve === null) return <PantallaCarga />
  return ve ? children : <Navigate to="/" replace />
}

/** El Drive, solo para su dueño (2026-11-18, antes el espacio personal): pregunta al servidor cada vez; para cualquier
 *  otra cuenta la ruta no existe y vuelve al inicio. */
function SoloDuenoPersonal({ children }: { children: React.ReactElement }) {
  const [ve, setVe] = useState<boolean | null>(veEspacioPersonal() ? true : null)
  useEffect(() => {
    let vivo = true
    api<{ visible: boolean }>('/api/personal/visible')
      .then((r) => { recordarVisible(r.visible); if (vivo) setVe(r.visible) })
      .catch(() => { if (vivo) setVe(veEspacioPersonal()) })
    return () => { vivo = false }
  }, [])
  if (ve === null) return <PantallaCarga />
  return ve ? children : <Navigate to="/" replace />
}

function SoloConToken({ children }: { children: React.ReactElement }) {
  return conToken() ? children : <Navigate to="/login" replace />
}

// Además de sesión, exige rol administrador (la protección REAL está en
// el backend; esto solo evita mostrar el panel a quien no corresponde).
function SoloAdmin({ children }: { children: React.ReactElement }) {
  if (!conToken()) return <Navigate to="/login" replace />
  if (claveTemporal()) return <Navigate to="/clave" replace />
  if (datosPendientes()) return <Navigate to="/bienvenida" replace />
  if (localStorage.getItem('qillqa_rol') !== 'administrador') return <Navigate to="/" replace />
  return children
}

/** Dentro del marco de la vista elegida (componentes/MarcoVista.tsx), la dirección y el título de la
 *  ventana de afuera siguen a la página de adentro. */
/** Estadísticas de uso (2026-10-19): cada cambio de ruta es una vista (src/uso.ts; sin contenido). */
function RegistrarUso() {
  const { pathname } = useLocation()
  useEffect(() => { iniciarUso(); registrarVista(pathname) }, [pathname])
  return null
}

function SeguirRuta() {
  const { pathname, search, hash } = useLocation()
  useEffect(() => {
    // En un panel de la vista dividida la dirección de afuera la lleva el marco (componentes/MarcoDividido.tsx).
    if (!enMarco() || enPanel()) return
    try {
      window.parent.history.replaceState(null, '', pathname + search + hash)
      const t = window.setTimeout(() => { window.parent.document.title = document.title }, 300)
      return () => window.clearTimeout(t)
    } catch {
      /* otro origen: no se toca */
    }
  }, [pathname, search, hash])
  return null
}

/** Arrastrar a otro panel, abrir al lado y los paneles enlazados (src/entrePaneles.ts): con el enrutador, sin recargar. */
function EntrePaneles() {
  const navegar = useNavigate()
  useEffect(() => instalarEntrePaneles((ruta) => navegar(ruta)), [navegar])
  // Ctrl+F enfoca el buscador de la pantalla, si lo tiene (buscarModulo.ts).
  useEffect(() => instalarBuscar(), [])
  return null
}

/** La red de la pantalla, que se reinicia al cambiar de dirección (componentes/LimitePantalla.tsx). */
function ConRed({ children }: { children: React.ReactNode }) {
  const { pathname, search } = useLocation()
  return <LimitePantalla ruta={pathname + search}>{children}</LimitePantalla>
}

export default function App() {
  return (
    // React Router 7 envuelve cada navegación en startTransition (en la 6 era v7_startTransition): al
    // cambiar de página se queda la anterior a la vista hasta que llega el trozo de la nueva (sin
    // pantallazo en blanco); la línea de carga solo se ve al abrir en frío.
    <BrowserRouter>
      {/* Mientras llega el trozo de la primera página, la pantalla de carga de index.html. */}
      <Fondo />
      <SeguirRuta />
      <EntrePaneles />
      <RegistrarUso />
      {/* La compañera: una sola para todas las páginas (2026-11-24). */}
      <Qinti />
      <AvisoVersion />
      <ConRed>
      <Suspense fallback={<PantallaCarga />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        {/* Cambio de contraseña: con sesión, pero SIN pasar por ConSesion en
            modo obligatorio — es justo la pantalla que debe funcionar cuando
            el resto del sistema está bloqueado por la clave temporal. */}
        <Route
          path="/clave"
          element={
            <SoloConToken>
              <CambiarClave />
            </SoloConToken>
          }
        />
        {/* Bienvenida (2026-10-18): la persona confirma sus datos la primera vez que entra; con la
            contraseña ya elegida (si sigue temporal, primero /clave). */}
        <Route
          path="/bienvenida"
          element={
            <SoloConToken>
              {claveTemporal() ? <Navigate to="/clave" replace /> : <Bienvenida />}
            </SoloConToken>
          }
        />
        {/* La entrada es el MENÚ PRINCIPAL (Edison 2026-10-01: «lo primero
            que deben ver es el menú principal, no la gestión documental»). */}
        <Route path="/" element={<ConSesion><Inicio /></ConSesion>} />
        <Route
          path="/directorio"
          element={
            <ConSesion>
              <Directorio />
            </ConSesion>
          }
        />
        {/* Datos del titular y accesos de las mesas de partes (2026-10-08). */}
        <Route path="/mesas-de-partes" element={<ConSesion><MesasDePartes /></ConSesion>} />
        {/* El generador de prompts: el catálogo de todos los prompts, por categoría (2026-11-07). */}
        <Route path="/prompts" element={<ConSesion><SoloDuenoPrompts><Prompts /></SoloDuenoPrompts></ConSesion>} />
        {/* El motor de consolidados: tablas, gráficos, indicadores e informes de lo que los módulos sistematizaron (2026-11-08). */}
        <Route path="/consolidados" element={<ConSesion><Consolidados /></ConSesion>} />
        {/* Módulo Contraseñas (2026-10-08). */}
        <Route path="/contrasenas" element={<ConSesion><ConModulo id="contrasenas"><Contrasenas /></ConModulo></ConSesion>} />
        <Route
          path="/admin"
          element={
            <SoloAdmin>
              <PanelAdmin />
            </SoloAdmin>
          }
        />
        {/* Plataforma (piloto 2026-10-01): una puerta común y los proyectos. */}
        {/* /inicio era la puerta común antes de ser la entrada: se conserva. */}
        <Route path="/inicio" element={<Navigate to="/" replace />} />
        <Route path="/ir" element={<Ir />} />
        <Route path="/mapa" element={<ConSesion><ConModulo id="mapa"><Mapa /></ConModulo></ConSesion>} />
        {/* Los módulos aislados (Tiqsi web): su ruta y su pantalla las declara su manifiesto, siempre con sesión y
            con su interruptor de Administración (fase 10.2b). */}
        {PANTALLAS_WEB.map(({ modulo, ruta, Pantalla }) => (
          <Route key={ruta} path={ruta} element={<ConSesion><ConModulo id={modulo.id as IdModulo}><Pantalla /></ConModulo></ConSesion>} />
        ))}
        <Route path="/prensa" element={<ConSesion><ConModulo id="prensa"><Prensa /></ConModulo></ConSesion>} />
        {/* Gestión documental, Proyectos de ley y la Semana (Qillqasqa) entran por su manifiesto:
            el manifiesto web de Qillqasqa, @qillqa/qillqasqa/modulo (MODULOS_WEB, Q6b-3). */}
        {/* La Mesa de Partes (Punku) entra por su manifiesto: componentes/entradas/modulo.ts (MODULOS_WEB). */}
        {/* Tareas y Agenda (Minka) entra por su manifiesto: @qillqa/minka/modulo (MODULOS_WEB). */}
        {/* El chat (Rimay) entra por su manifiesto: componentes/chat/modulo.ts (MODULOS_WEB). */}
        {/* Mi perfil (2026-10-12): foto, datos de contacto e «Info»; la contraseña sigue en /clave. */}
        <Route path="/perfil" element={<ConSesion><Perfil /></ConSesion>} />
        {/* Las pantallas PÚBLICAS de los módulos, sin sesión: la mesa de partes virtual (2026-10-12; Punku P4) —quien
            envía documentos a la entidad no tiene cuenta (backend/app/api/mesa_publica.py). */}
        {PUBLICAS_WEB.map(({ ruta, Pantalla }) => <Route key={ruta} path={ruta} element={<Pantalla />} />)}
        {/* El Drive (2026-11-28): solo su dueño; el resto de la app no sabe que existe. Los documentos personales ya
            no viven en una ruta aparte: se escriben en Gestión documental con el emisor «Personal» (contextoEmisor.ts),
            y /personal, la ruta de antes, lleva aquí. */}
        <Route path="/drive" element={<ConSesion><SoloDuenoPersonal><Drive /></SoloDuenoPersonal></ConSesion>} />
        <Route path="/personal" element={<Navigate to="/drive" replace />} />
        <Route path="/personal/documentos/:id" element={<Navigate to="/documentos" replace />} />
        {/* Una dirección que no es de Qillqa: se dice (antes iba al Inicio sin avisar; 2026-12-14). */}
        <Route path="*" element={<NoEncontrada />} />
      </Routes>
      </Suspense>
      </ConRed>
    </BrowserRouter>
  )
}
