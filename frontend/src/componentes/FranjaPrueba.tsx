/**
 * «QILLQA DE PRUEBA»: la banda que dice en qué instancia se está (2026-11-28).
 *
 * Edison preguntó si el Qillqa de prueba podía ser un emisor más del menú de la cuenta. No lo es —un emisor es quién
 * firma dentro de la misma base, y la de prueba es otro Qillqa entero—, pero detrás de la pregunta estaba lo que sí
 * faltaba: saber en qué mundo se está. La instancia de prueba se veía IGUAL que producción y la única diferencia era
 * la dirección del navegador. El día que se confundan, se escribe un oficio de verdad creyendo que se ensaya.
 *
 * Por eso la banda va arriba del todo, dentro de la parte del marco que queda pegada al desplazar: no se pierde de
 * vista ni se esconde detrás de un botón. En tinta maciza sobre una interfaz casi blanca (en el tema oscuro, al
 * revés): no hace falta leerla para notarla, y no inventa ningún color fuera de la paleta.
 *
 * Quién decide si se pinta: `entornoPrueba.ts` (el servidor lo dice en `/api/health`). En producción no se pinta nada
 * y no cuesta nada.
 */
import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import ScienceOutlinedIcon from '@mui/icons-material/ScienceOutlined'
import { usarPaleta } from '@qillqa/tiqsi'
import { alCambiarEntorno, esPrueba, preguntarEntorno } from '../entornoPrueba'

export default function FranjaPrueba() {
  const PALETA = usarPaleta()
  const [prueba, setPrueba] = useState(esPrueba)
  useEffect(() => {
    preguntarEntorno()
    return alCambiarEntorno(() => setPrueba(esPrueba()))
  }, [])
  if (!prueba) return null
  return (
    <Box
      role="status"
      sx={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1,
        px: 1.5, py: 0.4, bgcolor: PALETA.primario, color: PALETA.sobrePrimario,
        fontSize: 12, lineHeight: 1.4, letterSpacing: 0.2, textAlign: 'center',
      }}
    >
      <ScienceOutlinedIcon sx={{ fontSize: 16, flexShrink: 0 }} />
      <Box component="span" sx={{ fontWeight: 600 }}>Qillqa de prueba</Box>
      {/* En el celular manda lo corto: el nombre ya dice bastante. */}
      <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' }, opacity: 0.8 }}>
        · nada de lo que haga aquí es real
      </Box>
    </Box>
  )
}
