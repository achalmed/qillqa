/**
 * LOS DOCUMENTOS DE UNA FICHA DEL DIRECTORIO, al pie de la ficha de un contacto o de una institución (2026-11-14,
 * Edison: «busqué en Contactos y la ficha del contacto no mostraba documentos»; antes, desde el 2026-11-13, solo lo
 * enviado a una persona y buscado en la web por su nombre). Lo pide el servidor
 * (`GET /api/directorio/{personas|instituciones}/{id}/documentos`):
 *
 *   · Enviados: lo que va a esa persona o institución como destinatario o con copia, también en un oficio a varios;
 *     lo reconoce Gestión documental por el número de la ficha, el vínculo a mano o, de respaldo, el nombre
 *     (qillqasqa, servicios/documentos_de_contacto.py);
 *   · Recibidos: lo que la Mesa de Partes registró con ese remitente.
 *
 * Una fila por documento, del más reciente al más antiguo, alineada a dos columnas: el número y, en su columna fija, la
 * fecha; debajo, el asunto en una línea y, en la misma columna, el estado. Tocarla abre el documento. Con más de
 * `MAXIMO`, «Ver los N» muestra el resto aquí mismo.
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import { ETIQUETA_ESTADO } from '@qillqa/qillqasqa/publico'
import { api } from '../../api'
import { moduloActivo } from '../../modulos'

interface Fila { id: number; numero: string; fecha: string; asunto: string; estado: string; rol?: 'destinatario' | 'copia' }
interface Lista { total: number; documentos: Fila[] }
interface Respuesta { enviados: Lista; recibidos: Lista; modulos: { documentos: boolean; recibidos: boolean } }

const MAXIMO = 8
// La columna de la derecha (fecha y estado): el mismo ancho en todas las filas, así todo queda alineado.
const COLUMNA = 92

/** «2026-11-14» → «14/11/26». */
const fechaCorta = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '')
const estadoLegible = (e: string) => ETIQUETA_ESTADO[e] ?? (e ? e.charAt(0).toUpperCase() + e.slice(1).replace(/_/g, ' ') : '')

function Seccion({ titulo, lista, alAbrir }: { titulo: string; lista: Lista; alAbrir: (f: Fila) => void }) {
  const [todos, setTodos] = useState(false)
  const filas = todos ? lista.documentos : lista.documentos.slice(0, MAXIMO)
  return (
    <Box sx={{ mt: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', minHeight: 24, mb: 0.5 }}>
        <Typography sx={{ flex: 1, fontSize: 12, fontWeight: 600, color: 'text.secondary' }}>
          {titulo} · {lista.total}
        </Typography>
        {lista.documentos.length > MAXIMO && (
          <ButtonBase onClick={() => setTodos(!todos)}
            sx={{ fontSize: 13, color: 'primary.main', borderRadius: 1, px: 0.75, minHeight: 24, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' } }}>
            {todos ? 'Ver menos' : `Ver los ${lista.documentos.length}`}
          </ButtonBase>
        )}
      </Box>
      <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2.5, bgcolor: 'background.paper', overflow: 'hidden' }}>
        {filas.map((d) => (
          <ButtonBase key={d.id} onClick={() => alAbrir(d)} aria-label={`Abrir ${d.numero}: ${d.asunto}`}
            sx={{
              display: 'grid', gridTemplateColumns: `minmax(0, 1fr) ${COLUMNA}px`, columnGap: 1.5, rowGap: 0.25, width: '100%',
              textAlign: 'left', alignItems: 'baseline', px: 1.75, py: 1, minHeight: 44,
              borderTop: '1px solid', borderColor: 'divider', '&:first-of-type': { borderTop: 0 },
              '&:hover': { bgcolor: 'action.hover' }, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 },
            }}>
            <Typography component="span" sx={{ fontSize: 14, fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {d.numero}
              {d.rol === 'copia' && <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary' }}> · con copia</Box>}
            </Typography>
            <Typography component="span" sx={{ fontSize: 13, color: 'text.secondary', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
              {fechaCorta(d.fecha)}
            </Typography>
            <Typography component="span" sx={{ fontSize: 13, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {d.asunto || 'Sin asunto'}
            </Typography>
            <Typography component="span" sx={{ fontSize: 12, color: 'text.secondary', textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {estadoLegible(d.estado)}
            </Typography>
          </ButtonBase>
        ))}
      </Box>
    </Box>
  )
}

export default function DocumentosDeFicha({ personaId, institucionId }: { personaId?: number; institucionId?: number }) {
  const navegar = useNavigate()
  const [datos, setDatos] = useState<Respuesta | null>(null)
  const [error, setError] = useState(false)
  const ruta = personaId ? `/api/directorio/personas/${personaId}/documentos` : institucionId ? `/api/directorio/instituciones/${institucionId}/documentos` : ''

  useEffect(() => {
    if (!ruta) return
    let vigente = true
    setDatos(null)
    setError(false)
    api<Respuesta>(ruta)
      .then((r) => { if (vigente) setDatos(r) })
      .catch(() => { if (vigente) setError(true) })
    return () => { vigente = false }
  }, [ruta])

  if (!ruta || (!moduloActivo('documentos') && !moduloActivo('recibidos'))) return null
  const hay = Boolean(datos && (datos.enviados.total || datos.recibidos.total))
  return (
    <Box component="section" aria-label="Documentos" sx={{ mt: 2.5 }}>
      <Typography variant="caption" color="text.secondary" component="div">Documentos</Typography>
      {!datos && !error && <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 0.5 }}>Buscando documentos…</Typography>}
      {error && <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 0.5 }}>No se pudieron leer los documentos.</Typography>}
      {datos && !hay && (
        <Typography sx={{ fontSize: 13, color: 'text.secondary', mt: 0.5 }}>
          {personaId ? 'No hay documentos enviados a este contacto ni recibidos de él.' : 'No hay documentos enviados a esta institución ni recibidos de ella.'}
        </Typography>
      )}
      {datos && datos.enviados.total > 0 && (
        <Seccion titulo="Enviados" lista={datos.enviados} alAbrir={(d) => navegar(`/documentos/${d.id}`)} />
      )}
      {datos && datos.recibidos.total > 0 && (
        <Seccion titulo="Recibidos" lista={datos.recibidos} alAbrir={(d) => navegar(`/recibidos?ver=${d.id}`)} />
      )}
    </Box>
  )
}
