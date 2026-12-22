/**
 * ALTA Y EDICIÓN DE UN CONTACTO (2026-10-13), como el formulario de Google Contacts: a la vista
 * solo lo que se usa siempre y «Ver más» para el resto (correo, tratamiento, área, oficina,
 * teléfono fijo, anexo, correo alterno, notas y si se sugiere al redactar).
 *
 * Registro rápido (2026-10-22, la secretaria: «registrar rápido esos contactos, sus fechas de
 * visita; uno o dos celulares de cada gremio, barriada o sindicato»): nombre, celular, la
 * institución del directorio o la organización escrita (el sindicato, el consejo estudiantil),
 * el cargo, el LUGAR (desde el 2026-10-27 por ubigeo: departamento, provincia, distrito, centro poblado y dirección
 * si aplican, `CamposLugar`) y las ETIQUETAS como pastillas a la vista. Con «Visita a la entidad»
 * elegida en un contacto nuevo, la fecha (hoy), el motivo y dónde: se guarda la visita con él. Se guarda por la API de siempre (`/api/directorio/personas`),
 * con la ficha completa; la foto se sube después, a su propia ruta.
 *
 * Antes de crear avisa de los posibles duplicados (mismo nombre, celular o correo). Quien tiene
 * cuenta en Qillqa: nombre, cargo, correo y celular quedan fijos (se cambian en Mi perfil o en
 * Administración, docs/arquitectura.md §27).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Autocomplete from '@mui/material/Autocomplete'
import MenuItem from '@mui/material/MenuItem'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import Link from '@mui/material/Link'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import AddAPhotoOutlinedIcon from '@mui/icons-material/AddAPhotoOutlined'
import CloseIcon from '@mui/icons-material/Close'
import PersonOutlineIcon from '@mui/icons-material/PersonOutline'
import PhoneIphoneOutlinedIcon from '@mui/icons-material/PhoneIphoneOutlined'
import MailOutlineIcon from '@mui/icons-material/MailOutline'
import ApartmentOutlinedIcon from '@mui/icons-material/ApartmentOutlined'
import WorkOutlineIcon from '@mui/icons-material/WorkOutline'
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined'
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined'
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined'
import { api, subirArchivo } from '../../api'
import { TRATAMIENTOS, avisoCorreo, conDosPuntos, parecidas, siglasPropuestas, tipoUno, type Institucion, type Persona } from '../../directorio'
import AvatarContacto from './AvatarContacto'
import { capitalDe, cargarUbigeos } from '../../ubigeo'
import CamposLugar from './CamposLugar'
import { useCargoOcupado } from './CargoOcupado'
import { PAPEL_LISTA, TITULO_GRUPO } from './estilos'
import CampoSugerido from './CampoSugerido'
import { celularPeruano, enUso, organizacionPorSiglas, partirNombre, plano, problemaDni, problemaTelefono, separarTratamiento, siglasDeOrganizacion } from './contactos'
import { CamposVisita, ElegirEtiquetas, registrarVisita, visitaVacia, type DatosVisita } from './Visitas'

const VISITA = 'Visita a la entidad'
// Los departamentos del Perú: en «Área» no van (2026-10-23, Edison: «en área o unidad está el nombre de un lugar»).
const DEPARTAMENTOS = ['amazonas', 'ancash', 'apurimac', 'arequipa', 'ayacucho', 'cajamarca', 'callao', 'cusco', 'huancavelica', 'huanuco',
  'ica', 'junin', 'la libertad', 'lambayeque', 'lima', 'lima metropolitana', 'lima provincias', 'loreto', 'madre de dios', 'moquegua',
  'pasco', 'piura', 'puno', 'san martin', 'tacna', 'tumbes', 'ucayali']
const esDepartamento = (t: string) => DEPARTAMENTOS.includes(plano(t ?? ''))
const dos = { display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2 } as const
// El nombre y sus siglas: el nombre ancho, las siglas angostas.
const dosYUno = { display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 2fr) minmax(0, 1fr)' }, gap: 2 } as const

/** Un grupo de campos con su título discreto (2026-10-28). */
function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <Box component="section" aria-label={titulo} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Typography sx={{ ...TITULO_GRUPO, mb: -0.75 }}>{titulo}</Typography>
      {children}
    </Box>
  )
}

function Icono({ children }: { children: React.ReactNode }) {
  return <InputAdornment position="start" sx={{ color: 'text.secondary', '& svg': { fontSize: 20 } }}>{children}</InputAdornment>
}

/** Un celular que no parece celular: aviso suave, no impide guardar (puede ser un número de otro país). Lo que sí
 *  impide guardar (`problemaTelefono`): varios números pegados o menos de 6 dígitos; el servidor lo rechaza igual. */
function avisoCelular(v: string): string {
  const t = v.trim()
  if (!t || celularPeruano(t) || t.startsWith('+')) return ''
  return 'Un celular del Perú tiene 9 dígitos y empieza con 9 (de otro país, con +).'
}

export default function FormularioContacto({
  inicial,
  todas,
  personas,
  etiquetas,
  organizaciones = [],
  alCerrar,
  alGuardado,
  alAbrirOtra,
  alVisitaDe,
}: {
  /** La persona a editar (id 0 = nueva); null = cerrado. */
  inicial: Persona | null
  todas: Institucion[]
  personas: Persona[]
  etiquetas: string[]
  /** Las organizaciones ya escritas (para sugerirlas). */
  organizaciones?: string[]
  alCerrar: () => void
  alGuardado: (p: Persona, nuevo: boolean) => void
  /** «Abrir esa»: el posible duplicado. */
  alAbrirOtra?: (p: Persona) => void
  /** En el registro de una visita, el duplicado es la misma persona: la visita va a esa ficha. */
  alVisitaDe?: (p: Persona) => void
}) {
  const tema = useTheme()
  const celular = useMediaQuery(tema.breakpoints.down('sm'))
  const [p, setP] = useState<Persona | null>(inicial)
  const [mas, setMas] = useState(false)
  const [foto, setFoto] = useState<File | null>(null)
  const [quitarFoto, setQuitarFoto] = useState(false)
  const [vista, setVista] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const { guardarPersona, dialogo } = useCargoOcupado()
  // «Otro…» en el tratamiento: un texto libre en vez de la lista.
  const [otroTratamiento, setOtroTratamiento] = useState(false)
  const [visita, setVisita] = useState<DatosVisita>(visitaVacia())
  // La institución escrita que no está en el directorio: se agrega al guardar, con sus siglas (campo aparte, 2026-10-27).
  const [instNueva, setInstNueva] = useState('')
  const [instSiglas, setInstSiglas] = useState('')
  const siglasTocadas = useRef(false)
  const entradaFoto = useRef<HTMLInputElement>(null)
  // ¿La persona tocó el lugar? Si no, al elegir una institución se toma el suyo (lo obvio se completa; lo elegido no se pisa).
  const lugarTocado = useRef(false)
  // Lo ya escrito en otras fichas, para sugerirlo mientras se escribe (2026-10-27).
  const sugerencias = useMemo(() => ({
    cargos: enUso(personas, (c) => c.cargo), cargosOrg: enUso(personas, (c) => c.organizacion_cargo), formaciones: enUso(personas, (c) => c.formacion), areas: enUso(personas, (c) => c.area),
    oficinas: enUso(personas, (c) => c.oficina), siglas: enUso(personas, (c) => c.organizacion_siglas), direcciones: enUso(personas, (c) => c.direccion),
  }), [personas])

  useEffect(() => {
    // Sin nombres ni apellidos guardados (las fichas de antes), se proponen desde el nombre completo.
    const partes = inicial && !inicial.nombres && !inicial.apellidos ? partirNombre(inicial.nombre) : null
    setP(inicial ? {
      ...inicial, etiquetas: [...(inicial.etiquetas ?? [])], lugar: inicial.lugar ?? '', organizacion: inicial.organizacion ?? '',
      celular2: inicial.celular2 ?? '', formacion: inicial.formacion ?? '', dni: inicial.dni ?? '', organizacion_siglas: inicial.organizacion_siglas ?? '',
      organizacion_cargo: inicial.organizacion_cargo ?? '',
      departamento: inicial.departamento ?? '', provincia: inicial.provincia ?? '', distrito: inicial.distrito ?? '',
      // Un lugar escrito que el servidor no reconoció (sin departamento) se muestra como centro poblado: a la vista,
      // se guarda igual si no se toca, y la persona puede elegirle arriba su distrito.
      centro_poblado: inicial.centro_poblado || (!inicial.departamento ? inicial.lugar ?? '' : ''), direccion: inicial.direccion ?? '',
      nombres: partes ? partes.nombres : inicial.nombres ?? '', apellidos: partes ? partes.apellidos : inicial.apellidos ?? '',
    } : null)
    // Una ficha nueva empieza en blanco (2026-10-28, Edison: «las siglas venían del anterior y el lugar ya llenado»): ni
    // las siglas de la institución escritas en la ficha anterior ni un lugar por defecto. El lugar se completa solo al
    // elegir una institución del directorio (el suyo), o se elige.
    setInstNueva('')
    setInstSiglas('')
    siglasTocadas.current = false
    lugarTocado.current = false
    setOtroTratamiento(false)
    setFoto(null)
    setQuitarFoto(false)
    setError('')
    setVisita(visitaVacia())
    // «Ver más» abierto si la ficha ya tiene algo en esos campos (nada queda escondido).
    setMas(Boolean(inicial && (inicial.email || inicial.area || inicial.oficina || inicial.telefono || inicial.anexo || inicial.email_alterno || inicial.notas || !inicial.activo)))
  }, [inicial])
  useEffect(() => {
    if (!foto) {
      setVista(null)
      return
    }
    const u = URL.createObjectURL(foto)
    setVista(u)
    return () => URL.revokeObjectURL(u)
  }, [foto])

  // Posibles duplicados al crear: mismo nombre (parecido), mismo celular o mismo correo.
  const duplicados = useMemo(() => {
    if (!p || p.id !== 0) return []
    const porNombre = parecidas(personas, [p.nombres, p.apellidos].filter(Boolean).join(' ') || p.nombre)
    const cel = celularPeruano(p.celular) || celularPeruano(p.celular2 ?? '')
    const correo = plano(p.email)
    const porDato = personas.filter((x) => (cel && [celularPeruano(x.celular), celularPeruano(x.celular2 ?? '')].includes(cel)) || (correo.includes('@') && [plano(x.email), plano(x.email_alterno)].includes(correo)))
    const vistos = new Set<number>()
    return [...porDato, ...porNombre].filter((x) => !vistos.has(x.id) && vistos.add(x.id)).slice(0, 4)
  }, [p, personas])

  if (!p) return null
  const nuevo = p.id === 0
  const conVisita = nuevo && (p.etiquetas ?? []).some((e) => plano(e) === plano(VISITA))
  const deVisita = Boolean(alVisitaDe) && conVisita
  const deCuenta = Boolean(p.usuario_id)
  const ayudaCuenta = 'Se cambia en Mi perfil o en Administración'
  const poner = (x: Partial<Persona>) => setP({ ...p, ...x })
  const instElegida = todas.find((t) => t.id === p.institucion_id) ?? null

  const guardar = async () => {
    setGuardando(true)
    setError('')
    try {
      // Una institución escrita que no está en el directorio se agrega primero (un solo lugar de verdad).
      let institucion_id = p.institucion_id
      if (!institucion_id && instNueva.trim()) {
        const i = await api<Institucion>('/api/directorio/instituciones', { method: 'POST', body: JSON.stringify({ nombre: instNueva.trim(), siglas: instSiglas.trim().toUpperCase(), tipo: 'otro' }) })
        institucion_id = i.id
      }
      const nombres = (p.nombres ?? '').trim()
      const apellidos = (p.apellidos ?? '').trim()
      const cuerpo = { ...p, institucion_id, tratamiento: conDosPuntos(p.tratamiento), celular: celularPeruano(p.celular) || p.celular.trim(),
        celular2: celularPeruano(p.celular2 ?? '') || (p.celular2 ?? '').trim(), email: p.email.trim().toLowerCase(),
        nombres, apellidos, nombre: [nombres, apellidos].filter(Boolean).join(' ') || p.nombre,
        organizacion: (p.organizacion ?? '').trim(), organizacion_siglas: (p.organizacion_siglas ?? '').trim().toUpperCase(), organizacion_cargo: (p.organizacion_cargo ?? '').trim(), formacion: (p.formacion ?? '').trim(),
        dni: (p.dni ?? '').replace(/\D/g, ''),
        // El lugar viaja por sus campos; el texto `lugar` lo deriva el servidor (y un texto viejo no lo pisaría).
        lugar: undefined, departamento: (p.departamento ?? '').trim(), provincia: (p.provincia ?? '').trim(), distrito: (p.distrito ?? '').trim(),
        centro_poblado: (p.centro_poblado ?? '').trim(), direccion: (p.direccion ?? '').trim() }
      const guardada = await guardarPersona<Persona>(`/api/directorio/personas${nuevo ? '' : `/${p.id}`}`, { method: nuevo ? 'POST' : 'PUT', body: JSON.stringify(cuerpo) }, cuerpo.nombre)
      if (!guardada) return   // el cargo estaba ocupado y canceló: el formulario sigue como estaba
      let r = guardada
      if (conVisita && visita.fecha) {
        await registrarVisita(r.id, visita)
        r = { ...r, visitas: 1, ultima_visita: visita.fecha }
      }
      if (foto) {
        const f = new FormData()
        f.append('archivo', foto)
        r = await subirArchivo<Persona>(`/api/directorio/personas/${r.id}/foto`, f)
      } else if (quitarFoto && p.foto) {
        r = await api<Persona>(`/api/directorio/personas/${r.id}/foto`, { method: 'DELETE' })
      }
      alGuardado({ ...p, ...r }, nuevo)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Dialog open onClose={guardando ? undefined : alCerrar} fullWidth maxWidth="sm" fullScreen={celular}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, pr: 1 }}>
        <Box sx={{ flex: 1 }}>{deVisita ? 'Registrar una visita' : nuevo ? 'Nuevo contacto' : 'Editar contacto'}</Box>
        <IconButton onClick={alCerrar} aria-label="Cerrar sin guardar" disabled={guardando}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {/* La foto: un toque para elegirla (en el celular, la cámara o la galería). */}
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5 }}>
          <Box component="button" type="button" onClick={() => entradaFoto.current?.click()} aria-label="Elegir la foto del contacto"
            sx={{ position: 'relative', border: 0, p: 0, bgcolor: 'transparent', borderRadius: '50%', cursor: 'pointer' }}>
            <AvatarContacto id={p.id} nombre={p.nombre} foto={quitarFoto ? '' : p.foto} usuarioId={quitarFoto ? null : p.usuario_id} tamano={88} vistaPrevia={vista} />
            <Box sx={{ position: 'absolute', right: -2, bottom: -2, width: 32, height: 32, borderRadius: '50%', bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', display: 'grid', placeItems: 'center', color: 'primary.main' }}>
              <AddAPhotoOutlinedIcon sx={{ fontSize: 18 }} />
            </Box>
          </Box>
          <input ref={entradaFoto} hidden type="file" accept="image/*" onChange={(e) => { setFoto(e.target.files?.[0] ?? null); setQuitarFoto(false); e.target.value = '' }} />
          {(foto || (p.foto && !quitarFoto)) && (
            <Link component="button" type="button" variant="caption" onClick={() => { setFoto(null); setQuitarFoto(true) }}>Quitar foto</Link>
          )}
        </Box>

        {duplicados.length > 0 && (
          <Alert severity="warning" variant="outlined">
            <b>¿Ya existe?</b> {duplicados.length === 1 ? 'Hay un contacto parecido' : 'Hay contactos parecidos'}:
            <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
              {duplicados.map((x) => (
                <li key={x.id}>
                  {x.nombre}{x.cargo ? ` · ${x.cargo}` : ''}
                  {deVisita && alVisitaDe ? (
                    <Link component="button" type="button" onClick={() => alVisitaDe(x)} sx={{ ml: 1, fontSize: 'inherit' }}>Es esta persona: anotar la visita en su ficha</Link>
                  ) : alAbrirOtra && <Link component="button" type="button" onClick={() => alAbrirOtra(x)} sx={{ ml: 1, fontSize: 'inherit' }}>Abrir</Link>}
                </li>
              ))}
            </Box>
          </Alert>
        )}

        {/* Los campos en grupos con un título discreto (2026-10-28, Edison: «agruparlo mejor, muy sutilmente»): sin
            tarjetas ni fondos; más aire entre grupos que dentro de ellos, y ayuda solo cuando dice algo. */}
        <Grupo titulo="Persona">
        {/* Nombres y apellidos aparte (2026-10-23); el nombre completo se arma con los dos. El TRATAMIENTO se elige aparte
            (2026-10-27, Edison: «no debe estar junto con su nombre»); uno escrito delante del nombre pasa solo a su campo. */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) minmax(0, 2fr) minmax(0, 2fr)' }, gap: 2 }}>
          {otroTratamiento || (p.tratamiento && !TRATAMIENTOS.includes(p.tratamiento)) ? (
            <TextField label="Tratamiento" value={p.tratamiento.replace(/:$/, '')} autoFocus={otroTratamiento} placeholder="Escríbalo"
              onChange={(e) => poner({ tratamiento: e.target.value })} helperText="Otro; o elija uno de la lista"
              InputProps={{ endAdornment: <IconButton size="small" aria-label="Volver a la lista" onClick={() => { setOtroTratamiento(false); poner({ tratamiento: '' }) }}><CloseIcon sx={{ fontSize: 16 }} /></IconButton> }} />
          ) : (
            <TextField select label="Tratamiento" value={p.tratamiento} SelectProps={{ displayEmpty: true, MenuProps: { PaperProps: { sx: { ...PAPEL_LISTA, maxHeight: 360 } } } }} InputLabelProps={{ shrink: true }}
              onChange={(e) => { if (e.target.value === '~') { setOtroTratamiento(true); poner({ tratamiento: '' }) } else poner({ tratamiento: e.target.value }) }}>
              <MenuItem value=""><em>Sin indicar</em></MenuItem>
              {TRATAMIENTOS.map((t) => <MenuItem key={t} value={t}>{t.replace(/:$/, '')}</MenuItem>)}
              <MenuItem value="~">Otro…</MenuItem>
            </TextField>
          )}
          <TextField label="Nombres" value={p.nombres ?? ''} required autoFocus={nuevo && !celular}
            onChange={(e) => { const s = separarTratamiento(e.target.value); poner(s.tratamiento ? { nombres: s.nombre, tratamiento: s.tratamiento } : { nombres: e.target.value }) }}
            disabled={deCuenta} helperText={deCuenta ? ayudaCuenta : undefined} placeholder="O el nombre de la organización"
            InputProps={{ startAdornment: <Icono><PersonOutlineIcon /></Icono> }} inputProps={{ autoComplete: 'off', maxLength: 100 }} />
          <TextField label="Apellidos" value={p.apellidos ?? ''} onChange={(e) => poner({ apellidos: e.target.value })}
            disabled={deCuenta} placeholder="Si es una persona" inputProps={{ autoComplete: 'off', maxLength: 100 }} />
        </Box>
        {/* La carrera o formación es de la persona: va con su nombre, no con la institución (2026-10-27). El DNI, a su
            lado (2026-12-21): 8 dígitos; el servidor rechaza otro largo. */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) minmax(0, 2fr)' }, gap: 2 }}>
          <TextField label="DNI" value={p.dni ?? ''} onChange={(e) => poner({ dni: e.target.value })} placeholder="8 dígitos"
            error={Boolean(problemaDni(p.dni))} helperText={problemaDni(p.dni) || undefined}
            InputProps={{ startAdornment: <Icono><BadgeOutlinedIcon /></Icono> }} inputProps={{ autoComplete: 'off', inputMode: 'numeric', maxLength: 12 }} />
          <CampoSugerido label="Carrera o formación" valor={p.formacion ?? ''} alCambiar={(v) => poner({ formacion: v })} opciones={sugerencias.formaciones}
            placeholder="Economía, Administración, Educación…" icono={<SchoolOutlinedIcon />} />
        </Box>
        </Grupo>
        <Grupo titulo="Contacto">
        <Box sx={dos}>
          <TextField label="Celular" type="tel" value={p.celular} onChange={(e) => poner({ celular: e.target.value })} placeholder="987 654 321"
            disabled={deCuenta} error={Boolean(problemaTelefono(p.celular))} helperText={deCuenta ? ayudaCuenta : problemaTelefono(p.celular) || avisoCelular(p.celular) || undefined}
            InputProps={{ startAdornment: <Icono><PhoneIphoneOutlinedIcon /></Icono> }} inputProps={{ autoComplete: 'off', inputMode: 'tel', maxLength: 40 }} />
          <TextField label="Otro celular" type="tel" value={p.celular2 ?? ''} onChange={(e) => poner({ celular2: e.target.value })} placeholder="Si tiene dos números"
            error={Boolean(problemaTelefono(p.celular2 ?? ''))} helperText={problemaTelefono(p.celular2 ?? '') || avisoCelular(p.celular2 ?? '') || undefined} inputProps={{ autoComplete: 'off', inputMode: 'tel', maxLength: 40 }} />
        </Box>
        </Grupo>
        <Grupo titulo="Institución">
        {/* La INSTITUCIÓN donde está (del directorio; si no está, se agrega al guardar) con sus SIGLAS aparte (2026-10-27,
            Edison: «el nombre y las siglas en dos campos»; las de una institución del directorio se corrigen en su ficha)
            y, más abajo, su ORGANIZACIÓN. */}
        <Box sx={dosYUno}>
          <Autocomplete<Institucion, false, false, true>
            freeSolo
            options={todas}
            slotProps={{ paper: { sx: PAPEL_LISTA } }}
            getOptionLabel={(i) => (typeof i === 'string' ? i : i.nombre)}
            renderOption={(props, i) => (
              <li {...props} key={i.id}>
                <Box>
                  <Typography sx={{ fontSize: 14 }}>{i.siglas ? <b>{i.siglas} · </b> : null}{i.nombre}</Typography>
                  <Typography variant="caption" color="text.secondary">{tipoUno(i.tipo)}{i.region ? ` · ${i.region}` : ''}</Typography>
                </Box>
              </li>
            )}
            value={instElegida ?? (instNueva || null)}
            onChange={(_, v) => {
              if (typeof v === 'string' || v === null) {
                const nombre = (v ?? '').trim()
                setInstNueva(nombre)
                if (!siglasTocadas.current) setInstSiglas(nombre ? siglasPropuestas(nombre) : '')
                poner({ institucion_id: null })
              } else {
                setInstNueva(''); setInstSiglas(''); siglasTocadas.current = false
                // Lo obvio: la institución elegida presta su lugar (si la persona no eligió otro) y, sin cargo, su sector no dice nada más.
                const lugar = !lugarTocado.current && v.departamento ? { departamento: v.departamento, provincia: v.provincia, distrito: v.distrito } : {}
                poner({ institucion_id: v.id, ...lugar })
              }
            }}
            onInputChange={(_, v, motivo) => {
              if (motivo !== 'input') return
              setInstNueva(v)
              if (!siglasTocadas.current) setInstSiglas(v.trim() ? siglasPropuestas(v) : '')
              if (p.institucion_id) poner({ institucion_id: null })
            }}
            renderInput={(params) => (
              <TextField {...params} label="Institución" placeholder="UNSCH, pedagógico, municipalidad, UGEL…"
                helperText={instNueva.trim() && !instElegida ? `«${instNueva.trim()}» no está en el directorio: se agrega al guardar` : undefined}
                InputProps={{ ...params.InputProps, startAdornment: <><Icono><ApartmentOutlinedIcon /></Icono>{params.InputProps.startAdornment}</> }} />
            )}
          />
          <TextField label="Siglas" value={instElegida ? (instElegida.siglas ?? '') : instSiglas} placeholder="UNSCH"
            onChange={(e) => { siglasTocadas.current = true; setInstSiglas(e.target.value.toUpperCase()) }}
            onBlur={() => {
              // Unas siglas que ya están en el directorio eligen esa institución (como la organización por sus siglas).
              const s = plano(instSiglas)
              const hallada = s && !instElegida ? todas.find((i) => plano(i.siglas ?? '') === s) : undefined
              if (hallada) { setInstNueva(''); setInstSiglas(''); siglasTocadas.current = false; poner({ institucion_id: hallada.id }) }
            }}
            InputProps={{ readOnly: Boolean(instElegida) }} inputProps={{ autoComplete: 'off', maxLength: 40 }}
            title={instElegida ? 'Las siglas de una institución del directorio se corrigen en su ficha' : undefined} />
        </Box>
        {/* Un cargo para cada lado (2026-10-27, Edison: «en la institución puede tener un cargo y en la organización otro»). */}
        <CampoSugerido label="Cargo en la institución" valor={p.cargo} alCambiar={(v) => poner({ cargo: v })} opciones={sugerencias.cargos}
          placeholder="Solo el cargo: director, docente, especialista…" disabled={deCuenta}
          ayuda={deCuenta ? ayudaCuenta : undefined} icono={<WorkOutlineIcon />} />
        </Grupo>
        <Grupo titulo="Organización">
        {/* La organización: el nombre completo y sus siglas en campos aparte (2026-10-27, Edison: «no podemos combinar esos datos»). */}
        <Box sx={dosYUno}>
          <CampoSugerido label="Organización" valor={p.organizacion ?? ''} opciones={organizaciones} icono={<GroupsOutlinedIcon />}
            placeholder="Nombre completo: sindicato, consejo estudiantil, junta vecinal…"
            alCambiar={(v) => poner({ organizacion: v, ...(!(p.organizacion_siglas ?? '').trim() && siglasDeOrganizacion(personas, v) ? { organizacion_siglas: siglasDeOrganizacion(personas, v) } : {}) })} />
          <CampoSugerido label="Siglas" valor={p.organizacion_siglas ?? ''} opciones={sugerencias.siglas} placeholder="SUTEP" maxLength={40} mayusculas
            alCambiar={(v) => poner({ organizacion_siglas: v, ...(!(p.organizacion ?? '').trim() && organizacionPorSiglas(personas, v) ? { organizacion: organizacionPorSiglas(personas, v) } : {}) })} />
        </Box>
        <CampoSugerido label="Cargo en la organización" valor={p.organizacion_cargo ?? ''} alCambiar={(v) => poner({ organizacion_cargo: v })}
          opciones={sugerencias.cargosOrg} placeholder="Solo el cargo: secretario general, presidente, delegado…"
          icono={<WorkOutlineIcon />} />
        </Grupo>
        <Grupo titulo="Lugar">
        {/* El lugar por ubigeo (2026-10-27): departamento → provincia → distrito, centro poblado y dirección si aplican. */}
        <CamposLugar valor={p} alCambiar={(x) => { lugarTocado.current = true; poner(x) }} direcciones={sugerencias.direcciones}
          centros={enUso(personas.filter((c) => !p.distrito || plano(c.distrito ?? '') === plano(p.distrito)), (c) => c.centro_poblado)} />
        </Grupo>
        <ElegirEtiquetas valor={p.etiquetas ?? []} otras={etiquetas} alCambiar={(v) => poner({ etiquetas: v })} />
        {conVisita && (
          <Box sx={{ p: 1.5, borderRadius: 2.5, border: '1px solid', borderColor: 'divider', bgcolor: 'action.hover' }}>
            <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1 }}>La visita</Typography>
            <CamposVisita valor={visita} alCambiar={setVisita} />
          </Box>
        )}

        {!mas ? (
          <Button onClick={() => setMas(true)} sx={{ alignSelf: 'flex-start', textTransform: 'none' }}>Ver más (correo, teléfono, notas…)</Button>
        ) : (
          <>
            <TextField label="Correo" type="email" value={p.email} onChange={(e) => poner({ email: e.target.value })}
              disabled={deCuenta} error={Boolean(avisoCorreo(p.email))} helperText={deCuenta ? ayudaCuenta : avisoCorreo(p.email) || undefined}
              InputProps={{ startAdornment: <Icono><MailOutlineIcon /></Icono> }} inputProps={{ autoComplete: 'off', maxLength: 200 }} />
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
              <TextField label="Área o unidad" value={p.area} onChange={(e) => poner({ area: e.target.value })} inputProps={{ list: 'areas-en-uso' }}
                error={esDepartamento(p.area)}
                placeholder="La unidad dentro de la institución" helperText={esDepartamento(p.area) ? 'Es un lugar: va en «Lugar»' : undefined}
                InputProps={esDepartamento(p.area) ? { endAdornment: (
                  <Button size="small" sx={{ whiteSpace: 'nowrap' }}
                    onClick={() => void cargarUbigeos().then((u) => poner({ ...(p.departamento ? {} : capitalDe(u, p.area.trim())), area: '' })).catch(() => poner({ area: '' }))}>
                    Pasar a Lugar</Button>
                ) } : undefined} />
              <TextField label="Teléfono fijo" type="tel" value={p.telefono} onChange={(e) => poner({ telefono: e.target.value })}
                error={Boolean(problemaTelefono(p.telefono))} helperText={problemaTelefono(p.telefono) || undefined} />
              <TextField label="Anexo" value={p.anexo} onChange={(e) => poner({ anexo: e.target.value })} inputProps={{ inputMode: 'numeric' }} placeholder="Vía interna del Congreso" />
              <TextField label="Correo alterno" type="email" value={p.email_alterno} onChange={(e) => poner({ email_alterno: e.target.value })}
                error={Boolean(avisoCorreo(p.email_alterno))} helperText={avisoCorreo(p.email_alterno) || undefined} />
              <CampoSugerido label="Oficina o sede" valor={p.oficina} alCambiar={(v) => poner({ oficina: v })} opciones={sugerencias.oficinas} placeholder="Jr. Carabaya, 4.º piso" />
            </Box>
            <datalist id="areas-en-uso">{sugerencias.areas.map((a) => <option key={a} value={a} />)}</datalist>
            <TextField label="Notas" value={p.notas} onChange={(e) => poner({ notas: e.target.value })} multiline minRows={2} />
            <FormControlLabel
              control={<Switch checked={p.activo} onChange={(e) => poner({ activo: e.target.checked })} disabled={deCuenta} />}
              label={p.activo ? 'Activo: se sugiere al redactar' : 'Inactivo: no se sugiere (no se borra)'}
            />
          </>
        )}
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 2, py: 1.25 }}>
        <Button onClick={alCerrar} disabled={guardando}>Cancelar</Button>
        <Button variant="contained" disableElevation onClick={() => void guardar()} disabled={guardando || !((p.nombres ?? '').trim() || (p.apellidos ?? '').trim()) || Boolean(problemaTelefono(p.celular) || problemaTelefono(p.celular2 ?? '') || problemaTelefono(p.telefono) || problemaDni(p.dni))}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </Button>
      </DialogActions>
      {dialogo}
    </Dialog>
  )
}
