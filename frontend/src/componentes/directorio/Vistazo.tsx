/**
 * EL DIRECTORIO SOBRE UN DOCUMENTO (2026-10-28, Edison: «un acceso directo al organigrama de la institución u
 * organización del destinatario, y otros relevantes […]; que no salga de la ventana del documento, sino que me muestre
 * una ventana encima donde pueda manipular, ver, etc. la información sin salir, tipo Zen Browser»).
 *
 *   · `AccesosDirectorio` (la pieza `directorio.Accesos` que Gestión documental pone bajo «Institución o entidad del
 *     destinatario»): pastillas tenues con lo que el directorio sabe de ese destinatario: la ficha de la institución,
 *     su organigrama, la ficha de la persona y lo que el módulo añada (otros documentos con esa institución).
 *   · `Vistazo`: la ventana que abren, encima del documento como el «glance» de Zen: grande, con el fondo atenuado; se
 *     cierra con Esc o con un clic fuera y en el celular ocupa la pantalla. Dentro van las MISMAS piezas de la página
 *     del Directorio (FichaInstitucion, PanelOrganigrama, FichaContacto y sus formularios), así que se ve y se edita lo
 *     mismo; al cerrar, el documento sigue como estaba (nunca se desmonta).
 *
 * Bajo la ficha de la persona, sus contactos relacionados (`Relacionados.tsx`, 2026-10-31): los de su organización o
 * institución, con «Copiar», «Editar» y, si el documento se puede cambiar, «Usar» como destinatario o como copia.
 *
 * La institución se reconoce por su nombre (`institucionPorNombre`) o, si el campo está vacío, por la de la persona.
 * El directorio entero se lee una vez y se guarda cinco minutos para todas las pastillas de la página.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Dialog from '@mui/material/Dialog'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Snackbar from '@mui/material/Snackbar'
import Tooltip from '@mui/material/Tooltip'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined'
import ApartmentOutlinedIcon from '@mui/icons-material/ApartmentOutlined'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import CloseIcon from '@mui/icons-material/Close'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import PersonOutlineIcon from '@mui/icons-material/PersonOutline'
import { api } from '../../api'
import { confirmar } from '../Dialogos'
import { FichaInstitucion } from '../DetalleInstitucion'
import { PanelOrganigrama } from '../Organigrama'
import { PALETA } from '../../paleta'
import { PERS_VACIA, entidadDe, institucionPorNombre, normal, type Institucion, type Persona } from '../../directorio'
import FichaContacto from './FichaContacto'
import FormularioContacto from './FormularioContacto'
import FormularioInstitucion from './FormularioInstitucion'
import { DialogoVisita } from './Visitas'
import { etiquetasEnUso } from './contactos'
import Relacionados, { type AlUsar } from './Relacionados'

/** Una pestaña que pone quien monta la ventana (Gestión documental: otros documentos con esa institución). */
export interface PestanaExtra {
  clave: string
  etiqueta: string
  icono?: React.ReactNode
  /** Lo que se ve; `cerrar` cierra la ventana (p. ej. antes de ir a otra página). */
  contenido: (contexto: { institucion: Institucion | null; cerrar: () => void }) => React.ReactNode
}

// --- el directorio, leído una vez para toda la página ---------------------------------------------------
type Datos = { instituciones: Institucion[]; personas: Persona[] }
let enCache: { datos: Datos; en: number } | null = null
let enCurso: Promise<Datos> | null = null
function leerDirectorio(forzar = false): Promise<Datos> {
  if (!forzar && enCache && Date.now() - enCache.en < 5 * 60_000) return Promise.resolve(enCache.datos)
  if (!forzar && enCurso) return enCurso
  enCurso = Promise.all([
    api<Institucion[]>('/api/directorio/instituciones?q=&inactivos=true&limite=20000'),
    api<Persona[]>('/api/directorio/personas?q=&inactivos=true&limite=20000'),
  ]).then(([instituciones, personas]) => {
    enCache = { datos: { instituciones, personas }, en: Date.now() }
    return enCache.datos
  }).finally(() => { enCurso = null })
  return enCurso
}
function useDirectorio(): [Datos | null, () => void] {
  const [datos, setDatos] = useState<Datos | null>(enCache?.datos ?? null)
  useEffect(() => {
    let vivo = true
    leerDirectorio().then((d) => { if (vivo) setDatos(d) }).catch(() => {})
    return () => { vivo = false }
  }, [])
  const recargar = useCallback(() => { leerDirectorio(true).then(setDatos).catch(() => {}) }, [])
  return [datos, recargar]
}

/** La persona de un «Nombre del destinatario» (la primera, sin el cargo que va tras « — »). */
function personaPorNombre(texto: string, personas: readonly Persona[]): Persona | null {
  const t = normal((texto ?? '').split('\n')[0].split(' — ')[0])
  if (!t) return null
  return [...personas].sort((a, b) => Number(b.activo) - Number(a.activo)).find((p) => normal(p.nombre) === t) ?? null
}

type Vista = 'ficha' | 'organigrama' | 'persona' | string

/** Una pastilla tenue (accesos y pestañas de la ventana): activa, con relleno; si no, solo el contorno. `ancha` (la
 *  columna izquierda de la ficha del documento): un enlace de una lista, sin caja por elemento y con la medida de las
 *  partes del índice (2026-11-14, Edison: los accesos «Ficha de la institución», «Organigrama»… eran una pila de
 *  pastillas con borde junto a un índice sin cajas; la navegación es una sola lista). */
function Pastilla({ icono, texto, activa, ancha, alPulsar }: { icono?: React.ReactNode; texto: string; activa?: boolean; ancha?: boolean; alPulsar: () => void }) {
  return (
    <ButtonBase onClick={alPulsar} aria-pressed={activa}
      sx={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-start', gap: ancha ? 0.75 : 0.5, px: 1.25, py: ancha ? 0.6 : 0.4,
        borderRadius: ancha ? 1 : 5, flexShrink: 0,
        // La letra de la página: un <button> sin ella toma la del sistema (en Linux, una monoespaciada; 2026-10-28).
        fontFamily: 'inherit', fontSize: 13, fontWeight: activa ? 600 : 400, color: activa ? 'text.primary' : 'text.secondary',
        bgcolor: activa ? 'action.selected' : 'transparent', border: ancha ? 0 : '1px solid', borderColor: activa ? 'transparent' : 'divider',
        ...(ancha ? { width: '100%', textAlign: 'left', whiteSpace: 'normal', lineHeight: 1.3, minHeight: 32 } : { whiteSpace: 'nowrap' }),
        '&:hover': { bgcolor: activa ? 'action.selected' : 'action.hover' },
        '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 1 },
        '& svg': { fontSize: 16 },
      }}>
      {icono}{texto}
    </ButtonBase>
  )
}

export function Vistazo({ abierto, vista: vistaInicial, institucion: instInicial, persona: persInicial, extras = [], alUsar, alCerrar }: {
  abierto: boolean
  vista: Vista
  institucion: Institucion | null
  persona: Persona | null
  extras?: PestanaExtra[]
  /** Poner a un contacto relacionado como destinatario o como copia del documento; sin él (firmado), no se ofrece. */
  alUsar?: AlUsar
  alCerrar: () => void
}) {
  const navegar = useNavigate()
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [datos, recargar] = useDirectorio()
  const esAdmin = localStorage.getItem('qillqa_rol') === 'administrador'
  const invitado = localStorage.getItem('qillqa_rol') === 'invitado'

  // Lo que se mira: la institución (con su pila para «atrás» al pasar a la entidad o a una dependencia), la raíz del
  // organigrama y la persona. Al abrir, lo que se pidió.
  const [vista, setVista] = useState<Vista>(vistaInicial)
  const [pila, setPila] = useState<number[]>([])
  const [raizId, setRaizId] = useState<number | null>(null)
  const [personaId, setPersonaId] = useState<number | null>(null)
  useEffect(() => {
    if (!abierto) return
    setVista(vistaInicial)
    setPila(instInicial ? [instInicial.id] : [])
    setRaizId(null)
    setPersonaId(persInicial?.id ?? null)
  }, [abierto, vistaInicial, instInicial, persInicial])

  const instAll = datos?.instituciones ?? []
  const personas = datos?.personas ?? []
  const porId = useMemo(() => new Map(instAll.map((i) => [i.id, i])), [instAll])
  const todas = useMemo(() => instAll.filter((i) => i.activo), [instAll])
  const actual = pila.length ? porId.get(pila[pila.length - 1]) ?? null : null
  const raiz = raizId !== null ? porId.get(raizId) ?? null : actual ? entidadDe(actual, porId) : null
  const persona = personaId !== null ? personas.find((p) => p.id === personaId) ?? persInicial : null

  const [version, setVersion] = useState(0)
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'error'; texto: string } | null>(null)
  const avisar = (tipo: 'success' | 'error', texto: string) => setAviso({ tipo, texto })
  const [edInst, setEdInst] = useState<Institucion | null>(null)
  const [edPers, setEdPers] = useState<Persona | null>(null)
  const [visitaDe, setVisitaDe] = useState<Persona | null>(null)
  const [versionVisitas, setVersionVisitas] = useState(0)
  const cambiado = () => { recargar(); setVersion((v) => v + 1) }

  const verInstitucion = (id: number) => { setPila((p) => (p[p.length - 1] === id ? p : [...p, id])); setRaizId(null); setVista('ficha') }
  const verPersona = (p: Persona) => { setPersonaId(p.id); setVista('persona') }
  const actualizarPersona = async (p: Persona, campo: 'favorito' | 'destacado', valor: boolean) => {
    try {
      await api(`/api/directorio/personas/${p.id}/${campo}`, { method: 'PUT', body: JSON.stringify({ [campo]: valor }) })
      cambiado()
    } catch (e) {
      avisar('error', e instanceof Error ? e.message : 'No se pudo guardar.')
    }
  }
  const desactivar = async (p: Persona) => {
    if (!(await confirmar(`¿Desactivar «${p.nombre}»? Dejará de sugerirse en los documentos (no se borra; se puede reactivar al editarla).`, { aceptar: 'Desactivar', peligro: true }))) return
    try {
      await api(`/api/directorio/personas/${p.id}`, { method: 'DELETE' })
      avisar('success', `«${p.nombre}» desactivada.`)
      cambiado()
    } catch (e) {
      avisar('error', e instanceof Error ? e.message : 'No se pudo desactivar.')
    }
  }
  // «Abrir en el Directorio»: lo que se mira, en su página (aquí sí se sale del documento, a propósito).
  const abrirEnDirectorio = () => {
    alCerrar()
    if (vista === 'persona' && persona) navegar(`/directorio?contacto=${persona.id}`)
    else if (actual) navegar(`/directorio?pestana=instituciones&ver=${actual.id}`)
    else navegar('/directorio')
  }

  const pestanas: { clave: Vista; texto: string; icono: React.ReactNode }[] = [
    ...(actual ? [{ clave: 'ficha', texto: celular ? 'Institución' : 'Ficha de la institución', icono: <ApartmentOutlinedIcon /> }] : []),
    ...(raiz ? [{ clave: 'organigrama', texto: 'Organigrama', icono: <AccountTreeOutlinedIcon /> }] : []),
    ...(persona ? [{ clave: 'persona', texto: celular ? 'Persona' : persona.nombre.split(' ').slice(0, 2).join(' '), icono: <PersonOutlineIcon /> }] : []),
    ...extras.map((x) => ({ clave: x.clave, texto: x.etiqueta, icono: x.icono })),
  ]
  const extra = extras.find((x) => x.clave === vista)

  return (
    <Dialog open={abierto} onClose={alCerrar} maxWidth={false} fullScreen={celular}
      aria-label="Directorio del destinatario"
      slotProps={{ backdrop: { sx: { backdropFilter: 'blur(3px)', bgcolor: 'rgba(0, 0, 0, 0.32)' } } }}
      PaperProps={{ sx: { bgcolor: PALETA.fondo, ...(celular ? {} : { width: 'min(1180px, 94vw)', height: '90vh', maxHeight: '90vh', borderRadius: 3 }), display: 'flex', flexDirection: 'column', overflow: 'hidden' } }}>
      {/* Cabecera: «atrás» dentro de la ventana, las pestañas, abrir en su página y cerrar. */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: { xs: 1, sm: 1.5 }, py: 1, borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
        {vista === 'ficha' && pila.length > 1 && (
          <Tooltip title="Volver a la anterior">
            <IconButton size="small" onClick={() => setPila((p) => p.slice(0, -1))} aria-label="Volver a la institución anterior"><ArrowBackIcon fontSize="small" /></IconButton>
          </Tooltip>
        )}
        <Box role="tablist" sx={{ display: 'flex', gap: 0.75, overflowX: 'auto', flex: 1, minWidth: 0, py: 0.25, '&::-webkit-scrollbar': { display: 'none' } }}>
          {pestanas.map((p) => (
            <Pastilla key={p.clave} icono={p.icono} texto={p.texto} activa={vista === p.clave} alPulsar={() => setVista(p.clave)} />
          ))}
        </Box>
        {(vista === 'ficha' || vista === 'persona' || vista === 'organigrama') && (
          <Tooltip title="Abrir en el Directorio (sale del documento)">
            <IconButton size="small" onClick={abrirEnDirectorio} aria-label="Abrir en el Directorio"><OpenInNewIcon fontSize="small" /></IconButton>
          </Tooltip>
        )}
        <Tooltip title="Cerrar (Esc)">
          <IconButton size="small" onClick={alCerrar} aria-label="Cerrar"><CloseIcon fontSize="small" /></IconButton>
        </Tooltip>
      </Box>

      {!datos && <LinearProgress />}
      <Box sx={{ flex: 1, minHeight: 0, overflowY: vista === 'organigrama' ? 'hidden' : 'auto', p: vista === 'organigrama' ? 0 : { xs: 1.5, sm: 2.5 } }}>
        {vista === 'ficha' && actual && (
          <FichaInstitucion
            inst={actual}
            todas={todas}
            version={version}
            alEditar={(i) => setEdInst({ ...i })}
            alNavegar={verInstitucion}
            alOrganigrama={(i) => { setRaizId(i.id); setVista('organigrama') }}
            alAvisar={avisar}
            alNuevaPersona={(id) => setEdPers({ ...PERS_VACIA, institucion_id: id })}
            alEditarPersona={(p) => setEdPers({ ...personas.find((x) => x.id === p.id), ...p })}
            alVerPersona={verPersona}
          />
        )}
        {vista === 'organigrama' && raiz && (
          <PanelOrganigrama raiz={raiz} version={version} alAbrir={(id) => { if (id > 0) verInstitucion(id) }} />
        )}
        {vista === 'persona' && persona && (
          <FichaContacto
            p={persona}
            inst={persona.institucion_id ? porId.get(persona.institucion_id) : undefined}
            esAdmin={esAdmin}
            alEditar={() => setEdPers({ ...persona })}
            alFavorito={(v) => void actualizarPersona(persona, 'favorito', v)}
            alDestacar={(v) => void actualizarPersona(persona, 'destacado', v)}
            alVerInstitucion={verInstitucion}
            alDesactivar={() => void desactivar(persona)}
            alAvisar={avisar}
            alVisita={invitado ? undefined : () => setVisitaDe(persona)}
            versionVisitas={versionVisitas}
          />
        )}
        {vista === 'persona' && persona && (
          <Relacionados persona={persona} personas={personas} porId={porId} alVer={verPersona} alAvisar={avisar}
            alEditar={(p) => setEdPers({ ...p })} alUsar={invitado ? undefined : alUsar} />
        )}
        {extra?.contenido({ institucion: actual, cerrar: alCerrar })}
      </Box>

      {/* Los formularios de la página del Directorio, encima de la ventana. */}
      <FormularioInstitucion
        inicial={edInst}
        todas={todas}
        instAll={instAll}
        alCerrar={() => setEdInst(null)}
        alGuardado={(r, nuevo) => {
          setEdInst(null)
          avisar('success', nuevo ? `«${r.nombre}» agregada al directorio.` : 'Institución guardada.')
          cambiado()
          if (nuevo && r.id) verInstitucion(r.id)
        }}
        alError={(texto) => avisar('error', texto)}
        alAbrirOtra={verInstitucion}
      />
      <FormularioContacto
        inicial={edPers}
        todas={todas}
        personas={personas}
        etiquetas={etiquetasEnUso(personas).map((e) => e.nombre)}
        alCerrar={() => setEdPers(null)}
        alGuardado={(p, nuevo) => {
          setEdPers(null)
          avisar('success', nuevo ? `«${p.nombre}» agregado al directorio.` : 'Contacto guardado.')
          cambiado()
        }}
        alAbrirOtra={(p) => { setEdPers(null); verPersona(p) }}
      />
      {visitaDe && (
        <DialogoVisita persona={visitaDe} alCerrar={() => setVisitaDe(null)}
          alRegistrada={() => { setVisitaDe(null); setVersionVisitas((v) => v + 1); avisar('success', 'Visita registrada.') }} />
      )}
      <Snackbar open={aviso !== null} autoHideDuration={5000} onClose={() => setAviso(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity={aviso?.tipo ?? 'success'} onClose={() => setAviso(null)}>{aviso?.texto}</Alert>
      </Snackbar>
    </Dialog>
  )
}

/** La ficha de una persona o de una institución del Directorio por su id, en el mismo vistazo (2026-11-14: «Ver ficha»
 *  de un nodo del mapa de relaciones, sin salir de donde se está). Se abre cuando el directorio ya está leído. */
export function VistazoDeFicha({ persona: personaId, institucion: institucionId, alCerrar }: {
  persona?: number
  institucion?: number
  alCerrar: () => void
}) {
  const [datos] = useDirectorio()
  const persona = useMemo(() => (datos && personaId ? datos.personas.find((p) => p.id === personaId) ?? null : null), [datos, personaId])
  const institucion = useMemo(() => {
    const id = institucionId ?? persona?.institucion_id
    return datos && id ? datos.instituciones.find((i) => i.id === id) ?? null : null
  }, [datos, institucionId, persona])
  if (!datos) return null
  return <Vistazo abierto vista={persona ? 'persona' : 'ficha'} institucion={institucion} persona={persona} alCerrar={alCerrar} />
}

/** Las pastillas bajo «Institución o entidad del destinatario» y su ventana. Sin nada que el directorio conozca, no
 *  se pintan. Van marcadas `data-zona-libre`: en un documento firmado (solo lectura) siguen abriendo la ventana. */
export default function AccesosDirectorio({ institucion, persona, extras = [], vertical = false, alUsar }: {
  /** El texto del campo «Institución o entidad del destinatario». */
  institucion: string
  /** El «Nombre del destinatario» (la primera línea). */
  persona?: string
  extras?: PestanaExtra[]
  /** Desde la ficha del destinatario, poner a un contacto relacionado como destinatario o como copia (2026-10-31). */
  alUsar?: AlUsar
  /** Una pastilla por renglón, con su rótulo completo (la columna izquierda de la ficha en la computadora). */
  vertical?: boolean
}) {
  const [datos] = useDirectorio()
  const pers = useMemo(() => (datos ? personaPorNombre(persona ?? '', datos.personas) : null), [datos, persona])
  const inst = useMemo(() => {
    if (!datos) return null
    const porNombre = institucionPorNombre(institucion, datos.instituciones)
    if (porNombre || institucion.trim()) return porNombre
    return pers?.institucion_id ? datos.instituciones.find((i) => i.id === pers.institucion_id) ?? null : null
  }, [datos, institucion, pers])
  const conOrganigrama = useMemo(() => {
    if (!datos || !inst) return false
    const raiz = entidadDe(inst, new Map(datos.instituciones.map((i) => [i.id, i])))
    return datos.instituciones.some((i) => i.activo && i.parent_id === raiz.id)
  }, [datos, inst])
  const [abierta, setAbierta] = useState<Vista | null>(null)
  // En el teléfono, rótulos cortos: dos pastillas por renglón.
  const celular = useMediaQuery(useTheme().breakpoints.down('sm')) && !vertical

  if (!inst && !pers) return null
  return (
    <Box data-zona-libre sx={vertical
      ? { display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 0.25 }
      : { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.75, mt: 0.25, mb: 1 }}>
      {inst && <Pastilla ancha={vertical} icono={<ApartmentOutlinedIcon />} texto={celular ? 'Institución' : 'Ficha de la institución'} alPulsar={() => setAbierta('ficha')} />}
      {conOrganigrama && <Pastilla ancha={vertical} icono={<AccountTreeOutlinedIcon />} texto="Organigrama" alPulsar={() => setAbierta('organigrama')} />}
      {pers && <Pastilla ancha={vertical} icono={<PersonOutlineIcon />} texto={celular ? 'Destinatario' : 'Ficha del destinatario'} alPulsar={() => setAbierta('persona')} />}
      {inst && extras.map((x) => <Pastilla ancha={vertical} key={x.clave} icono={x.icono} texto={x.etiqueta} alPulsar={() => setAbierta(x.clave)} />)}
      <Vistazo abierto={abierta !== null} vista={abierta ?? 'ficha'} institucion={inst} persona={pers} extras={inst ? extras : []} alUsar={alUsar}
        alCerrar={() => setAbierta(null)} />
    </Box>
  )
}
