/**
 * La ventana «Acerca de Qillqa» (2026-10-19), como la de cualquier programa: el ícono, el nombre, la versión, los
 * enlaces al código y al sitio de la demo, el autor y la licencia, y las versiones de lo que sostiene a la web y al
 * servidor. «Copiar información» deja todo en texto para un reporte.
 *
 * Rediseñada el 2026-12-14 (Edison: «mejor visualmente nuestro Acerca de»): la identidad arriba, tres cifras que se
 * leen de un vistazo (versión, días en funcionamiento, desde cuándo), el estado de la web y el servidor en una línea
 * con su punto, los enlaces como filas y las bibliotecas en dos tablas parejas.
 * Otra vez el 2026-12-24 (Edison, con las inspiraciones): la identidad en una ficha de tinta con las cifras y el estado,
 * los enlaces como dos fichas y las bibliotecas plegadas bajo «Detalles técnicos».
 * Datos y textos: src/acercaDe.ts. La monta una vez el Marco; la abren los menús con abrirAcercaDe().
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Collapse from '@mui/material/Collapse'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { TINTA } from '@qillqa/tiqsi'
import ButtonBase from '@mui/material/ButtonBase'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import Typography from '@mui/material/Typography'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import GitHubIcon from '@mui/icons-material/GitHub'
import LanguageIcon from '@mui/icons-material/Language'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { api } from '../api'
import { copiarTexto } from '../copiar'
import { avisoBreve } from '../avisoBreve'
import { ESCALA, PESO, RADIO } from '../diseno'
import { PALETA } from '../paleta'
import { QILLQA, alAbrirAcercaDe, alDia, cifras, fechaHora, textoParaCopiar, versionConCommit, type FichaServidor } from '../acercaDe'

const CAJA = { border: '1px solid', borderColor: 'divider', borderRadius: `${RADIO.tarjeta}px`, bgcolor: 'background.paper', overflow: 'hidden' } as const
const ROTULO = { fontSize: ESCALA.pequeno, fontWeight: PESO.destacado, color: 'text.secondary' } as const

/** Una tabla de componentes: el título y las filas nombre · versión. */
function Componentes({ titulo, filas }: { titulo: string; filas: [string, string | null][] }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ ...ROTULO, mb: 0.5 }}>{titulo}</Typography>
      {filas.map(([nombre, version]) => (
        <Box key={nombre} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1.5, py: 0.5, fontSize: ESCALA.nota, '& + &': { borderTop: '1px solid', borderColor: 'divider' } }}>
          <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nombre}</Box>
          <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums', color: version ? 'text.secondary' : 'text.disabled', flexShrink: 0 }}>
            {version ?? 'no instalado'}
          </Box>
        </Box>
      ))}
    </Box>
  )
}

/** Un enlace como ficha: el icono, a dónde lleva y su dirección en tenue; la flecha dice que abre otra pestaña. */
function Enlace({ icono, titulo, url }: { icono: React.ReactNode; titulo: string; url: string }) {
  return (
    <ButtonBase component="a" href={url} target="_blank" rel="noopener noreferrer"
      sx={{ ...CAJA, display: 'flex', alignItems: 'center', gap: 1.25, px: 1.5, py: 1.25, minHeight: 56, minWidth: 0, textAlign: 'left', color: 'text.primary',
        transition: 'border-color .15s, background-color .15s', '&:hover, &:focus-visible': { bgcolor: 'action.hover', borderColor: PALETA.bordeFuerte } }}>
      <Box sx={{ width: 36, height: 36, borderRadius: '12px', bgcolor: 'action.hover', display: 'grid', placeItems: 'center', flexShrink: 0, '& svg': { fontSize: 20 } }}>{icono}</Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: ESCALA.base, fontWeight: PESO.destacado, lineHeight: 1.3 }}>{titulo}</Typography>
        <Typography sx={{ fontSize: ESCALA.pequeno, color: 'text.secondary' }} noWrap>{url.replace(/^https?:\/\//, '').replace(/\/$/, '')}</Typography>
      </Box>
      <OpenInNewIcon sx={{ fontSize: 16, color: 'text.disabled' }} />
    </ButtonBase>
  )
}

export default function AcercaDe() {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [abierta, setAbierta] = useState(false)
  const [servidor, setServidor] = useState<FichaServidor | null>(null)
  const [sinServidor, setSinServidor] = useState(false)
  const [detalles, setDetalles] = useState(false)
  useEffect(() => alAbrirAcercaDe(() => setAbierta(true)), [])
  useEffect(() => {
    if (!abierta) return
    setSinServidor(false)
    api<FichaServidor>('/api/sistema/acerca').then(setServidor).catch(() => setSinServidor(true))
  }, [abierta])

  const c = QILLQA.construccion
  const copiar = async () => {
    try {
      await copiarTexto(textoParaCopiar(servidor))
      avisoBreve('Información copiada.')
    } catch {
      avisoBreve('No se pudo copiar.')
    }
  }
  // Web y servidor de commits distintos: la API sigue con el código de antes hasta reiniciarla.
  const mismo = alDia(servidor)
  const estado = sinServidor
    ? { color: PALETA.apagado, texto: 'Sin respuesta del servidor' }
    : !servidor
      ? { color: PALETA.apagado, texto: 'Consultando al servidor…' }
      : mismo === false
        ? { color: PALETA.dorado, texto: 'El servidor va una versión atrás: se pone al día al reiniciarlo' }
        : { color: PALETA.exito, texto: 'Web y servidor al día' }

  return (
    <Dialog open={abierta} onClose={() => setAbierta(false)} maxWidth="sm" fullWidth fullScreen={celular} aria-labelledby="acerca-titulo">
      {/* Columna con desplazamiento: nada se encoge (una caja con `overflow: hidden` se aplastaba hasta desaparecer). */}
      <DialogContent sx={{ p: { xs: 1.5, sm: 2 }, display: 'flex', flexDirection: 'column', gap: 2, '& > *': { flexShrink: 0 } }}>
        {/* La identidad, en tinta: el nombre, las tres cifras y cómo está el servidor, en un solo bloque. */}
        <Box sx={{ ...TINTA, borderRadius: '24px', p: { xs: 2.5, sm: 3 }, position: 'relative' }}>
          <IconButton aria-label="Cerrar" onClick={() => setAbierta(false)} sx={{ position: 'absolute', top: 12, right: 12, color: 'inherit', opacity: 0.72, '&:hover': { opacity: 1 } }}><CloseIcon fontSize="small" /></IconButton>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, pr: 4 }}>
            <Box component="img" src="/iconos/icono.svg" alt="" sx={{ width: 56, height: 56, borderRadius: '16px', flexShrink: 0, boxShadow: '0 0 0 1px rgba(255, 255, 255, .16)' }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography id="acerca-titulo" component="h2" sx={{ fontSize: 28, fontWeight: PESO.titulo, letterSpacing: '-0.03em', lineHeight: 1.1 }}>{QILLQA.nombre}</Typography>
              <Typography sx={{ fontSize: ESCALA.nota, opacity: 0.72, mt: 0.5 }}>{QILLQA.lema} · {QILLQA.significado}</Typography>
            </Box>
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1, mt: 3 }}>
            {cifras().map((x) => (
              <Box key={x.rotulo} sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: { xs: ESCALA.destacado, sm: ESCALA.titulo }, fontWeight: PESO.titulo, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em', lineHeight: 1.15 }}>{x.valor}</Typography>
                <Typography sx={{ fontSize: ESCALA.pequeno, opacity: 0.72, mt: 0.25 }}>{x.rotulo}</Typography>
              </Box>
            ))}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 2.5, pt: 1.5, borderTop: '1px solid rgba(255, 255, 255, .14)' }}>
            <Box aria-hidden sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: estado.color, flexShrink: 0, boxShadow: '0 0 0 3px rgba(255, 255, 255, .12)' }} />
            <Typography sx={{ fontSize: ESCALA.nota, opacity: 0.86 }}>{estado.texto}</Typography>
          </Box>
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
          <Enlace icono={<GitHubIcon />} titulo="Código en GitHub" url={QILLQA.repositorio} />
          <Enlace icono={<LanguageIcon />} titulo="Sitio de la demo" url={QILLQA.sitio} />
        </Box>

        {/* Web y servidor en una línea cada uno; las bibliotecas, a pedido (casi nadie las lee y «Copiar información» se las lleva). */}
        <Box sx={CAJA}>
          {[
            ['Web', `${versionConCommit(c.version, c.commit)} · ${fechaHora(c.construida) || 'sin fecha'}`],
            ['Servidor', servidor ? `${versionConCommit(servidor.version, servidor.commit)} · en marcha desde ${fechaHora(servidor.arranque)}` : sinServidor ? 'Sin respuesta' : 'Consultando…'],
          ].map(([k, v]) => (
            <Box key={k} sx={{ display: 'grid', gridTemplateColumns: '84px minmax(0, 1fr)', gap: 1.5, px: 1.5, py: 1, fontSize: ESCALA.nota, '& + &': { borderTop: '1px solid', borderColor: 'divider' } }}>
              <Box component="span" sx={{ fontWeight: PESO.destacado }}>{k}</Box>
              <Box component="span" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{v}</Box>
            </Box>
          ))}
          <ButtonBase onClick={() => setDetalles((x) => !x)} aria-expanded={detalles}
            sx={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', px: 1.5, minHeight: 44, borderTop: '1px solid', borderColor: 'divider', fontSize: ESCALA.nota, fontWeight: PESO.destacado, '&:hover': { bgcolor: 'action.hover' } }}>
            Detalles técnicos
            <ExpandMoreIcon sx={{ fontSize: 20, color: 'text.secondary', transition: 'transform .2s', transform: detalles ? 'rotate(180deg)' : 'none' }} />
          </ButtonBase>
          <Collapse in={detalles} unmountOnExit>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2, p: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
              <Componentes titulo="Web" filas={c.bibliotecas} />
              {servidor && <Componentes titulo="Servidor" filas={servidor.componentes.map((x) => [x.nombre, x.version])} />}
            </Box>
          </Collapse>
        </Box>

        <Typography sx={{ fontSize: ESCALA.pequeno, color: 'text.secondary', textAlign: 'center' }}>
          © {new Date(c.construida || Date.now()).getFullYear()} {QILLQA.autor} · Licencia {QILLQA.licencia}
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button startIcon={<ContentCopyIcon />} onClick={() => void copiar()}>Copiar información</Button>
        <Box sx={{ flex: 1 }} />
        <Button variant="contained" disableElevation onClick={() => setAbierta(false)}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  )
}
