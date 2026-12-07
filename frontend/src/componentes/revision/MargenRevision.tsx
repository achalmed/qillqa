import { useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Editor } from '@tiptap/react'
import { Box, Button, MenuItem, Popover, Stack, TextField, Typography } from '@mui/material'
// Por su archivo, NO por el barril: `vite.config.ts` solo sustituye `@mui/material/Tooltip` por
// AvisoAlPasar, que es quien deja hablar a Qinti. Desde el barril llegaba el recuadro negro de MUI.
import Tooltip from '@mui/material/Tooltip'
import { alpha } from '@mui/material/styles'
import { ComentariosContext, TarjetaComentario } from '../../../node_modules/@qillqa/qillqasqa/src/componentes/ObservacionesSeccion'
import { anclasDe } from '../../../node_modules/@qillqa/qillqasqa/src/extensiones/anclas'

/** La arena de `paleta.ts` (`observado`): el tono con que todo Qillqa marca lo observado. */
const TONO_OBSERVADO = '#806121'

interface Marca { id: number; y: number; cita: string; de?: number; a?: number }

/**
 * El texto de la observación SIN la cita que lo encabeza. `Secciones.tsx` antepone «…»\n al observar sobre
 * una selección, y la tarjeta ya muestra esa cita arriba: sin quitarla se leía dos veces seguidas y la
 * observación quedaba enterrada al final del párrafo (Edison, 2026-11-28). Si al quitarla no queda nada,
 * se deja el texto entero: la cita era toda la observación.
 */
function sinCita(texto: string): string {
  const resto = texto.replace(/^\s*[«“"][^»”"\n]*[»”"]\s*/, '').trim()
  return resto || texto.trim()
}

export default function MargenRevision({ editor, children }: {
  editor: Editor | null; children: ReactNode
}) {
  const com = useContext(ComentariosContext)
  const resaltado = `revision-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`
  const raiz = useRef<HTMLDivElement>(null)
  const [marcas, setMarcas] = useState<Marca[]>([])
  const [abierta, abrir] = useState<{ boton: HTMLElement; ids: number[] } | null>(null)
  // Abierta con el puntero (se cierra al salir) o FIJADA con un clic (se queda). Edison, 2026-11-28: «debe
  // abrirse sin hacer clic, solo al pasar el puntero por la frase observada o por la marca».
  const [fijada, setFijada] = useState(false)
  const cierre = useRef(0)
  const botones = useRef<Record<number, HTMLElement | null>>({})
  // Lo RESALTADO ahora mismo en el cuerpo, con su altura: de ahí sale la opción de observarlo
  // (Edison, 2026-11-28: «cuando resalte me debe dar la opción de observación, indicación o nota»).
  const [seleccion, setSeleccion] = useState<{ y: number; texto: string } | null>(null)
  // DÓNDE se abre la tarjeta, no a qué elemento: la pastilla «+» deja de dibujarse en cuanto se abre, y un
  // ancla que ya no está en la página mide 0×0, así que MUI la mandaba a la esquina superior izquierda
  // (Edison, 2026-11-28: «ese cuadro se fue a la parte superior izquierda»). Se guarda el sitio al pulsar.
  const [observando, setObservando] = useState<{ en: { top: number; left: number }; cita: string } | null>(null)
  const [textoObs, setTextoObs] = useState('')
  const [tipoObs, setTipoObs] = useState('observacion')
  const [enviandoObs, setEnviandoObs] = useState(false)
  useLayoutEffect(() => { abrir(null); setFijada(false) }, [editor])
  useLayoutEffect(() => () => window.clearTimeout(cierre.current), [])
  useLayoutEffect(() => {
    const contenedor = raiz.current
    if (!contenedor || !editor || !com) return
    let frame = 0
    function medir() {
      if (!editor || editor.isDestroyed || !contenedor || !com) return
      const doc = editor.state.doc
      const anclas = anclasDe(doc.toJSON())
      const origen = contenedor.getBoundingClientRect().top
      const rangos: Range[] = []
      const nuevas = com.pendientes.filter(c => c.seccion === 'cuerpo').map(c => {
        // Preferir el ancla guardada. Una cita textual solo se vincula si es inequívoca.
        let tramo = anclas.find(a => a.id === c.id)
        if (!tramo) {
          // Entre comillas y, si no, entre PARÉNTESIS: la revisión con IA cita así el dato del que habla
          // («la fecha de la reunión (lunes 23 de noviembre de 2026) no coincide…»), y sin esto la
          // observación se quedaba arriba, suelta, en vez de ir a su párrafo (Edison, 2026-11-28). La
          // regla de siempre manda: solo se ancla si ese texto aparece UNA vez en el cuerpo.
          const citas = [
            ...[...c.texto.matchAll(/[«“"]([^»”"\n]+)[»”"]/g)].map(m => m[1]),
            ...[...c.texto.matchAll(/\(([^()\n]{8,})\)/g)].map(m => m[1].trim()),
          ]
          for (const cita of citas) {
            const candidatos: number[] = []
            doc.descendants((n, pos) => {
              if (!n.isTextblock) return
              const texto = n.textBetween(0, n.content.size, '', '\uFFFC')
              for (let i = texto.indexOf(cita); i >= 0; i = texto.indexOf(cita, i + 1)) candidatos.push(pos + 1 + i)
              return false
            })
            if (candidatos.length === 1) {
              tramo = { id: c.id, de: candidatos[0], a: candidatos[0] + cita.length, texto: cita }
              break
            }
          }
        }
        if (!tramo) {
          const ordinal = c.texto.match(/\b(?:numeral|punto)\s+(\d+)\b/i)
          if (ordinal) {
            const items: typeof anclas = []
            doc.forEach((lista, pos) => {
              const indice = Number(ordinal[1]) - Number(lista.attrs.start ?? 1)
              if (lista.type.name !== 'orderedList' || indice < 0 || indice >= lista.childCount) return
              lista.forEach((item, offset, i) => {
                const primero = item.firstChild
                if (i !== indice || !primero?.isTextblock || !primero.content.size) return
                const de = pos + offset + 3
                items.push({ id: c.id, de, a: de + primero.content.size, texto: primero.textContent })
              })
            })
            if (items.length === 1) tramo = items[0]
          }
        }
        if (!tramo) return { id: c.id, y: 0, cita: '' }
        if (typeof Highlight !== 'undefined') {
          const desde = editor.view.domAtPos(tramo.de)
          const hasta = editor.view.domAtPos(tramo.a)
          const range = document.createRange()
          range.setStart(desde.node, desde.offset)
          range.setEnd(hasta.node, hasta.offset)
          rangos.push(range)
        }
        const y = Math.max(0, editor.view.coordsAtPos(tramo.de).top - origen)
        return { id: c.id, y, cita: tramo.texto, de: tramo.de, a: tramo.a }
      })
      if (typeof Highlight !== 'undefined') CSS.highlights.set(resaltado, new Highlight(...rangos))
      setMarcas(nuevas.sort((a, b) => a.y - b.y))
      const sel = editor.state.selection
      const texto = sel.empty ? '' : doc.textBetween(sel.from, sel.to, ' ').trim()
      setSeleccion(texto && editor.isEditable
        ? { y: Math.max(0, editor.view.coordsAtPos(sel.from).top - origen), texto }
        : null)
    }
    function programar() { cancelAnimationFrame(frame); frame = requestAnimationFrame(medir) }
    const resize = new ResizeObserver(programar)
    resize.observe(contenedor)
    editor.on('transaction', programar)
    programar()
    return () => { if (typeof Highlight !== 'undefined') CSS.highlights.delete(resaltado); resize.disconnect(); editor.off('transaction', programar); cancelAnimationFrame(frame) }
  }, [editor, com, resaltado])
  const pendientes = com?.pendientes.filter(c => c.seccion === 'cuerpo') ?? []
  const grupos: Marca[][] = []
  for (const marca of marcas) {
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && marca.y - ultimo[0].y < 28) ultimo.push(marca)
    else grupos.push([marca])
  }
  const visibles = pendientes.filter(c => abierta?.ids.includes(c.id))

  const quedarse = () => window.clearTimeout(cierre.current)
  // Un respiro antes de cerrar: el puntero cruza el hueco entre la frase, la marca y la tarjeta sin perderla.
  const irse = () => {
    if (fijada) return
    quedarse()
    cierre.current = window.setTimeout(() => abrir(null), 220)
  }
  const asomar = (ids: number[]) => {
    const boton = botones.current[ids[0]]
    if (!boton) return
    quedarse()
    abrir(previa => (previa && previa.ids[0] === ids[0] ? previa : { boton, ids }))
  }
  // PASAR EL PUNTERO POR LA FRASE OBSERVADA la abre: el resaltado lo pinta la API de CSS y no es un elemento
  // del DOM al que colgarle el ratón, así que se traduce la posición del puntero a una posición del documento
  // y se mira si cae dentro de algún tramo observado.
  const sobreElTexto = (e: React.MouseEvent) => {
    if (fijada || !editor || editor.isDestroyed) return
    // La marca vive FUERA del texto (en el margen reservado), así que ahí `posAtCoords` no devuelve nada y
    // esto cerraba la tarjeta que el mismo puntero acababa de abrir: se asomaba y se iba sola en cuanto el
    // ratón se movía un pixel (Edison, 2026-11-28: «se oculta rápidamente»). Sobre una marca no se decide.
    if ((e.target as Element).closest?.('[data-marca-observacion]')) return
    const punto = editor.view.posAtCoords({ left: e.clientX, top: e.clientY })
    const encima = punto ? marcas.filter(m => m.de !== undefined && m.a !== undefined
      && punto.pos >= m.de && punto.pos <= m.a) : []
    if (encima.length) asomar(encima.map(m => m.id))
    else if (abierta) irse()
  }

  // La cita va delante, con el mismo formato que `Secciones.tsx` y que el anclaje de aquí arriba
  // reconocen: «tramo»\nobservación.
  const enviarObservacion = async () => {
    if (!com || !observando) return
    setEnviandoObs(true)
    await com.agregar(`«${observando.cita}»\n${textoObs.trim()}`, tipoObs, 'cuerpo')
    setEnviandoObs(false)
    setTextoObs('')
    setObservando(null)
  }

  return <Box data-margen-revision="" ref={raiz} sx={{
    // EL PASAJE OBSERVADO: tinte suave y un subrayado fino, en vez de la banda ámbar con subrayado grueso
    // que tapaba el texto (Edison, 2026-11-28: «que sea más elegante»). La API de resaltado de CSS solo
    // admite color, fondo, sombra y decoración: de ahí que el matiz vaya en la decoración y no en un borde.
    [`& ::highlight(${resaltado})`]: {
      backgroundColor: alpha(TONO_OBSERVADO, 0.13),
      textDecorationLine: 'underline',
      textDecorationColor: alpha(TONO_OBSERVADO, 0.55),
      textDecorationThickness: '2px',
      textUnderlineOffset: '2px',
    },
    position: 'relative', pr: pendientes.length ? '38px' : 0,
  }} onMouseMove={sobreElTexto} onMouseLeave={irse}>
    {children}
    {/* LA MARCA AL MARGEN habla el idioma de las etiquetas del documento (`MarcasEtiquetas` de qillqasqa):
        fondo tenue, punto de color y nada de bordes duros, en lugar del botón con contorno y el signo ✎
        (Edison, 2026-11-28: «que salgan en este formato, elegantes y limpios»). 24 px de alto, que es el
        objetivo mínimo de `diseno.ts`; el texto completo lo dicen el tooltip y la etiqueta accesible. */}
    {grupos.map(grupo => {
      const esIA = pendientes.find(c => c.id === grupo[0].id)?.texto.startsWith('Revisión con IA')
      const tono = esIA ? 'info.main' : 'warning.main'
      const nombres = grupo.map(m => m.cita || 'Cuerpo del documento')
      // Sin ancla no hay pasaje que resaltar: la marca se apila arriba y, sin decirlo, parecía referirse al
      // primer párrafo (Edison, 2026-11-28: «aquí salen dos pero solo veo una observación en el cuerpo»).
      const general = grupo.every(m => !m.cita) ? ' sobre todo el cuerpo' : ''
      const ids = grupo.map(m => m.id)
      return <Tooltip key={grupo[0].id} placement="left"
        title={abierta ? '' : (grupo.length === 1 ? (esIA ? 'Revisión con IA' : 'Observación') : `${grupo.length} observaciones`) + general}>
        <Box component="button" aria-label={`Abrir comentarios: ${nombres.join(', ')}`} data-marca-observacion=""
          // Su aviso lo dice Qinti, no un recuadro negro que se monte sobre la tarjeta (qintiLectura.ts).
          data-qinti=""
          ref={(el: HTMLElement | null) => { botones.current[grupo[0].id] = el }}
          onMouseEnter={() => asomar(ids)}
          onMouseLeave={irse}
          onFocus={() => asomar(ids)}
          onClick={e => { e.stopPropagation(); quedarse(); abrir({ boton: e.currentTarget, ids }); setFijada(true)
            const m = grupo[0]
            if (editor && m.de !== undefined && m.a !== undefined) editor.commands.setTextSelection({ from: m.de, to: m.a })
          }}
          sx={{
            position: 'absolute', right: 0, top: grupo[0].y,
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 0.5,
            height: 24, minWidth: 28, px: 0.75, border: 0, borderRadius: 1, cursor: 'pointer',
            font: 'inherit', fontSize: 11, fontWeight: 600, lineHeight: 1, color: tono,
            bgcolor: t => alpha(t.palette[esIA ? 'info' : 'warning'].main, 0.12),
            transition: 'background-color .12s ease',
            '&:hover, &:focus-visible': { bgcolor: t => alpha(t.palette[esIA ? 'info' : 'warning'].main, 0.22) },
          }}>
          <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: tono, flexShrink: 0 }} />
          {grupo.length > 1 && grupo.length}
        </Box>
      </Tooltip>
    })}
    {/* LA TARJETA SE ABRE AL COSTADO, a la altura de su pasaje, y puede quedar sobre la vista del PDF
        (Edison, 2026-11-28: «no importa si tapa al pdf»). Antes caía debajo de la marca, dentro de la
        columna de escritura, tapando justo el texto que la observación comenta. */}
    {/* OBSERVAR LO RESALTADO, sin ir a buscar la marca del título: la pastilla aparece al margen, a la
        altura de lo que se acaba de resaltar. La observación cita el tramo, con lo que queda anclada a él
        y la marca del margen la lleva de vuelta. */}
    {seleccion && !observando && (
      <Tooltip title="Observar lo resaltado" placement="left">
        <Box component="button" aria-label="Observar lo resaltado" data-marca-observacion=""
          onMouseDown={e => e.preventDefault()}
          onClick={e => {
            const r = e.currentTarget.getBoundingClientRect()
            setObservando({ en: { top: r.top, left: r.right }, cita: seleccion.texto })
            setTextoObs('')
          }}
          sx={{
            position: 'absolute', right: 0, top: seleccion.y,
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            height: 24, minWidth: 28, px: 0.75, border: 0, borderRadius: 1, cursor: 'pointer',
            font: 'inherit', fontSize: 11, fontWeight: 600, lineHeight: 1, color: 'warning.main',
            bgcolor: t2 => alpha(t2.palette.warning.main, 0.12),
            transition: 'background-color .12s ease',
            '&:hover, &:focus-visible': { bgcolor: t2 => alpha(t2.palette.warning.main, 0.22) },
          }}>+</Box>
      </Tooltip>
    )}
    <Popover open={!!observando} anchorReference="anchorPosition" anchorPosition={observando?.en}
      onClose={() => setObservando(null)}
      onClick={e => e.stopPropagation()}
      transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      slotProps={{ paper: { sx: { p: 1.5, ml: 1, width: 320, maxWidth: '86vw' } } }}>
      <Typography variant="caption" sx={{ fontWeight: 700, display: 'block', mb: 1 }}>Sobre lo resaltado</Typography>
      <Typography sx={{
        display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden',
        mb: 1.5, pl: 1.5, borderLeft: '3px solid', borderColor: 'warning.main',
        fontSize: 13, lineHeight: 1.5, color: 'text.secondary',
      }}>«{observando?.cita}»</Typography>
      <Stack spacing={1}>
        <TextField select size="small" value={tipoObs} onChange={e => setTipoObs(e.target.value)} sx={{ width: 160 }}>
          <MenuItem value="observacion">Observación</MenuItem>
          <MenuItem value="indicacion">Indicación</MenuItem>
          <MenuItem value="nota">Nota</MenuItem>
        </TextField>
        {/* Una NOTA nace atendida (`servicios/comentarios.py`: solo observación e indicación quedan pendientes),
            así que no sale al margen ni cuenta como algo por hacer. Decirlo aquí evita escribirla y creer que se
            perdió (Edison, 2026-11-28: «la nota al parecer no se registra»). */}
        {tipoObs === 'nota' && (
          <Typography variant="caption" sx={{ color: 'text.secondary', lineHeight: 1.4 }}>
            Queda en el historial del documento. No pide atención ni se marca al margen.
          </Typography>
        )}
        <TextField autoFocus size="small" fullWidth multiline minRows={2}
          placeholder="¿Qué hay que corregir aquí?" value={textoObs}
          onChange={e => setTextoObs(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void enviarObservacion() }} />
        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button size="small" onClick={() => setObservando(null)}>Cancelar</Button>
          <Button size="small" variant="contained" disabled={enviandoObs || textoObs.trim().length < 3}
            onClick={() => void enviarObservacion()}>Registrar</Button>
        </Stack>
      </Stack>
    </Popover>
    <Popover open={!!abierta && visibles.length > 0} anchorEl={abierta?.boton}
      onClose={() => { quedarse(); abrir(null); setFijada(false) }}
      onClick={e => e.stopPropagation()} anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      disableAutoFocus={!fijada} disableEnforceFocus={!fijada} disableRestoreFocus={!fijada} hideBackdrop={!fijada}
      sx={fijada ? undefined : { pointerEvents: 'none' }}
      slotProps={{ paper: {
        onMouseEnter: quedarse,
        onMouseLeave: irse,
        sx: { bgcolor: 'transparent', boxShadow: 'none', overflow: 'visible', ml: 1, pointerEvents: 'auto' },
      } }}>
      <Stack spacing={1} sx={{ width: 320, maxWidth: '86vw', maxHeight: '64vh', overflowY: 'auto' }}>
        {visibles.map(c => {
          const m = marcas.find(item => item.id === c.id)
          // La MISMA etiqueta que junto al campo, en el panel y en el modo Word (`TarjetaComentario` de
          // qillqasqa): un solo lugar de verdad, para que una observación se vea igual en todas partes.
          // Aquí se le quita la cita de encabezado, que el documento ya muestra resaltada al lado, y la
          // etiqueta entera lleva al pasaje de un clic.
          return <Box key={c.id} onClick={() => {
            if (!m || m.de === undefined || m.a === undefined || !editor) return
            abrir(null)
            editor.chain().focus().setTextSelection({ from: m.de, to: m.a }).scrollIntoView().run()
          }} sx={{ boxShadow: 3, borderRadius: 2.5, cursor: m?.cita ? 'pointer' : 'default', '& > *': { mb: 0 } }}>
            <TarjetaComentario c={{ ...c, texto: sinCita(c.texto) }} conSeccion={!m?.cita} alLevantar={com?.levantar} />
          </Box>
        })}
      </Stack>
    </Popover>
  </Box>
}
