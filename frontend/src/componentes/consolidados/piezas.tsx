/**
 * Piezas comunes de la página Consolidados (rediseño del 2026-11-08; Edison: «más agradables, intuitivos, interactivos y
 * fáciles de manejar… elegantes y modernos»): el encabezado de un grupo con su icono, la fila de un consolidado que se abre
 * de un clic, la franja de cifras y los textos breves de la interfaz. Desde el 2026-12-13 hablan el lenguaje del mosaico
 * (`@qillqa/tiqsi`): los íconos en un cuadro neutro (antes, en círculos azules), el índice en fichas que pasan a tinta al
 * acercar el cursor y las cifras en teselas, la primera en tinta. La descripción larga de cada predefinido sigue en
 * `esquemas/consolidados.yml` y se ve en el tooltip; aquí va la línea corta que se lee de un vistazo (90 caracteres como mucho).
 */
import type { ReactNode } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import BookmarkBorderIcon from '@mui/icons-material/BookmarkBorder'
import GavelOutlinedIcon from '@mui/icons-material/GavelOutlined'
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined'
import MoveToInboxOutlinedIcon from '@mui/icons-material/MoveToInboxOutlined'
import PendingActionsOutlinedIcon from '@mui/icons-material/PendingActionsOutlined'
import QuestionAnswerOutlinedIcon from '@mui/icons-material/QuestionAnswerOutlined'
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined'
import SendOutlinedIcon from '@mui/icons-material/SendOutlined'
import { FICHA, FilaTeselas, PALETA, Tesela, aTinta, entrada, filaVelo } from '@qillqa/tiqsi'

/** El icono de cada grupo de predefinidos (el caso de uso del encargo). */
export const ICONO_CASO: Record<string, ReactNode> = {
  '1': <AccountBalanceOutlinedIcon fontSize="small" />, '2': <SendOutlinedIcon fontSize="small" />, '3': <QuestionAnswerOutlinedIcon fontSize="small" />,
  '4': <GroupsOutlinedIcon fontSize="small" />, '5': <GavelOutlinedIcon fontSize="small" />, '6': <MoveToInboxOutlinedIcon fontSize="small" />,
  '7': <PendingActionsOutlinedIcon fontSize="small" />, '8': <SchoolOutlinedIcon fontSize="small" />, guardados: <BookmarkBorderIcon fontSize="small" />,
}

/** La línea corta de cada predefinido (texto de la interfaz; la descripción completa va en el tooltip). */
export const RESUMEN: Record<string, string> = {
  proyectos_inversion_2027: 'Los CUI propuestos al Presupuesto 2027, por distrito, con monto y situación en el MEF.',
  proyectos_inversion_todos: 'Todas las fichas de inversión con su situación, PIM y devengado del MEF.',
  oficios_enviados: 'Lo firmado y enviado, por entidad y responsable, con o sin respuesta.',
  oficios_por_mes: 'Cuántos documentos salieron cada mes y cuántos tienen respuesta.',
  pedidos_informacion: 'Oficios que esperan respuesta: vencimiento, situación y respuestas llegadas.',
  pedidos_informacion_fichas: 'Qué se pidió a cada entidad, qué respondió y qué queda pendiente.',
  semana_actividades: 'Cada actividad con fecha, lugar, sector, hallazgos y pedidos.',
  semana_pedidos: 'Lo que dejó cada actividad: entidad, estado, prioridad y oficio.',
  proyectos_ley_despacho: 'Las iniciativas de la entidad con su estado, materia y comisión.',
  proyectos_ley_recibidos: 'Los proyectos de ley que llegaron por la Mesa de Partes, con su caso.',
  solicitudes_legislativas: 'Los pedidos de modificar, archivar o continuar una iniciativa.',
  recibidos_por_entidad: 'Quién remite más y qué tipo de documentos envía.',
  recibidos_por_mes: 'Cuántos documentos llegaron cada mes y por qué vía.',
  pendientes_respuesta: 'Lo enviado sin respuesta, por vencer o vencido, por entidad.',
  recibidos_abiertos: 'Lo recibido sin atender, con plazo, responsable y días abierto.',
  tiempo_respuesta_entidad: 'Los días que tomó atender lo que remitió cada entidad.',
  casos_por_estado: 'Las fichas de caso por tipo y estado, con sus pendientes.',
  acciones_pendientes: 'Lo que falta hacer en cada caso, con plazo y responsable.',
  educacion_locales: 'Los locales educativos de cada departamento, año por año, con el total del Perú.',
  educacion_presupuesto: 'PIA, PIM y devengado de la función Educación por año fiscal, y el proyecto 2027.',
  educacion_pbi: 'El gasto en educación como porcentaje del PBI, frente al indicador de la UNESCO.',
  educacion_departamentos: 'El gasto devengado en educación de cada departamento, año por año.',
  educacion_inversion: 'La inversión de la función Educación (activos no financieros) por año.',
  educacion_inversion_departamentos: 'La inversión en educación de cada departamento, año por año.',
  educacion_internet: 'Los locales educativos con internet, por departamento, de 2019 a 2024.',
  educacion_internet_gasto: 'El gasto en el servicio de internet de la función Educación por año.',
}

/** Una frase de 90 caracteres como mucho: la primera oración, cortada en una palabra si hace falta. */
export function breve(texto: string, tope = 90): string {
  const t = (texto ?? '').trim()
  const primera = t.split(/(?<=[.!?])\s/)[0] ?? t
  if (primera.length <= tope) return primera
  const corte = primera.slice(0, tope - 1)
  return `${corte.slice(0, Math.max(corte.lastIndexOf(' '), tope - 20)).replace(/[,;:\s]+$/, '')}…`
}

/** El cuadro neutro del ícono de una ficha o de un grupo (sin color: el ícono dice el tema, no lo decora). Se arma al
 *  pintar: la paleta cambia con la apariencia clara u oscura. */
const cuadroIcono = () => ({ borderRadius: '12px', display: 'grid', placeItems: 'center', flexShrink: 0, bgcolor: PALETA.superficieMedia, color: 'text.primary' }) as const

/** El encabezado de un grupo: el icono en su cuadro neutro, el nombre y la cuenta. Nunca en mayúsculas sostenidas. */
export function EncabezadoGrupo({ icono, titulo, cuenta, accion }: { icono?: ReactNode; titulo: string; cuenta?: number; accion?: ReactNode }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 2, py: 1.5 }}>
      {icono && <Box sx={{ ...cuadroIcono(), width: 32, height: 32, borderRadius: '10px' }}>{icono}</Box>}
      <Typography sx={{ fontWeight: 600, fontSize: 16, flex: 1, minWidth: 0, textTransform: 'none', letterSpacing: '-0.01em' }}>{titulo}</Typography>
      {cuenta !== undefined && <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>{cuenta}</Typography>}
      {accion}
    </Box>
  )
}

/** Una tarjeta de grupo: la ficha del mosaico, con sus filas separadas por una línea. */
export function TarjetaGrupo({ children }: { children: ReactNode }) {
  return (
    <Box sx={{ ...FICHA, overflow: 'hidden', breakInside: 'avoid', mb: 2 }}>
      {children}
    </Box>
  )
}

/** El título de una sección del índice: el nombre del tema y cuántos tiene, sobre el fondo de la página. */
export function TituloSeccion({ titulo, cuenta }: { titulo: string; cuenta?: number }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, px: 0.5 }}>
      <Typography component="h3" sx={{ m: 0, fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em' }}>{titulo}</Typography>
      {cuenta !== undefined && <Typography component="span" sx={{ fontSize: 13, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{cuenta}</Typography>}
    </Box>
  )
}

/** La rejilla de fichas de una sección del índice: de dos en dos en el celular, las que quepan en lo ancho. */
export function RejillaFichas({ children }: { children: ReactNode }) {
  return <Box sx={{ display: 'grid', gap: { xs: 1.25, sm: 1.5 }, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(auto-fill, minmax(232px, 1fr))' } }}>{children}</Box>
}

/**
 * LA FICHA DE UN CONSOLIDADO en el índice (2026-12-13): el ícono de su tema en un cuadro neutro, su nombre, una línea de
 * qué cuenta y, si la tiene, su cifra. La ficha entera lo abre y pasa a tinta al acercar el cursor; lo que no lo abre
 * (`extra`: quitar un guardado) asoma arriba a la derecha.
 */
export function FichaConsolidado({ icono, rotulo, titulo, linea, detalle, meta, cifra, alAbrir, deshabilitado, extra, orden = 0 }: {
  icono?: ReactNode
  /** El tema al que pertenece, en una línea tenue sobre el nombre. */
  rotulo?: string
  titulo: string
  linea?: string
  detalle?: string
  meta?: string
  cifra?: number
  alAbrir: () => void
  deshabilitado?: boolean
  extra?: ReactNode
  orden?: number
}) {
  return (
    // La entrada va en la caja de fuera y el paso a tinta en la de dentro: una animación acabada deja fijo su `transform`.
    <Box sx={{ minWidth: 0, display: 'flex', ...entrada(orden) }}>
      <Box sx={{ ...FICHA, position: 'relative', flex: 1, display: 'flex', opacity: deshabilitado ? 0.5 : 1, ...(deshabilitado ? {} : aTinta) }}>
        <Tooltip title={detalle && detalle !== linea ? detalle : ''} placement="top-start" enterDelay={600} disableInteractive>
          <ButtonBase onClick={alAbrir} disabled={deshabilitado} focusRipple aria-label={`Abrir ${titulo}`}
            sx={{ flex: 1, minWidth: 0, borderRadius: 'inherit', display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start', textAlign: 'left', gap: 1.5, p: { xs: 1.5, sm: 2 }, color: 'inherit', minHeight: { xs: 132, sm: 148 } }}>
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
              <Box className="ficha-icono" sx={{ ...cuadroIcono(), width: 40, height: 40, '& svg': { fontSize: 22 } }}>{icono}</Box>
              {cifra !== undefined && (
                <Box component="span" sx={{ ml: 'auto', mr: extra ? 4.5 : 0, fontSize: 26, fontWeight: 600, lineHeight: '40px', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>{cifra.toLocaleString('es-PE')}</Box>
              )}
            </Box>
            <Box sx={{ minWidth: 0, mt: 'auto' }}>
              {rotulo && <Typography className="ficha-nota" sx={{ mb: 0.25, fontSize: 12, lineHeight: 1.35, color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rotulo}</Typography>}
              <Typography sx={{ fontWeight: 600, fontSize: 15, lineHeight: 1.3, letterSpacing: '-0.01em', overflowWrap: 'anywhere' }}>{titulo}</Typography>
              {linea && (
                <Typography className="ficha-nota" sx={{ mt: 0.25, fontSize: 12.5, lineHeight: 1.4, color: 'text.secondary', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{linea}</Typography>
              )}
              {meta && <Typography className="ficha-nota" sx={{ mt: 0.5, fontSize: 12, lineHeight: 1.35, color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta}</Typography>}
            </Box>
          </ButtonBase>
        </Tooltip>
        {extra && <Box className="ficha-accesos" sx={{ position: 'absolute', top: 12, right: 12, display: 'flex', '& .MuiIconButton-root': { color: 'inherit' } }}>{extra}</Box>}
      </Box>
    </Box>
  )
}

/** La fila de un consolidado: toda la fila abre; a la derecha, «Abrir» (en el celular, solo la flecha). */
export function FilaConsolidado({ titulo, linea, detalle, meta, alAbrir, deshabilitado, extra }: {
  titulo: string
  linea?: string
  detalle?: string
  meta?: string
  alAbrir: () => void
  deshabilitado?: boolean
  extra?: ReactNode
}) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', borderTop: '1px solid', borderColor: 'divider', ...(deshabilitado ? {} : filaVelo) }}>
      <Tooltip title={detalle && detalle !== linea ? detalle : ''} placement="top-start" enterDelay={500}>
        <ButtonBase onClick={alAbrir} disabled={deshabilitado} focusRipple
          sx={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', textAlign: 'left', px: 2, py: 1.25, gap: 1.5, opacity: deshabilitado ? 0.5 : 1 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 600, fontSize: 14, lineHeight: 1.35 }}>{titulo}</Typography>
            {linea && <Typography variant="body2" color="text.secondary" sx={{ fontSize: 13, lineHeight: 1.4, mt: 0.25 }}>{linea}</Typography>}
            {meta && <Typography variant="caption" sx={{ color: 'text.disabled', display: { xs: 'block', sm: 'none' }, mt: 0.25 }}>{meta}</Typography>}
          </Box>
          {meta && <Typography variant="caption" color="text.secondary" noWrap sx={{ display: { xs: 'none', sm: 'block' }, maxWidth: 180 }}>{meta}</Typography>}
          <Button component="span" size="small" endIcon={<ArrowForwardIcon sx={{ fontSize: '16px !important' }} />} disabled={deshabilitado}
            sx={{ flexShrink: 0, minWidth: 0, px: { xs: 0.5, sm: 1 }, '& .MuiButton-endIcon': { ml: { xs: 0, sm: 0.5 } } }}>
            <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>Abrir</Box>
          </Button>
        </ButtonBase>
      </Tooltip>
      {extra && <Box sx={{ pr: 1, flexShrink: 0 }}>{extra}</Box>}
    </Box>
  )
}

/** La franja de cifras, en teselas (2026-12-13): la primera, la que manda, en tinta; las demás, en su ficha pequeña. Un
 *  número llega contando hasta su valor; con `formato`, la cuenta va en enteros (céntimos, si es dinero) y `formato` los
 *  escribe. Cada tesela es tan ancha como su cifra pida (una suma en soles no se corta) sin pasar de un tercio del ancho
 *  (una sola cifra no hace una banda de tinta); en el celular se deslizan. */
export function FranjaCifras({ cifras, nota }: { cifras: { etiqueta: string; valor: string | number; detalle?: string; formato?: (v: number) => string }[]; nota?: ReactNode }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <FilaTeselas etiqueta="Cifras del consolidado"
        sx={{ display: { xs: 'grid', md: 'flex' }, flexWrap: { md: 'wrap' }, gridAutoColumns: { xs: 'minmax(max-content, 1fr)' }, '&& > *': { flex: { md: '1 1 auto' }, minWidth: { xs: 148, md: 168 }, maxWidth: { xs: 'none', md: 'max(320px, 34%)' }, overflow: 'visible' } }}>
        {cifras.map((c, i) => (
          <Tesela key={i} etiqueta={c.etiqueta} titulo={c.detalle ?? c.etiqueta} tinta={i === 0} orden={i}
            n={typeof c.valor === 'number' ? c.valor : undefined} valor={typeof c.valor === 'number' ? undefined : c.valor} formato={c.formato} />
        ))}
      </FilaTeselas>
      {nota && <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1, px: 0.5 }}>{nota}</Typography>}
    </Box>
  )
}
