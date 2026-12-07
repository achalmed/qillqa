import { EditorContent as Contenido, type EditorContentProps } from '@tiptap/react'
import MargenRevision from './MargenRevision'
export { useEditor } from '@tiptap/react'

export function EditorContent(props: EditorContentProps) {
  return <MargenRevision editor={props.editor}><Contenido {...props} /></MargenRevision>
}
