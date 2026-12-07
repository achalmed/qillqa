import { useContext, useRef, type ComponentProps } from 'react'
import { Titulo } from '@qillqa/tiqsi/estilo'
import { Canal, ComentariosContext, MarcaObservacion, TituloSeccion as TituloBase } from '../../../node_modules/@qillqa/qillqasqa/src/componentes/ObservacionesSeccion'

export * from '../../../node_modules/@qillqa/qillqasqa/src/componentes/ObservacionesSeccion'

export function TituloSeccion(props: ComponentProps<typeof TituloBase>) {
  const com = useContext(ComentariosContext)
  const cita = useRef('')
  if (props.seccion !== 'cuerpo' || !com) return <TituloBase {...props} />
  const capturar = (nodo: HTMLElement) => {
    const seleccion = window.getSelection()
    const cuerpo = nodo.ownerDocument.querySelector('#sec-cuerpo + * [data-margen-revision] .ProseMirror')
    cita.current = cuerpo && seleccion && cuerpo.contains(seleccion.anchorNode) && cuerpo.contains(seleccion.focusNode)
      ? seleccion.toString().trim() : ''
  }
  return <Titulo nivel="seccion" sx={props.sx} accion={<Canal>
    {props.extra}
    <span onPointerDownCapture={e => { if (e.currentTarget.contains(e.target as Node)) capturar(e.currentTarget) }}>
      <ComentariosContext.Provider value={{ ...com, agregar: (texto, tipo, seccion) =>
        com.agregar(cita.current ? `«${cita.current}»\n${texto}` : texto, tipo, seccion) }}>
        <MarcaObservacion seccion="cuerpo" />
      </ComentariosContext.Provider>
    </span>
  </Canal>}>{props.children}</Titulo>
}
