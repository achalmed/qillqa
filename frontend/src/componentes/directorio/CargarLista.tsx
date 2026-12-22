/**
 * CARGAR UNA LISTA DE CONTACTOS (2026-12-14, Edison: «quiero poder subir contactos con prompt: una lista de contactos,
 * convertirla a YAML y subirla con sus datos correctos… al pegar tiene que identificar duplicidades, actualizar
 * información»). Tres pasos en una ventana:
 *   1. Se escribe la lista como salga y se copia el PROMPT (que la lleva dentro) a un asistente con búsqueda web: es
 *      él quien busca el nombre oficial de cada entidad y cita la fuente.
 *   2. Se pega aquí el YAML que devuelve, o se sube el archivo .yml en que se guardó (2026-12-21).
 *   3. REVISIÓN: cada contacto como quedaría, el que ya está en el directorio con lo que cambia en su ficha, los avisos
 *      (entidad que no está, lugar que no se reconoce, datos por confirmar) y su acción. Nada se guarda antes.
 * La lectura, los duplicados y la validación son del servidor (servicios/lista_contactos.py y la ficha del Directorio).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import LinearProgress from '@mui/material/LinearProgress'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import { api } from '../../api'
import { ESCALA, PESO } from '../../diseno'
import { PALETA } from '../../paleta'
import { copiarTexto } from '../../pegar'
import AvatarContacto from './AvatarContacto'
import { telefonoLegible } from './contactos'
import { nombresDe } from './puesto'
import { accionesDe, eleccionInicial, enviadoDe, resumenDeFila, type Eleccion, type FilaLista } from './lista'

interface Analisis { contactos: FilaLista[]; total: number; nuevos: number; con_cambios: number; iguales: number; con_problema: number }
interface Resultado { creados: number; actualizados: number; omitidos: number; errores: { nombre: string; motivo: string }[] }

const EJEMPLO = 'Pedro Condori, director INIA Canaán, 966 555 444\nIng. Santana, jefe de Agro Rural Ayacucho\nRosa Huamán, secretaria del sindicato de obreros de la muni de Huamanga'

export default function CargarLista({ abierto, alCerrar, alTerminar }: {
  abierto: boolean
  alCerrar: () => void
  alTerminar: (resumen: string) => void
}) {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [plantilla, setPlantilla] = useState<{ prompt: string; marca: string } | null>(null)
  const entrada = useRef<HTMLInputElement>(null)
  const [lista, setLista] = useState('')
  const [yaml, setYaml] = useState('')
  const [copiado, setCopiado] = useState(false)
  const [analisis, setAnalisis] = useState<Analisis | null>(null)
  const [elecciones, setElecciones] = useState<Record<number, Eleccion>>({})
  const [etiqueta, setEtiqueta] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [errores, setErrores] = useState<Resultado['errores']>([])

  useEffect(() => {
    if (!abierto || plantilla) return
    api<{ prompt: string; marca: string }>('/api/directorio/lista/prompt').then(setPlantilla)
      .catch(() => setError('Esta función llega con el próximo reinicio del servidor.'))
  }, [abierto, plantilla])

  const reiniciar = (todo: boolean) => {
    setAnalisis(null)
    setElecciones({})
    setErrores([])
    setError('')
    if (todo) { setLista(''); setYaml(''); setEtiqueta(''); setCopiado(false) }
  }
  const cerrar = () => {
    if (ocupado) return
    reiniciar(true)
    alCerrar()
  }

  const copiarPrompt = async () => {
    if (!plantilla) return
    try {
      await copiarTexto(plantilla.prompt.replace(plantilla.marca, lista.trim()))
      setCopiado(true)
      window.setTimeout(() => setCopiado(false), 2500)
    } catch {
      setError('No se pudo copiar: el navegador no dio permiso.')
    }
  }

  // El archivo solo llena el cuadro: se revisa y se guarda igual que lo pegado.
  const leerArchivo = async (archivo: File) => {
    try {
      setYaml(await archivo.text())
      setError('')
    } catch {
      setError('No se pudo leer el archivo.')
    }
  }

  const revisar = async () => {
    setOcupado(true)
    setError('')
    try {
      const r = await api<Analisis>('/api/directorio/lista/analizar', { method: 'POST', body: JSON.stringify({ texto: yaml }) })
      setAnalisis(r)
      setElecciones(Object.fromEntries(r.contactos.map((c) => [c.fila, eleccionInicial(c)])))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer la lista.')
    } finally {
      setOcupado(false)
    }
  }

  const cuenta = useMemo(() => {
    const n = { crear: 0, actualizar: 0, omitir: 0 }
    for (const c of analisis?.contactos ?? []) n[enviadoDe(elecciones[c.fila] ?? 'omitir').accion] += 1
    return n
  }, [analisis, elecciones])

  const guardar = async () => {
    if (!analisis) return
    setOcupado(true)
    setError('')
    try {
      const r = await api<Resultado>('/api/directorio/lista/aplicar', {
        method: 'POST',
        body: JSON.stringify({
          etiqueta: etiqueta.trim(),
          contactos: analisis.contactos.map((c) => ({ datos: c.datos, persona_id: c.duplicado?.persona_id ?? null, ...enviadoDe(elecciones[c.fila] ?? 'omitir', c.ocupantes) })),
        }),
      })
      const partes = [`${r.creados} nuevo${r.creados === 1 ? '' : 's'}`, `${r.actualizados} actualizado${r.actualizados === 1 ? '' : 's'}`, `${r.omitidos} omitido${r.omitidos === 1 ? '' : 's'}`]
      if (r.errores.length) {
        // Lo que no pasó se queda a la vista; lo demás ya se guardó.
        setErrores(r.errores)
        setError(`Guardado: ${partes.join(', ')}. ${r.errores.length} no se pudo guardar.`)
        return
      }
      reiniciar(true)
      alTerminar(`Lista cargada: ${partes.join(', ')}.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.')
    } finally {
      setOcupado(false)
    }
  }

  const paso = (n: number, titulo: string, nota: string) => (
    <Box>
      <Typography sx={{ fontSize: ESCALA.base, fontWeight: PESO.destacado }}>{n}. {titulo}</Typography>
      <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary' }}>{nota}</Typography>
    </Box>
  )

  return (
    <Dialog open={abierto} onClose={cerrar} fullWidth maxWidth="md" fullScreen={celular}>
      <DialogTitle>Cargar una lista de contactos</DialogTitle>
      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        {!analisis && (
          <>
            {paso(1, 'Escriba su lista', 'Como le salga: nombres a medias, siglas, cargos. Un contacto por línea.')}
            <TextField multiline minRows={4} maxRows={10} value={lista} onChange={(e) => setLista(e.target.value)} placeholder={EJEMPLO}
              inputProps={{ 'aria-label': 'Su lista de contactos', maxLength: 20000 }} />
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              <Button variant="outlined" startIcon={<ContentCopyOutlinedIcon />} onClick={() => void copiarPrompt()} disabled={!plantilla || !lista.trim()}>
                {copiado ? 'Copiado' : 'Copiar el prompt con mi lista'}
              </Button>
              <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary', flex: 1, minWidth: 220 }}>
                Péguelo en un asistente con búsqueda en internet. Busca el nombre oficial de cada entidad y devuelve la lista en YAML, con su fuente.
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, flexWrap: 'wrap' }}>
              {paso(2, 'Pegue aquí lo que le devolvió', 'El bloque YAML completo. Antes de guardar verá cada contacto y lo que cambia.')}
              <Button variant="outlined" startIcon={<UploadFileOutlinedIcon />} onClick={() => entrada.current?.click()}>Subir el archivo</Button>
              <input ref={entrada} hidden type="file" accept=".yml,.yaml,.txt" aria-label="Archivo YAML de la lista"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void leerArchivo(f) }} />
            </Box>
            <TextField multiline minRows={6} maxRows={14} value={yaml} onChange={(e) => setYaml(e.target.value)} placeholder={'contactos:\n  - nombres: …'}
              inputProps={{ 'aria-label': 'El YAML que devolvió el asistente', spellCheck: false, style: { fontFamily: 'ui-monospace, monospace', fontSize: ESCALA.nota } }} />
          </>
        )}
        {ocupado && <LinearProgress />}
        {error && <Alert severity={errores.length ? 'warning' : 'error'}>{error}</Alert>}
        {errores.length > 0 && (
          <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, px: 1.5, py: 1 }}>
            {errores.map((e, i) => (
              <Typography key={i} sx={{ fontSize: ESCALA.nota }}><b>{e.nombre || 'Sin nombre'}</b>: {e.motivo}</Typography>
            ))}
          </Box>
        )}
        {analisis && errores.length === 0 && (
          <>
            <Typography sx={{ fontSize: ESCALA.base }}>
              <b>{analisis.total} contacto{analisis.total === 1 ? '' : 's'}</b>
              {[analisis.nuevos && `${analisis.nuevos} nuevo${analisis.nuevos === 1 ? '' : 's'}`,
                analisis.con_cambios && `${analisis.con_cambios} ya en el directorio, con novedades`,
                analisis.iguales && `${analisis.iguales} sin novedades`,
                analisis.con_problema && `${analisis.con_problema} con un dato que no pasa`].filter(Boolean).map((t) => ` · ${t}`).join('')}
            </Typography>
            <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper' }}>
              {analisis.contactos.map((c) => {
                const eleccion = elecciones[c.fila] ?? 'omitir'
                const f = c.ficha
                return (
                  <Box key={c.fila} sx={{ display: 'flex', gap: 1.25, alignItems: 'flex-start', px: 1.5, py: 1.25, flexWrap: { xs: 'wrap', sm: 'nowrap' },
                    '& + &': { borderTop: '1px solid', borderColor: 'divider' }, opacity: eleccion === 'omitir' ? 0.6 : 1 }}>
                    <AvatarContacto id={c.fila + 1} nombre={f.nombre} tamano={36} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontSize: ESCALA.destacado }}>{[f.tratamiento, f.nombre].filter(Boolean).join(' ') || 'Sin nombre'}</Typography>
                      <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary' }}>{resumenDeFila(c) || 'Sin más datos'}</Typography>
                      {(f.celular || f.telefono || f.email) && (
                        <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary' }}>
                          {[f.celular && telefonoLegible(f.celular), f.telefono && telefonoLegible(f.telefono), f.email].filter(Boolean).join(' · ')}
                        </Typography>
                      )}
                      {c.problema && <Typography sx={{ fontSize: ESCALA.nota, color: 'error.main' }}>No se puede guardar: {c.problema}</Typography>}
                      {c.duplicado && (
                        <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.dorado }}>
                          Ya está en el directorio: {c.duplicado.nombre} ({c.duplicado.motivo}){c.diferencias.length ? '' : ', sin novedades'}
                        </Typography>
                      )}
                      {c.repetido_de !== null && (
                        <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.dorado }}>
                          Repetido en la lista con «{analisis.contactos[c.repetido_de]?.ficha.nombre}»
                        </Typography>
                      )}
                      {(c.ocupantes?.length ?? 0) > 0 && (
                        <Typography sx={{ fontSize: ESCALA.nota, color: PALETA.dorado }}>
                          El cargo ya lo ocupa {nombresDe(c.ocupantes ?? [])}. Elija si entra en su lugar o es otro puesto.
                        </Typography>
                      )}
                      {c.diferencias.map((d) => (
                        <Typography key={d.campo} sx={{ fontSize: ESCALA.nota }}>
                          <Box component="span" sx={{ color: 'text.secondary' }}>{d.rotulo}: </Box>
                          {d.antes && <Box component="span" sx={{ color: 'text.secondary', textDecoration: 'line-through' }}>{d.antes}</Box>}
                          {d.antes ? ' → ' : ''}{d.despues}
                          {d.tipo === 'cambia' && eleccion === 'completar' && <Box component="span" sx={{ color: 'text.secondary' }}> (se conserva el actual)</Box>}
                        </Typography>
                      ))}
                      {c.avisos.map((a) => <Typography key={a} sx={{ fontSize: ESCALA.nota, color: PALETA.dorado }}>{a}</Typography>)}
                      {c.datos.fuente && (
                        <Typography sx={{ fontSize: ESCALA.pequeno, color: 'text.secondary', overflowWrap: 'anywhere' }}>Fuente: {c.datos.fuente}</Typography>
                      )}
                    </Box>
                    <TextField select size="small" value={eleccion} disabled={Boolean(c.problema)} sx={{ width: { xs: '100%', sm: 190 }, flexShrink: 0 }}
                      onChange={(e) => setElecciones((v) => ({ ...v, [c.fila]: e.target.value as Eleccion }))}
                      inputProps={{ 'aria-label': `Qué hacer con ${f.nombre}` }}>
                      {accionesDe(c).map((a) => <MenuItem key={a.valor} value={a.valor}>{a.rotulo}</MenuItem>)}
                    </TextField>
                  </Box>
                )
              })}
            </Box>
            <TextField size="small" label="Etiqueta para toda la lista (opcional)" value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)}
              placeholder="Semana de representación" inputProps={{ maxLength: 40 }} helperText="Se suma a las etiquetas de cada contacto." />
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 2, py: 1.25, flexWrap: 'wrap', gap: 1 }}>
        {analisis && errores.length === 0 && (
          <Typography sx={{ fontSize: ESCALA.pequeno, color: 'text.secondary', flex: 1, minWidth: 180 }}>
            {[cuenta.crear && `Crear: ${cuenta.crear}`, cuenta.actualizar && `Actualizar: ${cuenta.actualizar}`, cuenta.omitir && `Omitir: ${cuenta.omitir}`].filter(Boolean).join(' · ')}
          </Typography>
        )}
        {analisis && errores.length === 0 && <Button onClick={() => reiniciar(false)} disabled={ocupado}>Corregir la lista</Button>}
        <Button onClick={errores.length ? () => { reiniciar(true); alTerminar('Lista cargada; algunos contactos no pasaron.') } : cerrar} disabled={ocupado}>
          {errores.length ? 'Cerrar' : 'Cancelar'}
        </Button>
        {!analisis && <Button variant="contained" disableElevation onClick={() => void revisar()} disabled={ocupado || !yaml.trim()}>Revisar</Button>}
        {analisis && errores.length === 0 && (
          <Button variant="contained" disableElevation onClick={() => void guardar()} disabled={ocupado || cuenta.crear + cuenta.actualizar === 0}>
            Guardar {cuenta.crear + cuenta.actualizar}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  )
}
