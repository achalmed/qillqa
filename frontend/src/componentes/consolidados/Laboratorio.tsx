/**
 * EL LABORATORIO DE UN TEMA (2026-11-12; `/consolidados?vista=laboratorio&tema=1`). Edison: «la caja "Proyectos de inversión"
 * debe ser una ENTRADA (no mostrar tres listas); dentro, un laboratorio que genera consolidados únicos por documento. Lo
 * mismo para el consolidado de proyectos de ley».
 *
 * Dos listas ordenadas: los CONSOLIDADOS del tema (sus predefinidos, los de siempre; abrir en el Generador) y los CONSOLIDADOS DE DOCUMENTOS del
 * tema (uno por tabla de un documento: la tabla del oficio con varios CUI, la de un informe). Cada uno se abre en el Generador
 * (`&d=<id>`: «Guardar» lo cambia y la tabla de su documento se pone al día), se va a su documento o se desvincula. Los datos
 * de cada fila, en una línea tenue (nada de pastillas).
 */
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import LinkOffIcon from '@mui/icons-material/LinkOff'
import { rutaVinculo } from '@qillqa/minka/referencias'
import { FranjaTitulo } from '@qillqa/tiqsi'
import { api } from '../../api'
import { confirmar } from '../Dialogos'
import { EncabezadoGrupo, FilaConsolidado, ICONO_CASO, RESUMEN, TarjetaGrupo, breve } from './piezas'
import { CASOS, type Predefinido, type Vinculado } from '../../consolidados'

const FECHA = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** La línea tenue de un consolidado de documento: el documento, la versión, quién y cuándo (pura). */
export function lineaVinculado(v: Vinculado): string {
  const doc = v.documento_existe === false ? 'documento borrado' : [v.documento_numero, v.documento_asunto ? breve(v.documento_asunto, 70) : ''].filter(Boolean).join(' · ')
  const cuando = v.actualizado_en ? FECHA.format(new Date(v.actualizado_en)) : ''
  return [doc, `versión ${v.version}`, v.congelado ? 'firmado, ya no cambia' : '', [v.actualizado_por_nombre, cuando].filter(Boolean).join(', ')].filter(Boolean).join(' · ')
}

export default function Laboratorio({ tema, plantillas, alUsarPlantilla, alAbrirVinculado, alAvisar }: {
  tema: string
  plantillas: Predefinido[]
  alUsarPlantilla: (p: Predefinido) => void
  alAbrirVinculado: (v: Vinculado) => void
  alAvisar: (texto: string, error?: boolean) => void
}) {
  const navegar = useNavigate()
  const [vinculados, setVinculados] = useState<Vinculado[] | null>(null)
  const [error, setError] = useState('')
  const puedeEscribir = localStorage.getItem('qillqa_rol') !== 'invitado'
  const cargar = useCallback(() => api<{ consolidados: Vinculado[] }>(`/api/consolidados/documentos?tema=${encodeURIComponent(tema)}`)
    .then((r) => setVinculados(r.consolidados)).catch((e) => setError(e instanceof Error ? e.message : 'No se pudieron leer los consolidados de documentos.')), [tema])
  useEffect(() => { void cargar() }, [cargar])

  const desvincular = async (v: Vinculado) => {
    if (!(await confirmar(`¿Desvincular «${v.nombre}»? La tabla de su documento queda como está y ya no se pone al día.`, { aceptar: 'Desvincular' }))) return
    try {
      await api(`/api/consolidados/documentos/${v.id}`, { method: 'DELETE' })
      alAvisar('Desvinculado: la tabla del documento queda como está.')
      void cargar()
    } catch (e) {
      alAvisar(e instanceof Error ? e.message : 'No se pudo desvincular.', true)
    }
  }
  const nombreTema = CASOS[tema] ?? 'Tema'

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {/* La franja del tema: cuántos consolidados tiene y cuántos nacieron de un documento. */}
      <FranjaTitulo rotulo="Laboratorio" titulo={nombreTema}
        contexto={[{ n: plantillas.length, texto: 'consolidados', uno: 'consolidado', siempre: true }, { n: vinculados?.length ?? 0, texto: 'de documentos', uno: 'de un documento' }]} />
      <Typography variant="body2" color="text.secondary" sx={{ px: 0.5, mt: -0.5 }}>
        Cada documento que usa una tabla vinculada tiene su propio consolidado: nace de uno de estos y lo que cambie aquí o en el documento llega a su tabla.
      </Typography>
      {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
      <Box sx={{ columnCount: { xs: 1, md: 2 }, columnGap: 2 }}>
        <TarjetaGrupo>
          <EncabezadoGrupo icono={ICONO_CASO[tema]} titulo="Consolidados" cuenta={plantillas.length} />
          {plantillas.map((p) => (
            <FilaConsolidado key={p.clave} titulo={p.nombre} linea={RESUMEN[p.clave] ?? breve(p.descripcion)} detalle={p.descripcion}
              deshabilitado={!p.disponible} alAbrir={() => alUsarPlantilla(p)} />
          ))}
        </TarjetaGrupo>
        <TarjetaGrupo>
          <EncabezadoGrupo icono={<DescriptionOutlinedIcon fontSize="small" />} titulo="Consolidados de documentos" cuenta={vinculados?.length} />
          {!vinculados && !error && <LinearProgress />}
          {vinculados?.map((v) => {
            const ruta = rutaVinculo(v.documento)
            return (
              <FilaConsolidado key={v.id} titulo={v.nombre} linea={lineaVinculado(v)} alAbrir={() => alAbrirVinculado(v)}
                extra={(
                  <Box sx={{ display: 'flex' }}>
                    {ruta && v.documento_existe !== false && (
                      <Tooltip title="Ir al documento"><IconButton size="small" aria-label={`Ir al documento de ${v.nombre}`} onClick={() => navegar(ruta)}><DescriptionOutlinedIcon fontSize="small" /></IconButton></Tooltip>
                    )}
                    {puedeEscribir && !v.congelado && (
                      <Tooltip title="Desvincular"><IconButton size="small" aria-label={`Desvincular ${v.nombre}`} onClick={() => void desvincular(v)}><LinkOffIcon fontSize="small" /></IconButton></Tooltip>
                    )}
                  </Box>
                )} />
            )
          })}
          {vinculados && !vinculados.length && (
            <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
              {tema === '1'
                ? 'Aún ninguno. Nace al crear un oficio con varios CUI desde un consolidado, o al llenar la tabla de un documento desde uno.'
                : 'Aún ninguno. Nace al llenar la tabla de un documento desde un consolidado.'}
            </Typography>
          )}
        </TarjetaGrupo>
      </Box>
    </Box>
  )
}
