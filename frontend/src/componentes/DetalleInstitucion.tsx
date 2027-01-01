/**
 * FICHA DE UNA INSTITUCIÓN del directorio: dónde está en el Estado (ruta),
 * qué datos usa el sistema y cuáles faltan, su contacto y trámite, sus
 * AUTORIDADES (personas vinculadas), sus DEPENDENCIAS, sus ENLACES y la
 * procedencia del organigrama oficial.
 *
 * Rediseño (Edison 2026-10-01: «el directorio es una base estructural del
 * sistema; más claro, fácil de entender y sencillo de manejar»):
 *   - `FichaInstitucion` es el contenido; en escritorio va a la derecha de la
 *     lista (sin ventana encima) y en el celular dentro de `DetalleInstitucion`,
 *     a pantalla completa;
 *   - arriba, «Lo que usa el sistema»: cada dato con su uso y si está;
 *   - las autoridades con su contacto pulsable y editables desde aquí, y
 *     «Agregar autoridad» con la institución ya puesta; por jerarquía desde el 2026-12-22 (directorio/ListaAutoridades.tsx);
 *   - QUÉ ES Y QUÉ HACE (2026-12-24): sus funciones, su base legal y sus relaciones, cada dato con su fuente
 *     (directorio/conocimiento/SaberDeInstitucion.tsx); la sección solo aparece si hay algo cargado;
 *   - sus DOCUMENTOS (2026-11-14): lo enviado a ella y lo recibido de ella (directorio/DocumentosDeFicha.tsx).
 * Crear o quitar enlaces sigue siendo solo del administrador (el backend
 * rechaza al resto con 403); verlos, de todos.
 */
import { useCallback, useEffect, useState } from 'react'
import SaberDeInstitucion from './directorio/conocimiento/SaberDeInstitucion'
import AvanceDeFicha from './directorio/avance/AvanceDeFicha'
import type { Avance } from './directorio/avance/avance'
import SeguimientoDeFicha from './directorio/vigencia/SeguimientoDeFicha'
import type { AccionesDeVigencia } from './directorio/vigencia/AccionesDeDato'
import type { Vigencias } from './directorio/vigencia/vigencia'
import Dialog from '@mui/material/Dialog'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import Chip from '@mui/material/Chip'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import TextField from '@mui/material/TextField'
import MenuItem from '@mui/material/MenuItem'
import Link from '@mui/material/Link'
import Collapse from '@mui/material/Collapse'
import LinearProgress from '@mui/material/LinearProgress'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import AccountTreeIcon from '@mui/icons-material/AccountTree'
import EditIcon from '@mui/icons-material/Edit'
import AddLinkIcon from '@mui/icons-material/AddLink'
import PersonAddAlt1OutlinedIcon from '@mui/icons-material/PersonAddAlt1Outlined'
import SubdirectoryArrowRightIcon from '@mui/icons-material/SubdirectoryArrowRight'
import CloseIcon from '@mui/icons-material/Close'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { api } from '../api'
import DosVias from './directorio/DosVias'
import { NIVELES, fechaLegible, pendientesDe, requisitosInstitucion, rotuloCampo, queEs, type Institucion, type Persona } from '../directorio'
import { confirmar } from './Dialogos'
import ListaAutoridades from './directorio/ListaAutoridades'
import DocumentosDeFicha from './directorio/DocumentosDeFicha'
import NotasAdhesivas from '@qillqa/tiqsi/adhesivas'
import TextoApa from './TextoApa'
import { referenciaDato, referenciaFuente, referenciaNormaTexto } from '../fuentesApa'
import { PALETA } from '../paleta'

/** Se conserva el nombre: lo importan el organigrama y otras piezas. */
export type InstitucionDet = Institucion

interface EnlaceInst {
  id: number
  tipo: string
  url: string
  etiqueta: string
}

export const ETIQUETA_ENLACE: Record<string, string> = {
  mesa_partes: 'Mesa de partes',
  oficial: 'Portal oficial',
  transparencia: 'Transparencia',
  funcionarios: 'Funcionarios',
  seguimiento: 'Seguimiento',
  datos: 'Datos',
  servicio: 'Servicio',
  otro: 'Otro',
}

// Clasificación del órgano según el ROF (organigrama oficial).
export const ETIQUETA_CATEGORIA: Record<string, string> = {
  alta_direccion: 'Alta Dirección',
  organo_control: 'Órgano de control',
  organo_defensa: 'Defensa jurídica',
  organo_linea: 'Órgano de línea',
  organo_apoyo: 'Órgano de apoyo',
  organo_asesoramiento: 'Órgano de asesoramiento',
  organo_resolutivo: 'Órgano resolutivo',
  organo_especializado: 'Órgano especializado',
  organo_consultivo: 'Órgano consultivo',
  organo_coordinacion: 'Órgano de coordinación',
  organo_desconcentrado: 'Órgano desconcentrado',
  unidad_organica: 'Unidad orgánica',
  programa: 'Programa',
  proyecto: 'Proyecto especial',
  adscrito: 'Organismo adscrito',
  comision: 'Comisión / Consejo',
}

/** Un bloque de la ficha: título con su número y el contenido. */
function Seccion({ titulo, n, accion, children }: { titulo: string; n?: number; accion?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '16px', bgcolor: 'background.paper', p: { xs: 1.5, sm: 2 }, mb: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
        <Typography sx={{ fontWeight: 600, fontSize: 14, flex: 1 }}>
          {titulo}
          {n !== undefined && <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}> · {n}</Box>}
        </Typography>
        {accion}
      </Box>
      {children}
    </Box>
  )
}

const copiar = (texto: string, alAvisar?: (t: 'success' | 'error', x: string) => void) =>
  navigator.clipboard?.writeText(texto).then(() => alAvisar?.('success', `Copiado: ${texto}`)).catch(() => {})

export function FichaInstitucion({
  inst,
  todas,
  version = 0,
  alEditar,
  alNavegar,
  alOrganigrama,
  alAvisar,
  alNuevaPersona,
  alEditarPersona,
  alVerPersona,
  alCargarConocimiento,
  alRevisarOrgano,
  alCompletarConIa,
  avance,
  vigencias,
  alCambioAvance,
  alCerrar,
}: {
  inst: Institucion
  /** Lista completa (para resolver padre e hijos sin más consultas). */
  todas: Institucion[]
  /** Cambia tras guardar una persona: la ficha vuelve a pedir sus autoridades. */
  version?: number
  alEditar: (i: Institucion) => void
  /** Cambia la ficha a otra institución (padre o dependencia). */
  alNavegar: (id: number) => void
  alOrganigrama?: (i: Institucion) => void
  alAvisar?: (tipo: 'success' | 'error', texto: string) => void
  alNuevaPersona?: (institucionId: number) => void
  alEditarPersona?: (p: Persona) => void
  /** Tocar el nombre de una autoridad abre su ficha de contacto (2026-10-13). */
  alVerPersona?: (p: Persona) => void
  /** «Cargar» conocimiento (funciones, base legal) desde un documento oficial: recibe la entidad con vida propia a la que pertenece. */
  alCargarConocimiento?: (entidad: Institucion, documento?: string) => void
  alRevisarOrgano?: AccionesDeVigencia['alRevisarOrgano']
  /** Personas o datos de contacto con un prompt y el YAML que devuelve el asistente (2026-12-25). */
  alCompletarConIa?: (inst: Institucion, que: 'funcionarios' | 'contacto', pegado?: string, alGuardar?: () => void) => void
  /** Qué está implementado y qué falta de cada entidad (2026-12-25); sin él, la ficha dice solo lo que le falta al sistema. */
  avance?: Avance | null
  /** Qué tan al día está cada una (2026-12-25). */
  vigencias?: Vigencias | null
  alCambioAvance?: () => void
  alCerrar?: () => void
}) {
  const esAdmin = localStorage.getItem('qillqa_rol') === 'administrador'
  const [enlaces, setEnlaces] = useState<EnlaceInst[]>([])
  const [personas, setPersonas] = useState<Persona[] | null>(null)
  const [nuevo, setNuevo] = useState({ tipo: 'otro', url: '', etiqueta: '' })
  const [conFormEnlace, setConFormEnlace] = useState(false)
  const [guardando, setGuardando] = useState(false)
  // Cuántos datos de conocimiento tiene (null: aún no se sabe): la sección no se pinta vacía.
  const [nSaber, setNSaber] = useState<number | null>(null)
  useEffect(() => setNSaber(null), [inst.id])

  const cargar = useCallback(() => {
    api<EnlaceInst[]>(`/api/directorio/instituciones/${inst.id}/enlaces`).then(setEnlaces).catch(() => setEnlaces([]))
    api<Persona[]>(`/api/directorio/personas?institucion_id=${inst.id}`).then(setPersonas).catch(() => setPersonas([]))
  }, [inst.id])
  useEffect(() => {
    setNuevo({ tipo: 'otro', url: '', etiqueta: '' })
    setConFormEnlace(false)
    setPersonas(null)
    cargar()
  }, [cargar, version])

  const [notasEnteras, setNotasEnteras] = useState(false)
  const padre = todas.find((t) => t.id === inst.parent_id) ?? null
  const hijos = todas.filter((t) => t.parent_id === inst.id).sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre))
  const nietos = (id: number) => todas.filter((t) => t.parent_id === id).length
  // Ruta jerárquica completa (raíz → … → padre), para ubicar el órgano.
  const ruta: Institucion[] = []
  {
    let n: Institucion | undefined = padre ?? undefined
    const vistos = new Set<number>()
    while (n && !vistos.has(n.id)) {
      vistos.add(n.id)
      ruta.unshift(n)
      n = n.parent_id !== null ? todas.find((t) => t.id === n!.parent_id) : undefined
    }
  }
  const entidad = ruta[0] ?? null
  // La mesa de partes, la de la superior más cercana que la tenga (como `mesas_partes.mesa_de`); el reglamento, el de la
  // entidad con vida propia a la que pertenece: lo del INIA no es del MIDAGRI, aunque cuelgue de él.
  const deLaMasCercana = [...ruta].reverse()
  const conMesa = deLaMasCercana.find((i) => i.url_mesa_partes) ?? entidad
  const suEntidad = [inst, ...deLaMasCercana].find((i) => i.categoria === 'adscrito') ?? entidad ?? inst
  const suAvance = avance?.entidades.find((e) => e.id === inst.id)
  const suVigencia = vigencias?.entidades.find((e) => e.id === inst.id)
  const requisitos = requisitosInstitucion(inst, personas ? personas.filter((p) => p.activo).length : null)
  const pendientes = pendientesDe(inst)
  const completos = requisitos.filter((r) => r.ok).length

  const agregarEnlace = async () => {
    if (!nuevo.url.trim()) return
    setGuardando(true)
    try {
      await api(`/api/directorio/instituciones/${inst.id}/enlaces`, { method: 'POST', body: JSON.stringify(nuevo) })
      setNuevo({ tipo: 'otro', url: '', etiqueta: '' })
      setConFormEnlace(false)
      cargar()
      alAvisar?.('success', 'Enlace agregado.')
    } catch (e) {
      alAvisar?.('error', e instanceof Error ? e.message : 'No se pudo agregar el enlace.')
    } finally {
      setGuardando(false)
    }
  }
  const eliminarEnlace = async (e: EnlaceInst) => {
    if (!(await confirmar(`¿Eliminar el enlace «${ETIQUETA_ENLACE[e.tipo] ?? e.tipo}» (${e.url})?`, { aceptar: 'Eliminar', peligro: true }))) return
    try {
      await api(`/api/directorio/enlaces/${e.id}`, { method: 'DELETE' })
      cargar()
    } catch (err) {
      alAvisar?.('error', err instanceof Error ? err.message : 'No se pudo eliminar.')
    }
  }

  /** Un dato de contacto: etiqueta, valor (enlace si es URL) y copiar. */
  const dato = (etiqueta: string, valor: string, tipo: 'texto' | 'url' | 'correo' | 'tel' = 'texto') => !valor ? null : (
    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, py: 0.5, minWidth: 0, borderTop: '1px solid', borderColor: 'divider', '&:first-of-type': { borderTop: 'none' } }}>
      <Typography sx={{ fontSize: 13, color: 'text.secondary', width: { xs: 104, sm: 128 }, flexShrink: 0 }}>{etiqueta}</Typography>
      <Box sx={{ flex: 1, minWidth: 0, fontSize: 14, overflowWrap: 'anywhere' }}>
        {!valor ? (
          <Box component="span" sx={{ color: 'text.disabled' }}>—</Box>
        ) : tipo === 'url' ? (
          <Link href={valor} target="_blank" rel="noopener">{valor.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')} <OpenInNewIcon sx={{ fontSize: 12 }} /></Link>
        ) : tipo === 'correo' ? (
          <Link href={`mailto:${valor}`}>{valor}</Link>
        ) : tipo === 'tel' ? (
          <Link href={`tel:${valor.replace(/\s/g, '')}`}>{valor}</Link>
        ) : (
          valor
        )}
      </Box>
      {valor && tipo !== 'url' && (
        <Tooltip title="Copiar">
          <IconButton size="small" onClick={() => copiar(valor, alAvisar)} sx={{ p: 0.25, alignSelf: 'center' }} aria-label={`Copiar ${etiqueta}`}>
            <ContentCopyIcon sx={{ fontSize: 15 }} />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  )

  return (
    <Box>
      {/* Cabecera: dónde está, qué es y las acciones. */}
      <Box sx={{ mb: 1.5 }}>
        {ruta.length > 0 && (
          <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.25, mb: 0.5 }}>
            {ruta.map((r) => (
              <Box key={r.id} sx={{ display: 'inline-flex', alignItems: 'center' }}>
                <Link component="button" onClick={() => alNavegar(r.id)} sx={{ fontSize: 13 }}>{r.siglas || r.nombre}</Link>
                <ChevronRightIcon sx={{ fontSize: 15, color: 'text.disabled' }} />
              </Box>
            ))}
          </Box>
        )}
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
          <Typography component="h2" sx={{ fontSize: { xs: 16, sm: 20 }, fontWeight: 700, lineHeight: 1.3, flex: 1, overflowWrap: 'anywhere' }}>
            {inst.siglas && <Box component="span" sx={{ color: 'primary.main' }}>{inst.siglas} · </Box>}
            {inst.nombre}
          </Typography>
          {alCerrar && (
            <IconButton onClick={alCerrar} aria-label="Cerrar la ficha" sx={{ mt: -0.5 }}>
              <CloseIcon />
            </IconButton>
          )}
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
          {[queEs(inst), inst.categoria ? ETIQUETA_CATEGORIA[inst.categoria] ?? inst.categoria : '', inst.nivel_gobierno ? `nivel ${NIVELES[inst.nivel_gobierno]?.toLowerCase() ?? inst.nivel_gobierno}` : '',
            inst.lugar || inst.region || ''].filter(Boolean).join(' · ')}
          {!inst.activo && <Box component="span" sx={{ color: 'error.main', fontWeight: 600 }}> · Inactiva: no se sugiere</Box>}
        </Typography>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1.5 }}>
          <Button size="small" variant="contained" startIcon={<EditIcon />} onClick={() => alEditar(inst)}>Editar datos</Button>
          {alOrganigrama && hijos.length > 0 && <Button size="small" variant="outlined" startIcon={<AccountTreeIcon />} onClick={() => alOrganigrama(inst)}>Organigrama</Button>}
        </Box>
      </Box>

      {/* Qué está y qué falta (2026-12-25): en una entidad reemplaza a las dos líneas de «falta», que decían lo mismo por partes. */}
      {suAvance && (
        <AvanceDeFicha key={inst.id} e={suAvance} aspectos={avance!.aspectos} alCambio={() => alCambioAvance?.()} alAvisar={alAvisar}
          alCargar={alCargarConocimiento && ((documento) => alCargarConocimiento(inst, documento))}
          alAgregarPersona={alNuevaPersona && (() => alNuevaPersona(inst.id))} alEditar={() => alEditar(inst)}
          alCompletarConIa={alCompletarConIa && ((que) => alCompletarConIa(inst, que))} />
      )}
      {suVigencia && (
        <SeguimientoDeFicha key={`v${inst.id}`} inst={inst} resumen={suVigencia} version={version} alCambio={() => alCambioAvance?.()} alAvisar={alAvisar}
          alCargar={alCargarConocimiento && ((documento) => alCargarConocimiento(inst, documento))}
          alAgregarPersona={alNuevaPersona && (() => alNuevaPersona(inst.id))} alEditar={() => alEditar(inst)}
          alCompletarConIa={alCompletarConIa && ((que, pegado, alGuardar) => alCompletarConIa(inst, que, pegado, alGuardar))}
          alRevisarOrgano={alRevisarOrgano} />
      )}
      {/* Lo que usa el sistema (2026-12-24, Edison: «que no sea abrumador, sin información irrelevante ni redundancias»):
          una línea con lo que falta; el para qué de cada dato, al pasar el cursor. Completa, no dice nada. */}
      {!suAvance && requisitos.some((r) => !r.ok) && (
        <Box sx={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 1, rowGap: 0.25, mb: 1.5, px: 0.5, fontSize: 13, color: 'text.secondary' }}>
          <Box component="span" sx={{ fontWeight: 600, color: 'warning.dark' }}>Falta para el sistema ({requisitos.length - completos} de {requisitos.length}):</Box>
          {requisitos.filter((r) => !r.ok).map((r, i, l) => (
            <Tooltip key={r.clave} title={r.uso}><Box component="span">{r.texto.toLowerCase()}{i < l.length - 1 ? ',' : ''}</Box></Tooltip>
          ))}
        </Box>
      )}
      {/* Qué es y qué hace (2026-12-24): montada siempre para saber si hay algo, visible solo si lo hay. */}
      <Box sx={{ display: nSaber ? 'block' : 'none', border: '1px solid', borderColor: 'divider', borderRadius: '16px', bgcolor: 'background.paper', p: { xs: 1.5, sm: 2 }, mb: 1.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
          <Typography sx={{ fontWeight: 600, fontSize: 14, flex: 1 }}>Qué es y qué hace</Typography>
          {esAdmin && alCargarConocimiento && <Button size="small" onClick={() => alCargarConocimiento(suEntidad)}>Cargar</Button>}
        </Box>
        <SaberDeInstitucion institucionId={inst.id} version={version} alNavegar={alNavegar} alAvisar={alAvisar} alContar={setNSaber} />
      </Box>
      {!suAvance && nSaber === 0 && esAdmin && alCargarConocimiento && suEntidad.id === inst.id && hijos.length > 0 && (
        <Box sx={{ mb: 1.5, px: 0.5, fontSize: 13, color: 'text.secondary' }}>
          Sin funciones ni base legal cargadas. <Link component="button" onClick={() => alCargarConocimiento(inst)} sx={{ fontSize: 13 }}>Cargarlas desde su reglamento</Link>
        </Box>
      )}

      {!inst.url_mesa_partes && conMesa && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1.5, px: 0.5 }}>
          Se tramita por la mesa de partes de{' '}
          <Link component="button" onClick={() => alNavegar(conMesa.id)} sx={{ fontSize: 'inherit' }}>{conMesa.siglas || conMesa.nombre}</Link>.
        </Typography>
      )}

      <Seccion titulo="Contacto y trámite"
        accion={alCompletarConIa && <DosVias texto="Actualizar" rotulo="Actualizar los datos de contacto" alFormulario={() => alEditar(inst)} alIa={() => alCompletarConIa(inst, 'contacto')} />}>
        {/* Lo que está por confirmar (2026-10-28): una línea. Lo que falta ya lo dice la línea de arriba. */}
        {(pendientes.confirmar.length > 0 || pendientes.nota) && (
          <Box sx={{ mb: 0.75, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
            {pendientes.confirmar.length > 0 && (
              <Typography sx={{ fontSize: 13, color: 'text.secondary' }}><b>Por confirmar:</b> {pendientes.confirmar.map(rotuloCampo).join(', ')}</Typography>
            )}
            {pendientes.nota && <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>{pendientes.nota}</Typography>}
          </Box>
        )}
        {dato('Mesa de partes', inst.url_mesa_partes, 'url')}
        {/* El correo de la mesa de partes virtual y el horario de atención, junto al enlace (2026-10-28), con «Copiar». */}
        {inst.email_mesa_partes && dato('Correo de mesa de partes', inst.email_mesa_partes, 'correo')}
        {inst.horario && dato('Horario', inst.horario)}
        {dato('Portal oficial', inst.url_oficial, 'url')}
        {dato('Correo', inst.email, 'correo')}
        {dato('Teléfono', inst.telefono, 'tel')}
        {dato('Dirección', inst.direccion)}
        {dato('RUC', inst.ruc)}
        {inst.notas && (
          <Box sx={{ pt: 0.75, mt: 0.25, borderTop: '1px solid', borderColor: 'divider' }}>
            <Typography sx={{ fontSize: 13, color: 'text.secondary', mb: 0.25 }}>Notas</Typography>
            {/* Recortadas a cuatro líneas: una nota de veinte tapaba las autoridades. */}
            <Typography sx={{ fontSize: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', ...(notasEnteras ? {} : { display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }) }}>{inst.notas}</Typography>
            {inst.notas.length > 280 && <Button size="small" onClick={() => setNotasEnteras(!notasEnteras)} sx={{ ml: -0.5, mt: 0.25 }}>{notasEnteras ? 'Ver menos' : 'Ver todo'}</Button>}
          </Box>
        )}
      </Seccion>

      {/* Las notas adhesivas de la institución (2026-12-13): la misma pieza de las fichas de contacto y de los recibidos. */}
      <NotasAdhesivas entidad={`inst:${inst.id}`} rotulo={inst.siglas || inst.nombre} sx={{ mb: 2 }} />

      <Seccion
        titulo="Autoridades y funcionarios"
        n={personas?.length}
        accion={(alNuevaPersona || alCompletarConIa) && (
          <DosVias texto="Agregar" rotulo="Agregar autoridades o funcionarios" icono={<PersonAddAlt1OutlinedIcon />} alFormulario={alNuevaPersona && (() => alNuevaPersona(inst.id))}
            alIa={alCompletarConIa && (() => alCompletarConIa(inst, 'funcionarios'))} notaFormulario="Una persona a la vez" notaIa="Varias a la vez: copiar un prompt y pegar el resultado" />
        )}
      >
        {personas === null && <LinearProgress sx={{ my: 1 }} />}
        {personas?.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            Sin personas vinculadas. Agregue a su titular: el sistema lo sugiere como destinatario al redactar.
          </Typography>
        )}
        {personas && personas.length > 0 && <ListaAutoridades key={inst.id} personas={personas} alVer={alVerPersona} alEditar={alEditarPersona} />}
      </Seccion>

      {/* Lo enviado a la institución (su entidad, el cargo de un destinatario o una copia) y lo recibido de ella
          (2026-11-14, Edison: «encontrar un documento enviado a una entidad»). */}
      {localStorage.getItem('qillqa_rol') !== 'invitado' && (
        <Box sx={{ mb: 2 }}><DocumentosDeFicha institucionId={inst.id} /></Box>
      )}

      <Seccion titulo="Dependencias" n={hijos.length}>
        {hijos.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            Sin dependencias: edite una oficina y elija esta institución en «Depende de».
          </Typography>
        ) : (
          <Box sx={{ maxHeight: 320, overflowY: 'auto', mx: -0.5 }}>
            {hijos.map((h) => (
              <Box
                key={h.id}
                onClick={() => alNavegar(h.id)}
                role="button"
                sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: 0.5, py: 0.6, borderRadius: 1, cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}
              >
                <SubdirectoryArrowRightIcon sx={{ fontSize: 16, color: 'text.disabled' }} />
                <Typography sx={{ fontSize: 14, flex: 1, minWidth: 0 }}>{h.siglas ? <b>{h.siglas} · </b> : null}{h.nombre}</Typography>
                {h.categoria && <Chip size="small" variant="outlined" label={ETIQUETA_CATEGORIA[h.categoria] ?? h.categoria} sx={{ height: 19, fontSize: 11, display: { xs: 'none', sm: 'flex' } }} />}
                {nietos(h.id) > 0 && <Chip size="small" label={nietos(h.id)} sx={{ height: 19, fontSize: 11 }} />}
              </Box>
            ))}
          </Box>
        )}
      </Seccion>

      <Seccion
        titulo="Enlaces institucionales"
        n={enlaces.length}
        accion={esAdmin && !conFormEnlace && <Button size="small" startIcon={<AddLinkIcon />} onClick={() => setConFormEnlace(true)}>Agregar</Button>}
      >
        {enlaces.length === 0 && !conFormEnlace && <Typography variant="body2" color="text.secondary">Sin enlaces (transparencia, funcionarios, seguimiento de trámites…).</Typography>}
        {enlaces.map((e) => (
          <Box key={e.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.4, minWidth: 0 }}>
            <Chip size="small" variant="outlined" label={ETIQUETA_ENLACE[e.tipo] ?? e.tipo} sx={{ width: { xs: 'auto', sm: 118 }, flexShrink: 0 }} />
            <Link href={e.url} target="_blank" rel="noopener" sx={{ flex: 1, minWidth: 0, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {e.etiqueta || e.url.replace(/^https?:\/\/(www\.)?/, '')} <OpenInNewIcon sx={{ fontSize: 12 }} />
            </Link>
            {esAdmin && (
              <Tooltip title="Eliminar enlace">
                <IconButton size="small" color="error" onClick={() => eliminarEnlace(e)}><DeleteOutlineIcon fontSize="small" /></IconButton>
              </Tooltip>
            )}
          </Box>
        ))}
        <Collapse in={esAdmin && conFormEnlace} unmountOnExit>
          <Box sx={{ display: 'flex', gap: 1, mt: 1, alignItems: { xs: 'stretch', sm: 'center' }, flexDirection: { xs: 'column', sm: 'row' } }}>
            <TextField select size="small" label="Tipo" value={nuevo.tipo} onChange={(e) => setNuevo({ ...nuevo, tipo: e.target.value })} sx={{ width: { xs: '100%', sm: 150 } }}>
              {Object.entries(ETIQUETA_ENLACE).map(([v, t]) => <MenuItem key={v} value={v}>{t}</MenuItem>)}
            </TextField>
            <TextField size="small" label="URL" placeholder="https://…" value={nuevo.url} onChange={(e) => setNuevo({ ...nuevo, url: e.target.value })} sx={{ flex: 1 }} autoFocus />
            <TextField size="small" label="Etiqueta (opcional)" value={nuevo.etiqueta} onChange={(e) => setNuevo({ ...nuevo, etiqueta: e.target.value })} sx={{ width: { xs: '100%', sm: 160 } }} />
          </Box>
          <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end', mt: 1 }}>
            <Button size="small" onClick={() => setConFormEnlace(false)}>Cancelar</Button>
            <Button size="small" variant="contained" onClick={agregarEnlace} disabled={guardando || !nuevo.url.trim()}>Agregar enlace</Button>
          </Box>
        </Collapse>
      </Seccion>

      {/* Procedencia: la general (organigrama oficial, actualización periódica) y, desde el 2026-10-28, la de cada dato
          (de dónde salió, cuándo y si falta confirmarlo), para el directorio completo de las entidades. */}
      {(inst.fuente || inst.url_fuente || inst.norma || inst.fecha_consulta || (inst.procedencia ?? []).length > 0) && (
        <Seccion titulo="Procedencia">
          {/* En APA 7 (2026-11-16, docs/decisiones.md §Toda fuente, en APA 7): la fuente como página consultada (autor, título,
              «Recuperado el …», la URL entera) y la norma como norma peruana; la forma, la de `fuentesApa.ts` y Tiqsi. */}
          {(inst.fuente || inst.url_fuente) && <Typography variant="body2">Fuente: <TextoApa texto={referenciaFuente(inst)} /></Typography>}
          {inst.norma && <Typography variant="body2" sx={{ mt: 0.5 }}>Norma: <TextoApa texto={referenciaNormaTexto(inst.norma)} /></Typography>}
          {inst.fecha_consulta && !inst.url_fuente && <Typography variant="body2">Consultado: {fechaLegible(inst.fecha_consulta)}</Typography>}
          {(inst.procedencia ?? []).length > 0 && (
            <Box sx={{ mt: inst.fuente || inst.url_fuente || inst.norma || inst.fecha_consulta ? 1 : 0 }}>
              {(inst.procedencia ?? []).map((d, k) => (
                <Box key={`${d.campo}-${k}`} sx={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 1, rowGap: 0.25, py: 0.5,
                  borderTop: k ? '1px solid' : 'none', borderColor: 'divider' }}>
                  <Typography sx={{ fontSize: 13, color: 'text.secondary', width: { xs: 104, sm: 128 }, flexShrink: 0 }}>{rotuloCampo(d.campo)}</Typography>
                  <Box sx={{ flex: 1, minWidth: 0, fontSize: 13, display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 1 }}>
                    {/* La procedencia del dato, en APA con su URL entera (2026-11-16). */}
                    {d.url ? <TextoApa texto={referenciaDato(inst, d.url, d.fecha)} />
                      : <Box component="span" sx={{ color: 'text.disabled' }}>sin enlace</Box>}
                    {d.fecha && !d.url && <Box component="span" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{fechaLegible(d.fecha)}</Box>}
                    {d.confirmar && <Chip size="small" variant="outlined" label="por confirmar" sx={{ height: 20, fontSize: 11 }} />}
                  </Box>
                </Box>
              ))}
            </Box>
          )}
        </Seccion>
      )}
      <Typography variant="caption" color="text.disabled">Origen del registro: {inst.origen || '—'}</Typography>
    </Box>
  )
}

/** La ficha en una ventana (celular y tableta: a pantalla completa en el celular). */
export default function DetalleInstitucion({
  inst,
  ...resto
}: Omit<React.ComponentProps<typeof FichaInstitucion>, 'inst' | 'alCerrar'> & { inst: Institucion | null; alCerrar: () => void }) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  if (!inst) return null
  return (
    <Dialog open onClose={resto.alCerrar} maxWidth="md" fullWidth fullScreen={celular} PaperProps={{ sx: { bgcolor: PALETA.fondo } }}>
      <Box sx={{ p: { xs: 1.5, sm: 2.5 }, overflowY: 'auto' }}>
        <FichaInstitucion inst={inst} {...resto} />
      </Box>
    </Dialog>
  )
}
