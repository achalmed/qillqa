/**
 * LO QUE OFRECE QINTI AL TOCARLA (2026-11-24): no una conversación, sino la herramienta. Lo que hay ahora (y se puede apartar por
 * hoy), lo que se puede hacer en este módulo y, en «Mi Qinti», cómo es y cuánto se deja ver. Todo sale de navegacion.ts y de lo
 * que el sistema ya sabe.
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import AssignmentTurnedInOutlinedIcon from '@mui/icons-material/AssignmentTurnedInOutlined'
import CelebrationOutlinedIcon from '@mui/icons-material/CelebrationOutlined'
import CloseIcon from '@mui/icons-material/Close'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import EventAvailableOutlinedIcon from '@mui/icons-material/EventAvailableOutlined'
import EventBusyOutlinedIcon from '@mui/icons-material/EventBusyOutlined'
import EventOutlinedIcon from '@mui/icons-material/EventOutlined'
import MoveToInboxOutlinedIcon from '@mui/icons-material/MoveToInboxOutlined'
import NightsStayOutlinedIcon from '@mui/icons-material/NightsStayOutlined'
import SportsEsportsOutlinedIcon from '@mui/icons-material/SportsEsportsOutlined'
import TuneIcon from '@mui/icons-material/Tune'
import ExploreOutlinedIcon from '@mui/icons-material/ExploreOutlined'
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined'
import { Segmentado } from '@qillqa/tiqsi/estilo'
import { DESDE_MENU, type Modulo } from '../../navegacion'
import { PALETA } from '../../paleta'
import { miPanel } from '../../entrePaneles'
import { ACCESORIOS, diaDe, enConcentracion, guardar, ponerCasa, LUGARES, NIVELES, partes, PLUMAJES, TAMANOS, TEXTOS, type Ayuda, type Contexto, type Preferencias } from '../../qinti'
import { ORDEN, PERSONALIDADES, type Personalidad } from '../../qintiPersonalidad'
import { useGestoOcultar } from '../useGestoOcultar'
import Dibujo, { tonosDe } from './Dibujo'

const FILA = { display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'flex-start', gap: 1, textAlign: 'left', px: 2, py: 0.5, minHeight: 36, '@media (pointer: coarse)': { minHeight: 44 }, '&:hover': { bgcolor: 'action.hover' } } as const
const Rotulo = ({ children }: { children: React.ReactNode }) => <Typography sx={{ px: 2, pt: 1, pb: 0.25, fontSize: 12, fontWeight: 600, color: 'text.secondary' }}>{children}</Typography>

/** El icono y el tono de una ayuda, por lo que es. */
function deQue(a: Ayuda): { Icono: typeof EventOutlinedIcon; tono: string } {
  const Icono = a.id === 'agenda:choques' ? EventBusyOutlinedIcon : a.id === 'agenda:por-confirmar' ? EventAvailableOutlinedIcon : a.id.startsWith('agenda:') ? EventOutlinedIcon
    : a.id.startsWith('tareas:') ? AssignmentTurnedInOutlinedIcon : a.id.startsWith('recibidos:') ? MoveToInboxOutlinedIcon : DescriptionOutlinedIcon
  const tono = a.id === 'recibidos:vencidas' || /vencidas?\b/.test(a.texto) ? PALETA.error : /^(agenda:choques|recibidos:por-vencer)$/.test(a.id) ? PALETA.dorado : PALETA.textoSecundario
  return { Icono, tono }
}

/** Una ayuda: qué es, de un vistazo. La X (o deslizarla) la calla por hoy. */
function FilaAyuda({ a, alAbrir, alDescartar }: { a: Ayuda; alAbrir: () => void; alDescartar: () => void }) {
  const gesto = useGestoOcultar(alDescartar, { ejes: 'x' })
  const { Icono, tono } = deQue(a)
  const t = partes(a.texto)
  return (
    <Box {...gesto} sx={{ display: 'flex', alignItems: 'center', mx: 1, borderRadius: 2, touchAction: 'pan-y', '&:hover': { bgcolor: 'action.hover' } }}>
      <ButtonBase onClick={alAbrir} sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: 1.25, textAlign: 'left', borderRadius: 2, px: 1, py: 0.5, minHeight: 44, '@media (pointer: coarse)': { minHeight: 52 } }}>
        <Icono sx={{ fontSize: 21, color: tono, flexShrink: 0 }} />
        <Box component="span" sx={{ flex: 1, minWidth: 0, fontSize: { xs: 15, md: 14 }, lineHeight: 1.35 }}>
          {t.arriba && <Box component="span" sx={{ display: 'block', fontSize: 12, color: 'text.secondary' }}>{t.arriba}</Box>}
          <Box component="span" sx={{ overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
            {t.cifra && <Box component="span" sx={{ fontWeight: 700, color: tono === PALETA.textoSecundario ? 'text.primary' : tono, mr: 0.5, fontVariantNumeric: 'tabular-nums' }}>{t.cifra}</Box>}
            {t.texto}
          </Box>
        </Box>
      </ButtonBase>
      <Tooltip title="No decírmelo más hoy"><IconButton size="small" aria-label={`No decirme más hoy: ${a.texto}`} onClick={alDescartar} sx={{ color: 'text.disabled', mr: 0.25 }}><CloseIcon sx={{ fontSize: 17 }} /></IconButton></Tooltip>
    </Box>
  )
}

function Pie({ icono, texto, titulo, puesto, alTocar }: { icono: React.ReactNode; texto: string; titulo?: string; puesto?: boolean; alTocar: () => void }) {
  return (
    <ButtonBase onClick={alTocar} title={titulo} aria-pressed={puesto} sx={{ flex: 1, minWidth: 0, flexDirection: 'column', gap: 0.25, py: 0.75, minHeight: 48, borderRadius: 2, fontSize: 11.5, color: puesto ? 'text.primary' : 'text.secondary', bgcolor: puesto ? 'action.selected' : 'transparent', '&:hover': { bgcolor: 'action.hover' }, '& svg': { fontSize: 20 } }}>
      {icono}
      {texto}
    </ButtonBase>
  )
}

export default function PanelQinti({ preferencias: p, personalidad, nada, ayudas, contexto, modulo, celular, cargando, alCerrar, alDescartar, alMedir, alTravesura, alJugar, alRecorrer }: {
  preferencias: Preferencias
  /** Quién es ahora y lo que dice si no hay nada. */
  personalidad: Personalidad
  nada: string
  ayudas: Ayuda[]
  contexto: Contexto | null
  modulo: Modulo | null
  celular: boolean
  cargando: boolean
  alCerrar: () => void
  alDescartar: (id: string) => void
  /** Hace una travesura ahora (donde puede). */
  alTravesura?: () => void
  /** Se esconde tras el borde y se asoma. */
  alJugar: () => void
  /** Empieza el recorrido de todo Qillqa o el de este módulo (src/recorrido.ts). */
  alRecorrer?: (cual: 'general' | 'modulo') => void
  /** Su alto pudo cambiar. */
  alMedir: () => void
}) {
  const navegar = useNavigate()
  const [ajustes, setAjustes] = useState(false)
  useEffect(alMedir)
  const quieta = enConcentracion(p, new Date())
  const abrir = (a: Ayuda) => {
    alCerrar()
    if (a.alAbrir) a.alAbrir()
    else if (a.ruta) navegar(a.ruta)
  }
  if (ajustes) return <Ajustes p={p} personalidad={personalidad} alVolver={() => setAjustes(false)} />
  const herramientas: (Ayuda & { icono?: React.ReactNode; ayuda?: string })[] = [
    ...(contexto?.herramientas ?? []),
    ...(modulo?.opciones ?? []).filter((o) => o.accion && !o.soloAdmin && !o.soloDuenoPrompts && !o.soloDuenoPersonal).map((o) => ({ id: o.ruta, texto: o.etiqueta, ayuda: o.ayuda, icono: <o.icono fontSize="small" />, alAbrir: () => navegar(o.ruta, DESDE_MENU) })),
  ].slice(0, 5)
  const prenda = p.accesorio === 'segun' ? PERSONALIDADES[personalidad].prenda : p.accesorio
  return (
    <Box sx={{ pb: 0.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 2, pt: celular ? 0.5 : 1.5, pb: 1 }}>
        <Box aria-hidden sx={{ width: 48, height: 48, flexShrink: 0, borderRadius: '50%', bgcolor: PALETA.superficieMedia, display: 'grid', placeItems: 'center' }}>
          <Dibujo tamano={30} gesto="quieta" ojo={{ x: 0, y: 0 }} plumaje={p.plumaje} prenda={prenda} parpado={PERSONALIDADES[personalidad].parpado} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography component="h2" sx={{ fontSize: 16, fontWeight: 700, lineHeight: 1.3 }}>{cargando ? 'Mirando…' : ayudas.length === 0 ? 'Todo al día' : ayudas.length === 1 ? 'Una cosa por mirar' : `${ayudas.length} cosas por mirar`}</Typography>
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary', lineHeight: 1.35 }}>{!cargando && ayudas.length === 0 ? nada : `Qinti, ${PERSONALIDADES[personalidad].nombre.toLowerCase()}`}</Typography>
        </Box>
      </Box>
      {!cargando && ayudas.map((a) => <FilaAyuda key={a.id} a={a} alAbrir={() => abrir(a)} alDescartar={() => alDescartar(a.id)} />)}
      {herramientas.length > 0 && (
        <>
          <Divider sx={{ my: 0.75 }} />
          <Rotulo>{contexto?.titulo ?? (modulo ? `En ${modulo.nombre}` : 'Herramientas')}</Rotulo>
          {herramientas.map((h) => (
            <ButtonBase key={h.id} onClick={() => abrir(h)} sx={FILA}>
              {h.icono && <Box component="span" sx={{ display: 'flex', color: 'text.secondary' }}>{h.icono}</Box>}
              <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
                <Box component="span" sx={{ display: 'block', fontSize: 13, fontWeight: 600, lineHeight: 1.35 }}>{h.texto}</Box>
                {h.ayuda && <Box component="span" sx={{ display: 'block', fontSize: 12, lineHeight: 1.35, color: 'text.secondary' }}>{h.ayuda}</Box>}
              </Box>
            </ButtonBase>
          ))}
        </>
      )}
      {alRecorrer && (
        <>
          <Divider sx={{ my: 0.75 }} />
          <Rotulo>Le enseño</Rotulo>
          {modulo && modulo.id !== 'inicio' && (
            <ButtonBase onClick={() => { alCerrar(); alRecorrer('modulo') }} sx={FILA}>
              <Box component="span" sx={{ display: 'flex', color: 'text.secondary' }}><SchoolOutlinedIcon fontSize="small" /></Box>
              <Box component="span" sx={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600 }}>Cómo se usa {modulo.nombre}</Box>
            </ButtonBase>
          )}
          <ButtonBase onClick={() => { alCerrar(); alRecorrer('general') }} sx={FILA}>
            <Box component="span" sx={{ display: 'flex', color: 'text.secondary' }}><ExploreOutlinedIcon fontSize="small" /></Box>
            <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
              <Box component="span" sx={{ display: 'block', fontSize: 13, fontWeight: 600, lineHeight: 1.35 }}>Recorrido por Qillqa</Box>
              <Box component="span" sx={{ display: 'block', fontSize: 12, lineHeight: 1.35, color: 'text.secondary' }}>Lo principal, en dos minutos</Box>
            </Box>
          </ButtonBase>
        </>
      )}
      <Box sx={{ display: 'flex', gap: 0.5, mt: 1, px: 1, pt: 0.75, borderTop: 1, borderColor: 'divider' }}>
        {alTravesura && !quieta && <Pie icono={<CelebrationOutlinedIcon />} texto="Travesura" alTocar={() => { alCerrar(); alTravesura() }} />}
        {!quieta && <Pie icono={<SportsEsportsOutlinedIcon />} texto="Jugar" alTocar={() => { alCerrar(); alJugar() }} />}
        <Pie icono={<NightsStayOutlinedIcon />} texto={quieta ? 'Quieta hoy' : 'Quieta'} titulo={quieta ? 'Se queda quieta y callada hoy. Quitarlo' : 'Que se quede quieta y callada por hoy'} puesto={quieta} alTocar={() => guardar({ concentracion: quieta ? '' : diaDe(new Date()) })} />
        <Pie icono={<TuneIcon />} texto="Mi Qinti" titulo="Cómo es y cuánto se deja ver" alTocar={() => setAjustes(true)} />
      </Box>
    </Box>
  )
}

function Ajustes({ p, personalidad, alVolver }: { p: Preferencias; personalidad: Personalidad; alVolver: () => void }) {
  const nivel = NIVELES.find(([k]) => k === p.nivel)!
  const campo = { px: 2, py: 0.75 } as const
  const rotulo = { fontSize: 12, fontWeight: 600, color: 'text.secondary', mb: 0.5 } as const
  return (
    <Box sx={{ pb: 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', px: 1, pt: 1 }}>
        <IconButton size="small" aria-label="Volver" onClick={alVolver}><ArrowBackIcon fontSize="small" /></IconButton>
        <Typography sx={{ flex: 1, ml: 0.5, fontSize: 14, fontWeight: 600 }}>Mi Qinti</Typography>
        <Box sx={{ mr: 1 }}><Dibujo tamano={44} gesto="quieta" ojo={{ x: 0, y: 0 }} plumaje={p.plumaje} prenda={p.accesorio === 'segun' ? PERSONALIDADES[personalidad].prenda : p.accesorio} parpado={PERSONALIDADES[personalidad].parpado} /></Box>
      </Box>
      <Box sx={campo}>
        <Typography sx={rotulo}>Cuánto participa</Typography>
        <Segmentado etiqueta="Cuánto participa" valor={p.nivel} alElegir={(v) => guardar({ nivel: v })} opciones={NIVELES.map(([v, t]) => ({ v, t }))} />
        <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.5 }}>{nivel[2]}</Typography>
      </Box>
      <Box sx={campo}>
        <Typography sx={rotulo}>Textos completos al pasar el cursor</Typography>
        <Segmentado etiqueta="Textos completos al pasar el cursor" valor={p.textos} alElegir={(v) => guardar({ textos: v })} opciones={TEXTOS.map(([v, t]) => ({ v, t }))} />
      </Box>
      <Box sx={campo}>
        <Typography sx={rotulo}>Su manera de ser</Typography>
        <TextField select size="small" fullWidth value={p.personalidad} onChange={(e) => guardar({ personalidad: e.target.value as Preferencias['personalidad'] })} inputProps={{ 'aria-label': 'Su manera de ser' }} sx={{ '& .MuiInputBase-root': { fontSize: 14 } }}>
          <MenuItem value="segun">Según lo que hago</MenuItem>
          {ORDEN.map((k) => <MenuItem key={k} value={k}>{PERSONALIDADES[k].nombre}</MenuItem>)}
        </TextField>
        <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.5 }}>{p.personalidad === 'segun' ? 'Cambia con el módulo, la hora y lo que pasa.' : PERSONALIDADES[p.personalidad].como}</Typography>
      </Box>
      <Box sx={campo}>
        <Typography sx={rotulo}>Plumaje</Typography>
        <Box role="radiogroup" aria-label="Plumaje" sx={{ display: 'flex', gap: 1 }}>
          {PLUMAJES.map(([v, t]) => (
            <Tooltip key={v} title={t}>
              <ButtonBase role="radio" aria-checked={p.plumaje === v} aria-label={t} onClick={() => guardar({ plumaje: v })}
                sx={{ width: 32, height: 32, borderRadius: '50%', background: `linear-gradient(135deg, ${tonosDe(v).lomo}, ${tonosDe(v).lomo2})`, boxShadow: p.plumaje === v ? `0 0 0 2px ${PALETA.superficie}, 0 0 0 4px ${PALETA.texto}` : 'none' }} />
            </Tooltip>
          ))}
        </Box>
      </Box>
      <Box sx={campo}>
        <Typography sx={rotulo}>Lleva</Typography>
        <TextField select size="small" fullWidth value={p.accesorio} onChange={(e) => guardar({ accesorio: e.target.value as Preferencias['accesorio'] })} inputProps={{ 'aria-label': 'Lo que lleva' }} sx={{ '& .MuiInputBase-root': { fontSize: 14 } }}>
          {ACCESORIOS.map(([v, t]) => <MenuItem key={v} value={v}>{t}</MenuItem>)}
        </TextField>
      </Box>
      <Box sx={campo}>
        <Typography sx={rotulo}>Tamaño</Typography>
        <Segmentado etiqueta="Tamaño" valor={p.tamano} alElegir={(v) => guardar({ tamano: v })} opciones={TAMANOS.map(([v, t]) => ({ v, t }))} />
      </Box>
      <Box sx={campo}>
        <Typography sx={rotulo}>Dónde está</Typography>
        <Segmentado etiqueta="Dónde está" valor={p.lugar} alElegir={(v) => guardar({ lugar: v })} opciones={LUGARES.map(([v, t]) => ({ v, t }))} />
        <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.5 }}>Oculta, se recupera en el menú de su cuenta.</Typography>
      </Box>
      <Box sx={{ ...campo, display: 'flex', alignItems: 'center' }}>
        <Box sx={{ flex: 1 }}>
          <Typography sx={{ fontSize: 13 }}>En la vista dividida, va al panel que uso</Typography>
          <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>Apagado, se queda en este panel. Arrastrarla a un sitio también la deja ahí.</Typography>
        </Box>
        <Switch size="small" checked={p.sigue} onChange={(_, v) => { const panel = miPanel(); if (!v && panel) ponerCasa(panel); guardar({ sigue: v }) }} inputProps={{ 'aria-label': 'En la vista dividida, va al panel que uso' }} />
      </Box>
      {p.punto && (
        <Box sx={{ ...campo, display: 'flex', alignItems: 'center' }}>
          <Box sx={{ flex: 1 }}>
            <Typography sx={{ fontSize: 13 }}>Está donde la dejó</Typography>
            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>Se queda en ese punto en todas las pantallas.</Typography>
          </Box>
          <Button size="small" onClick={() => guardar({ punto: null })}>Volver a su sitio</Button>
        </Box>
      )}
      <Box sx={{ ...campo, display: 'flex', alignItems: 'center' }}>
        <Typography sx={{ flex: 1, fontSize: 13 }}>Travesuras si nadie usa la pantalla</Typography>
        <Switch size="small" checked={p.travesuras} onChange={(_, v) => guardar({ travesuras: v })} inputProps={{ 'aria-label': 'Travesuras si nadie usa la pantalla' }} />
      </Box>
      <Box sx={{ ...campo, display: 'flex', alignItems: 'center' }}>
        <Typography sx={{ flex: 1, fontSize: 13 }}>Trino al acariciarla</Typography>
        <Switch size="small" checked={p.sonido} onChange={(_, v) => guardar({ sonido: v })} inputProps={{ 'aria-label': 'Trino al acariciarla' }} />
      </Box>
      <Box sx={{ px: 2 }}><Button size="small" color="inherit" sx={{ color: 'text.secondary', px: 0 }} onClick={alVolver}>Listo</Button></Box>
    </Box>
  )
}
