import { createTheme } from '@mui/material/styles'
import { barraSutilGlobal } from '@qillqa/tiqsi'
import { ventanaZen } from '@qillqa/tiqsi/ventana'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined'
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined'
import { createElement } from 'react'
import { MODO as MODO_ACTUAL, PALETA as PALETA_ACTUAL, PALETA_OSCURA, TEMA, paletaDe, type Paleta } from './paleta'
import type { Modo } from './apariencia'
import { ESCALA, OBJETIVO, PESO, RADIO } from './diseno'

// Celular y tableta, más compactos (Edison 2026-10-06: «los elementos deberían
// ser un poco más pequeños… hay botones muy grandes o elementos que ocupan casi
// todo el espacio»). CEL = teléfono; TAB = teléfono y tableta. Los campos de
// texto NO bajan de 16 px en el celular (el iPhone acercaría la página).
const CEL = '@media (max-width: 599.95px)'
const TAB = '@media (max-width: 899.95px)'
// TACTIL = cualquier pantalla que se maneja con el dedo (celular, tableta, laptop táctil), sin importar su ancho
// (2026-11-13, Edison: «trabajar desde el celular fue horrible»). Va DESPUÉS de TAB en cada regla: donde hay dedos,
// los controles crecen hasta el objetivo táctil (OBJETIVO.tactil, WCAG 2.5.5, Material y Apple: 44 a 48 px).
const TACTIL = '@media (pointer: coarse)'

/** Un velo del tono al 10 % con el texto del tono: la pastilla tenue de todo el sistema. */
const pastilla = (tono: string) => ({ backgroundColor: `${tono}1A`, color: tono, '& .MuiChip-deleteIcon': { color: `${tono}99`, '&:hover': { color: tono } } })

// Rediseño tipo macOS (Edison 2026-10-19; docs/plataforma/rediseno-macos.md): tipografía del
// sistema, fondo gris claro y superficies blancas, radios de 8–12 px, sombras muy suaves, un solo
// acento (la tinta) y color solo donde dice algo. La paleta vive en paleta.ts con su porqué; aquí
// solo se conecta a MUI y se fija el aspecto por defecto de cada pieza, para que la mayoría de
// pantallas cambie sin tocarlas. La apariencia (clara u oscura) ya viene resuelta en PALETA
// (apariencia.ts): aquí solo se declara el `mode` para que MUI ajuste lo suyo (sombras, rellenos
// por omisión, el contraste de los colores de componente).
/** El tema de MUI para una paleta: el de la página (`tema`) y el oscuro (`temaOscuro`), que el anfitrión da a lo que
 *  se muestra oscuro en los dos modos (la Mediateca, el kit de transmisiones; Edison 2026-10-27). */
export function crearTema(PALETA: Paleta, MODO: Modo) {
  return createTheme({
    palette: {
      mode: MODO === 'oscuro' ? 'dark' : 'light',
      primary: { main: PALETA.primario, light: PALETA.primarioClaro, dark: PALETA.primarioOscuro, contrastText: PALETA.sobrePrimario },
      secondary: { main: PALETA.secundario },
      warning: { light: PALETA.avisoClaro, main: PALETA.aviso, dark: PALETA.avisoOscuro, contrastText: PALETA.sobrePrimario },
      error: { main: PALETA.error },
      success: { main: PALETA.exito },
      info: { main: PALETA.info },
      background: { default: PALETA.fondo, paper: PALETA.superficie },
      text: { primary: PALETA.texto, secondary: PALETA.textoSecundario, disabled: PALETA.textoTenue },
      divider: PALETA.borde,
      action: { hover: PALETA.velo, selected: PALETA.veloMedio, focus: PALETA.focoVelo },
    },
    typography: {
      // La letra del aparato: SF en Apple, Segoe en Windows, Roboto en Android; Inter si está.
      fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Inter, "Helvetica Neue", Arial, sans-serif',
      // El «medio» de MUI (500) no está en la escala: lo usan por omisión la cabecera de tabla, el subtítulo de lista, el
      // título de un Alert y otras piezas que no pasan por el tema. Va al peso destacado (2026-11-13, la auditoría lo
      // encontró en la Mediateca).
      fontWeightMedium: PESO.destacado,
      // Jerarquía de títulos ÚNICA (Edison 2026-09-05; ver componentes/Estilo.tsx):
      //   h6        → título de sección (Datos del documento, 1.6 Cuerpo…)
      //   subtitle2 → subtítulo dentro de una sección (Documentos adjuntos)
      //   caption   → rótulos, ayudas y notas
      // La jerarquía la dan el peso y el tamaño, nunca el color.
      h5: { fontSize: ESCALA.titulo, fontWeight: PESO.titulo, letterSpacing: '-0.015em', lineHeight: 1.25 },
      h6: { fontSize: ESCALA.destacado, fontWeight: PESO.destacado, letterSpacing: '-0.005em', lineHeight: 1.35 },
      subtitle1: { fontSize: ESCALA.base, fontWeight: PESO.destacado, lineHeight: 1.4 },
      // Sin mayúsculas sostenidas (2026-11-08, Edison: «nada en mayúsculas sostenidas»): el rótulo se distingue por el peso
      // y el color tenue, en caja de oración. `overline` también (lo usaban rótulos de la Mesa de Partes).
      subtitle2: {
        fontSize: ESCALA.nota,
        fontWeight: PESO.destacado,
        letterSpacing: '0',
        textTransform: 'none',
        color: PALETA.textoSecundario,
        lineHeight: 1.4,
      },
      overline: { fontSize: ESCALA.pequeno, fontWeight: PESO.destacado, letterSpacing: '0', textTransform: 'none', lineHeight: 1.6 },
      caption: { fontSize: ESCALA.pequeno, lineHeight: 1.4 },
      // body1 y body2 del celular: ver MuiCssBaseline (2026-10-19). Puestos aquí, su regla de medios
      // ganaba a cualquier `fontSize` de `sx` y todo texto pequeño del teléfono salía a 14,4 px.
      // Botones en caja de oración (no MAYÚSCULAS): más sobrio y legible.
      button: { fontWeight: PESO.destacado, letterSpacing: '0', textTransform: 'none' },
    },
    // La unidad de los `borderRadius: n` del código (n × 4): 2 = 8 px, 2.5 = 10, 3 = 12.
    shape: { borderRadius: 4 },
    components: {
      // Superficies planas: el orden lo dan el espacio y los títulos, no las
      // sombras ni las cajas (Edison 2026-09-05: «demasiadas cajas y
      // separadores»). Lo que necesita borde lo pide con variant="outlined".
      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          rounded: { borderRadius: RADIO.tarjeta },
          outlined: { borderColor: PALETA.borde },
          // Lo que flota (menús, ayudas) lleva la sombra suave y un borde fino, no la sombra de MUI.
          elevation1: { boxShadow: PALETA.sombra },
          elevation2: { boxShadow: PALETA.sombra },
          elevation3: { boxShadow: PALETA.sombra },
          elevation4: { boxShadow: PALETA.sombra },
          elevation8: { boxShadow: PALETA.sombra, border: `1px solid ${PALETA.borde}` },
        },
      },
      // La barra de arriba: clara, con el texto en tinta y una línea fina abajo (antes, vino macizo).
      MuiAppBar: {
        defaultProps: { color: 'inherit', elevation: 0 },
        styleOverrides: {
          root: { backgroundColor: PALETA.barra, color: PALETA.texto, borderBottom: `1px solid ${PALETA.borde}`, backdropFilter: 'saturate(180%) blur(12px)' },
        },
      },
      // Botones: UN solo aspecto en todo el sistema (Edison 2026-10-12). El relleno es la tinta y
      // marca la acción principal; el delineado, borde fino y texto en tinta; nunca en color.
      MuiButton: {
        defaultProps: { disableElevation: true },
        variants: [
          {
            props: { variant: 'outlined', color: 'inherit' },
            style: {
              color: PALETA.texto,
              borderColor: PALETA.bordeFuerte,
              '&:hover': { borderColor: PALETA.textoTenue, backgroundColor: PALETA.primarioSuave },
            },
          },
        ],
        styleOverrides: {
          // Al apretarlo cede un poco (2026-12-13): el botón responde antes de que llegue el resultado.
          root: { borderRadius: RADIO.control, [TAB]: { fontSize: ESCALA.nota, minHeight: 32, padding: '4px 12px' }, [TACTIL]: { minHeight: 40, padding: '6px 14px' },
            transition: 'background-color .18s, border-color .18s, color .18s, box-shadow .18s, transform .12s',
            '&:active:not(.Mui-disabled)': { transform: 'scale(.97)' },
            '@media (prefers-reduced-motion: reduce)': { '&:active:not(.Mui-disabled)': { transform: 'none' } } },
          outlined: { borderColor: PALETA.bordeFuerte, '&:hover': { borderColor: PALETA.textoTenue, backgroundColor: PALETA.primarioSuave } },
          outlinedPrimary: { color: PALETA.primario },
          text: { '&:hover': { backgroundColor: PALETA.primarioSuave } },
          // El botón chico, nunca por debajo de 24 px (WCAG 2.5.8; MUI lo dejaba en 23 en el escritorio).
          // El grande, en el paso de 16 px: MUI lo dejaba en 15 (0,9375rem), fuera de la escala (2026-11-14).
          sizeLarge: { fontSize: ESCALA.destacado },
          sizeSmall: { minHeight: OBJETIVO.minimo, [TAB]: { fontSize: ESCALA.pequeno, minHeight: 28, padding: '2px 8px' }, [TACTIL]: { fontSize: ESCALA.nota, minHeight: 36, padding: '4px 10px' } },
          startIcon: { [TAB]: { marginRight: 6, '& > *:nth-of-type(1)': { fontSize: 18 } } },
          endIcon: { [TAB]: { marginLeft: 6, '& > *:nth-of-type(1)': { fontSize: 18 } } },
        },
      },
      // El botón flotante (el del chat y el de cada módulo): tinta con sombra suave.
      // Von Restorff (2026-11-13, Edison): el botón flotante de navegación es blanco con sombra, no relleno de tinta;
      // así la única acción rellena de la pantalla sigue siendo la principal. Un Fab color="primary" queda relleno.
      MuiFab: {
        styleOverrides: {
          root: {
            boxShadow: PALETA.sombraFlotante, '&:hover': { boxShadow: PALETA.sombraFlotante },
            '&:not(.MuiFab-primary):not(.MuiFab-secondary)': {
              backgroundColor: PALETA.superficie, color: PALETA.texto, border: `1px solid ${PALETA.borde}`,
              '&:hover': { backgroundColor: PALETA.superficieTenue },
              '&:active': { backgroundColor: PALETA.superficieMedia },
            },
          },
        },
      },
      MuiIconButton: { styleOverrides: { root: { borderRadius: RADIO.control, minWidth: OBJETIVO.minimo, minHeight: OBJETIVO.minimo, [TAB]: { padding: 6 }, [TACTIL]: { padding: 8, minWidth: 40, minHeight: 40 } }, sizeSmall: { [TAB]: { padding: 4 }, [TACTIL]: { padding: 8, minWidth: 36, minHeight: 36 } } } },
      MuiToggleButtonGroup: { styleOverrides: { root: { backgroundColor: PALETA.superficieMedia, borderRadius: RADIO.control, padding: 2, gap: 2 } } },
      // El selector segmentado de macOS: fondo gris, el elegido en blanco con sombra suave.
      MuiToggleButton: {
        styleOverrides: {
          root: {
            border: 'none', borderRadius: `${RADIO.pequeno}px !important`, color: PALETA.textoSecundario, textTransform: 'none', fontWeight: PESO.normal,
            // Ley de Fitts (WCAG 2.5.8): el segmento mide al menos 28 px de alto, nunca menos de 24.
            padding: '3px 10px', minHeight: 28, minWidth: 28, fontSize: ESCALA.nota, [TAB]: { padding: '3px 10px', fontSize: ESCALA.pequeno }, [TACTIL]: { padding: '6px 12px', minHeight: 36, minWidth: 40, fontSize: ESCALA.nota },
            '&.Mui-selected': { backgroundColor: PALETA.superficie, color: PALETA.texto, fontWeight: PESO.destacado, boxShadow: '0 1px 2px rgba(0,0,0,.12)', '&:hover': { backgroundColor: PALETA.superficie } },
            '&.MuiToggleButtonGroup-grouped': { margin: 0 },
            '&:hover': { backgroundColor: PALETA.velo },
          },
        },
      },
      // Pastillas: la neutra en gris claro; las de color, un velo del tono con el texto del tono
      // (nunca relleno con texto blanco); la delineada, borde fino.
      MuiChip: {
        styleOverrides: {
          root: { fontWeight: PESO.destacado, [TAB]: { fontSize: ESCALA.pequeno } },
          filled: { backgroundColor: PALETA.superficieMedia, color: PALETA.texto },
          outlined: { borderColor: PALETA.bordeFuerte },
          sizeSmall: { height: OBJETIVO.minimo, [TACTIL]: { height: 28 } },
          colorPrimary: { '&.MuiChip-filled': { backgroundColor: PALETA.primario, color: PALETA.sobrePrimario }, '&.MuiChip-outlined': { color: PALETA.texto, borderColor: PALETA.bordeFuerte } },
          colorSecondary: { '&.MuiChip-filled': pastilla(PALETA.secundario) },
          colorWarning: { '&.MuiChip-filled': pastilla(PALETA.aviso), '&.MuiChip-outlined': { color: PALETA.avisoOscuro, borderColor: PALETA.avisoBorde } },
          colorError: { '&.MuiChip-filled': pastilla(PALETA.error), '&.MuiChip-outlined': { color: PALETA.error, borderColor: `${PALETA.error}66` } },
          colorSuccess: { '&.MuiChip-filled': pastilla(PALETA.exito), '&.MuiChip-outlined': { color: PALETA.exito, borderColor: PALETA.exitoBorde } },
          colorInfo: { '&.MuiChip-filled': pastilla(PALETA.info), '&.MuiChip-outlined': { color: PALETA.info, borderColor: `${PALETA.info}66` } },
        },
      },
      MuiTextField: { defaultProps: { size: 'small' } },
      // Campos: borde fino, radio 8 y el foco en el azul del sistema.
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: RADIO.control,
            '& .MuiOutlinedInput-notchedOutline': { borderColor: PALETA.bordeFuerte },
            '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: PALETA.textoTenue },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: PALETA.acento, borderWidth: 1.5 },
          },
        },
      },
      MuiFilledInput: { styleOverrides: { root: { borderRadius: RADIO.control, backgroundColor: PALETA.superficieMedia } } },
      MuiInputLabel: { styleOverrides: { root: { '&.Mui-focused': { color: PALETA.acento } } } },
      // WCAG 1.4.1 (2026-11-12): el azul del enlace contra el texto da 2,9:1 (clara) y 2,3:1 (oscura), menos de los 3:1 que
      // bastarían para distinguirlo solo por el color; por eso va siempre subrayado, con un trazo tenue que no pesa.
      MuiLink: { defaultProps: { underline: 'always' }, styleOverrides: { root: { color: PALETA.acento, textDecorationColor: `${PALETA.acento}66`, textUnderlineOffset: '0.15em', '&:hover': { textDecorationColor: PALETA.acento } } } },
      MuiAccordion: {
        defaultProps: { disableGutters: true, elevation: 0 },
        styleOverrides: {
          root: { '&::before': { display: 'none' }, background: 'transparent' },
        },
      },
      MuiDivider: { styleOverrides: { root: { borderColor: PALETA.borde } } },
      // Revisión de tamaños (Edison 2026-10-01: «ni interfaces excesivamente
      // grandes ni elementos comprimidos»): barras de 48 px en todas las
      // pantallas, menús y ayudas en la letra del resto de la interfaz, pestañas compactas.
      MuiToolbar: { defaultProps: { variant: 'dense' } },
      MuiMenu: { styleOverrides: { paper: { borderRadius: RADIO.tarjeta, boxShadow: PALETA.sombraFlotante, border: `1px solid ${PALETA.borde}` }, list: { padding: 4 } } },
      MuiMenuItem: { styleOverrides: { root: { fontSize: ESCALA.base, minHeight: 34, [TACTIL]: { minHeight: 48 }, borderRadius: RADIO.pequeno, margin: '0 0', '&.Mui-selected': { backgroundColor: PALETA.primarioSuave } } } },
      MuiListItemButton: { styleOverrides: { root: { [TACTIL]: { minHeight: 44 }, '&.Mui-selected': { backgroundColor: PALETA.primarioSuave, '&:hover': { backgroundColor: PALETA.veloFuerte } } } } },
      // Ayudas y avisos flotantes: la tinta con su texto de contraste (en la oscura, claro sobre casi blanco).
      MuiTooltip: { styleOverrides: { tooltip: { fontSize: ESCALA.pequeno, fontWeight: PESO.normal, lineHeight: 1.4, backgroundColor: PALETA.texto, color: PALETA.sobrePrimario, borderRadius: RADIO.pequeno } } },
      MuiTab: { styleOverrides: { root: { textTransform: 'none', minHeight: 36, fontWeight: PESO.normal, color: PALETA.textoSecundario, '&.Mui-selected': { color: PALETA.texto, fontWeight: PESO.destacado }, [TAB]: { minWidth: 0, padding: '6px 10px', fontSize: ESCALA.nota }, [TACTIL]: { minHeight: 44 } } } },
      // Las burbujas de número, en el peso de destacar y nunca por debajo de la escala.
      MuiBadge: { styleOverrides: { badge: { fontWeight: PESO.destacado, fontSize: ESCALA.pequeno } } },
      MuiTabs: { styleOverrides: { root: { minHeight: 36, [TACTIL]: { minHeight: 44 } }, indicator: { height: 2, borderRadius: 2, backgroundColor: PALETA.primario } } },
      MuiBottomNavigation: { styleOverrides: { root: { backgroundColor: PALETA.superficie } } },
      MuiBottomNavigationAction: { styleOverrides: { root: { color: PALETA.textoTenue, '&.Mui-selected': { color: PALETA.primario } } } },
      // Avisos: una tarjeta blanca de borde fino con el icono en el tono (nada de fondos pastel ni
      // franjas laterales). Sin triángulos: el aviso es un círculo con «!», como en macOS.
      MuiAlert: {
        defaultProps: {
          iconMapping: {
            success: createElement(CheckCircleOutlineIcon, { fontSize: 'inherit' }),
            info: createElement(InfoOutlinedIcon, { fontSize: 'inherit' }),
            warning: createElement(ErrorOutlineIcon, { fontSize: 'inherit' }),
            error: createElement(CancelOutlinedIcon, { fontSize: 'inherit' }),
          },
        },
        styleOverrides: {
          root: {
            borderRadius: RADIO.tarjeta,
            [TAB]: { padding: '2px 10px', fontSize: ESCALA.nota },
            // Las acciones de un aviso son botones del sistema, no del color del texto.
            '& .MuiButton-text.MuiButton-colorInherit': { color: PALETA.texto },
          },
          standard: { backgroundColor: PALETA.superficie, color: PALETA.texto, border: `1px solid ${PALETA.borde}` },
          icon: { [TAB]: { marginRight: 8, padding: '6px 0', fontSize: 20 } },
          message: { [TAB]: { padding: '6px 0' } },
          standardWarning: { '& .MuiAlert-icon': { color: PALETA.aviso } },
          standardError: { '& .MuiAlert-icon': { color: PALETA.error } },
          standardInfo: { '& .MuiAlert-icon': { color: PALETA.info } },
          standardSuccess: { '& .MuiAlert-icon': { color: PALETA.exito } },
          // Los avisos flotantes (variant="filled", en Snackbar): todos en tinta con el icono en su tono,
          // nunca un relleno de color con texto blanco (2026-10-19).
          filled: { backgroundColor: PALETA.texto, color: PALETA.sobrePrimario, '& .MuiAlert-icon': { opacity: 1 }, '& .MuiAlert-action': { color: PALETA.sobrePrimario },
            // Su botón, claro sobre la tinta: con el color de los avisos blancos no se veía (2027-01-01).
            '& .MuiButton-text.MuiButton-colorInherit': { color: PALETA.sobrePrimario } },
          filledInfo: { backgroundColor: PALETA.texto, color: PALETA.sobrePrimario },
          filledSuccess: { backgroundColor: PALETA.texto, '& .MuiAlert-icon': { color: PALETA.exito } },
          filledWarning: { backgroundColor: PALETA.texto, '& .MuiAlert-icon': { color: PALETA.aviso } },
          filledError: { backgroundColor: PALETA.texto, '& .MuiAlert-icon': { color: PALETA.error } },
        },
      },
      // Ventanas «tipo Zen Browser» en todo el sistema (Edison 2026-11-12): marco flotante, fondo atenuado y desenfocado,
      // barra de arriba con el título y la X, contenido con su propio desplazamiento, acciones discretas; pantalla completa
      // en el celular salvo las chicas, que siguen como hoja inferior. Vive en Tiqsi web (`ventana.tsx`) para que la
      // cáscara de un módulo que corre solo se vea igual.
      ...ventanaZen(PALETA, { oscuro: MODO === 'oscuro' }),
      MuiDrawer: { styleOverrides: { paper: { borderRight: `1px solid ${PALETA.borde}`, boxShadow: PALETA.sombraFlotante } } },
      // Ayudas y menús emergentes: nunca más anchos que la pantalla.
      MuiPopover: { styleOverrides: { paper: { borderRadius: RADIO.tarjeta, boxShadow: PALETA.sombraFlotante, border: `1px solid ${PALETA.borde}`, [CEL]: { maxWidth: 'calc(100vw - 16px)' } } } },
      // En la tableta táctil la barra inferior también está (Marco.tsx): un aviso flotante sube sobre ella aunque su página
      // lo ponga a 24 px del borde en ese ancho.
      // En el celular, igual (2026-12-13, la barra flotante): todo aviso de abajo sale por encima de la cápsula; el `sx` de
      // quien lo pinta sigue mandando.
      MuiSnackbar: { styleOverrides: (() => {
        const sobreLaBarra = { '@media (max-width: 599.95px)': { bottom: 'calc(var(--qillqa-barra-inferior, 0px) + 8px)' } }
        return {
          root: { '@media (pointer: coarse) and (min-width: 600px) and (max-width: 899.95px)': { bottom: 'calc(var(--qillqa-barra-inferior, 0px) + 16px) !important' } },
          anchorOriginBottomCenter: sobreLaBarra, anchorOriginBottomLeft: sobreLaBarra, anchorOriginBottomRight: sobreLaBarra,
        }
      })() },
      // El aviso: una cápsula oscura que flota (sombra, sin borde), con su acción a la derecha.
      MuiSnackbarContent: { styleOverrides: { root: { backgroundColor: PALETA.texto, color: PALETA.sobrePrimario, borderRadius: 14, boxShadow: PALETA.sombraFlotante, padding: '4px 8px 4px 16px', minHeight: 44, flexWrap: 'nowrap' }, action: { paddingLeft: 12, marginRight: 0 } } },
      MuiLinearProgress: { styleOverrides: { root: { borderRadius: 2, backgroundColor: PALETA.superficieMedia }, bar: { borderRadius: 2 } } },
      MuiSkeleton: { defaultProps: { animation: 'wave' }, styleOverrides: { root: { backgroundColor: PALETA.superficieMedia } } },
      MuiCheckbox: { styleOverrides: { root: { color: PALETA.bordeFuerte } } },
      // La perilla de un deslizador, de 20 px aunque el deslizador sea chico (Ley de Fitts; antes 12 px).
      MuiSlider: { styleOverrides: { thumb: { width: 20, height: 20 }, sizeSmall: { '& .MuiSlider-thumb': { width: 20, height: 20 } } } },
      MuiRadio: { styleOverrides: { root: { color: PALETA.bordeFuerte } } },
      MuiSwitch: {
        styleOverrides: {
          switchBase: { '&.Mui-checked': { color: '#fff' }, '&.Mui-checked + .MuiSwitch-track': { backgroundColor: PALETA.exito, opacity: 1 } },
          track: { backgroundColor: PALETA.bordeFuerte, opacity: 1 },
        },
      },
      // Safari del iPhone acerca la página al tocar un campo con letra < 16 px:
      // en el celular los campos usan 16 px y la página no salta.
      // El campo «Hora» (2026-10-18, Edison: «el ícono del reloj tapa la hora, se ve 03:0(»): la hora
      // tiene un ancho mínimo para «12:00 p. m.» y el reloj queda FUERA del texto, pegado a la derecha.
      MuiInputBase: {
        styleOverrides: {
          input: {
            '@media (max-width: 599.95px)': { fontSize: 16 },
            // También en la tableta y la laptop táctil: el iPad acerca la página igual que el iPhone.
            [TACTIL]: { fontSize: 16 },
            '&[type="time"]': { minWidth: '6.6em', paddingRight: 4 },
            '&[type="time"]::-webkit-calendar-picker-indicator': { marginLeft: 4, padding: 0, flexShrink: 0 },
            '&[type="time"]::-webkit-datetime-edit': { overflow: 'visible' },
          },
        },
      },
      // Barras de desplazamiento (Edison 2026-10-13: «en un aplicativo Android no aparecen»; 2026-11-09: «cada columna
      // con su propia barra, sutil»). En el celular no se dibujan; en escritorio, una barra fina y discreta para TODO
      // contenedor con su propia barra. `pointer: coarse` ya no las oculta: en una laptop táctil también se cumple.
      MuiCssBaseline: {
        styleOverrides: {
          // Celular: body1 y body2 un punto más chicos. Como estilo global (y no como variante del tema)
          // para que un `fontSize` puesto por `sx` siga mandando: la clase de `sx` se inserta después y gana.
          '.MuiTypography-body1': { [CEL]: { fontSize: ESCALA.base, lineHeight: 1.45 } },
          '.MuiTypography-body2': { [CEL]: { fontSize: ESCALA.nota } },
          // Sin «barrita de escribir» donde no se escribe (2026-11-24, Edison): con la navegación con cursor del navegador (F7)
          // aparecía en botones, tarjetas y títulos. Se oculta en toda la web y vuelve en los campos y editores; `:where` deja
          // la especificidad en cero, así el cursor propio de un editor sigue mandando.
          // `overscroll-behavior-y: contain` (2026-12-14, Edison, sobre el táctil en el celular): corta el rebote elástico
          // y el «tirar para recargar» de la página, que disparaban recargas y saltos al desplazar rápido; se siente como app.
          'body': { caretColor: 'transparent', backgroundColor: 'transparent', overscrollBehaviorY: 'contain' },
          // El fondo: el gris de siempre, con la luz de componentes/Fondo.tsx por detrás de todo (2026-11-24).
          'html': { backgroundColor: PALETA.fondo, overscrollBehaviorY: 'contain' },
          // index.html pinta el body oscuro mientras arranca, con más especificidad: taparía el fondo.
          'html[data-tema] body': { background: 'transparent' },
          '@media print': { '[data-fondo]': { display: 'none' } },
          // Las letras que Qinti se comió (componentes/qinti/travesuras.ts): no se borran, dejan de verse.
          '::highlight(qinti-comidas)': { color: 'transparent' },
          ':where(input, textarea, [contenteditable]:not([contenteditable="false"]))': { caretColor: 'auto' },
          // La barra nativa, fina y tenue; ninguna en el celular ni sin ratón (`barraSutilGlobal` de Tiqsi web, 2026-11-09).
          ...barraSutilGlobal(PALETA),
          'a': { color: PALETA.acento },
          // Un enlace dentro de un texto corrido, subrayado (WCAG 1.4.1); los que hacen de botón o de tarjeta no.
          'p a:not([class]), li a:not([class]), .MuiTypography-root a:not([class])': { textDecoration: 'underline', textDecorationColor: `${PALETA.acento}66`, textUnderlineOffset: '0.15em' },
          // Foco visible con el teclado (WCAG 2.4.7, 2026-11-12): un anillo del azul del sistema en todo lo que se pulsa;
          // con el ratón no aparece (`:focus-visible`). Los campos ya marcan su foco con el borde azul.
          ':is(a, button, [role=button], [role=tab], [role=menuitem], [role=option], [role=checkbox], [role=switch], summary, [tabindex]:not([tabindex="-1"])):focus-visible': {
            outline: `2px solid ${PALETA.acento}`, outlineOffset: 2,
          },
          '.MuiButtonBase-root.Mui-focusVisible': { outline: `2px solid ${PALETA.acento}`, outlineOffset: 2 },
          '.MuiInputBase-root :focus-visible, .MuiInputBase-input:focus-visible': { outline: 'none' },
          // ÁREA DE TOQUE AMPLIADA (2026-11-13). Donde se toca con el dedo, todo lo pulsable de MUI (botones, iconos,
          // casillas, pastillas, pestañas, segmentos) recibe el toque en un área invisible de al menos 44 × 44 px
          // centrada en él, aunque se dibuje más chico (Apple HIG y Material: el objetivo puede exceder al dibujo). Así
          // una fila densa no crece y el dedo igual acierta. `:where` deja la especificidad en cero: un `::after` propio
          // de un componente sigue mandando. Los porcentajes de top/bottom se miden sobre el alto y los de left/right
          // sobre el ancho, así que solo crece lo que mide menos de 44.
          [TACTIL]: {
            ':where(.MuiButtonBase-root)::after': {
              content: '""', position: 'absolute', pointerEvents: 'auto',
              top: 'min(0px, calc((100% - 44px) / 2))', bottom: 'min(0px, calc((100% - 44px) / 2))',
              left: 'min(0px, calc((100% - 44px) / 2))', right: 'min(0px, calc((100% - 44px) / 2))',
            },
            // Lo pulsable hecho a mano (un <button> o un `role="button"` sin ButtonBase) NO lleva esta área (2026-11-14): muchos
            // se quitan el estilo con `all: unset`, que borra también el `position: relative` de especificidad cero, y su
            // `::after` quedaba anclado a una caja de más arriba y del tamaño de ella. En la ficha de un contacto, tocar en
            // cualquier parte abría el último documento de la lista. Lo pulsable hecho a mano se mide uno por uno.
            // El navegador no espera 300 ms a ver si hay doble toque: el toque responde al instante.
            ':where(a, button, [role=button], .MuiButtonBase-root, input, label, select, textarea)': { touchAction: 'manipulation' },
          },
          // Un buscador (`type="search"`) no muestra la X del navegador: Qillqa pone la suya y se veían dos (2026-11-13).
          'input[type="search"]::-webkit-search-cancel-button, input[type="search"]::-webkit-search-decoration': { WebkitAppearance: 'none', appearance: 'none', display: 'none' },
          // Menos movimiento a quien lo pide en su sistema (WCAG 2.3.3).
          '@media (prefers-reduced-motion: reduce)': {
            '*, *::before, *::after': { animationDuration: '0.01ms !important', animationIterationCount: '1 !important', transitionDuration: '0.01ms !important', scrollBehavior: 'auto !important' },
          },
          // Control de cambios (2026-10-19): la inserción sugerida, salvia subrayada; la supresión, roja tachada.
          '.ProseMirror ins[data-cambio]': { color: PALETA.exito, textDecoration: 'underline', textDecorationColor: PALETA.exito, backgroundColor: PALETA.exitoFondo },
          '.ProseMirror mark[data-resaltado]': { backgroundColor: PALETA.resaltado, color: 'inherit', borderRadius: 2 },
          '.ProseMirror span[data-comentario]': { backgroundColor: PALETA.comentarioFondo, borderBottom: `2px solid ${PALETA.comentarioLinea}`, cursor: 'pointer' },
          '.ProseMirror del[data-cambio]': { color: PALETA.error, textDecoration: 'line-through', textDecorationColor: PALETA.error, backgroundColor: `${PALETA.error}12` },
          // Formato sugerido y aún no aplicado (borde punteado); párrafo dividido o unión sugerida:
          // una línea discontinua arriba y el calderón al margen.
          '.ProseMirror span[data-cambio-formato]': { outline: `1px dotted ${PALETA.info}`, outlineOffset: 1, backgroundColor: `${PALETA.info}0F`, borderRadius: 2 },
          '.ProseMirror p[data-cambio-parrafo]': { position: 'relative', borderTop: '1px dashed' },
          '.ProseMirror p[data-cambio-parrafo]::before': { content: '"¶"', position: 'absolute', left: -18, top: 0, fontSize: 13, lineHeight: 1.4, fontWeight: 600 },
          '.ProseMirror p[data-cambio-parrafo="insercion"]': { borderTopColor: `${PALETA.exito}99` },
          '.ProseMirror p[data-cambio-parrafo="insercion"]::before': { color: PALETA.exito },
          '.ProseMirror p[data-cambio-parrafo="supresion"]': { borderTopColor: `${PALETA.error}99` },
          '.ProseMirror p[data-cambio-parrafo="supresion"]::before': { color: PALETA.error, textDecoration: 'line-through' },
        },
      },
      // Tablas: cabecera pequeña en gris, filas con línea fina.
      MuiTableCell: {
        styleOverrides: {
          root: { borderBottomColor: PALETA.borde, '@media (max-width: 599.95px)': { paddingLeft: 8, paddingRight: 8 } },
          head: { fontSize: ESCALA.pequeno, fontWeight: PESO.destacado, color: PALETA.textoSecundario, backgroundColor: PALETA.superficie },
        },
      },
      MuiTableRow: { styleOverrides: { root: { transition: 'background-color .15s', '&.Mui-selected': { backgroundColor: PALETA.primarioSuave } } } },
    },
  })
}

export const tema = crearTema(PALETA_ACTUAL, MODO_ACTUAL)
export const temaOscuro = MODO_ACTUAL === 'oscuro' ? tema : crearTema(PALETA_OSCURA, 'oscuro')

// El tema de color (2026-12-24; color.ts): cada módulo tiene el suyo, hecho de su paleta. Se crean al entrar por
// primera vez a cada módulo y se guardan; en el monocromático son los dos de siempre.
const temasDeModulo = new Map<string, ReturnType<typeof crearTema>>()
export function temaDe(modulo: string, oscuro = false): ReturnType<typeof crearTema> {
  if (TEMA !== 'color') return oscuro ? temaOscuro : tema
  const modo: Modo = oscuro ? 'oscuro' : MODO_ACTUAL
  const clave = `${modulo}:${modo}`
  let t = temasDeModulo.get(clave)
  if (!t) temasDeModulo.set(clave, (t = crearTema(paletaDe(modulo, oscuro), modo)))
  return t
}

const temasFijos = new Map<ReturnType<typeof crearTema>, () => ReturnType<typeof crearTema>>()
/**
 * El tema de un módulo para el `ThemeProvider` del Marco, siempre el MISMO objeto (2026-12-28, Edison: «está cargando lento
 * cada vez que edito»). MUI 5.18 copia el tema en cada pintada del proveedor (le añade `vars: null`), y un tema nuevo repinta
 * todo lo que hay debajo: con cada guardado, aviso o cambio de presencia se repintaba la pantalla entera, en el informe de la
 * Semana 18 000 componentes. Dado como función no lo copia. Lo mide pruebas/temaFijo.test.ts.
 */
export function temaFijoDe(modulo: string, oscuro = false): () => ReturnType<typeof crearTema> {
  const t = temaDe(modulo, oscuro)
  let f = temasFijos.get(t)
  if (!f) temasFijos.set(t, (f = () => t))
  return f
}
