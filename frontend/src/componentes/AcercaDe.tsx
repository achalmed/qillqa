/**
 * La ventana «Acerca de Qillqa» (2026-10-19), como la de cualquier programa: el ícono, el nombre, la versión, los
 * enlaces al código y al sitio de la demo, el autor y la licencia, y las versiones de lo que sostiene a la web y al
 * servidor. «Copiar información» deja todo en texto para un reporte.
 *
 * Rediseñada el 2026-12-14 (Edison: «mejor visualmente nuestro Acerca de»): la identidad arriba, tres cifras que se
 * leen de un vistazo (versión, días en funcionamiento, desde cuándo), el estado de la web y el servidor en una línea
 * con su punto, los enlaces como filas y las bibliotecas en dos tablas parejas.
 * Datos y textos: src/acercaDe.ts. La monta una vez el Marco; la abren los menús con abrirAcercaDe().
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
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

/** Una tabla de componentes: el título, una línea de contexto y las filas nombre · versión. */
function Componentes({ titulo, detalle, filas }: { titulo: string; detalle: string; filas: [string, string | null][] }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={ROTULO}>{titulo}</Typography>
      {/* Dos renglones siempre: las dos tablas empiezan a la misma altura. */}
      <Typography sx={{ fontSize: ESCALA.pequeno, color: 'text.secondary', mb: 0.75, minHeight: { sm: '3em' } }}>{detalle}</Typography>
      <Box sx={CAJA}>
        {filas.map(([nombre, version]) => (
          <Box key={nombre} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1.5, px: 1.5, py: 0.75, fontSize: ESCALA.nota, '& + &': { borderTop: '1px solid', borderColor: 'divider' } }}>
            <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nombre}</Box>
            <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums', color: version ? 'text.secondary' : 'text.disabled', flexShrink: 0 }}>
              {version ?? 'no instalado'}
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

/** Un enlace como fila: el icono, a dónde lleva, su dirección en tenue y la seña de que abre otra pestaña. */
function Enlace({ icono, titulo, url }: { icono: React.ReactNode; titulo: string; url: string }) {
  return (
    <ButtonBase component="a" href={url} target="_blank" rel="noopener"
      sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1.5, px: 1.5, py: 1, minHeight: 48, textAlign: 'left', color: 'text.primary',
        '& + &': { borderTop: '1px solid', borderColor: 'divider' }, '&:hover, &:focus-visible': { bgcolor: 'action.hover' } }}>
      <Box sx={{ display: 'flex', color: 'text.secondary' }}>{icono}</Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: ESCALA.base }}>{titulo}</Typography>
        <Typography sx={{ fontSize: ESCALA.pequeno, color: 'text.secondary' }} noWrap>{url.replace(/^https?:\/\//, '').replace(/\/$/, '')}</Typography>
      </Box>
      <OpenInNewIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
    </ButtonBase>
  )
}

export default function AcercaDe() {
  const celular = useMediaQuery(useTheme().breakpoints.down('sm'))
  const [abierta, setAbierta] = useState(false)
  const [servidor, setServidor] = useState<FichaServidor | null>(null)
  const [sinServidor, setSinServidor] = useState(false)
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
      <DialogContent sx={{ pt: { xs: 3, sm: 4 }, display: 'flex', flexDirection: 'column', gap: 3, '& > *': { flexShrink: 0 } }}>
        <Box sx={{ textAlign: 'center' }}>
          <Box component="img" src="/iconos/icono.svg" alt="" sx={{ width: 80, height: 80, display: 'block', mx: 'auto', mb: 1.5 }} />
          <Typography id="acerca-titulo" component="h2" sx={{ fontSize: ESCALA.grande, fontWeight: PESO.titulo, letterSpacing: -0.4, lineHeight: 1.2 }}>{QILLQA.nombre}</Typography>
          <Typography sx={{ fontSize: ESCALA.base, color: 'text.secondary', mt: 0.25 }}>{QILLQA.lema} · {QILLQA.significado}</Typography>
        </Box>

        <Box>
          <Box sx={{ ...CAJA, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
            {cifras().map((x) => (
              <Box key={x.rotulo} sx={{ px: 1, py: 1.5, textAlign: 'center', minWidth: 0, '& + &': { borderLeft: '1px solid', borderColor: 'divider' } }}>
                <Typography sx={{ fontSize: { xs: ESCALA.destacado, sm: ESCALA.titulo }, fontWeight: PESO.titulo, fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}>{x.valor}</Typography>
                <Typography sx={{ fontSize: ESCALA.pequeno, color: 'text.secondary', mt: 0.25 }}>{x.rotulo}</Typography>
              </Box>
            ))}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, mt: 1.25 }}>
            <Box aria-hidden sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: estado.color, flexShrink: 0 }} />
            <Typography sx={{ fontSize: ESCALA.nota, color: 'text.secondary' }}>{estado.texto}</Typography>
          </Box>
        </Box>

        <Box sx={CAJA}>
          <Enlace icono={<GitHubIcon />} titulo="Código en GitHub" url={QILLQA.repositorio} />
          <Enlace icono={<LanguageIcon />} titulo="Sitio de la demo" url={QILLQA.sitio} />
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
          <Componentes titulo="Web" detalle={`${versionConCommit(c.version, c.commit)} · ${fechaHora(c.construida) || 'sin fecha'}`} filas={c.bibliotecas} />
          {servidor ? (
            <Componentes
              titulo="Servidor"
              detalle={`${versionConCommit(servidor.version, servidor.commit)} · en marcha desde ${fechaHora(servidor.arranque)}`}
              filas={servidor.componentes.map((x) => [x.nombre, x.version])}
            />
          ) : (
            <Box>
              <Typography sx={ROTULO}>Servidor</Typography>
              <Typography sx={{ fontSize: ESCALA.pequeno, color: 'text.secondary' }}>{sinServidor ? 'Sin respuesta.' : 'Consultando…'}</Typography>
            </Box>
          )}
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
