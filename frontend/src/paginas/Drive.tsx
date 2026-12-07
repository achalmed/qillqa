/**
 * DRIVE (2026-11-28, Edison: «crear un nuevo módulo solo para mí que sea mi drive, que solo es para mí; módulo de
 * drive nadie debe tener»): su archivo personal con todo lo que un archivo necesita, en su propio módulo.
 *
 * Nació de las dos últimas pestañas de la sección «Personal» (2026-11-18), que se retiró el mismo día: sus documentos
 * se escriben ahora en Gestión documental con el emisor «Personal» (contextoEmisor.ts), y los archivos viven aquí.
 *
 *   Mis archivos   su archivo personal tal como está en la carpeta, por categorías, con búsqueda por nombre; subir,
 *                  crear carpetas, renombrar y apartar a la papelera (de donde se restaura: nada se borra)
 *   Mis datos      con qué datos firma y sus anexos de siempre (la copia del DNI…)
 *
 * Solo lo tiene su dueño: el servidor responde 404 a cualquier otra cuenta (`qillqasqa/api/personal.py`) y el menú no
 * lo nombra. Nada de esta pantalla se guarda en el equipo ni se cuenta en las estadísticas de uso.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  Alert, Box, Breadcrumbs, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton,
  InputAdornment, Link, ListItemButton, ListItemIcon, ListItemText, Menu, MenuItem, Snackbar, Tab, Tabs, TextField,
  Tooltip, Typography,
} from '@mui/material'
import type SvgIcon from '@mui/material/SvgIcon'
import AttachFileIcon from '@mui/icons-material/AttachFile'
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined'
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined'
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined'
import HealthAndSafetyOutlinedIcon from '@mui/icons-material/HealthAndSafetyOutlined'
import VolunteerActivismOutlinedIcon from '@mui/icons-material/VolunteerActivismOutlined'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined'
import WorkOutlineIcon from '@mui/icons-material/WorkOutline'
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined'
import CreateNewFolderOutlinedIcon from '@mui/icons-material/CreateNewFolderOutlined'
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined'
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import RestoreFromTrashOutlinedIcon from '@mui/icons-material/RestoreFromTrashOutlined'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import SearchIcon from '@mui/icons-material/Search'
import CloseIcon from '@mui/icons-material/Close'
import Marco from '../componentes/Marco'
import { api, subirArchivo } from '../api'
import { PALETA } from '../paleta'
import { ESCALA, OBJETIVO, PESO, RADIO } from '../diseno'

interface Entrada {
  nombre: string
  ruta: string
  carpeta: boolean
  tamano: number | null
  modificado: number
  extension: string
}

interface Categoria {
  nombre: string
  ruta: string
  archivos: number
}

interface CampoPerfil {
  clave: string
  etiqueta: string
  valor: string
  obligatorio: boolean
}

interface AnexoSiempre {
  etiqueta: string
  ruta: string
  existe?: boolean
}

interface Apartada {
  llave: string
  nombre: string
  carpeta: boolean
  de: string
  cuando: number
}

interface Estado {
  archivo: boolean
  perfil: boolean
  faltan: string[]
  tipos: string[]
  carpeta: string
}

// El icono de cada categoría del archivo personal, por su número (personal/CLAUDE.md).
const ICONO_CATEGORIA: Record<string, typeof SvgIcon> = {
  '01': BadgeOutlinedIcon, '02': SchoolOutlinedIcon, '03': AccountBalanceWalletOutlinedIcon, '04': HealthAndSafetyOutlinedIcon,
  '05': VolunteerActivismOutlinedIcon, '06': DescriptionOutlinedIcon, '07': MenuBookOutlinedIcon, '08': WorkOutlineIcon,
}

// El nombre legible de cada categoría (la carpeta va sin tildes).
const NOMBRES_CATEGORIA: Record<string, string> = {
  '01': 'Identidad y registro civil', '02': 'Educación', '03': 'Finanzas', '04': 'Salud', '05': 'Programas sociales',
  '06': 'Documentos y trámites', '07': 'Material de referencia', '08': 'Archivo de trabajo',
}

const nombreCategoria = (c: string) => NOMBRES_CATEGORIA[c.slice(0, 2)] ?? c.replace(/^\d+-/, '').replace(/[-_]/g, ' ')

/** El nombre legible, pero sin repetir: dos carpetas con el mismo número (una categoría renombrada y su anterior)
 *  llevarían el mismo rótulo, así que las dos se nombran con su propia carpeta. */
function rotulos(categorias: Categoria[]): Record<string, string> {
  const cuantas = new Map<string, number>()
  for (const c of categorias) {
    const n = nombreCategoria(c.nombre)
    cuantas.set(n, (cuantas.get(n) ?? 0) + 1)
  }
  return Object.fromEntries(categorias.map((c) => {
    const n = nombreCategoria(c.nombre)
    if ((cuantas.get(n) ?? 0) <= 1) return [c.ruta, n]
    const propio = c.nombre.replace(/^\d+-/, '').replace(/[-_]/g, ' ')
    return [c.ruta, propio.charAt(0).toUpperCase() + propio.slice(1)]
  }))
}

const tamano = (b: number | null) => {
  if (b == null) return ''
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`
  return `${(b / 1024 / 1024).toFixed(1)} MB`
}

const cuando = (seg: number) => new Date(seg * 1000).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' })

/** «20260803_dni_76932189_copia.pdf» → «Dni 76932189 copia»: un nombre de cita para un archivo suelto. */
const etiquetaDeArchivo = (nombre: string) => {
  const s = nombre.replace(/\.[a-z0-9]+$/i, '').replace(/^\d{8}_/, '').replace(/_/g, ' ').trim()
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const cabeceraSesion = (): Record<string, string> => {
  const t = localStorage.getItem('qillqa_token')
  return t ? { Authorization: `Bearer ${t}` } : {}
}

/** Un archivo de la API como blob (la cabecera del emisor la pone contextoEmisor.ts). */
async function traer(ruta: string): Promise<Blob> {
  const r = await fetch(ruta, { headers: cabeceraSesion() })
  if (!r.ok) throw new Error('No se pudo leer el archivo.')
  return r.blob()
}

function abrirBlob(blob: Blob, nombre: string, extension: string): void {
  const url = URL.createObjectURL(blob)
  if (['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'txt'].includes(extension)) {
    window.open(url, '_blank', 'noopener')
  } else {
    const a = document.createElement('a')
    a.href = url
    a.download = nombre
    document.body.appendChild(a)
    a.click()
    a.remove()
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

const abrirArchivo = async (e: Entrada) =>
  abrirBlob(await traer(`/api/personal/archivo/abrir?ruta=${encodeURIComponent(e.ruta)}`), e.nombre, e.extension)

const Tarjeta = ({ children }: { children: React.ReactNode }) => (
  <Box sx={{ bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: `${RADIO.tarjeta}px`, overflow: 'hidden' }}>{children}</Box>
)

const Subtitulo = ({ children }: { children: React.ReactNode }) => (
  <Typography sx={{ fontSize: ESCALA.nota, fontWeight: PESO.destacado, color: 'text.secondary', mt: 3, mb: 1 }}>{children}</Typography>
)

/** Un nombre que escribir: para la carpeta nueva y para renombrar. */
function DialogoNombre({ titulo, valor, etiqueta, alCerrar, alAceptar }: {
  titulo: string
  valor: string
  etiqueta: string
  alCerrar: () => void
  alAceptar: (nombre: string) => Promise<void>
}) {
  const [nombre, setNombre] = useState(valor)
  const [trabajando, setTrabajando] = useState(false)
  const aceptar = async () => {
    setTrabajando(true)
    await alAceptar(nombre.trim())
  }
  return (
    <Dialog open onClose={trabajando ? undefined : alCerrar} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontSize: 16 }}>{titulo}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus fullWidth size="small" label={etiqueta} value={nombre} sx={{ mt: 1 }}
          onChange={(e) => setNombre(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && nombre.trim() && !trabajando) void aceptar() }}
        />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={alCerrar} disabled={trabajando}>Cancelar</Button>
        <Button variant="contained" disabled={!nombre.trim() || trabajando} onClick={() => void aceptar()}>Guardar</Button>
      </DialogActions>
    </Dialog>
  )
}

// --- Mis archivos --------------------------------------------------------------------------------------------------

function MisArchivos({ aviso }: { aviso: (t: string) => void }) {
  const [parametros, setParametros] = useSearchParams()
  const ruta = parametros.get('ruta') ?? ''
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [entradas, setEntradas] = useState<Entrada[] | null>(null)
  const [texto, setTexto] = useState('')
  const [halladas, setHalladas] = useState<Entrada[] | null>(null)
  const [menu, setMenu] = useState<{ ancla: HTMLElement; e: Entrada } | null>(null)
  const [nueva, setNueva] = useState(false)
  const [renombrando, setRenombrando] = useState<Entrada | null>(null)
  const [subiendo, setSubiendo] = useState(false)
  const [version, setVersion] = useState(0)
  const archivoInput = useRef<HTMLInputElement>(null)
  const recargar = useCallback(() => setVersion((v) => v + 1), [])

  const ir = useCallback((r: string) => {
    const p = new URLSearchParams(parametros)
    if (r) p.set('ruta', r)
    else p.delete('ruta')
    p.set('parte', 'archivos')
    setParametros(p)
    setTexto('')
    setHalladas(null)
  }, [parametros, setParametros])

  useEffect(() => {
    setEntradas(null)
    api<{ ruta: string; categorias?: Categoria[]; entradas: Entrada[] }>(`/api/personal/archivo?ruta=${encodeURIComponent(ruta)}`)
      .then((r) => { setCategorias(r.categorias ?? []); setEntradas(r.entradas) })
      .catch(() => { setEntradas([]); aviso('Esa carpeta ya no está en su archivo.') })
  }, [ruta, version, aviso])

  useEffect(() => {
    const q = texto.trim()
    if (q.length < 2) { setHalladas(null); return }
    const t = window.setTimeout(() => {
      api<Entrada[]>(`/api/personal/archivo/buscar?q=${encodeURIComponent(q)}`).then(setHalladas).catch(() => setHalladas([]))
    }, 300)
    return () => window.clearTimeout(t)
  }, [texto])

  const usarDeSiempre = async (e: Entrada) => {
    setMenu(null)
    try {
      const r = await api<{ anexos: AnexoSiempre[] }>('/api/personal/anexos')
      if (r.anexos.some((a) => a.ruta === e.ruta)) { aviso('Ya es un anexo de siempre.'); return }
      await api('/api/personal/anexos', { method: 'PUT', body: JSON.stringify({ anexos: [...r.anexos.map(({ etiqueta, ruta: x }) => ({ etiqueta, ruta: x })), { etiqueta: etiquetaDeArchivo(e.nombre), ruta: e.ruta }] }) })
      aviso('Quedó entre sus anexos de siempre; su nombre se cambia en Mis datos.')
    } catch {
      aviso('No se pudo guardar.')
    }
  }

  const subir = async (lista: FileList | null) => {
    if (!lista?.length) return
    setSubiendo(true)
    let hechos = 0
    try {
      for (const f of Array.from(lista)) {
        const datos = new FormData()
        datos.append('ruta', ruta)
        datos.append('archivo', f)
        await subirArchivo('/api/personal/archivo/subir', datos)
        hechos += 1
      }
      aviso(hechos === 1 ? 'Se subió 1 archivo.' : `Se subieron ${hechos} archivos.`)
      recargar()
    } catch (e) {
      aviso(`${hechos ? `Se subieron ${hechos}; ` : ''}${e instanceof Error ? e.message : 'no se pudo subir.'}`)
    } finally {
      setSubiendo(false)
      if (archivoInput.current) archivoInput.current.value = ''
    }
  }

  const apartar = async (e: Entrada) => {
    setMenu(null)
    try {
      await api(`/api/personal/archivo?ruta=${encodeURIComponent(e.ruta)}`, { method: 'DELETE' })
      aviso(`«${e.nombre}» está en la papelera; se puede restaurar.`)
      recargar()
    } catch {
      aviso('No se pudo apartar.')
    }
  }

  const nombres = useMemo(() => rotulos(categorias), [categorias])
  const tramos = ruta ? ruta.split('/') : []
  const lista = halladas ?? entradas
  const enCarpeta = Boolean(ruta) || halladas !== null
  const abrir = (e: Entrada) => {
    if (e.carpeta) ir(e.ruta)
    else void abrirArchivo(e).catch((err) => aviso(err instanceof Error ? err.message : 'No se pudo abrir.'))
  }

  return (
    <Box>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mb: 2, flexWrap: 'wrap' }}>
        <TextField
          size="small" placeholder="Buscar por nombre en todo su archivo" value={texto} onChange={(e) => setTexto(e.target.value)}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
          sx={{ flex: '1 1 240px', bgcolor: 'background.paper' }}
        />
        {/* Subir y crear carpeta piden una carpeta donde hacerlo: en la portada se elige primero una categoría. */}
        <Tooltip title={ruta ? '' : 'Entre a una categoría para subir ahí'}>
          <span>
            <Button variant="contained" disabled={!ruta || subiendo} onClick={() => archivoInput.current?.click()}
              startIcon={subiendo ? <CircularProgress size={16} color="inherit" /> : <UploadFileOutlinedIcon />} sx={{ minHeight: OBJETIVO.tactil }}>
              {subiendo ? 'Subiendo…' : 'Subir'}
            </Button>
          </span>
        </Tooltip>
        <Tooltip title={ruta ? '' : 'Entre a una categoría para crear una carpeta'}>
          <span>
            <Button variant="outlined" disabled={!ruta} onClick={() => setNueva(true)} startIcon={<CreateNewFolderOutlinedIcon />} sx={{ minHeight: OBJETIVO.tactil }}>
              Nueva carpeta
            </Button>
          </span>
        </Tooltip>
        <input ref={archivoInput} type="file" multiple hidden onChange={(e) => void subir(e.target.files)} />
      </Box>
      {!enCarpeta ? (
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '1fr 1fr 1fr' } }}>
          {categorias.map((c) => {
            const Icono = ICONO_CATEGORIA[c.nombre.slice(0, 2)] ?? FolderOutlinedIcon
            return (
              <ListItemButton key={c.ruta} onClick={() => ir(c.ruta)}
                sx={{ bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: `${RADIO.tarjeta}px`, minHeight: 72, alignItems: 'center' }}>
                <ListItemIcon sx={{ minWidth: 44, color: 'text.secondary' }}><Icono /></ListItemIcon>
                <ListItemText primary={nombres[c.ruta] ?? nombreCategoria(c.nombre)} secondary={`${c.archivos} archivo${c.archivos === 1 ? '' : 's'}`}
                  primaryTypographyProps={{ fontSize: ESCALA.base, fontWeight: PESO.destacado }} secondaryTypographyProps={{ fontSize: ESCALA.nota }} />
              </ListItemButton>
            )
          })}
        </Box>
      ) : (
        <>
          {halladas === null && (
            <Breadcrumbs sx={{ mb: 1.5, fontSize: ESCALA.nota }}>
              <Link component="button" underline="hover" onClick={() => ir('')}>Mis archivos</Link>
              {tramos.map((t, i) => (
                <Link key={i} component="button" underline="hover" onClick={() => ir(tramos.slice(0, i + 1).join('/'))}>{i === 0 ? (nombres[t] ?? nombreCategoria(t)) : t}</Link>
              ))}
            </Breadcrumbs>
          )}
          {lista === null ? (
            <CircularProgress size={24} />
          ) : lista.length === 0 ? (
            <Typography sx={{ color: 'text.secondary', fontSize: ESCALA.base }}>{halladas ? 'Nada con ese nombre.' : 'Carpeta vacía.'}</Typography>
          ) : (
            <Tarjeta>
              {lista.map((e, i) => (
                <Box key={e.ruta} sx={{ display: 'flex', alignItems: 'center', borderTop: i ? '1px solid' : 'none', borderColor: 'divider' }}>
                  <ListItemButton onClick={() => abrir(e)} sx={{ minHeight: OBJETIVO.tactil }}>
                    <ListItemIcon sx={{ minWidth: 40, color: 'text.secondary' }}>
                      {e.carpeta ? <FolderOutlinedIcon /> : e.extension === 'pdf' ? <PictureAsPdfOutlinedIcon /> : <InsertDriveFileOutlinedIcon />}
                    </ListItemIcon>
                    <ListItemText
                      primary={e.nombre}
                      secondary={halladas ? e.ruta.split('/').slice(0, -1).join(' / ') : [tamano(e.tamano), cuando(e.modificado)].filter(Boolean).join(' · ')}
                      primaryTypographyProps={{ fontSize: ESCALA.base, sx: { wordBreak: 'break-word' } }}
                      secondaryTypographyProps={{ fontSize: ESCALA.nota }}
                    />
                  </ListItemButton>
                  <IconButton aria-label="Más" onClick={(ev) => setMenu({ ancla: ev.currentTarget, e })} sx={{ width: OBJETIVO.tactil, height: OBJETIVO.tactil, mr: 0.5 }}>
                    <MoreVertIcon />
                  </IconButton>
                </Box>
              ))}
            </Tarjeta>
          )}
        </>
      )}
      <Menu anchorEl={menu?.ancla} open={Boolean(menu)} onClose={() => setMenu(null)}>
        {menu && !menu.e.carpeta && <MenuItem onClick={() => { if (menu) void abrirArchivo(menu.e); setMenu(null) }}>Abrir</MenuItem>}
        {menu && !menu.e.carpeta && <MenuItem onClick={() => { if (menu) void usarDeSiempre(menu.e) }}>Usar como anexo de siempre</MenuItem>}
        <MenuItem onClick={() => { setRenombrando(menu?.e ?? null); setMenu(null) }}>Cambiar el nombre</MenuItem>
        <MenuItem onClick={() => { if (menu) void apartar(menu.e) }}>Mandar a la papelera</MenuItem>
      </Menu>
      {nueva && (
        <DialogoNombre
          titulo="Nueva carpeta" valor="" etiqueta="Nombre de la carpeta" alCerrar={() => setNueva(false)}
          alAceptar={async (nombre) => {
            try {
              await api('/api/personal/archivo/carpeta', { method: 'POST', body: JSON.stringify({ ruta, nombre }) })
              aviso('Carpeta creada.')
              recargar()
            } catch (e) {
              aviso(e instanceof Error ? e.message : 'No se pudo crear.')
            } finally {
              setNueva(false)
            }
          }}
        />
      )}
      {renombrando && (
        <DialogoNombre
          titulo="Cambiar el nombre" valor={renombrando.nombre} etiqueta="Nombre" alCerrar={() => setRenombrando(null)}
          alAceptar={async (nombre) => {
            try {
              await api('/api/personal/archivo/renombrar', { method: 'PUT', body: JSON.stringify({ ruta: renombrando.ruta, nombre }) })
              aviso('Listo.')
              recargar()
            } catch (e) {
              aviso(e instanceof Error ? e.message : 'No se pudo cambiar.')
            } finally {
              setRenombrando(null)
            }
          }}
        />
      )}
    </Box>
  )
}

// --- La papelera ---------------------------------------------------------------------------------------------------

function Papelera({ aviso }: { aviso: (t: string) => void }) {
  const [filas, setFilas] = useState<Apartada[] | null>(null)
  const cargar = useCallback(() => {
    api<{ entradas: Apartada[] }>('/api/personal/archivo/papelera').then((r) => setFilas(r.entradas)).catch(() => setFilas([]))
  }, [])
  useEffect(() => { cargar() }, [cargar])

  const restaurar = async (f: Apartada) => {
    try {
      await api('/api/personal/archivo/papelera/restaurar', { method: 'POST', body: JSON.stringify({ nombre: f.llave }) })
      aviso(`«${f.nombre}» volvió a su sitio.`)
      cargar()
    } catch {
      aviso('No se pudo restaurar.')
    }
  }

  if (filas === null) return <CircularProgress size={24} />
  if (filas.length === 0) {
    return <Typography sx={{ color: 'text.secondary', fontSize: ESCALA.base }}>La papelera está vacía.</Typography>
  }
  return (
    <Box>
      <Tarjeta>
        {filas.map((f, i) => (
          <Box key={f.llave} sx={{ display: 'flex', alignItems: 'center', borderTop: i ? '1px solid' : 'none', borderColor: 'divider', pl: 2 }}>
            <ListItemIcon sx={{ minWidth: 40, color: 'text.secondary' }}>{f.carpeta ? <FolderOutlinedIcon /> : <InsertDriveFileOutlinedIcon />}</ListItemIcon>
            <ListItemText primary={f.nombre} secondary={[f.de ? `Estaba en ${f.de}` : '', cuando(f.cuando)].filter(Boolean).join(' · ')}
              primaryTypographyProps={{ fontSize: ESCALA.base, sx: { wordBreak: 'break-word' } }} secondaryTypographyProps={{ fontSize: ESCALA.nota }} />
            <Tooltip title="Devolver a su sitio">
              <IconButton aria-label="Restaurar" onClick={() => void restaurar(f)} sx={{ width: OBJETIVO.tactil, height: OBJETIVO.tactil, mr: 0.5 }}>
                <RestoreFromTrashOutlinedIcon />
              </IconButton>
            </Tooltip>
          </Box>
        ))}
      </Tarjeta>
      <Typography sx={{ mt: 1.5, color: 'text.secondary', fontSize: ESCALA.nota }}>
        Nada se borra de verdad: lo apartado se queda en su archivo personal hasta que usted lo saque desde su equipo.
      </Typography>
    </Box>
  )
}

// --- Mis datos -----------------------------------------------------------------------------------------------------

function MisDatos({ aviso, alGuardar }: { aviso: (t: string) => void; alGuardar: () => void }) {
  const [campos, setCampos] = useState<CampoPerfil[] | null>(null)
  const [anexos, setAnexos] = useState<AnexoSiempre[]>([])
  const [guardando, setGuardando] = useState(false)
  useEffect(() => {
    api<{ campos: CampoPerfil[] }>('/api/personal/perfil').then((r) => setCampos(r.campos)).catch(() => setCampos([]))
    api<{ anexos: AnexoSiempre[] }>('/api/personal/anexos').then((r) => setAnexos(r.anexos)).catch(() => setAnexos([]))
  }, [])
  if (campos === null) return <CircularProgress size={24} />

  const guardar = async () => {
    setGuardando(true)
    try {
      await api('/api/personal/perfil', { method: 'PUT', body: JSON.stringify({ valores: Object.fromEntries(campos.map((c) => [c.clave, c.valor])) }) })
      const r = await api<{ anexos: AnexoSiempre[] }>('/api/personal/anexos', { method: 'PUT', body: JSON.stringify({ anexos: anexos.map(({ etiqueta, ruta }) => ({ etiqueta, ruta })) }) })
      setAnexos(r.anexos)
      aviso('Sus datos quedaron guardados.')
      alGuardar()
    } catch (e) {
      aviso(e instanceof Error ? e.message : 'No se pudieron guardar.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Box sx={{ maxWidth: 640 }}>
      <Subtitulo>Con qué datos firma</Subtitulo>
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, bgcolor: 'background.paper', p: 2, border: '1px solid', borderColor: 'divider', borderRadius: `${RADIO.tarjeta}px` }}>
        {campos.map((c, i) => (
          <TextField
            key={c.clave} size="small" label={c.etiqueta} required={c.obligatorio} value={c.valor}
            sx={{ gridColumn: ['autor', 'direccion', 'cargo'].includes(c.clave) ? '1 / -1' : undefined }}
            onChange={(e) => setCampos(campos.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))}
          />
        ))}
      </Box>
      <Subtitulo>Anexos de siempre</Subtitulo>
      <Tarjeta>
        {anexos.length === 0 ? (
          <Typography sx={{ p: 2, color: 'text.secondary', fontSize: ESCALA.nota }}>
            Elija en Mis archivos un archivo (⋮ → Usar como anexo de siempre): quedará a un toque al adjuntar.
          </Typography>
        ) : anexos.map((a, i) => (
          <Box key={a.ruta} sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1.5, borderTop: i ? '1px solid' : 'none', borderColor: 'divider' }}>
            <AttachFileIcon sx={{ color: 'text.secondary' }} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <TextField size="small" fullWidth variant="standard" value={a.etiqueta} inputProps={{ 'aria-label': 'Nombre del anexo' }}
                onChange={(e) => setAnexos(anexos.map((x, j) => (j === i ? { ...x, etiqueta: e.target.value } : x)))} />
              <Typography sx={{ fontSize: ESCALA.pequeno, color: a.existe === false ? 'error.main' : 'text.secondary', mt: 0.5, wordBreak: 'break-word' }}>
                {a.existe === false ? 'Ya no está en su archivo: ' : ''}{a.ruta}
              </Typography>
            </Box>
            <IconButton aria-label="Quitar" onClick={() => setAnexos(anexos.filter((_, j) => j !== i))} sx={{ width: OBJETIVO.tactil, height: OBJETIVO.tactil }}><CloseIcon /></IconButton>
          </Box>
        ))}
      </Tarjeta>
      <Typography sx={{ mt: 1.5, color: 'text.secondary', fontSize: ESCALA.nota }}>
        Todo esto se guarda en su archivo personal, no en la base de Qillqa.
      </Typography>
      <Box sx={{ mt: 2 }}>
        <Button variant="contained" disabled={guardando} onClick={() => void guardar()} sx={{ minHeight: OBJETIVO.tactil }}>Guardar</Button>
      </Box>
    </Box>
  )
}

// --- La pantalla ---------------------------------------------------------------------------------------------------

export default function Drive() {
  const [parametros, setParametros] = useSearchParams()
  const parte = parametros.get('parte') ?? 'archivos'
  const [estado, setEstado] = useState<Estado | null>(null)
  const [mensaje, setMensaje] = useState('')
  const aviso = useCallback((t: string) => setMensaje(t), [])
  const cargarEstado = useCallback(() => {
    api<Estado>('/api/personal/estado').then(setEstado).catch(() => setEstado(null))
  }, [])
  useEffect(() => { cargarEstado() }, [cargarEstado])
  const elegir = (p: string) => setParametros(p === 'archivos' ? {} : { parte: p })
  const falta = useMemo(() => estado?.faltan ?? [], [estado])

  return (
    <Marco modulo="drive" titulo="Drive" opciones={[]} fondo={PALETA.fondo}>
      <Box sx={{ px: { xs: 2, md: 3 }, py: { xs: 2, md: 3 }, maxWidth: 960, mx: 'auto' }}>
        <Box sx={{ mb: 2 }}>
          <Typography component="h1" sx={{ fontSize: ESCALA.titulo, fontWeight: PESO.titulo, lineHeight: 1.2 }}>Mi Drive</Typography>
          <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary' }}>
            Su archivo personal. Solo usted lo tiene: nadie de la entidad puede abrirlo ni sabe que existe.
          </Typography>
        </Box>
        <Tabs value={parte} onChange={(_e, v) => elegir(v)} sx={{ mb: 2.5, minHeight: OBJETIVO.tactil, borderBottom: '1px solid', borderColor: 'divider' }} variant="scrollable">
          <Tab value="archivos" label="Mis archivos" sx={{ minHeight: OBJETIVO.tactil }} />
          <Tab value="datos" label="Mis datos" sx={{ minHeight: OBJETIVO.tactil }} />
          <Tab value="papelera" label="Papelera" icon={<DeleteOutlineIcon fontSize="small" />} iconPosition="start" sx={{ minHeight: OBJETIVO.tactil }} />
        </Tabs>
        {estado && !estado.archivo && <Alert severity="warning" sx={{ mb: 2 }}>Falta configurar el archivo personal en el servidor.</Alert>}
        {parte === 'archivos' && falta.length > 0 && (
          <Alert severity="info" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => elegir('datos')}>Completar</Button>}>
            Para que sus documentos personales salgan a su nombre, complete en Mis datos: {falta.join(', ').toLowerCase()}.
          </Alert>
        )}
        {parte === 'datos' ? <MisDatos aviso={aviso} alGuardar={cargarEstado} />
          : parte === 'papelera' ? <Papelera aviso={aviso} />
            : <MisArchivos aviso={aviso} />}
      </Box>
      <Snackbar open={Boolean(mensaje)} autoHideDuration={4000} onClose={() => setMensaje('')} message={mensaje} />
    </Marco>
  )
}
