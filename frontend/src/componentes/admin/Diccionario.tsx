/**
 * DICCIONARIO DEL DESPACHO (Administración › Diccionario, 2026-11-28, pedido de Edison: «ese diccionario debe estar
 * en nuestra base de datos […] de manera que tengamos una sola base de datos de diccionarios»).
 *
 * Lo que el corrector acepta aunque Hunspell no lo conozca: siglas, nombres, lugares y términos del oficio. Se llena
 * sobre todo desde el editor («Agregar al diccionario», un clic mientras se escribe); aquí se ve todo junto, se quita
 * lo que entró por error y se hacen las dos cosas que tocan a la máquina entera:
 *
 *   Traer lo que ya usamos   las siglas y los nombres del Directorio y los lugares del Perú que a Hunspell le faltan,
 *                            para no empezar de cero.
 *   Poner al día los programas   escribe el mismo diccionario en KDE, LibreOffice y TeXstudio, y trae lo que se haya
 *                            enseñado desde ellos. Una sola base para todos.
 *
 * Las dos simulan primero y se aplican después de ver qué iba a pasar (N 5.10); lo que se pisa queda respaldado.
 */
import { useCallback, useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import { api } from '../../api'

interface Palabra { id: number; texto: string; ambito: string; nota: string; origen: string; idioma: string }
interface Lista { palabras: Palabra[]; total: number; por_ambito: Record<string, number>; ambitos: string[] }
interface Destino { id: string; programa: string; ruta: string; nota: string; existe: boolean; palabras: number; cerrado_primero: boolean; solo_escritura?: boolean }
interface Fuente { id: string; nombre: string; institucion: string; licencia: string; lenguas: string[]; ambito: string; que: string; opcional?: boolean }
interface Traida {
  fuente: string; nombre: string; licencia: string; nuevas: number; agregadas: number
  por_lengua: Record<string, { nuevas: number; muestra: string[] }>; aviso?: string
}
interface Estado { corrector: boolean; idioma: string; total: number; destinos: Destino[] }
interface Siembra { revisadas: number; nuevas: number; agregadas: number; muestra: string[]; aviso?: string }
interface Sincronia {
  importadas: number; exportadas: number; muestra_importadas: string[]
  destinos: { id: string; programa: string; ruta: string; estado: string; palabras: number; respaldo: string }[]
}

const NOMBRE: Record<string, string> = {
  general: 'General', siglas: 'Siglas', nombres: 'Nombres', lugares: 'Lugares',
  cientifico: 'Científicas', economia: 'Economía', salud: 'Salud', juridico: 'Jurídicas',
  despacho: 'Del despacho',
}

export default function Diccionario({ alAvisar }: { alAvisar: (tipo: 'success' | 'error', texto: string) => void }) {
  const [lista, setLista] = useState<Lista | null>(null)
  const [estado, setEstado] = useState<Estado | null>(null)
  const [busca, setBusca] = useState('')
  const [ambito, setAmbito] = useState('')
  const [nueva, setNueva] = useState('')
  const [ambitoNueva, setAmbitoNueva] = useState('general')
  const [fuentes, setFuentes] = useState<Fuente[]>([])
  // El significado de una palabra: para una sigla es lo que un documento declara en LaTeX (2026-11-29).
  const [anotando, setAnotando] = useState<Palabra | null>(null)
  const [nota, setNota] = useState('')
  const [ambitoNota, setAmbitoNota] = useState('general')
  const [plan, setPlan] = useState<{ que: 'sembrar' | 'escritorio' | 'fuente'; fuenteId?: string; siembra?: Siembra; sincronia?: Sincronia; traida?: Traida } | null>(null)
  const [trabajando, setTrabajando] = useState(false)

  const cargar = useCallback(async () => {
    const q = new URLSearchParams()
    if (busca.trim()) q.set('q', busca.trim())
    if (ambito) q.set('ambito', ambito)
    setLista(await api<Lista>(`/api/palabras${q.toString() ? `?${q}` : ''}`))
  }, [busca, ambito])

  useEffect(() => { void cargar() }, [cargar])
  useEffect(() => { void api<Estado>('/api/palabras/estado').then(setEstado) }, [])
  useEffect(() => { void api<{ fuentes: Fuente[] }>('/api/palabras/fuentes').then((r) => setFuentes(r.fuentes)) }, [])

  const agregar = async () => {
    const texto = nueva.trim()
    if (!texto) return
    try {
      await api('/api/palabras', { method: 'POST', body: JSON.stringify({ texto, ambito: ambitoNueva }) })
      setNueva('')
      await cargar()
      alAvisar('success', `«${texto}» ya está en el diccionario.`)
    } catch {
      alAvisar('error', 'Eso no es una palabra: solo letras, sin números ni espacios.')
    }
  }

  const quitar = async (p: Palabra) => {
    await api(`/api/palabras/${p.id}`, { method: 'DELETE' })
    await cargar()
    alAvisar('success', `«${p.texto}» salió del diccionario.`)
  }

  const anotar = async () => {
    if (!anotando) return
    setTrabajando(true)
    try {
      await api(`/api/palabras/${anotando.id}`, {
        method: 'PUT', body: JSON.stringify({ nota: nota.trim(), ambito: ambitoNota }),
      })
      setAnotando(null)
      await cargar()
      alAvisar('success', `«${anotando.texto}»: guardado.`)
    } finally { setTrabajando(false) }
  }

  const simular = async (que: 'sembrar' | 'escritorio') => {
    setTrabajando(true)
    try {
      if (que === 'sembrar') setPlan({ que, siembra: await api<Siembra>('/api/palabras/sembrar', { method: 'POST' }) })
      else setPlan({ que, sincronia: await api<Sincronia>('/api/palabras/escritorio', { method: 'POST' }) })
    } finally { setTrabajando(false) }
  }

  const simularFuente = async (f: Fuente) => {
    setTrabajando(true)
    try {
      setPlan({ que: 'fuente', fuenteId: f.id, traida: await api<Traida>(`/api/palabras/fuentes/${f.id}`, { method: 'POST' }) })
    } catch {
      alAvisar('error', `No se pudo traer «${f.nombre}»: puede ser la conexión o que la fuente haya cambiado de sitio.`)
    } finally { setTrabajando(false) }
  }

  const retirarFuente = async (f: Fuente) => {
    setTrabajando(true)
    try {
      const r = await api<{ retiradas: number }>(`/api/palabras/fuentes/${f.id}`, { method: 'DELETE' })
      await cargar()
      alAvisar('success', `Salieron ${r.retiradas} palabras de «${f.nombre}».`)
    } finally { setTrabajando(false) }
  }

  const aplicar = async () => {
    if (!plan) return
    setTrabajando(true)
    try {
      const ruta = plan.que === 'sembrar' ? '/api/palabras/sembrar?aplicar=true'
        : plan.que === 'fuente' ? `/api/palabras/fuentes/${plan.fuenteId}?aplicar=true`
          : '/api/palabras/escritorio?aplicar=true'
      const r = await api<Siembra & Sincronia & Traida>(ruta, { method: 'POST' })
      setPlan(null)
      await cargar()
      setEstado(await api<Estado>('/api/palabras/estado'))
      alAvisar('success', plan.que === 'escritorio'
        ? `Los programas quedaron con ${r.exportadas} palabras${r.importadas ? `; entraron ${r.importadas} de ellos` : ''}.`
        : `Entraron ${r.agregadas} palabras al diccionario.`)
    } finally { setTrabajando(false) }
  }

  return (
    <Box>
      {estado && !estado.corrector && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          El servidor no tiene instalado el corrector (<code>enchant-2</code>): Qillqa no marca faltas y el editor usa
          el del navegador. Se instala con <code>sudo apt install enchant-2 hunspell-es</code>.
        </Alert>
      )}

      <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: '16px' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
          <TextField size="small" label="Agregar una palabra" value={nueva} sx={{ flex: 1 }}
                     onChange={(e) => setNueva(e.target.value)}
                     onKeyDown={(e) => { if (e.key === 'Enter') void agregar() }} />
          <TextField size="small" select label="Qué es" value={ambitoNueva} sx={{ minWidth: 150 }}
                     onChange={(e) => setAmbitoNueva(e.target.value)}>
            {(lista?.ambitos ?? ['general']).map((a) => <MenuItem key={a} value={a}>{NOMBRE[a] ?? a}</MenuItem>)}
          </TextField>
          <Button variant="contained" disableElevation onClick={() => void agregar()} disabled={!nueva.trim()}>
            Agregar
          </Button>
        </Stack>
      </Paper>

      {fuentes.length > 0 && (
        <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: '16px' }}>
          <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Vocabularios publicados</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
            Listas de términos que publican instituciones con licencia libre. No se copia el vocabulario: solo entran
            las palabras que al corrector le faltan, y se puede quitar la fuente entera si no convence.
          </Typography>
          {fuentes.map((f) => (
            <Box key={f.id} sx={{ py: 0.75 }}>
              <Stack direction="row" spacing={1} alignItems="baseline" sx={{ flexWrap: 'wrap' }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{f.nombre}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {f.institucion} · {f.licencia} · {f.lenguas.join(' y ')}{f.opcional ? ' · poco usada aquí' : ''}
                </Typography>
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{f.que}</Typography>
              <Stack direction="row" spacing={1} sx={{ mt: 0.75 }}>
                <Button size="small" variant="outlined" disabled={trabajando} onClick={() => void simularFuente(f)}>
                  Traer sus palabras
                </Button>
                <Button size="small" color="inherit" disabled={trabajando} onClick={() => void retirarFuente(f)}>
                  Quitarlas
                </Button>
              </Stack>
            </Box>
          ))}
        </Paper>
      )}

      <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: '16px' }}>
        <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Una sola base de diccionarios</Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
          Los programas de la computadora usan el mismo español ({estado?.idioma ?? 'es_PE'}) y guardan aparte las
          palabras que se les enseña. Aquí esas listas pasan a salir de esta base.
        </Typography>
        {/* Apilado en el celular: una ruta larga en una columna estrecha se deshacía letra por letra (2026-11-28). */}
        {estado?.destinos.map((d) => (
          <Box key={d.id} sx={{ py: 0.5 }}>
            <Stack direction="row" spacing={1} alignItems="baseline">
              <Typography variant="body2" sx={{ flex: 1 }}>{d.programa}</Typography>
              <Typography variant="caption" color="text.secondary">
                {d.existe ? `${d.palabras} ${d.solo_escritura ? 'siglas' : 'palabras'}` : 'todavía no está'}
              </Typography>
            </Stack>
            <Typography variant="caption" color="text.secondary"
                        sx={{ display: 'block', wordBreak: 'break-all', opacity: 0.8 }}>
              {d.ruta || 'ese programa no está instalado'}
            </Typography>
            {d.cerrado_primero && d.ruta && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                Ciérrelo antes: al salir vuelve a escribir su diccionario entero y se perdería lo puesto.
              </Typography>
            )}
          </Box>
        ))}
        <Stack direction="row" spacing={1} sx={{ mt: 1.5, flexWrap: 'wrap', gap: 1 }}>
          <Button size="small" variant="outlined" disabled={trabajando} onClick={() => void simular('sembrar')}>
            Traer lo que ya usamos
          </Button>
          <Button size="small" variant="outlined" disabled={trabajando} onClick={() => void simular('escritorio')}>
            Poner al día los programas
          </Button>
        </Stack>
      </Paper>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 1.5 }}>
        <TextField size="small" label="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} sx={{ flex: 1 }} />
        <TextField size="small" select label="Todas" value={ambito} onChange={(e) => setAmbito(e.target.value)} sx={{ minWidth: 170 }}>
          <MenuItem value="">Todas ({lista?.total ?? 0})</MenuItem>
          {(lista?.ambitos ?? []).map((a) => (
            <MenuItem key={a} value={a}>{NOMBRE[a] ?? a} ({lista?.por_ambito[a] ?? 0})</MenuItem>
          ))}
        </TextField>
      </Stack>

      <Paper variant="outlined" sx={{ borderRadius: '16px' }}>
        {!lista?.palabras.length && (
          <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
            {lista ? 'No hay ninguna palabra con ese filtro.' : 'Cargando…'}
          </Typography>
        )}
        {lista?.palabras.map((p, i) => (
          <Box key={p.id}>
            {i > 0 && <Divider />}
            <Stack direction="row" spacing={1} alignItems="center" sx={{ px: 2, py: 0.75, minHeight: 44 }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2">{p.texto}</Typography>
                {p.nota && (
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{p.nota}</Typography>
                )}
              </Box>
              <Typography variant="caption" color="text.secondary">{NOMBRE[p.ambito] ?? p.ambito}</Typography>
              <IconButton size="small" aria-label={`Qué significa ${p.texto}`}
                          onClick={() => { setAnotando(p); setNota(p.nota); setAmbitoNota(p.ambito) }}>
                <EditOutlinedIcon fontSize="small" />
              </IconButton>
              <IconButton size="small" aria-label={`Quitar ${p.texto}`} onClick={() => void quitar(p)}>
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        ))}
        {lista && lista.total > lista.palabras.length && (
          <Typography variant="caption" color="text.secondary" sx={{ px: 2, py: 1, display: 'block' }}>
            Se muestran {lista.palabras.length} de {lista.total}: busque para encontrar una.
          </Typography>
        )}
      </Paper>

      <Dialog open={!!plan} onClose={() => setPlan(null)} maxWidth="sm" fullWidth>
        <DialogTitle>
          {plan?.que === 'escritorio' ? 'Lo que cambiaría en los programas' : 'Lo que entraría al diccionario'}
        </DialogTitle>
        <DialogContent dividers>
          {plan?.siembra && (
            <>
              {plan.siembra.aviso && <Alert severity="warning" sx={{ mb: 2 }}>{plan.siembra.aviso}</Alert>}
              <Typography variant="body2" sx={{ mb: 1 }}>
                De {plan.siembra.revisadas} palabras que el sistema ya usa, a Hunspell le faltan {plan.siembra.nuevas}.
              </Typography>
              {/* Una línea de texto tenue, no una nube de pastillas (Edison, 2026-11-08): esto son datos, no cosas
                  entre las que elegir. */}
              <Typography variant="caption" color="text.secondary">
                {plan.siembra.muestra.join(' · ')}{plan.siembra.nuevas > plan.siembra.muestra.length ? ' y más' : ''}
              </Typography>
            </>
          )}
          {plan?.traida && (
            <>
              {plan.traida.aviso && <Alert severity="warning" sx={{ mb: 2 }}>{plan.traida.aviso}</Alert>}
              <Typography variant="body2" sx={{ mb: 1 }}>
                De «{plan.traida.nombre}» ({plan.traida.licencia}) entrarían {plan.traida.nuevas} palabras que al
                corrector le faltan.
              </Typography>
              {Object.entries(plan.traida.por_lengua).map(([lengua, datos]) => (
                <Box key={lengua} sx={{ mb: 1 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {lengua === 'es' ? 'Español' : lengua === 'en' ? 'Inglés' : lengua}: {datos.nuevas}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {datos.muestra.join(' · ')}{datos.nuevas > datos.muestra.length ? ' y más' : ''}
                  </Typography>
                </Box>
              ))}
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                Las palabras de una lengua solo valen en los documentos de esa lengua.
              </Typography>
            </>
          )}
          {plan?.sincronia && (
            <>
              <Typography variant="body2" sx={{ mb: 1 }}>
                Los programas quedarían con {plan.sincronia.exportadas} palabras
                {plan.sincronia.importadas ? `, y ${plan.sincronia.importadas} de ellos entrarían a esta base` : ''}.
              </Typography>
              {plan.sincronia.destinos.map((d) => (
                <Stack key={d.id} direction="row" spacing={1} alignItems="baseline" sx={{ py: 0.3 }}>
                  <Typography variant="body2" sx={{ flex: 1 }}>{d.programa}</Typography>
                  <Typography variant="caption" color="text.secondary">{d.estado}</Typography>
                </Stack>
              ))}
              {!!plan.sincronia.muestra_importadas.length && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                  De los programas: {plan.sincronia.muestra_importadas.join(' · ')}
                </Typography>
              )}
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
                Lo que haya ahora en cada archivo se respalda antes de escribirlo.
              </Typography>
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={() => setPlan(null)}>Ahora no</Button>
          <Button variant="contained" disableElevation disabled={trabajando} onClick={() => void aplicar()}>
            {plan?.que === 'escritorio' ? 'Ponerlos al día' : 'Agregarlas'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!anotando} onClose={() => setAnotando(null)} maxWidth="xs" fullWidth>
        <DialogTitle>¿Qué significa «{anotando?.texto}»?</DialogTitle>
        <DialogContent dividers>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
            El significado de una sigla es lo que un documento declara en LaTeX: «UGEL: Unidad de Gestión Educativa
            Local». No sale en ningún documento mientras la declaración de siglas no se active.
          </Typography>
          <TextField size="small" fullWidth autoFocus label="Significado" value={nota} sx={{ mb: 1.5 }}
                     onChange={(e) => setNota(e.target.value)} />
          <TextField size="small" select fullWidth label="Qué es" value={ambitoNota}
                     onChange={(e) => setAmbitoNota(e.target.value)}>
            {(lista?.ambitos ?? ['general']).map((a) => <MenuItem key={a} value={a}>{NOMBRE[a] ?? a}</MenuItem>)}
          </TextField>
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={() => setAnotando(null)}>Ahora no</Button>
          <Button variant="contained" disableElevation disabled={trabajando} onClick={() => void anotar()}>
            Guardar
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
