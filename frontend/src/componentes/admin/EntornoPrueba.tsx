/**
 * ENTORNO DE PRUEBA — entrar a Qillqa de prueba y sus comandos, desde la pantalla.
 *
 * El botón se quedaba en «Iniciando…» para siempre (Edison, 2026-11-28: «no abre, se quedó cargando el
 * entorno de prueba»). Son tres cosas a la vez: `api()` manda las ESCRITURAS a `fetch` SIN `signal`, así que
 * el POST no tenía plazo; el guion desde frío tarda decenas de segundos (uvicorn, la edición simultánea y la
 * web, más el candado); y el servidor descartaba la salida del guion, de modo que un fallo tampoco se veía.
 * Ahora la sección dice qué pieza responde ANTES de pulsar, el POST lleva su propio corte, mientras arranca
 * se ve qué falta y cuánto va, y el motivo real queda escrito en la pantalla y en la pestaña que se abrió.
 *
 * `signal` cumple dos papeles: es el plazo y, además, la vía por la que `api()` SALTA la caché de lecturas
 * (`cachelecturas.ts` guardaría el estado y lo serviría viejo justo cuando más tiene que estar vivo).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Box, Button, FormControlLabel, Switch, Typography } from '@mui/material'
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined'
import { api } from '../../api'
import { copiarTexto } from '../../copiar'
import { esInstanciaPrueba } from '../../entornoPrueba'
import Tarjeta from './Tarjeta'

const destino = 'http://localhost:5198/login?entorno=prueba'
const guion = '~/Documents/qillqa/scripts/instancia_prueba.sh'
const comandos = [
  ['Iniciar el entorno de prueba', guion + ' --asegurar'],
  ['Comprobar la conexión de la web con la base de prueba', 'curl -fsS http://127.0.0.1:5198/api/health'],
  ['Consultar la contraseña inicial del usuario prueba', 'cat "${XDG_STATE_HOME:-$HOME/.local/state}/qillqa-prueba/clave_admin"'],
  ['Detener la API y la edición simultánea de prueba', guion + ' --detener'],
] as const

// Por encima del tope del servidor (ESPERA_PRUEBA_S = 180 s en api/admin.py), para que gane su mensaje,
// que dice qué falló; este corte es solo la última red por si la respuesta no llega nunca.
const CORTE_MS = 200_000
const ESPERA_ESTADO_MS = 8_000

type EstadoPrueba = { api: boolean; colab: boolean; web: boolean }
const PIEZAS: [keyof EstadoPrueba, string][] = [
  ['api', 'la API de prueba'],
  ['colab', 'la edición simultánea'],
  ['web', 'la web de prueba'],
]
const loQueFalta = (e: EstadoPrueba | null) => (e ? PIEZAS.filter(([c]) => !e[c]).map(([, n]) => n) : [])

type Avisar = (tipo: 'success' | 'error', texto: string) => void

export default function EntornoPrueba({ alAvisar }: { alAvisar: Avisar }) {
  const preferencia = 'qillqa_prueba_automatica:' + (localStorage.getItem('qillqa_usuario') ?? '')
  const [automatico, setAutomatico] = useState(() => localStorage.getItem(preferencia) !== 'no')
  const [estado, setEstado] = useState<EstadoPrueba | null>(null)
  const [mirando, setMirando] = useState(true)
  const [iniciandoPrueba, setIniciandoPrueba] = useState(false)
  const [segundos, setSegundos] = useState(0)
  const [fallo, setFallo] = useState('')
  // Los sondeos siguen en vuelo cuando se cambia de sección: no se toca el estado de un componente ido.
  const vivo = useRef(true)
  useEffect(() => () => void (vivo.current = false), [])

  const mirar = useCallback(async () => {
    const corte = new AbortController()
    const tope = window.setTimeout(() => corte.abort(), ESPERA_ESTADO_MS)
    try {
      const visto = await api<EstadoPrueba>('/api/admin/entorno-prueba/estado', { signal: corte.signal })
      if (vivo.current) setEstado(visto)
    } catch {
      if (vivo.current) setEstado(null) // sin estado: la pantalla lo dice y deja pulsar igual
    } finally {
      window.clearTimeout(tope)
      if (vivo.current) setMirando(false)
    }
  }, [])

  useEffect(() => {
    void mirar()
  }, [mirar])

  // Mientras el guion trabaja, la espera se ve: los segundos que van y la pieza que todavía falta.
  useEffect(() => {
    if (!iniciandoPrueba) return
    const reloj = window.setInterval(() => setSegundos((s) => s + 1), 1000)
    const sonda = window.setInterval(() => void mirar(), 3000)
    return () => {
      window.clearInterval(reloj)
      window.clearInterval(sonda)
    }
  }, [iniciandoPrueba, mirar])

  const faltan = loQueFalta(estado)
  const todoArriba = estado !== null && faltan.length === 0

  const abrirPrueba = async () => {
    setFallo('')
    setSegundos(0)
    setIniciandoPrueba(true)
    // La pestaña se abre ANTES de esperar: después del `await` el navegador la tomaría por ventana emergente.
    const ventana = window.open('about:blank', '_blank')
    if (ventana) ventana.opener = null
    const decir = (texto: string) => {
      try {
        if (ventana && !ventana.closed) {
          ventana.document.title = 'Qillqa de prueba'
          ventana.document.body.textContent = texto
        }
      } catch {
        /* la pestaña ya navegó o se cerró: el mensaje queda en la pantalla de todos modos */
      }
    }
    decir('Iniciando el entorno de prueba… la primera vez puede tardar un par de minutos.')
    const corte = new AbortController()
    const tope = window.setTimeout(() => corte.abort(), CORTE_MS)
    try {
      await api('/api/admin/entorno-prueba/iniciar', { method: 'POST', signal: corte.signal })
      if (ventana && !ventana.closed) ventana.location.replace(destino)
      else if (!ventana) window.location.assign(destino)
    } catch (e) {
      const texto = corte.signal.aborted
        ? `Qillqa de prueba no contestó en ${Math.round(CORTE_MS / 1000)} segundos. Copia el primer comando de la lista y mira la terminal.`
        : e instanceof Error
          ? e.message
          : 'No se pudo iniciar Qillqa de prueba.'
      decir(texto) // la pestaña abierta no se queda en blanco: dice qué pasó
      setFallo(texto)
      alAvisar('error', texto)
    } finally {
      window.clearTimeout(tope)
      void mirar()
      if (vivo.current) setIniciandoPrueba(false)
    }
  }

  async function copiar(comando: string) {
    try {
      await copiarTexto(comando)
      alAvisar('success', 'Comando copiado.')
    } catch {
      alAvisar('error', 'Selecciona el comando y cópialo con Ctrl+C.')
    }
  }

  return (
    <>
      {esInstanciaPrueba ? <Typography sx={{ mb: 2 }}>Estás en Qillqa de prueba.</Typography> : (
        <Tarjeta titulo="Inicio de sesión" accion={
          <Button size="small" onClick={() => { setMirando(true); void mirar() }} disabled={mirando || iniciandoPrueba}>
            Volver a mirar
          </Button>
        }>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {mirando ? 'Mirando qué responde…'
              : estado === null ? 'No se pudo saber qué responde de Qillqa de prueba.'
                : todoArriba ? 'Está arriba: responden la API de prueba, la edición simultánea y la web.'
                  : `Falta iniciar ${faltan.join(', ')}.`}
          </Typography>
          <FormControlLabel label="Arranque automático" control={<Switch checked={automatico}
            disabled={iniciandoPrueba} onChange={(_, activo) => {
              localStorage.setItem(preferencia, activo ? 'si' : 'no')
              setAutomatico(activo)
            }} />} />
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {automatico ? 'Al ingresar, Qillqa inicia los servicios de prueba que falten.'
              : 'Ejecuta el primer comando de la lista y luego abre el inicio de sesión.'}
          </Typography>
          {automatico && !todoArriba ? (
            <Button variant="contained" onClick={abrirPrueba} disabled={iniciandoPrueba || mirando}>
              {iniciandoPrueba ? 'Iniciando…' : 'Iniciar sesión en Qillqa de prueba'}
            </Button>
          ) : (
            <Button variant="contained" href={destino} target="_blank" rel="noopener noreferrer">Iniciar sesión en Qillqa de prueba</Button>
          )}
          {iniciandoPrueba && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
              {`Van ${segundos} s. `}
              {faltan.length ? `Falta ${faltan.join(', ')}.` : 'Ya responde todo; abriendo la pestaña.'}
            </Typography>
          )}
          {fallo && <Typography variant="body2" color="error.main" sx={{ mt: 1.5 }}>{fallo}</Typography>}
        </Tarjeta>
      )}
      <Tarjeta titulo="Comandos para la terminal" texto="Copia el comando que necesites y pégalo en la terminal de la laptop con Ctrl+Mayús+V.">
        {comandos.map(([titulo, comando]) => (
          <Box key={titulo} sx={{ py: 1.5, borderTop: 1, borderColor: 'divider' }}>
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography variant="subtitle2">{titulo}</Typography>
              <Button size="small" aria-label={`Copiar comando: ${titulo}`} startIcon={<ContentCopyOutlinedIcon />}
                onClick={() => void copiar(comando)}>Copiar</Button>
            </Box>
            <Box component="code" sx={{ display: 'block', overflowWrap: 'anywhere', mt: 0.5 }}>{comando}</Box>
          </Box>
        ))}
      </Tarjeta>
    </>
  )
}
