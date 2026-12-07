/**
 * ADMINISTRACIÓN → DATOS Y ALMACENAMIENTO: EL CENTRO DE OPTIMIZACIÓN Y LIMPIEZA DE QILLQA (2026-11-23, Edison).
 *
 *   1. Arriba, el resumen: el espacio usado, lo que se puede liberar sin riesgo, el último respaldo y una sola acción
 *      rellena, «Optimizar todo lo seguro» (cachés, registros viejos y restos de LaTeX: primero el resumen combinado y
 *      después confirmar).
 *   2. La barra de uso por categoría (documentos, recibidos, chat, Mediateca, cachés, registros, papelera, respaldos y base
 *      de datos) y, debajo, la misma lista ordenada con su tamaño: nada de nubes de pastillas.
 *   3. Las tarjetas de acción, cada una con lo que libera y su «Revisar»: Limpiar caché, Archivos del chat, Mediateca sin
 *      uso, Recibidos sin ficha, Registros viejos, Restos de LaTeX, Papelera y Respaldos. «Revisar» abre su ventana con
 *      la vista previa; nada se toca hasta confirmar. Lo que es fuente (documentos, PDF firmados, .tex, respaldos) nunca
 *      entra. Las que se pueden limpiar juntas llevan su casilla: con varias marcadas, una barra fija ofrece «Limpiar lo
 *      elegido» con UNA vista previa combinada (2026-11-23).
 *   Cada lista (chat, Mediateca, recibidos, papelera) tiene casillas, «Elegir todo», filtros por tipo, fecha y tamaño y
 *   una barra fija con lo elegido (ListaArchivos.tsx).
 *   4. El detalle: cada carpeta y cada base, para quien quiera ver de dónde sale cada cifra.
 * API: `/api/admin/almacenamiento*` (servicios/almacenamiento.py y respaldos.py) y, para los temas vaciados,
 * `/api/chat/vaciados` (Rimay).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import LinearProgress from '@mui/material/LinearProgress'
import MenuItem from '@mui/material/MenuItem'
import Paper from '@mui/material/Paper'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import BackupOutlinedIcon from '@mui/icons-material/BackupOutlined'
import CachedOutlinedIcon from '@mui/icons-material/CachedOutlined'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline'
import PhotoLibraryOutlinedIcon from '@mui/icons-material/PhotoLibraryOutlined'
import CodeOutlinedIcon from '@mui/icons-material/CodeOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined'
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined'
import StorageOutlinedIcon from '@mui/icons-material/StorageOutlined'
import { api } from '../../api'
import { ESCALA, OBJETIVO, PESO, RADIO } from '../../diseno'
import { PALETA } from '../../paleta'
import { confirmar } from '../Dialogos'
import Tarjeta from './Tarjeta'
import Respaldos from './Respaldos'
import ListaArchivos, { type FilaArchivo } from './ListaArchivos'
import { legible } from './tamanos'

type Avisar = (tipo: 'success' | 'error', texto: string) => void
interface Lugar { clave: string; nombre: string; grupo: string; bytes: number; archivos: number; existe: boolean }
interface Peso { nombre: string; bytes: number }
interface Medicion { base_de_datos: { bases: Peso[]; tablas: Peso[] }; archivos: Lugar[]; medido_en: string }
interface Categoria { clave: string; nombre: string; bytes: number }
interface Resumen {
  categorias: Categoria[]; total: number; respaldos_bytes: number
  liberable: { seguro: number; sin_uso: number; revisar: number; papelera: number }
  tarjetas: { cache: number; registros: number; latex: number; sin_uso: number; sin_uso_revisar: number; papelera: number; papelera_elementos: number
    chat_sin_uso: number; chat_adjuntos_90?: number; mediateca_sin_uso: number; mediateca_revisar: number; recibidos_sin_ficha: number; papelera_vencida: number }
  respaldo: { ultimo: { nombre: string; fecha: string | null; verificacion: { ok: boolean } | null } | null; disco: { montado: boolean }; programador: { ultimo_codigo: string; ultima: string } }
  medido_en: string
}
interface Vista { clave: string; nombre: string; detalle: string; archivos: number; bytes: number; muestra: string[] }
interface Elemento { id: string; origen: string; origen_nombre: string; nombre: string; bytes: number; fecha: string | null; motivo: string; certeza: 'alta' | 'revisar'; miniatura: string | null }
interface EnPapelera { id: string; origen: string; origen_nombre: string; nombre: string; bytes: number; apartado_en: string | null; vence: string | null; miniatura: string | null }
interface Vaciado { id: string; canal: string; mensajes: number; por: string; en: string; vence: string }
type Ventana = '' | 'cache' | 'chat' | 'mediateca' | 'recibidos' | 'registros' | 'latex' | 'papelera' | 'respaldos' | 'optimizar' | 'combinado'

const fechaCorta = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' }) : 'sin fecha')
const mensaje = (e: unknown, otro: string) => (e instanceof Error ? e.message : otro)
/** Un tono apagado por categoría, en el orden de la barra. */
const TONOS: Record<string, string> = {
  documentos: PALETA.firmado, recibidos: PALETA.enRevision, chat: PALETA.aprobado, mediateca: PALETA.dorado, caches: PALETA.apagado,
  registros: PALETA.borrador, papelera: PALETA.observadoPosterior, respaldos: PALETA.enviado, base_de_datos: PALETA.info,
}

/** Una cifra del resumen. */
function Cifra({ etiqueta, valor, detalle }: { etiqueta: string; valor: string; detalle?: string }) {
  return (
    <Box sx={{ flex: '1 1 180px', minWidth: 0 }}>
      <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario }}>{etiqueta}</Typography>
      <Typography sx={{ fontSize: ESCALA.grande, fontWeight: PESO.titulo, lineHeight: 1.2 }}>{valor}</Typography>
      {detalle && <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario }}>{detalle}</Typography>}
    </Box>
  )
}

/** Una tarjeta de acción: qué es, cuánto libera y su «Revisar». */
function Accion({ icono, titulo, texto, libera, alRevisar, marcada, alMarcar }: {
  icono: React.ReactNode; titulo: string; texto: string; libera: string; alRevisar: () => void
  /** Las que se limpian juntas llevan su casilla (2026-11-23). */
  marcada?: boolean; alMarcar?: (v: boolean) => void
}) {
  return (
    <Paper variant="outlined" sx={{ p: 2, borderColor: marcada ? PALETA.texto : PALETA.borde, borderRadius: `${RADIO.tarjeta}px`, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', color: PALETA.textoSecundario, '& svg': { fontSize: 20 } }}>
        {icono}<Typography sx={{ fontSize: ESCALA.destacado, fontWeight: PESO.destacado, color: PALETA.texto, flex: 1 }}>{titulo}</Typography>
        {alMarcar && <Checkbox size="small" checked={Boolean(marcada)} onChange={(e) => alMarcar(e.target.checked)} inputProps={{ 'aria-label': `Elegir «${titulo}» para limpiar junto con otras` }} sx={{ m: -1 }} />}
      </Box>
      <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario, flex: 1 }}>{texto}</Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
        <Typography sx={{ fontSize: ESCALA.base, fontWeight: PESO.destacado, flex: 1 }}>{libera}</Typography>
        <Button size="small" variant="outlined" onClick={alRevisar} sx={{ minHeight: OBJETIVO.minimo }}>Revisar</Button>
      </Box>
    </Paper>
  )
}

export default function Almacenamiento({ alAvisar }: { alAvisar: Avisar }) {
  const ancho = useMediaQuery('(min-width:900px)')
  const [r, setR] = useState<Resumen | null>(null)
  const [m, setM] = useState<Medicion | null>(null)
  const [ventana, setVentana] = useState<Ventana>('')
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const marcar = (clave: string) => (v: boolean) => setMarcadas((x) => { const n = new Set(x); if (v) n.add(clave); else n.delete(clave); return n })
  const leer = useCallback(() => {
    api<Resumen>('/api/admin/almacenamiento/resumen').then(setR).catch((e) => alAvisar('error', mensaje(e, 'No se pudo medir el almacenamiento.')))
    api<Medicion>('/api/admin/almacenamiento').then(setM).catch(() => setM(null))
  }, [alAvisar])
  useEffect(leer, [leer])
  const cerrar = (cambio: boolean) => { setVentana(''); if (cambio) { setR(null); setMarcadas(new Set()); leer() } }

  if (!r) return <LinearProgress sx={{ my: 2 }} />
  const ultimo = r.respaldo.ultimo
  const libreSeguro = r.liberable.seguro + r.liberable.sin_uso
  const usado = r.categorias.filter((c) => c.bytes > 0)
  const total = usado.reduce((s, c) => s + c.bytes, 0)
  return (
    <>
      {/* 1. El resumen */}
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 }, mb: 2, borderColor: PALETA.borde, borderRadius: `${RADIO.tarjeta}px` }}>
        <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Cifra etiqueta="Espacio usado" valor={legible(r.total)} detalle={`Más ${legible(r.respaldos_bytes)} de respaldos en el SSD`} />
          <Cifra etiqueta="Se puede liberar sin riesgo" valor={legible(libreSeguro)}
            detalle={r.liberable.revisar ? `y ${legible(r.liberable.revisar)} más para revisar uno por uno` : 'Cachés, registros, restos y archivos sin uso'} />
          <Cifra etiqueta="Último respaldo" valor={ultimo ? fechaCorta(ultimo.fecha) : 'Ninguno'}
            detalle={!r.respaldo.disco.montado ? 'SSD no conectado' : r.respaldo.programador.ultimo_codigo && r.respaldo.programador.ultimo_codigo !== '0'
              ? 'El último programado falló' : ultimo?.verificacion?.ok ? 'Verificado' : 'Sin verificar'} />
          <Button variant="contained" onClick={() => setVentana('optimizar')} disabled={!r.liberable.seguro} sx={{ minHeight: OBJETIVO.tactil, ml: { sm: 'auto' } }}>
            Optimizar todo lo seguro
          </Button>
        </Box>

        {/* 2. La barra de uso por categoría y su lista */}
        <Box sx={{ display: 'flex', height: 10, borderRadius: `${RADIO.pastilla}px`, overflow: 'hidden', bgcolor: PALETA.superficieMedia, mt: 2.5 }} aria-hidden>
          {usado.map((c) => <Box key={c.clave} sx={{ width: `${(c.bytes / total) * 100}%`, bgcolor: TONOS[c.clave], minWidth: 2 }} />)}
        </Box>
        <Box component="ol" sx={{ listStyle: 'none', p: 0, m: 0, mt: 1.5, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, columnGap: 3, rowGap: 0.5 }}>
          {[...usado].sort((a, b) => b.bytes - a.bytes).map((c) => (
            <Box component="li" key={c.clave} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: TONOS[c.clave], flex: '0 0 8px' }} />
              <Typography sx={{ fontSize: ESCALA.nota, flex: 1 }}>{c.nombre}</Typography>
              <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario }}>{legible(c.bytes)}</Typography>
            </Box>
          ))}
        </Box>
      </Paper>

      {/* 3. Las tarjetas de acción; las que tienen casilla se limpian juntas */}
      <Box sx={{ display: 'grid', gridTemplateColumns: ancho ? 'repeat(3, 1fr)' : '1fr', gap: 1.5, mb: 2 }}>
        <Accion icono={<CachedOutlinedIcon />} titulo="Limpiar caché" texto="Imágenes de páginas, fichas y miniaturas: se rehacen solas al pedirlas."
          libera={`Libera ${legible(r.tarjetas.cache)}`} alRevisar={() => setVentana('cache')} marcada={marcadas.has('cache')} alMarcar={marcar('cache')} />
        <Accion icono={<ChatBubbleOutlineIcon />} titulo="Archivos del chat" texto="Los que ningún mensaje nombra y, si quiere, los adjuntos viejos o pesados (el mensaje queda)."
          libera={`Sin mensaje: ${legible(r.tarjetas.chat_sin_uso)} · Adjuntos de más de 90 días: ${legible(r.tarjetas.chat_adjuntos_90 ?? 0)}`} alRevisar={() => setVentana('chat')} marcada={marcadas.has('chat_sin_uso')} alMarcar={marcar('chat_sin_uso')} />
        <Accion icono={<PhotoLibraryOutlinedIcon />} titulo="Mediateca sin uso" texto="Fotos y videos que nada usa y archivos sin ficha. Van a su papelera 30 días."
          libera={`Libera ${legible(r.tarjetas.mediateca_sin_uso)}${r.tarjetas.mediateca_revisar ? ` · ${legible(r.tarjetas.mediateca_revisar)} a revisar` : ''}`}
          alRevisar={() => setVentana('mediateca')} marcada={marcadas.has('mediateca_sin_uso')} alMarcar={marcar('mediateca_sin_uso')} />
        <Accion icono={<DescriptionOutlinedIcon />} titulo="Registros viejos" texto="Registros ya rotados o de más de 30 días que nadie escribe."
          libera={`Libera ${legible(r.tarjetas.registros)}`} alRevisar={() => setVentana('registros')} marcada={marcadas.has('registros')} alMarcar={marcar('registros')} />
        <Accion icono={<CodeOutlinedIcon />} titulo="Restos de LaTeX" texto="Lo que deja compilar un .tex (.aux, .log…). El .tex y el PDF quedan."
          libera={`Libera ${legible(r.tarjetas.latex)}`} alRevisar={() => setVentana('latex')} marcada={marcadas.has('latex')} alMarcar={marcar('latex')} />
        <Accion icono={<DeleteOutlineIcon />} titulo="Papelera" texto={`${r.tarjetas.papelera_elementos} elemento${r.tarjetas.papelera_elementos === 1 ? '' : 's'}. Marcada, se vacía lo de más de 30 días.`}
          libera={`Ocupa ${legible(r.tarjetas.papelera)}${r.tarjetas.papelera_vencida ? ` · ${legible(r.tarjetas.papelera_vencida)} vencido` : ''}`}
          alRevisar={() => setVentana('papelera')} marcada={marcadas.has('papelera_vencida')} alMarcar={marcar('papelera_vencida')} />
        <Accion icono={<InsertDriveFileOutlinedIcon />} titulo="Recibidos sin ficha" texto="Archivos de la carpeta de recibidos que ninguna ficha nombra. Siempre uno por uno."
          libera={`${legible(r.tarjetas.recibidos_sin_ficha)} a revisar`} alRevisar={() => setVentana('recibidos')} />
        <Accion icono={<BackupOutlinedIcon />} titulo="Respaldos" texto="Ver, verificar, crear y el programa: cuántos diarios, semanales y mensuales."
          libera={ultimo ? `Último: ${fechaCorta(ultimo.fecha)}` : 'Sin respaldos'} alRevisar={() => setVentana('respaldos')} />
      </Box>
      {marcadas.size > 0 && (
        <Paper elevation={0} sx={{ position: 'sticky', bottom: 12, zIndex: 2, mb: 2, px: 2, py: 1.25, display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap',
          borderRadius: `${RADIO.tarjeta}px`, boxShadow: PALETA.sombraFlotante, bgcolor: 'background.paper' }}>
          <Typography sx={{ fontSize: ESCALA.base, fontWeight: PESO.destacado, mr: 'auto' }}>
            {marcadas.size} elegida{marcadas.size === 1 ? '' : 's'} para limpiar juntas
          </Typography>
          <Button color="inherit" onClick={() => setMarcadas(new Set())}>Quitar</Button>
          <Button variant="contained" onClick={() => setVentana('combinado')}>Ver qué se libera</Button>
        </Paper>
      )}

      {/* 4. El detalle */}
      {m && <Detalle m={m} />}

      <VentanaLimpieza abierta={ventana === 'cache'} titulo="Limpiar caché" claves={['cache_imagenes', 'cache_fichas', 'cache_mediateca']} alCerrar={cerrar} alAvisar={alAvisar} />
      <VentanaLimpieza abierta={ventana === 'registros'} titulo="Registros viejos" claves={['registros_viejos']} alCerrar={cerrar} alAvisar={alAvisar} />
      <VentanaLimpieza abierta={ventana === 'latex'} titulo="Restos de LaTeX" claves={['latex_intermedios']} alCerrar={cerrar} alAvisar={alAvisar} />
      <VentanaLimpieza abierta={ventana === 'optimizar'} titulo="Optimizar todo lo seguro" optimizar alCerrar={cerrar} alAvisar={alAvisar} />
      <VentanaLimpieza abierta={ventana === 'combinado'} titulo="Limpiar lo elegido" combinado={[...marcadas]} alCerrar={cerrar} alAvisar={alAvisar} />
      <VentanaSinUso abierta={ventana === 'mediateca'} titulo="Mediateca sin uso" origenes={['mediateca', 'mediateca_archivo']} alCerrar={cerrar} alAvisar={alAvisar} />
      <VentanaSinUso abierta={ventana === 'recibidos'} titulo="Recibidos sin ficha" origenes={['recibidos']} alCerrar={cerrar} alAvisar={alAvisar} />
      <VentanaChat abierta={ventana === 'chat'} alCerrar={cerrar} alAvisar={alAvisar} />
      <VentanaPapelera abierta={ventana === 'papelera'} alCerrar={cerrar} alAvisar={alAvisar} />
      <Dialog open={ventana === 'respaldos'} onClose={() => cerrar(true)} fullScreen={!ancho} fullWidth maxWidth="md">
        <DialogTitle>Respaldos</DialogTitle>
        <DialogContent><Respaldos alAvisar={alAvisar} /></DialogContent>
        <DialogActions><Button onClick={() => cerrar(true)}>Cerrar</Button></DialogActions>
      </Dialog>
    </>
  )
}

/** Las limpiezas que borran (cachés, registros, LaTeX) o todas las seguras juntas: vista previa y luego confirmar. */
function VentanaLimpieza({ abierta, titulo, claves = [], optimizar = false, combinado, alCerrar, alAvisar }: {
  abierta: boolean; titulo: string; claves?: string[]; optimizar?: boolean
  /** Las tarjetas marcadas, juntas (2026-11-23): una sola vista previa y un solo «Limpiar». */
  combinado?: string[]
  alCerrar: (cambio: boolean) => void; alAvisar: Avisar
}) {
  const ancho = useMediaQuery('(min-width:600px)')
  const [vistas, setVistas] = useState<Vista[] | null>(null)
  // Cada subcategoría con su casilla (2026-11-23); todas son seguras: marcadas de entrada las que liberan algo.
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    if (!abierta) { setVistas(null); return }
    const pedir = combinado
      ? api<{ partes: (Vista & { modo: string })[] }>('/api/admin/almacenamiento/combinado/vista', { method: 'POST', body: JSON.stringify({ claves: combinado }) })
        .then((x) => x.partes.map((p) => ({ ...p, detalle: p.modo === 'papelera' ? 'Va a la papelera 30 días.' : 'Se borra: es regenerable o sobrante.' })))
      : optimizar
        ? api<{ partes: Vista[] }>('/api/admin/almacenamiento/optimizar').then((x) => x.partes)
        : Promise.all(claves.map((c) => api<Vista>(`/api/admin/almacenamiento/limpiezas/${c}`)))
    pedir.then((vs) => { setVistas(vs); setMarcadas(new Set(vs.filter((v) => v.archivos > 0).map((v) => v.clave))) })
      .catch((e) => alAvisar('error', mensaje(e, 'No se pudo ver qué se libera.')))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierta, optimizar, combinado?.join(',')])
  const elegidas = (vistas ?? []).filter((v) => marcadas.has(v.clave))
  const total = elegidas.reduce((s, v) => s + v.bytes, 0)
  const n = elegidas.reduce((s, v) => s + v.archivos, 0)
  const aplicar = async () => {
    if (!(await confirmar(combinado
      ? `Se liberan ${legible(total)} en ${n} archivo${n === 1 ? '' : 's'}: lo regenerable se borra y lo sin uso va a la papelera 30 días. Ningún documento entra. ¿Seguir?`
      : `Se borran ${n} archivo${n === 1 ? '' : 's'} (${legible(total)}). Son regenerables o restos: ningún documento entra. ¿Seguir?`, { aceptar: combinado ? 'Limpiar' : 'Borrar' }))) return
    setOcupado(true)
    try {
      let hecho = { archivos: 0, bytes: 0 }
      if (combinado) {
        const h = await api<{ archivos: number; bytes: number; a_la_papelera: number }>('/api/admin/almacenamiento/combinado', { method: 'POST', body: JSON.stringify({ claves: elegidas.map((v) => v.clave), confirmar: true }) })
        hecho = { archivos: h.archivos + h.a_la_papelera, bytes: h.bytes }
      } else for (const v of elegidas) {   // «Optimizar» también: solo lo marcado, limpieza por limpieza
        if (!v.archivos) continue
        const h = await api<{ archivos: number; bytes: number }>(`/api/admin/almacenamiento/limpiezas/${v.clave}`, { method: 'POST', body: JSON.stringify({ confirmar: true }) })
        hecho = { archivos: hecho.archivos + h.archivos, bytes: hecho.bytes + h.bytes }
      }
      alAvisar('success', `Liberados ${legible(hecho.bytes)} (${hecho.archivos} archivos).`)
      alCerrar(true)
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo limpiar.')) } finally { setOcupado(false) }
  }
  return (
    <Dialog open={abierta} onClose={() => alCerrar(false)} fullScreen={!ancho} fullWidth maxWidth="sm">
      <DialogTitle>{titulo}</DialogTitle>
      <DialogContent>
        {!vistas && <LinearProgress />}
        {vistas?.map((v) => (
          <Box key={v.clave} sx={{ py: 1, borderBottom: '1px solid', borderColor: PALETA.borde, opacity: marcadas.has(v.clave) ? 1 : 0.6 }}>
            <Box component="label" sx={{ display: 'flex', gap: 1, alignItems: 'center', cursor: v.archivos ? 'pointer' : 'default' }}>
              <Checkbox size="small" checked={marcadas.has(v.clave)} disabled={!v.archivos} sx={{ m: -0.5 }}
                onChange={(e) => setMarcadas((x) => { const m = new Set(x); if (e.target.checked) m.add(v.clave); else m.delete(v.clave); return m })}
                inputProps={{ 'aria-label': `Incluir «${v.nombre}»` }} />
              <Typography sx={{ fontSize: ESCALA.base, fontWeight: PESO.destacado, flex: 1 }}>{v.nombre}</Typography>
              <Typography sx={{ fontSize: ESCALA.base }}>{legible(v.bytes)}</Typography>
            </Box>
            <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario }}>{v.detalle}</Typography>
            <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, overflowWrap: 'anywhere' }}>
              {v.archivos ? `${v.archivos} archivo${v.archivos === 1 ? '' : 's'}${v.muestra.length ? `: ${v.muestra.slice(0, 4).join(', ')}${v.archivos > 4 ? '…' : ''}` : ''}` : 'Nada que limpiar.'}
            </Typography>
          </Box>
        ))}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => alCerrar(false)}>Cancelar</Button>
        <Button variant="contained" color="error" disabled={!n || ocupado} onClick={() => void aplicar()}>{n ? `Borrar ${legible(total)}` : 'Nada que borrar'}</Button>
      </DialogActions>
    </Dialog>
  )
}

const aFila = (x: Elemento): FilaArchivo => ({ id: x.id, nombre: x.nombre, bytes: x.bytes, fecha: x.fecha, miniatura: x.miniatura,
  detalle: `${x.origen_nombre} · ${x.motivo}` })

/** Lo que no usa nada de un origen (la Mediateca, recibidos): lo seguro y lo de revisar, en su lista con casillas. */
function VentanaSinUso({ abierta, titulo, origenes, alCerrar, alAvisar }: {
  abierta: boolean; titulo: string; origenes: string[]; alCerrar: (cambio: boolean) => void; alAvisar: Avisar
}) {
  const ancho = useMediaQuery('(min-width:600px)')
  const [lista, setLista] = useState<Elemento[] | null>(null)
  const [elegidos, setElegidos] = useState<Set<string>>(new Set())
  const [ver, setVer] = useState<'alta' | 'revisar'>('alta')
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    if (!abierta) { setLista(null); setElegidos(new Set()); return }
    api<{ elementos: Elemento[] }>('/api/admin/almacenamiento/sin-uso').then((x) => {
      const propios = x.elementos.filter((e) => origenes.includes(e.origen))
      setLista(propios)
      setVer(propios.some((e) => e.certeza === 'alta') ? 'alta' : 'revisar')
    }).catch((e) => alAvisar('error', mensaje(e, 'No se pudo buscar lo que no se usa.')))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierta])
  const filas = useMemo(() => (lista ? lista.filter((x) => x.certeza === ver).map(aFila) : null), [lista, ver])
  const apartar = async (n: number, bytes: number) => {
    if (!(await confirmar(`¿Llevar ${n} archivo${n === 1 ? '' : 's'} (${legible(bytes)}) a la papelera? Se restauran durante 30 días.`, { aceptar: 'Mover a la papelera' }))) return
    setOcupado(true)
    try {
      const h = await api<{ archivos: number; medios: number; bytes: number }>('/api/admin/almacenamiento/sin-uso/apartar', { method: 'POST', body: JSON.stringify({ ids: [...elegidos], confirmar: true }) })
      alAvisar('success', `A la papelera: ${h.archivos + h.medios} (${legible(h.bytes)}).`)
      alCerrar(true)
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo mover a la papelera.')) } finally { setOcupado(false) }
  }
  const cuantos = (c: string) => (lista ?? []).filter((x) => x.certeza === c).length
  return (
    <Dialog open={abierta} onClose={() => alCerrar(false)} fullScreen={!ancho} fullWidth maxWidth="md">
      <DialogTitle>{titulo}</DialogTitle>
      <DialogContent>
        <TextField select size="small" label="Mostrar" value={ver} onChange={(e) => { setVer(e.target.value as 'alta' | 'revisar'); setElegidos(new Set()) }} sx={{ minWidth: 240, mb: 1 }}>
          <MenuItem value="alta" disabled={!cuantos('alta')}>Seguros ({cuantos('alta')})</MenuItem>
          <MenuItem value="revisar" disabled={!cuantos('revisar')}>Para revisar ({cuantos('revisar')})</MenuItem>
        </TextField>
        {ver === 'revisar' && (
          <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.aviso, mb: 1 }}>
            No hay certeza de que no se usen (una foto sin marcas puede ser el único registro de un día; un archivo de recibidos puede
            ser de un trámite). Mírelos antes de elegirlos.
          </Typography>
        )}
        <ListaArchivos filas={filas} elegidos={elegidos} alElegir={setElegidos}
          acciones={(n, bytes) => <Button variant="contained" disabled={!n || ocupado} onClick={() => void apartar(n, bytes)}>Mover a la papelera</Button>} />
      </DialogContent>
      <DialogActions><Button onClick={() => alCerrar(false)}>Cerrar</Button></DialogActions>
    </Dialog>
  )
}

/** Los archivos del chat: los que ningún mensaje nombra y los adjuntos viejos o pesados de mensajes que siguen. */
function VentanaChat({ abierta, alCerrar, alAvisar }: { abierta: boolean; alCerrar: (cambio: boolean) => void; alAvisar: Avisar }) {
  const ancho = useMediaQuery('(min-width:600px)')
  const [parte, setParte] = useState<'huerfanos' | 'adjuntos'>('huerfanos')
  const [dias, setDias] = useState(90)
  const [mb, setMb] = useState(0)
  const [datos, setDatos] = useState<{ huerfanos: Elemento[]; adjuntos: (Elemento & { canal: string })[] } | null>(null)
  const [elegidos, setElegidos] = useState<Set<string>>(new Set())
  const [ocupado, setOcupado] = useState(false)
  const [cambio, setCambio] = useState(false)
  const leer = useCallback(() => {
    setDatos(null)
    api<{ huerfanos: Elemento[]; adjuntos: (Elemento & { canal: string })[] }>(`/api/admin/almacenamiento/chat?dias=${dias}&mb=${mb}`)
      .then(setDatos).catch((e) => alAvisar('error', mensaje(e, 'No se pudieron leer los archivos del chat.')))
  }, [dias, mb, alAvisar])
  useEffect(() => { if (abierta) leer(); else { setDatos(null); setElegidos(new Set()); setCambio(false) } }, [abierta, leer])
  const filas = useMemo(() => (datos ? (parte === 'huerfanos' ? datos.huerfanos : datos.adjuntos).map(aFila) : null), [datos, parte])
  const apartar = async (n: number, bytes: number) => {
    const texto = parte === 'huerfanos'
      ? `¿Llevar ${n} archivo${n === 1 ? '' : 's'} sin mensaje (${legible(bytes)}) a la papelera? Se restauran durante 30 días.`
      : `¿Quitar ${n} adjunto${n === 1 ? '' : 's'} (${legible(bytes)})? Sus mensajes quedan con «archivo eliminado»; el archivo va a la papelera 30 días y vuelve a su mensaje si se restaura. Telegram no se toca.`
    if (!(await confirmar(texto, { aceptar: parte === 'huerfanos' ? 'Mover a la papelera' : 'Quitar los adjuntos' }))) return
    setOcupado(true)
    try {
      const h = parte === 'huerfanos'
        ? await api<{ archivos: number; bytes: number }>('/api/admin/almacenamiento/sin-uso/apartar', { method: 'POST', body: JSON.stringify({ ids: [...elegidos], confirmar: true }) })
        : await api<{ archivos: number; bytes: number }>('/api/admin/almacenamiento/chat/adjuntos/apartar', { method: 'POST', body: JSON.stringify({ ids: [...elegidos], confirmar: true, dias, mb }) })
      alAvisar('success', `A la papelera: ${h.archivos} (${legible(h.bytes)}).`)
      setElegidos(new Set()); setCambio(true); leer()
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo.')) } finally { setOcupado(false) }
  }
  return (
    <Dialog open={abierta} onClose={() => alCerrar(cambio)} fullScreen={!ancho} fullWidth maxWidth="md">
      <DialogTitle>Archivos del chat</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 1, mb: 1 }}>
          <TextField select size="small" label="Qué archivos" value={parte} onChange={(e) => { setParte(e.target.value as typeof parte); setElegidos(new Set()) }}>
            <MenuItem value="huerfanos">Sin mensaje ({datos?.huerfanos.length ?? '…'})</MenuItem>
            <MenuItem value="adjuntos">Adjuntos de mensajes ({datos?.adjuntos.length ?? '…'})</MenuItem>
          </TextField>
          {parte === 'adjuntos' && (
            <>
              <TextField select size="small" label="De hace más de" value={dias} onChange={(e) => { setDias(Number(e.target.value)); setElegidos(new Set()) }}>
                {[30, 60, 90, 180, 365].map((d) => <MenuItem key={d} value={d}>{d} días</MenuItem>)}
              </TextField>
              <TextField select size="small" label="Que pesen al menos" value={mb} onChange={(e) => { setMb(Number(e.target.value)); setElegidos(new Set()) }}>
                {[0, 1, 5, 10, 50].map((x) => <MenuItem key={x} value={x}>{x ? `${x} MB` : 'Cualquier tamaño'}</MenuItem>)}
              </TextField>
            </>
          )}
        </Box>
        {parte === 'adjuntos' && (
          <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, mb: 1 }}>
            El mensaje se queda con «archivo eliminado». El archivo va a la papelera 30 días y, si se restaura, vuelve a su mensaje.
            En Telegram no cambia nada.
          </Typography>
        )}
        <ListaArchivos filas={filas} elegidos={elegidos} alElegir={setElegidos}
          acciones={(n, bytes) => <Button variant="contained" disabled={!n || ocupado} onClick={() => void apartar(n, bytes)}>
            {parte === 'huerfanos' ? 'Mover a la papelera' : 'Quitar los adjuntos'}</Button>} />
      </DialogContent>
      <DialogActions><Button onClick={() => alCerrar(cambio)}>Cerrar</Button></DialogActions>
    </Dialog>
  )
}

/** La papelera: ordenar, filtrar, elegir varios, restaurar o eliminar para siempre, y vaciar todo; más los temas vaciados. */
function VentanaPapelera({ abierta, alCerrar, alAvisar }: { abierta: boolean; alCerrar: (cambio: boolean) => void; alAvisar: Avisar }) {
  const ancho = useMediaQuery('(min-width:600px)')
  const [lista, setLista] = useState<EnPapelera[] | null>(null)
  const [vaciados, setVaciados] = useState<Vaciado[]>([])
  const [elegidos, setElegidos] = useState<Set<string>>(new Set())
  const [cambio, setCambio] = useState(false)
  const leer = useCallback(() => {
    api<{ elementos: EnPapelera[] }>('/api/admin/almacenamiento/papelera-elementos').then((x) => setLista(x.elementos))
      .catch((e) => alAvisar('error', mensaje(e, 'No se pudo leer la papelera.')))
    api<{ lotes: Vaciado[] }>('/api/chat/vaciados').then((x) => setVaciados(x.lotes)).catch(() => setVaciados([]))
  }, [alAvisar])
  useEffect(() => { if (abierta) leer(); else { setLista(null); setElegidos(new Set()); setCambio(false) } }, [abierta, leer])
  const filas = useMemo(() => (lista ? lista.map((x): FilaArchivo => ({ id: x.id, nombre: x.nombre, bytes: x.bytes, fecha: x.apartado_en, miniatura: x.miniatura,
    detalle: `${x.origen_nombre}${x.vence ? ` · hasta el ${fechaCorta(x.vence)}` : ''}` })) : null), [lista])
  const hacer = async (que: 'restaurar' | 'eliminar' | 'vaciar', n: number, bytes: number) => {
    const total = (lista ?? []).reduce((s, x) => s + x.bytes, 0)
    const texto = que === 'restaurar' ? `¿Devolver ${n} elemento${n === 1 ? '' : 's'} a su lugar?`
      : que === 'eliminar' ? `¿Eliminar PARA SIEMPRE ${n} elemento${n === 1 ? '' : 's'} (${legible(bytes)})? No se puede deshacer.`
        : `¿Vaciar toda la papelera (${lista?.length ?? 0} elementos, ${legible(total)})? Se elimina para siempre y no se puede deshacer.`
    if (!(await confirmar(texto, { aceptar: que === 'restaurar' ? 'Restaurar' : que === 'eliminar' ? 'Eliminar para siempre' : 'Vaciar la papelera' }))) return
    try {
      const h = await api<{ restaurados?: number; eliminados?: number; bytes?: number }>(`/api/admin/almacenamiento/papelera-elementos/${que}`,
        { method: 'POST', body: JSON.stringify({ ids: [...elegidos], confirmar: true }) })
      alAvisar('success', que === 'restaurar' ? `Restaurados: ${h.restaurados}.` : `Eliminados para siempre: ${h.eliminados} (${legible(h.bytes ?? 0)}).`)
      setElegidos(new Set()); setCambio(true); leer()
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo.')) }
  }
  const restaurarVaciado = async (v: Vaciado) => {
    if (!(await confirmar(`¿Devolver los ${v.mensajes} mensajes de «${v.canal}»?`, { aceptar: 'Restaurar' }))) return
    try {
      const h = await api<{ mensajes: number }>(`/api/chat/vaciados/${v.id}/restaurar`, { method: 'POST' })
      alAvisar('success', `«${v.canal}»: ${h.mensajes} mensajes de vuelta.`)
      setCambio(true); leer()
    } catch (e) { alAvisar('error', mensaje(e, 'No se pudo restaurar el tema.')) }
  }
  return (
    <Dialog open={abierta} onClose={() => alCerrar(cambio)} fullScreen={!ancho} fullWidth maxWidth="md">
      <DialogTitle>Papelera</DialogTitle>
      <DialogContent>
        <ListaArchivos filas={filas} elegidos={elegidos} alElegir={setElegidos} ordenable vacio="La papelera está vacía."
          acciones={(n, bytes) => (
            <>
              <Button color="error" onClick={() => void hacer('vaciar', n, bytes)} disabled={!lista?.length}>Vaciar la papelera</Button>
              <Button onClick={() => void hacer('restaurar', n, bytes)} disabled={!n}>Restaurar</Button>
              <Button variant="contained" color="error" onClick={() => void hacer('eliminar', n, bytes)} disabled={!n}>Eliminar para siempre</Button>
            </>
          )} />
        {vaciados.length > 0 && (
          <>
            <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, fontWeight: PESO.destacado, mt: 2 }}>Temas del chat vaciados</Typography>
            {vaciados.map((v) => (
              <Box key={v.id} sx={{ display: 'flex', gap: 1, alignItems: 'center', py: 0.75, borderBottom: '1px solid', borderColor: PALETA.borde }}>
                <Typography sx={{ fontSize: ESCALA.base, flex: 1, minWidth: 0 }}>
                  «{v.canal}» · {v.mensajes} mensajes
                  <Box component="span" sx={{ display: 'block', fontSize: ESCALA.pequeno, color: PALETA.textoSecundario }}>
                    {fechaCorta(v.en)}{v.por ? ` · ${v.por}` : ''} · hasta el {fechaCorta(v.vence)}
                  </Box>
                </Typography>
                <Button size="small" onClick={() => void restaurarVaciado(v)}>Restaurar</Button>
              </Box>
            ))}
          </>
        )}
      </DialogContent>
      <DialogActions><Button onClick={() => alCerrar(cambio)}>Cerrar</Button></DialogActions>
    </Dialog>
  )
}

/** De dónde sale cada cifra: cada carpeta y cada base. */
function Detalle({ m }: { m: Medicion }) {
  const grupos: Record<string, Lugar[]> = {}
  for (const l of m.archivos) if (l.existe) (grupos[l.grupo] ??= []).push(l)
  const fila = (nombre: string, bytes: number, extra = '') => (
    <Box key={nombre} sx={{ display: 'flex', gap: 1, py: 0.4 }}>
      <Typography sx={{ fontSize: ESCALA.nota, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{nombre}</Typography>
      {extra && <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario }}>{extra}</Typography>}
      <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.textoSecundario, minWidth: 72, textAlign: 'right' }}>{legible(bytes)}</Typography>
    </Box>
  )
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 1.5 }}>
      <Tarjeta icono={<FolderOutlinedIcon />} titulo="Carpetas" texto="Cada lugar con archivos, de mayor a menor.">
        {Object.entries(grupos).map(([g, ls]) => (
          <Box key={g} sx={{ mb: 1 }}>
            <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, fontWeight: PESO.destacado }}>{g}</Typography>
            {[...ls].sort((a, b) => b.bytes - a.bytes).map((l) => fila(l.nombre, l.bytes, `${l.archivos.toLocaleString('es-PE')} archivos`))}
          </Box>
        ))}
      </Tarjeta>
      <Tarjeta icono={<StorageOutlinedIcon />} titulo="Bases de datos" texto="Cada base y las tablas más grandes de Qillqa.">
        {m.base_de_datos.bases.map((b) => fila(b.nombre, b.bytes))}
        {m.base_de_datos.tablas.length > 0 && <Typography sx={{ fontSize: ESCALA.pequeno, color: PALETA.textoSecundario, fontWeight: PESO.destacado, mt: 1 }}>Tablas de Qillqa</Typography>}
        {m.base_de_datos.tablas.map((t) => fila(t.nombre, t.bytes))}
      </Tarjeta>
    </Box>
  )
}
