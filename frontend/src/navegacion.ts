import TerminalOutlinedIcon from '@mui/icons-material/TerminalOutlined'
/**
 * NAVEGACIÓN — el mapa de módulos del sistema y las opciones de cada uno
 * (Edison 2026-10-01: «la barra superior debe ser contextual: al entrar a un
 * módulo, ver rápido qué se puede hacer en él»). Una sola fuente para el menú
 * principal (Inicio), el cajón lateral, la barra contextual y la barra
 * inferior del celular: un módulo o una opción nueva se añade aquí y aparece
 * en todos esos sitios a la vez.
 *
 * Una opción es una ruta (con o sin `?consulta`). La página que la recibe lee
 * su consulta (`?nuevo=1`, `?ver=mias`, `?pestana=personas`…) y la ejecuta;
 * así cada opción tiene dirección propia: se puede volver a ella, abrirla en
 * otra pestaña y llegar a ella desde un aviso.
 */
import MicNoneOutlinedIcon from '@mui/icons-material/MicNoneOutlined'
import KeyOutlinedIcon from '@mui/icons-material/KeyOutlined'
import SmartToyOutlinedIcon from '@mui/icons-material/SmartToyOutlined'
import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined'
import EngineeringOutlinedIcon from '@mui/icons-material/EngineeringOutlined'
import AddOutlinedIcon from '@mui/icons-material/AddOutlined'
import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined'
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined'
import CakeOutlinedIcon from '@mui/icons-material/CakeOutlined'
import type { SvgIconComponent } from '@mui/icons-material'
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined'
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined'
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined'
import ScienceOutlinedIcon from '@mui/icons-material/ScienceOutlined'
import LightbulbOutlinedIcon from '@mui/icons-material/LightbulbOutlined'
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined'
import InboxOutlinedIcon from '@mui/icons-material/InboxOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import ApartmentOutlinedIcon from '@mui/icons-material/ApartmentOutlined'
import SpellcheckOutlinedIcon from '@mui/icons-material/SpellcheckOutlined'
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined'
import EventRepeatOutlinedIcon from '@mui/icons-material/EventRepeatOutlined'
import DonutLargeOutlinedIcon from '@mui/icons-material/DonutLargeOutlined'
import LanOutlinedIcon from '@mui/icons-material/LanOutlined'
import WallpaperOutlinedIcon from '@mui/icons-material/WallpaperOutlined'
import MemoryOutlinedIcon from '@mui/icons-material/MemoryOutlined'
import StorageOutlinedIcon from '@mui/icons-material/StorageOutlined'
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined'
import HubOutlinedIcon from '@mui/icons-material/HubOutlined'
import HandymanOutlinedIcon from '@mui/icons-material/HandymanOutlined'
import TravelExploreOutlinedIcon from '@mui/icons-material/TravelExploreOutlined'
import LocalLibraryOutlinedIcon from '@mui/icons-material/LocalLibraryOutlined'
import SpaceDashboardOutlinedIcon from '@mui/icons-material/SpaceDashboardOutlined'
import PhotoLibraryOutlinedIcon from '@mui/icons-material/PhotoLibraryOutlined'
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined'
import NewspaperOutlinedIcon from '@mui/icons-material/NewspaperOutlined'
import DashboardCustomizeOutlinedIcon from '@mui/icons-material/DashboardCustomizeOutlined'
import MovieFilterOutlinedIcon from '@mui/icons-material/MovieFilterOutlined'
import AccountCircleOutlinedIcon from '@mui/icons-material/AccountCircleOutlined'
import PersonAddAltOutlinedIcon from '@mui/icons-material/PersonAddAltOutlined'
import ToggleOnOutlinedIcon from '@mui/icons-material/ToggleOnOutlined'
import BoltOutlinedIcon from '@mui/icons-material/BoltOutlined'
import ExtensionOutlinedIcon from '@mui/icons-material/ExtensionOutlined'
import type { ModuloWeb } from '@qillqa/tiqsi'
import { MEDIATECA } from '@qillqa/rikchay/modulo'
import { RENDICION } from '@qillqa/yupay/modulo'
import { MINKA } from '@qillqa/minka/modulo'
import { MARCADORES } from '@qillqa/marcadores/modulo'
import { PROMPTLAB } from '@qillqa/promptlab/modulo'
import { RIMAY } from '@qillqa/rimay/modulo'
import { PUNKU } from '@qillqa/punku/modulo'
import { DOCUMENTOS, HOJAS, PROYECTOS, REPRESENTACION } from '@qillqa/qillqasqa/modulo'
import { QHAWANA } from '@qillqa/qhawana/modulo'
import { WAYRA } from '@qillqa/wayra/modulo'
import { RAPHI } from '@qillqa/raphi/modulo'
import { YACHAY } from '@qillqa/yachay/modulo'
import { moduloActivo } from './modulos'
import type { PantallaConSeccion } from './seccion'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import { veEspacioPersonal } from './contextoEmisor.ts'

export type IdModulo = 'inicio' | 'documentos' | 'hojas' | 'recibidos' | 'proyectos' | 'representacion' | 'rendicion' | 'fototeca' | 'prensa' | 'mapa' | 'observatorio' | 'obs' | 'raphi' | 'inteligencia' | 'directorio' | 'contrasenas' | 'reuniones' | 'admin' | 'tareas' | 'chat' | 'drive' | 'marcadores' | 'promptlab' | 'cuenta'

export interface Opcion {
  etiqueta: string
  /** Ruta interna, con su consulta si la lleva. */
  ruta: string
  icono: SvgIconComponent
  /** Texto de ayuda (tooltip en escritorio, segunda línea en el cajón). */
  ayuda?: string
  /** Una acción (crear, incorporar) se pinta distinto de un lugar. */
  accion?: boolean
  /** Se abre AL LADO, en la vista dividida (2026-12-16, Edison: «En la Mediateca» debe abrir un split a la derecha);
   *  donde no cabe una división (celular), aquí mismo. Lo hace el Marco con `abrirAlLado` de entrePaneles.ts. */
  alLado?: boolean
  soloAdmin?: boolean
  /** Solo para el dueño del generador de prompts (2026-11-16; el servidor lo dice al entrar: `generador_prompts`). */
  soloDuenoPrompts?: boolean
  /** Solo para el dueño del espacio personal (2026-11-18; el servidor lo dice: `/api/personal/visible`). */
  soloDuenoPersonal?: boolean
  /** Otras rutas (sin consulta) que son esta misma sección: la pestaña queda marcada también en ellas (Tiqsi
   *  `OpcionMenu.tambien`; admiten patrón, «:x» y «/*», seccion.ts). */
  tambien?: string[]
}

export interface Modulo {
  id: IdModulo
  nombre: string
  /** Nombre corto para la barra inferior del celular. */
  corto: string
  ruta: string
  icono: SvgIconComponent
  descripcion: string
  opciones: Opcion[]
  soloAdmin?: boolean
  /** Solo estos roles lo ven (sin la lista, todos). */
  roles?: string[]
  /** Solo para el dueño de su archivo personal (2026-11-28, el Drive; lo dice `/api/personal/visible`). */
  soloDuenoPersonal?: boolean
  /** No es un módulo sino un sitio de la cuenta (Mi perfil): no sale en el menú ni en Inicio. */
  oculto?: boolean
  /** Sus otras pantallas con la sección a la que pertenecen (las fichas; Tiqsi `ModuloWeb.pantallas[].seccion`): la
   *  pestaña que queda marcada al abrirlas sin venir de otra sección (seccion.ts). */
  pantallas?: PantallaConSeccion[]
}

/** Un módulo aislado entra al menú por su manifiesto web (Tiqsi): lo que declara él, con los tipos de Qillqa. */
const desdeManifiesto = (m: ModuloWeb): Modulo => ({
  id: m.id as IdModulo,
  nombre: m.nombre,
  corto: m.corto ?? m.nombre,
  ruta: m.ruta,
  icono: m.icono as SvgIconComponent,
  descripcion: m.descripcion ?? '',
  opciones: (m.opciones ?? []) as Opcion[],
  // `seccion` se lee suelto: llega con Tiqsi 2026-11-15 y antes no existe en el tipo (el orden de publicación no importa).
  pantallas: (m.pantallas ?? []).map((p) => ({ ruta: p.ruta, seccion: (p as { seccion?: string }).seccion })),
  ...(m.roles ? { roles: m.roles } : {}),
  ...(m.soloAdmin ? { soloAdmin: true } : {}),
})

/** Las secciones del Taller (T3, 2026-11-29). Cada una dice qué pregunta responde; `tambien` lista las demás rutas
 *  que la marcan activa, de modo que nada de lo que ofrecían los tres módulos deja de ofrecerse. La quinta sección,
 *  «Resultados» (lo entregado, el trámite, las observaciones), llega con T4: todavía no tiene pantalla. */
const SECCIONES_TALLER: Opcion[] = [
  // UNA sola entrada (2026-11-29, tercera vuelta; Edison: «no quiero que el flujo esté dentro de una sección, sino que
  // sea el módulo»). El Taller abre su tablero y el camino del trabajo; todo lo demás de los tres módulos sigue montado
  // y se llega desde el camino, como herramienta de su paso. Sus direcciones van en `tambien` para que cualquiera de
  // esas pantallas se muestre bajo el Taller, sin pestañas que elegir.
  { etiqueta: 'Taller', ruta: '/inteligencia/taller', icono: HandymanOutlinedIcon, ayuda: 'El camino de cada trabajo, de principio a fin: en qué va, qué falta y con qué se hace',
    // El Observatorio solo es del Taller cuando se abre como herramienta suya (`?taller=1`); por su propia entrada conserva
    // su menú (2026-12-24, Edison: «desaparecen las opciones del Observatorio»).
    tambien: ['/inteligencia', '/inteligencia/*', '/proyectos', '/proyectos/:id', '/proyectos/:id/*', '/observatorio?taller=1'] },
  // «Nuevo trabajo» (2026-12-21, Edison: «en el Taller no solo hacemos proyectos de ley, sino también presentaciones,
  // monografías, tesis»): la ventana del Taller pregunta qué se hace y cómo empieza (a mano, con la IA o desde Word).
  { etiqueta: 'Nuevo trabajo', ruta: '/inteligencia/taller?nuevo=1', icono: AddOutlinedIcon, accion: true, ayuda: 'Un proyecto de ley, una monografía, una tesis, un informe, una presentación o un post: a mano, con la IA o desde Word' },
  // Accesos directos (2026-12-22; Edison, ante la cabecera del Taller: «aquí debe estar acceso a ideas de proyectos, normas
  // y otros accesos directos; solo hay dos»). No son secciones: son atajos a lo que se abre a cada rato.
  { etiqueta: 'Diagnósticos', ruta: '/inteligencia/ideas', icono: LightbulbOutlinedIcon, accion: true, ayuda: 'El estudio completo de un tema antes de empezar una ley, una tesis, un libro o una clase' },
  // «Biblioteca» (2026-12-24, Edison: «Normas y Buscar deberían estar en un solo lugar; debe decir Biblioteca, porque me
  // permite acceder a toda mi biblioteca, no solo normas»): abre la lista de normas con sus filtros; sus vistas llevan a los
  // textos, los libros, la colección y el panorama.
  { etiqueta: 'Biblioteca', ruta: '/inteligencia/explorador', icono: LocalLibraryOutlinedIcon, accion: true, ayuda: 'Las normas con sus filtros, lo que dicen los textos, los libros y la colección de la entidad' },
  { etiqueta: 'Estudiado', ruta: '/inteligencia/estudios', icono: ScienceOutlinedIcon, accion: true, ayuda: 'Las normas, los documentos y los temas que ya se estudiaron, con sus miradas y sus notas' },
  // Los espacios de investigación (2026-12-25): 22 materias, cada una con sus datos, sus modelos, sus normas y sus libros.
  { etiqueta: 'Espacios', ruta: '/inteligencia/espacios', icono: TravelExploreOutlinedIcon, accion: true, ayuda: 'Investigar una materia: economía, tributación, salud, territorio y otras, con sus datos, sus modelos y sus fuentes' },
  // Abre en «Categorías» (Edison 2026-12-24): lo que se busca primero son las series; adquirir y procesar queda a un toque,
  // en «Fuentes y método» del propio Observatorio.
  { etiqueta: 'Gestión de datos', ruta: '/observatorio', icono: StorageOutlinedIcon, accion: true, ayuda: 'Las categorías con sus series y sus análisis; las fuentes, el catálogo y los paquetes, en «Fuentes y método»' },
  // Políticas (2026-12-25, Edison, ante la pantalla ya hecha: «debe haber un acceso directo para este submódulo, ¿o cómo accedo?»).
  { etiqueta: 'Políticas', ruta: '/inteligencia/politicas', icono: AccountTreeOutlinedIcon, accion: true, ayuda: 'Las políticas de Estado y los planes: cómo se articulan, su texto oficial, su matriz y su cronología' },
  // Inversiones (2026-12-25, `yachay/docs/inversiones.md`): la cartera del departamento y la historia de cada CUI.
  { etiqueta: 'Inversiones', ruta: '/inteligencia/inversiones', icono: EngineeringOutlinedIcon, accion: true, ayuda: 'Las inversiones públicas del departamento en lista y mapa, y la historia de cada una por su CUI' },
]

export const MODULOS: Modulo[] = [
  {
    id: 'inicio',
    nombre: 'Inicio',
    corto: 'Inicio',
    ruta: '/',
    icono: HomeOutlinedIcon,
    descripcion: 'El menú principal: todos los módulos y lo que le toca hoy.',
    opciones: [
      // El motor de consolidados (2026-11-08): tablas, gráficos, indicadores e informes de lo que los módulos sistematizaron; predefinidos y guardados.
      { etiqueta: 'Consolidados', ruta: '/consolidados', icono: TableChartOutlinedIcon, ayuda: 'Tablas, gráficos e informes de lo registrado, para filtrar, guardar y exportar' },
    ],
  },
  // Gestión documental, Proyectos de ley y la Semana entran por su manifiesto (Qillqasqa, fase 10.2b Q6b-3):
  // @qillqa/qillqasqa/modulo (en su repositorio desde el 2026-10-22).
  desdeManifiesto(DOCUMENTOS),
  // Las hojas (2026-11-19, Qillqasqa): escribir libre en modo Word con el papel de la entidad, sin trámite; al lado de
  // Gestión documental porque comparten el papel, pero aparte de su bandeja.
  desdeManifiesto(HOJAS),
  // La Mesa de Partes entra por su manifiesto (Punku, fase 10.2b P4): componentes/entradas/modulo.ts.
  desdeManifiesto(PUNKU),
  // Tareas y Agenda entra por su manifiesto (Minka, su repositorio desde el 2026-10-22: @qillqa/minka/modulo).
  desdeManifiesto(MINKA),
  // El chat entra por su manifiesto (Rimay, fase 10.2b R4): componentes/chat/modulo.ts.
  desdeManifiesto(RIMAY),
  // Sus páginas siguen montadas; al menú se entra por el Taller (T3, 2026-11-29).
  { ...desdeManifiesto(PROYECTOS), oculto: true },
  desdeManifiesto(REPRESENTACION),
  // EL TALLER (T3 del Taller, 2026-11-29; docs/plataforma/propuesta-taller-de-produccion.md): una sola entrada que
  // reúne lo que antes eran tres módulos sueltos con diecisiete secciones superpuestas (Yachay, el Observatorio y
  // Proyectos de ley). Edison, 2026-11-28: «soy muy visual; cuando veo que no hay un flujo que seguir no sé de dónde
  // comenzar». Cada sección responde una pregunta que ninguna otra responde.
  //
  // El menú lo arma AQUÍ el anfitrión, no el manifiesto de un módulo: solo Qillqa conoce a los tres. Ninguna ruta
  // cambia (los enlaces de los avisos, del chat y de Telegram siguen abriendo lo mismo) y los otros dos módulos
  // siguen montados con sus páginas: quedan `oculto` (fuera del menú), no retirados.
  // El id y las rutas siguen siendo los de Yachay (`inteligencia`): ningún enlace viejo se rompe. Va como bloque
  // literal y no como función porque la foto de la línea base lee este archivo como texto y reconoce las llamadas al
  // manifiesto de cada módulo: así sigue comprobando que el módulo ofrece todo lo que ofrecía. Y por eso mismo, ningún
  // comentario de aquí puede nombrar esa llamada con un nombre inventado: el lector lo buscaría y no lo hallaría.
  {
    ...desdeManifiesto(YACHAY),
    nombre: 'Taller',
    corto: 'Taller',
    // El módulo abre su tablero, no la portada de Yachay: el flujo es lo primero que se ve.
    ruta: '/inteligencia/taller',
    descripcion: 'Todo lo que se produce y lo que se consulta para producirlo: el camino de cada trabajo, de principio a fin.',
    opciones: SECCIONES_TALLER,
  },
  // Rendición de cuentas entra por su manifiesto (Yupay, su repositorio desde el 2026-10-22: @qillqa/yupay/modulo).
  desdeManifiesto(RENDICION),
  // La Mediateca entra por su manifiesto (fase 10.2b, Tiqsi web): nombre, ruta, icono y opciones los declara ella
  // (su repositorio, Rikchay: @qillqa/rikchay/modulo); el lugar en el menú lo decide Qillqa, aquí.
  desdeManifiesto(MEDIATECA),
  {
    // Prensa (2026-10-06): las piezas de prensa y los editores de piezas, fotos y videos (módulos Awana, Tullpu y
    // Kuyuy desde E2–E5, 2026-10-21). Las fotos salen de la Mediateca (la única biblioteca) y lo exportado se guarda
    // solo en ella (ámbito «prensa»).
    id: 'prensa',
    nombre: 'Prensa',
    corto: 'Prensa',
    // Se entra por «Recientes» (2026-12-19, Edison: «cuando abro el módulo Prensa siempre me abre el Estudio y una pieza;
    // debería abrir primero la sección Recientes»): desde ahí se elige qué seguir. El Estudio sigue en su pestaña.
    ruta: '/prensa?ver=recientes',
    icono: NewspaperOutlinedIcon,
    descripcion: 'El estudio de piezas, fotos y videos de la entidad, y las noticias registradas.',
    opciones: [
      // Piezas (2026-12-16, Edison: «por qué Piezas siempre está vacía»): las piezas que se diseñan en el estudio, todas,
      // de la más reciente a la más vieja. Antes «Piezas» era el registro de noticias (ahora «Noticias», al final).
      { etiqueta: 'Piezas', ruta: '/prensa?ver=piezas', icono: DashboardCustomizeOutlinedIcon, ayuda: 'Todas las piezas del estudio: un toque la abre' },
      { etiqueta: 'Nueva pieza', ruta: '/prensa?nueva=1', icono: AddOutlinedIcon, accion: true, ayuda: 'El estudio en su inicio: elegir tamaño o plantilla' },
      { etiqueta: 'Estudio', ruta: '/prensa', icono: DashboardCustomizeOutlinedIcon, ayuda: 'Publicaciones con las plantillas de la marca' },
      // Fotos (2026-12-16, Edison: «fusionar con marcos y frames»): un solo editor, como Snapseed en el celular y Photoshop
      // en la laptop, con los marcos de la marca dentro. Las capas de miniPaint siguen en su menú («Capas avanzado»).
      { etiqueta: 'Fotos', ruta: '/prensa?vista=foto', icono: AutoFixHighOutlinedIcon, ayuda: 'Editar fotos y ponerles el marco de la marca, también desde el celular' },
      { etiqueta: 'Video', ruta: '/prensa?vista=video', icono: MovieFilterOutlinedIcon, ayuda: 'Editor de video: línea de tiempo, títulos, subtítulos automáticos' },
      // Lo exportado vive solo en la Mediateca (2026-10-20): se ve en su panel «Prensa», no en una pantalla aparte.
      // Al lado (2026-12-16): con la Mediateca a la derecha se arrastran sus fotos al editor de la izquierda.
      { etiqueta: 'En la Mediateca', ruta: '/fototeca?prensa=todo', icono: PhotoLibraryOutlinedIcon, alLado: true, ayuda: 'La Mediateca al lado: lo exportado del estudio, y sus fotos para arrastrar al editor' },
      // Recientes (2026-11-21, Edison: «quiero una sección de recientes aquí»): lo último de los tres editores, para seguir.
      { etiqueta: 'Recientes', ruta: '/prensa?ver=recientes', icono: HistoryOutlinedIcon, ayuda: 'Lo último trabajado en piezas, fotos y videos: un toque lo abre' },
      // Noticias (2026-10-12, fase 9.4; «Piezas» hasta el 2026-12-16): noticias procesadas con el prompt, notas y
      // comunicados, con estado y responsable (el registro de Awana).
      { etiqueta: 'Noticias', ruta: '/prensa?ver=noticias', icono: NewspaperOutlinedIcon, ayuda: 'Noticias y notas registradas: estado, responsable y acción sugerida' },
    ],
  },
  {
    // Mapa de relaciones (2026-10-05): todo lo conectado, como el gráfico de
    // Obsidian. Sus capas, búsqueda y enfoque van dentro del propio mapa.
    id: 'mapa',
    nombre: 'Mapa de relaciones',
    corto: 'Mapa',
    ruta: '/mapa',
    icono: HubOutlinedIcon,
    descripcion: 'Cómo se conectan documentos, proyectos, personas e instituciones.',
    opciones: [],
  },
  // El Observatorio entra por su manifiesto (Qhawana, su repositorio desde el 2026-10-22: @qillqa/qhawana/modulo).
  // Desde T3 (2026-11-29) no es una entrada del menú de trabajo: sus vistas viven en el Taller, partidas por su
  // pregunta (el catálogo de variables responde «¿qué hay?» y las vistas analíticas «¿qué significa?»). Su página
  // sigue en pie con su dirección de siempre, que es como se comparte hacia fuera.
  { ...desdeManifiesto(QHAWANA), oculto: true },
  // El kit de transmisiones entra por su manifiesto (Wayra, su repositorio: @qillqa/wayra/modulo). En E5, bajo Prensa.
  desdeManifiesto(WAYRA),
  // PDF, ofimática y conversión entran por su manifiesto (Raphi R6, 2026-10-27: @qillqa/raphi/modulo).
  desdeManifiesto(RAPHI),
  {
    id: 'directorio',
    nombre: 'Directorio institucional',
    corto: 'Directorio',
    ruta: '/directorio',
    icono: AccountBalanceOutlinedIcon,
    descripcion: 'Contactos, instituciones, autoridades y organigramas.',
    // Contactos primero (2026-10-13, Edison: «como Google Contacts y mucho mejor todavía»).
    opciones: [
      { etiqueta: 'Contactos', ruta: '/directorio', icono: BadgeOutlinedIcon, ayuda: 'Personas y autoridades: llamar, escribir, etiquetas' },
      { etiqueta: 'Nuevo contacto', ruta: '/directorio?nuevo=1', icono: PersonAddAltOutlinedIcon, accion: true, ayuda: 'Con formulario, con ayuda de la IA o desde un archivo' },
      { etiqueta: 'Instituciones', ruta: '/directorio?pestana=instituciones', icono: ApartmentOutlinedIcon },
      { etiqueta: 'Jerarquía', ruta: '/directorio?pestana=jerarquia', icono: LanOutlinedIcon, ayuda: 'Organigrama: quién depende de quién' },
      { etiqueta: 'Avance', ruta: '/directorio?pestana=avance', icono: DonutLargeOutlinedIcon, ayuda: 'Qué está implementado de cada entidad y qué falta' },
      { etiqueta: 'Vigencias', ruta: '/directorio?pestana=vigencias', icono: EventRepeatOutlinedIcon, ayuda: 'Qué tan al día está cada dato y qué actualizar primero' },
      { etiqueta: 'Distritos', ruta: '/directorio?pestana=distritos', icono: CakeOutlinedIcon, ayuda: 'Distritos con su ley de creación y aniversario' },
      { etiqueta: 'Mesas de partes', ruta: '/mesas-de-partes', icono: InboxOutlinedIcon, ayuda: 'Datos del titular y accesos para enviar documentos' },
    ],
  },
  {
    // Grabar una reunión desde el celular y leerla transcrita (2026-12-21, Fase 13, M1 paso 6).
    id: 'reuniones',
    nombre: 'Reuniones',
    corto: 'Reuniones',
    ruta: '/reuniones',
    icono: MicNoneOutlinedIcon,
    descripcion: 'Grabar una reunión con el celular y leerla transcrita.',
    roles: ['administrador', 'secretaria', 'asesor', 'diputado', 'prensa'],
    opciones: [
      { etiqueta: 'Reuniones grabadas', ruta: '/reuniones', icono: MicNoneOutlinedIcon },
      { etiqueta: 'Grabar una reunión', ruta: '/reuniones?grabar=1', icono: AddOutlinedIcon, accion: true, ayuda: 'Con el celular en la mesa; se transcribe sola' },
      { etiqueta: 'Subir un audio', ruta: '/reuniones?subir=1', icono: UploadFileOutlinedIcon, accion: true, ayuda: 'Un audio o un video ya grabado; se transcribe igual' },
    ],
  },
  {
    // Gestor de las cuentas de las mesas de partes (y otros sitios), como Google Contraseñas o
    // KeePassXC (Edison 2026-10-08). Claves cifradas; la extensión autocompleta el ingreso.
    id: 'contrasenas',
    nombre: 'Contraseñas',
    corto: 'Claves',
    ruta: '/contrasenas',
    icono: KeyOutlinedIcon,
    descripcion: 'Usuarios y claves de las mesas de partes, cifrados.',
    roles: ['administrador', 'secretaria', 'asesor', 'diputado', 'prensa'],
    opciones: [
      { etiqueta: 'Todas las cuentas', ruta: '/contrasenas', icono: KeyOutlinedIcon },
      { etiqueta: 'Agregar cuenta', ruta: '/contrasenas?nueva=1', icono: AddOutlinedIcon, accion: true },
      { etiqueta: 'Subir con ayuda de IA', ruta: '/contrasenas?yaml=1', icono: UploadFileOutlinedIcon, soloAdmin: true },
      { etiqueta: 'Importar (Google, KeePassXC)', ruta: '/contrasenas?importar=1', icono: UploadFileOutlinedIcon, soloAdmin: true },
    ],
  },
  {
    id: 'admin',
    nombre: 'Administración',
    corto: 'Admin',
    ruta: '/admin',
    icono: ManageAccountsOutlinedIcon,
    descripcion: 'Cuentas, módulos, avisos, reglas e integraciones del sistema.',
    soloAdmin: true,
    // Secciones (2026-10-18, Edison: «más ordenada y completa»): `?seccion=` en PanelAdmin.tsx.
    opciones: [
      { etiqueta: 'Centro de control', ruta: '/admin', icono: SpaceDashboardOutlinedIcon, ayuda: 'Salud del sistema, lo que pide atención, módulos y actividad' },
      { etiqueta: 'Entorno de prueba', ruta: '/admin?seccion=prueba', icono: TerminalOutlinedIcon, ayuda: 'Acceso, arranque automático y comandos para la terminal' },
      { etiqueta: 'Cuentas', ruta: '/admin?seccion=cuentas', icono: ManageAccountsOutlinedIcon, ayuda: 'Usuarios, contraseñas y datos al primer ingreso' },
      { etiqueta: 'Módulos', ruta: '/admin?seccion=modulos', icono: ToggleOnOutlinedIcon, ayuda: 'Encender y apagar módulos; la mesa de partes virtual' },
      { etiqueta: 'Aviso a todos', ruta: '/admin?seccion=avisos', icono: CampaignOutlinedIcon, ayuda: 'Un mensaje en la pantalla de todos' },
      { etiqueta: 'Reglas', ruta: '/admin?seccion=reglas', icono: BoltOutlinedIcon, ayuda: 'Lo que el sistema hace solo y las copias sugeridas' },
      { etiqueta: 'Diccionario', ruta: '/admin?seccion=diccionario', icono: SpellcheckOutlinedIcon, ayuda: 'Las palabras que el corrector acepta, y los diccionarios de los programas de la computadora' },
      { etiqueta: 'Emisores', ruta: '/admin?seccion=emisores', icono: ApartmentOutlinedIcon, ayuda: 'Quién emite los documentos: el despacho, la bancada y otras organizaciones' },
      { etiqueta: 'Integraciones', ruta: '/admin?seccion=integraciones', icono: ExtensionOutlinedIcon, ayuda: 'Trámite documentario del Congreso y OpenProject' },
      { etiqueta: 'Bot de Telegram', ruta: '/admin?seccion=bot', icono: SmartToyOutlinedIcon, ayuda: 'Estado, avisos, horarios, permisos y temas del bot' },
      { etiqueta: 'Uso', ruta: '/admin?seccion=uso', icono: InsightsOutlinedIcon, ayuda: 'Módulos más usados, aparatos, errores y el estado real de cada cuenta' },
      { etiqueta: 'Motores', ruta: '/admin?seccion=motores', icono: MemoryOutlinedIcon, ayuda: 'Los programas y modelos que usa Qillqa: probarlos, apagarlos y ver qué falta' },
      { etiqueta: 'Datos y almacenamiento', ruta: '/admin?seccion=almacenamiento', icono: StorageOutlinedIcon, ayuda: 'Cuánto ocupa cada cosa y limpiar lo que sobra, con vista previa' },
      // En prueba: solo su dueño (src/fondo.ts). Al abrirlo a todos, quitar `soloDuenoPrompts`.
      { etiqueta: 'Fondo', ruta: '/admin?seccion=fondo', icono: WallpaperOutlinedIcon, soloDuenoPrompts: true, ayuda: 'El fondo de Qillqa' },
      { etiqueta: 'Nueva cuenta', ruta: '/admin?seccion=cuentas&nueva=1', icono: PersonAddAltOutlinedIcon, accion: true, ayuda: 'Crear la cuenta de una persona del equipo' },
    ],
  },
  // Drive (2026-11-28, Edison: «un nuevo módulo solo para mí que sea mi drive»): su archivo personal, sus datos de
  // firma y su papelera. SOLO lo tiene su dueño: para el resto no existe (el servidor responde 404). Por eso no entra
  // al catálogo de módulos que se encienden y apagan en Administración: ahí lo verían los demás.
  {
    id: 'drive',
    nombre: 'Drive',
    corto: 'Drive',
    ruta: '/drive',
    icono: LockOutlinedIcon,
    descripcion: 'Su archivo personal: sus documentos de siempre, sus datos y su papelera.',
    soloDuenoPersonal: true,
    opciones: [
      { etiqueta: 'Mis archivos', ruta: '/drive', icono: FolderOutlinedIcon, ayuda: 'Su archivo personal por categorías' },
      { etiqueta: 'Mis datos', ruta: '/drive?parte=datos', icono: BadgeOutlinedIcon, ayuda: 'Con qué datos firma y sus anexos de siempre' },
      { etiqueta: 'Papelera', ruta: '/drive?parte=papelera', icono: DeleteOutlineIcon, ayuda: 'Lo que apartó; se puede restaurar' },
    ],
  },
  // Marcadores (2026-12-24, Edison: el gestor de marcadores como «un nuevo módulo que sea solo para mí»): entra por su
  // manifiesto (bookmarks: @qillqa/marcadores/modulo) y, como el Drive, solo lo tiene su dueño.
  { ...desdeManifiesto(MARCADORES), soloDuenoPersonal: true },
  // PromptLab (2026-12-31): la biblioteca personal de prompts sobre sus archivos; igual, solo de su dueño.
  { ...desdeManifiesto(PROMPTLAB), soloDuenoPersonal: true },
  // Mi perfil (2026-10-12): de la cuenta, no un módulo; se llega desde el menú de la cuenta y el chat.
  {
    id: 'cuenta',
    nombre: 'Mi cuenta',
    corto: 'Cuenta',
    ruta: '/perfil',
    icono: AccountCircleOutlinedIcon,
    descripcion: 'Su perfil: foto, nombre, celular, correo e Info.',
    oculto: true,
    opciones: [],
  },
]

export const modulo = (id: IdModulo): Modulo => MODULOS.find((m) => m.id === id)!

export const esAdmin = () => localStorage.getItem('qillqa_rol') === 'administrador'

/** ¿Es la cuenta del dueño? (la señal nació con el generador de prompts, que PromptLab reemplazó; hoy la usa el Fondo). Lo dice el servidor al entrar y al abrir la app (`/api/pegar/generador`). */
export const veGeneradorPrompts = () => localStorage.getItem('qillqa_generador_prompts') === 'si'

/** Las opciones de un módulo que la cuenta puede usar. */
export const opcionVisible = (o: Opcion) =>
  (!o.soloAdmin || esAdmin()) && (!o.soloDuenoPrompts || veGeneradorPrompts()) && (!o.soloDuenoPersonal || veEspacioPersonal())

/** Los módulos que la cuenta puede ver. */
export const modulosVisibles = () => {
  const rol = localStorage.getItem('qillqa_rol') ?? ''
  return MODULOS.filter(
    (m) =>
      !m.oculto &&
      (!m.soloAdmin || esAdmin()) &&
      // El Drive es de una sola cuenta (2026-11-28): para el resto, el módulo no existe.
      (!m.soloDuenoPersonal || veEspacioPersonal()) &&
      // Los módulos no se asignan por rol (Edison 2026-10-06: «cualquiera puede entrar a
      // cualquier módulo»); solo Administración (cuentas y claves) queda para quien administra.
      (!m.roles || m.roles.includes(rol)) &&
      // Apagado en Administración (2026-10-18): fuera del menú para todos.
      moduloActivo(m.id),
  )
}

// ¿La opción es la página actual?, y la sección de una ficha: seccion.ts (lógica pura con su prueba).
import { moduloQueReune as seccionModuloQueReune } from './seccion'
export { opcionActiva, resolverSeccion } from './seccion'

/** El módulo bajo el que se muestra la pantalla actual: el suyo, o el que la reúne si el suyo salió del menú
 *  (T3, 2026-11-29). Lo puro, con su prueba, en `seccion.ts`. */
export const moduloQueReune = (id: IdModulo, ruta: string, consulta: URLSearchParams): IdModulo =>
  seccionModuloQueReune(id, modulosVisibles(), ruta, consulta) as IdModulo

const ENV = import.meta.env as Record<string, string | undefined>

/** Lo que es otro sistema se abre en pestaña nueva, con la dirección del `.env`
 *  (nada de la entidad en el código); sin dirección, se muestra atenuado. */
export const SISTEMAS_EXTERNOS: { titulo: string; texto: string; url?: string; clave: 'tareas' | 'identidad' }[] = [
  { clave: 'tareas', titulo: 'Tareas y agenda', texto: 'Espejo opcional en OpenProject (Qillqa es la fuente).', url: ENV.VITE_URL_TAREAS },
  { clave: 'identidad', titulo: 'Identidad visual', texto: 'Colores, tipografías, plantillas y piezas gráficas.', url: ENV.VITE_URL_IDENTIDAD },
]

export const nombreDespacho = () => ENV.VITE_NOMBRE_DESPACHO || 'Entidad de demostración'

/**
 * Estado que acompaña a una navegación hecha DESDE EL MENÚ (cajón, franja,
 * barra inferior, Inicio). La bandeja lo usa para distinguir «abrí
 * Gestión documental» (todos los documentos) de «volví de un documento»
 * (recupera el filtro que tenía).
 */
export const DESDE_MENU = { state: { desdeMenu: true } } as const
