/**
 * ADMINISTRACIÓN (`/admin`) — ordenada en secciones (Edison 2026-10-18: «más ordenada y completa»).
 * Las secciones son las opciones del módulo (navegacion.ts): pestañas en escritorio y el botón
 * flotante en el celular, como en todos los módulos; la página lee `?seccion=`.
 *
 *   Centro de control  salud del servidor, lo que pide atención con su acción, módulos, presencia y actividad
 *                  (admin/Resumen.tsx; 2026-11-14 reemplazó las cinco cifras del Resumen)
 *   Cuentas        cuentas, contraseñas olvidadas y datos al primer ingreso (admin/Cuentas.tsx)
 *   Módulos        encender y apagar; la mesa de partes virtual (admin/Modulos.tsx)
 *   Aviso a todos  el mensaje en la pantalla de todos (AdminAnuncio.tsx); los avisos del bot, en Bot de Telegram
 *   Bot de Telegram  el centro de control del bot (CentroBot, 2026-11-14)
 *   Reglas         lo que el sistema hace solo (sin los avisos al chat y a Telegram, que viven en Bot de Telegram ›
 *                  Avisos), las copias sugeridas y los mensajes de envío (AdminReglas, ReglasCopia, MensajesEnvio)
 *   Integraciones  el STD del Congreso y OpenProject (AdminEnlaceStd, OpenProject)
 *   Diccionario    las palabras que el corrector acepta y los diccionarios de KDE, LibreOffice y TeXstudio
 *                  (admin/Diccionario.tsx, 2026-11-28)
 *   Emisores       quién emite los documentos: el despacho y otras organizaciones (admin/Emisores.tsx)
 *   Datos y almacenamiento  cuánto ocupa cada cosa y la limpieza con vista previa y papelera (admin/Almacenamiento.tsx, 2026-11-23)
 *   Fondo          el fondo de Qillqa (admin/FondoQillqa.tsx, 2026-11-25; en prueba, solo su dueño)
 *
 * Las cuentas, los avisos de contraseña y los módulos se cargan aquí: el Resumen y su sección los usan.
 */
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Container from '@mui/material/Container'
import Snackbar from '@mui/material/Snackbar'
import { api } from '../api'
import { recordarModulos, type EstadoModulo } from '../modulos'
import Marco from '../componentes/Marco'
import { FranjaTitulo } from '@qillqa/tiqsi'
import AdminAnuncio from '../componentes/AdminAnuncio'
import AdminEnlaceStd from '../componentes/AdminEnlaceStd'
import AdminReglas from '../componentes/AdminReglas'
import ReglasCopia from '../componentes/ReglasCopia'
import ReglasNotas from '../componentes/ReglasNotas'
import MensajesEnvio from '../componentes/admin/MensajesEnvio'
import { AdminOpenProject } from '../componentes/OpenProject'
import Diccionario from '../componentes/admin/Diccionario'
import Emisores from '../componentes/admin/Emisores'
import Cuentas, { type Estado, type SolicitudClave, type UsuarioAdmin } from '../componentes/admin/Cuentas'
import Modulos from '../componentes/admin/Modulos'
import Resumen from '../componentes/admin/Resumen'
import Uso from '../componentes/admin/Uso'
import TokensCarga from '../componentes/admin/TokensCarga'
import CentroBot from '../componentes/admin/CentroBot'
import Almacenamiento from '../componentes/admin/Almacenamiento'
import Motores from '../componentes/admin/Motores'
import FondoQillqa from '../componentes/admin/FondoQillqa'
import EntornoPrueba from '../componentes/admin/EntornoPrueba'
import { esInstanciaPrueba } from '../entornoPrueba'
import { esSuDueno } from '../fondo'
import { miId as idEnSesion } from '../sesion'

const SECCIONES: Record<string, { titulo: string; texto: string }> = {
  resumen: { titulo: 'Centro de control', texto: 'El estado de todo Qillqa y lo que pide atención, cada cosa con su acción.' },
  prueba: { titulo: 'Entorno de prueba', texto: 'Acceso a Qillqa de prueba desde la laptop de la entidad.' },
  cuentas: { titulo: 'Cuentas', texto: 'Quién entra al sistema, con qué cargo y qué le falta.' },
  modulos: { titulo: 'Módulos', texto: 'Qué partes del sistema están en uso.' },
  avisos: { titulo: 'Aviso a todos', texto: 'Un mensaje en la pantalla de todos. Los avisos que el bot cuenta al chat están en Bot de Telegram.' },
  reglas: { titulo: 'Reglas', texto: 'Lo que el sistema hace o propone solo: avisar, crear tareas, sugerir copias.' },
  integraciones: { titulo: 'Integraciones', texto: 'Los otros sistemas con los que trabaja.' },
  diccionario: { titulo: 'Diccionario', texto: 'Las palabras que el corrector acepta, y los diccionarios de los programas de la computadora.' },
  emisores: { titulo: 'Emisores', texto: 'Quién emite los documentos: el despacho y otras organizaciones, con sus plantillas.' },
  bot: { titulo: 'Bot de Telegram', texto: 'El bot del grupo: estado, avisos, horarios, permisos y temas.' },
  uso: { titulo: 'Uso', texto: 'Qué se usa, en qué aparatos, con qué errores; cada cuenta y su estado real.' },
  almacenamiento: { titulo: 'Datos y almacenamiento', texto: 'Cuánto ocupa cada cosa y la limpieza de lo que sobra, siempre con vista previa.' },
  motores: { titulo: 'Motores', texto: 'Los programas y modelos que hacen el trabajo: si funcionan, quién los usa y cuánto consumen.' },
  fondo: { titulo: 'Fondo', texto: 'El fondo de Qillqa. Se aplica al elegirlo.' },
}

export default function PanelAdmin() {
  const [consulta, setConsulta] = useSearchParams()
  const pedida = consulta.get('seccion') ?? ''
  const seccion = SECCIONES[pedida] && (pedida !== 'fondo' || esSuDueno()) ? pedida : 'resumen'
  // -1 cuando no hay sesión legible: así no empata con ninguna cuenta y el autobloqueo no se aplica a nadie.
  const miId = useMemo(() => idEnSesion() ?? -1, [])
  const [usuarios, setUsuarios] = useState<UsuarioAdmin[]>([])
  const [estado, setEstado] = useState<Estado>('cargando')
  const [solicitudes, setSolicitudes] = useState<SolicitudClave[]>([])
  const [modulos, setModulos] = useState<EstadoModulo[] | null>(null)
  const [error, setError] = useState('')
  const [exito, setExito] = useState('')
  const avisar = (tipo: 'success' | 'error', texto: string) => (tipo === 'success' ? setExito(texto) : setError(texto))

  const cargarSolicitudes = () => {
    api<SolicitudClave[]>('/api/admin/solicitudes-clave').then(setSolicitudes).catch(() => setSolicitudes([]))
  }
  const cargar = () => {
    setEstado((e) => (e === 'ok' ? 'ok' : 'cargando'))
    api<UsuarioAdmin[]>('/api/admin/usuarios')
      .then((datos) => {
        setUsuarios(datos)
        setEstado('ok')
      })
      .catch(() => setEstado('error'))
    cargarSolicitudes()
  }
  useEffect(() => {
    cargar()
    api<EstadoModulo[]>('/api/modulos')
      .then((l) => {
        setModulos(l)
        recordarModulos(l)
      })
      .catch(() => setModulos(null))
  }, [])

  const ir = (s: string) => setConsulta(s === 'resumen' ? {} : { seccion: s })
  const { titulo, texto } = SECCIONES[seccion]

  return (
    <Marco modulo="admin">
      <Container maxWidth="lg" sx={{ mt: { xs: 2, sm: 3 }, mb: 6, px: { xs: 1.5, sm: 3 } }}>
        {/* La franja de la sección: su nombre en grande, qué es y, donde ya se sabe, sus cifras (cuentas, pedidos de
            contraseña, módulos encendidos). */}
        <FranjaTitulo key={seccion} titulo={titulo} nota={texto.replace(/\.$/, '')} sx={{ mb: 2 }}
          contexto={seccion === 'cuentas' || seccion === 'resumen' ? [
            { n: usuarios.filter((u) => u.activo).length, texto: 'cuentas activas', uno: 'cuenta activa', alPulsar: seccion === 'resumen' ? () => ir('cuentas') : undefined },
            { n: solicitudes.length, texto: 'pedidos de contraseña', uno: 'pedido de contraseña', alerta: true, alPulsar: seccion === 'resumen' ? () => ir('cuentas') : undefined },
          ] : seccion === 'modulos' && modulos ? [
            { n: modulos.filter((m) => m.efectivo).length, texto: `de ${modulos.length} módulos encendidos` },
          ] : undefined}>
          {seccion === 'resumen' && !esInstanciaPrueba && (
            <Button onClick={() => ir('prueba')} variant="outlined">Entorno de prueba</Button>
          )}
        </FranjaTitulo>
        {seccion === 'prueba' && <EntornoPrueba alAvisar={avisar} />}
        {seccion === 'resumen' && <Resumen usuarios={usuarios} solicitudes={solicitudes} modulos={modulos} alCambiarModulos={setModulos} alIr={ir} alAvisar={avisar} />}
        {seccion === 'cuentas' && (
          <Cuentas
            usuarios={usuarios}
            setUsuarios={setUsuarios}
            estado={estado}
            cargar={cargar}
            solicitudes={solicitudes}
            cargarSolicitudes={cargarSolicitudes}
            miId={miId}
            crearAlAbrir={consulta.get('nueva') === '1'}
            alCrearAbierto={() => setConsulta({ seccion: 'cuentas' }, { replace: true })}
            alAvisar={avisar}
          />
        )}
        {seccion === 'modulos' && <Modulos lista={modulos} alCambiar={setModulos} alAvisar={avisar} />}
        {seccion === 'avisos' && <AdminAnuncio />}
        {seccion === 'fondo' && <FondoQillqa alAvisar={avisar} />}
        {seccion === 'uso' && <Uso alAvisar={(t) => avisar('success', t)} />}
        {seccion === 'reglas' && (
          <>
            <AdminReglas alIrAvisosBot={() => setConsulta({ seccion: 'bot', parte: 'avisos' })} />
            {/* Copias sugeridas: qué c.c. propone el sistema y en qué documentos. */}
            <ReglasCopia alAvisar={avisar} />
            {/* Notas de sustento normativo: en qué tipos las ofrece el editor (2026-10-19). */}
            <ReglasNotas alAvisar={avisar} />
            {/* El mensaje con que se envía un documento por WhatsApp o correo, por finalidad (2026-10-31). */}
            <MensajesEnvio alAvisar={avisar} />
          </>
        )}
        {seccion === 'diccionario' && <Diccionario alAvisar={avisar} />}
        {seccion === 'emisores' && <Emisores alAvisar={avisar} />}
        {seccion === 'bot' && <CentroBot alAvisar={avisar} inicial={consulta.get('parte') ?? undefined} />}
        {seccion === 'almacenamiento' && <Almacenamiento alAvisar={avisar} />}
        {seccion === 'motores' && <Motores alAvisar={avisar} />}
        {seccion === 'integraciones' && (
          <>
            <AdminEnlaceStd />
            <AdminOpenProject alAvisar={avisar} />
            <TokensCarga alAvisar={avisar} />
          </>
        )}
      </Container>

      <Snackbar
        open={error !== ''}
        autoHideDuration={6000}
        onClose={() => setError('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ bottom: { xs: 76, sm: 24 } }}
      >
        <Alert severity="error" onClose={() => setError('')}>{error}</Alert>
      </Snackbar>
      <Snackbar
        open={exito !== ''}
        autoHideDuration={3500}
        onClose={() => setExito('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ bottom: { xs: 76, sm: 24 } }}
      >
        <Alert severity="success" onClose={() => setExito('')}>{exito}</Alert>
      </Snackbar>
    </Marco>
  )
}
