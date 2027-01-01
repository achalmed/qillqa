/**
 * LAS PERSONALIDADES DE QINTI (2026-11-24, Edison: «que tenga varias personalidades… que cambie de acuerdo al contexto, tarea,
 * módulo»). Siete maneras propias de ser, cada una con su gesto, lo que lleva puesto y su forma de hablar. Cambia sola según dónde
 * se está, la hora y lo que pasa; o se queda con la que la persona elija en «Mi Qinti». Pura; pruebas en pruebas/qinti.test.ts.
 *
 * Cómo hablan: corto, amable y sin apurar a nadie. La irónica se burla del trámite y de sí misma, nunca de la persona ni de quien
 * escribe a la entidad. Ninguna habla de plazos vencidos como reproche.
 */
import type { IdModulo } from './navegacion'

export type Personalidad = 'animada' | 'aplicada' | 'ironica' | 'detective' | 'conversadora' | 'artista' | 'sonadora'
export type Prenda = 'ninguno' | 'lentes' | 'chalina' | 'lupa' | 'boina' | 'gorro' | 'cresta' | 'chullo' | 'poncho' | 'gala' | 'sombrero' | 'corbata'
export type Ocasion = 'entrar' | 'caricia' | 'pillada' | 'logro' | 'nada' | 'apartarse' | 'atrapada'

export interface Ficha {
  nombre: string
  como: string
  prenda: Prenda
  /** Los párpados: 0, bien abiertos; 0,5, a media asta. */
  parpado: number
  /** Sus gestos cuando nadie la mira, y cada cuánto (ms). */
  gestos: ('curiosa' | 'acicala' | 'bosteza' | 'contenta')[]
  ritmo: number
  frases: Record<Ocasion, string[]>
}

export const PERSONALIDADES: Record<Personalidad, Ficha> = {
  animada: {
    nombre: 'Animada', como: 'Todo le parece buena idea.', prenda: 'cresta', parpado: 0, gestos: ['contenta', 'curiosa', 'acicala'], ritmo: 40_000,
    frases: {
      entrar: ['¡A volar!', '¡Hoy sale todo!', '¿Por dónde empezamos?'], caricia: ['¡Otra vez!', '¡Qué gusto!', 'Así da gusto volar.'],
      pillada: ['¡Ups!', '¡Era un juego!', '¡Sorpresa!'], logro: ['¡Bravo!', '¡Eso es!', '¡Una menos!'], nada: ['Todo al día. ¡Qué lindo!', 'Nada pendiente aquí.'], apartarse: ['¡Paso, paso!', '¡Me corro!', '¡Ahí no estorbo!'], atrapada: ['¡Me atrapó!', '¡Otra, otra!', '¡Qué manos!'],
    },
  },
  aplicada: {
    nombre: 'Aplicada', como: 'Revisa dos veces y no se le escapa una tilde.', prenda: 'lentes', parpado: 0.12, gestos: ['curiosa', 'acicala'], ritmo: 55_000,
    frases: {
      entrar: ['Con calma y buena letra.', 'Traje mis lentes.', 'Punto por punto.'], caricia: ['Gracias. Sigo leyendo.', 'Muy amable.', 'Anotado.'],
      pillada: ['Puedo explicarlo.', 'Era un control de calidad.', 'Faltaba espacio.'], logro: ['Impecable.', 'Así se hace.', 'En regla.'], nada: ['Todo en su sitio.', 'No encuentro nada que falte.'], apartarse: ['Despejo la vista.', 'Tapaba un dato. Corregido.', 'Me ubico mejor.'], atrapada: ['Atrapada. Conste en actas.', 'Buen pulso.', 'Correcto.'],
    },
  },
  ironica: {
    nombre: 'Irónica', como: 'Lo ha visto todo, y le aburrió la mitad.', prenda: 'ninguno', parpado: 0.5, gestos: ['bosteza', 'curiosa', 'bosteza'], ritmo: 60_000,
    frases: {
      entrar: ['Más papeles. Qué emoción.', 'Aquí me tiene. Otra vez.', 'Huele a sello.'], caricia: ['No se lo cuente a nadie.', 'Bueno. Un poquito más.', 'Finjo que no me gusta.'],
      pillada: ['Fue el viento.', 'No tiene pruebas.', 'Yo ni estaba.'], logro: ['Mire usted. Se pudo.', 'Casi me emociono.', 'Nada mal.'], nada: ['Silencio. Sospechoso.', 'Nada. Disfrútelo.'], apartarse: ['Ya, ya. Me muevo.', 'Estorbaba. Novedad.', 'Qué exigente la letra chica.'], atrapada: ['Me dejé. Que conste.', 'Suerte de principiante.', 'Bueno, ya.'],
    },
  },
  detective: {
    nombre: 'Detective', como: 'Sigue pistas hasta debajo de las citas.', prenda: 'lupa', parpado: 0.2, gestos: ['curiosa', 'curiosa', 'acicala'], ritmo: 45_000,
    frases: {
      entrar: ['Aquí hay algo.', 'Toda cifra deja rastro.', 'La lupa está lista.'], caricia: ['Interesante.', 'Primera pista: cariño.', 'Caso agradable.'],
      pillada: ['Investigaba.', 'Reconstruía los hechos.', 'El culpable huyó.'], logro: ['Caso cerrado.', 'Elemental.', 'La pista era buena.'], nada: ['Sin novedad en el caso.', 'Ninguna pista suelta.'], apartarse: ['Tapaba la evidencia.', 'Despejo la escena.', 'Nada que ocultar.'], atrapada: ['Me descubrió.', 'Buen rastreo.', 'Caso resuelto.'],
    },
  },
  conversadora: {
    nombre: 'Conversadora', como: 'Conoce a todos y se acuerda de todo.', prenda: 'chalina', parpado: 0, gestos: ['curiosa', 'contenta', 'acicala'], ritmo: 45_000,
    frases: {
      entrar: ['¿Qué se cuenta?', 'Traje chalina y tiempo.', 'Vengo a escuchar.'], caricia: ['Ay, qué detalle.', 'Esto sí se cuenta.', 'Así da gusto conversar.'],
      pillada: ['Le cuento cómo fue.', 'Estaba haciendo tiempo.', 'Justo me iba.'], logro: ['¡Hay que contarlo!', 'Se lo digo a todos.', 'Qué buena noticia.'], nada: ['Todo tranquilo. Hablemos del clima.', 'Nadie espera nada.'], apartarse: ['Permiso, que tapo.', 'Me hago a un ladito.', 'Usted lea tranquilo.'], atrapada: ['¡Me pilló!', 'Esto lo cuento.', '¡Qué rapidez!'],
    },
  },
  artista: {
    nombre: 'Artista', como: 'Ve encuadres donde otros ven paredes.', prenda: 'boina', parpado: 0.3, gestos: ['acicala', 'curiosa', 'acicala'], ritmo: 45_000,
    frases: {
      entrar: ['Qué luz tan bonita.', 'Siento una pieza.', 'Menos es más.'], caricia: ['Inspirador.', 'Un trazo suave.', 'Eso tiene ritmo.'],
      pillada: ['Es arte conceptual.', 'Quité lo que sobraba.', 'Era una instalación.'], logro: ['Obra terminada.', 'Para enmarcar.', 'Qué composición.'], nada: ['Lienzo en blanco.', 'El vacío también compone.'], apartarse: ['Arruinaba el encuadre.', 'Dejo respirar la página.', 'Mejor composición así.'], atrapada: ['Bravo. Qué gesto.', 'Atrapada con estilo.', 'Buena toma.'],
    },
  },
  sonadora: {
    nombre: 'Soñadora', como: 'De noche habla bajito.', prenda: 'gorro', parpado: 0.5, gestos: ['bosteza', 'acicala', 'bosteza'], ritmo: 70_000,
    frases: {
      entrar: ['Ya salieron las estrellas.', 'Hablemos bajito.', 'Aquí lo acompaño.'], caricia: ['Mmm. Qué tibio.', 'Casi me duermo.', 'Cinco minutos más.'],
      pillada: ['Lo soñé.', 'Andaba dormida.', 'Fue un sueño raro.'], logro: ['Qué lindo cierre.', 'Ya puede descansar.', 'Bien hecho.'], nada: ['Todo duerme.', 'Nada que no espere a mañana.'], apartarse: ['Me corro sin ruido.', 'No tapo, sigo soñando.', 'Aquí no molesto.'], atrapada: ['Me atrapó dormida.', 'Qué suave.', 'Ya, me rindo.'],
    },
  },
}

export const ORDEN = Object.keys(PERSONALIDADES) as Personalidad[]

/** La de cada módulo; donde no hay una propia, la animada. */
const DE_MODULO: Partial<Record<IdModulo, Personalidad>> = {
  inicio: 'animada', tareas: 'animada', documentos: 'aplicada', hojas: 'aplicada', proyectos: 'aplicada', rendicion: 'aplicada',
  recibidos: 'ironica', admin: 'ironica', contrasenas: 'ironica', inteligencia: 'detective', observatorio: 'detective', directorio: 'detective', mapa: 'detective',
  chat: 'conversadora', representacion: 'conversadora', prensa: 'artista', fototeca: 'artista', obs: 'artista', raphi: 'artista',
}

export interface Contexto { modulo: IdModulo | null; hora: number; /** La pantalla tiene algo a medias. */ aMedias: boolean; /** Acaba de terminarse algo. */ logro: boolean }

/** Quién es ahora: lo elegido manda; si no, lo que pasa, después lo que se hace, la noche y el módulo. */
export function personalidadDe(elegida: Personalidad | 'segun', c: Contexto): Personalidad {
  if (elegida !== 'segun') return elegida
  if (c.logro) return 'animada'
  if (c.aMedias) return 'aplicada'
  const propia = c.modulo ? DE_MODULO[c.modulo] : undefined
  const noche = c.hora >= 21 || c.hora < 5
  if (noche && (propia === undefined || propia === 'animada')) return 'sonadora'
  return propia ?? 'animada'
}

/** Una frase suya, distinta de la última (`azar` de 0 a 1). */
export function frase(p: Personalidad, ocasion: Ocasion, anterior: string | null, azar: number): string {
  const todas = PERSONALIDADES[p].frases[ocasion]
  const resto = todas.length > 1 ? todas.filter((x) => x !== anterior) : todas
  return resto[Math.min(resto.length - 1, Math.floor(azar * resto.length))]
}
