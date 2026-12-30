import type { Game } from '../lib/types'

// Un trazo grueso y redondeado para todos, del color del texto.
const PATHS = {
  hoy: <path d="M5 21V4M5 5h13l-3 4 3 4H5" />,
  partidos: <><path d="M5 5l9 9M19 5l-9 9" /><path d="M4 16l4 4M20 16l-4 4M6 18l4-4M18 18l-4-4" /></>,
  tabla: <path d="M4 20v-7h5v7M9 20V6h6v14M15 20v-9h5v9M3 20h18" />,
  cuentas: <><circle cx="12" cy="12" r="9" /><path d="M15 9.2c-.6-1-1.700-1.400-3-1.400-1.700 0-3 .8-3 2.100 0 2.900 6 1.300 6 4.200 0 1.300-1.300 2.100-3 2.100-1.400 0-2.600-.5-3.100-1.500M12 6v12" /></>,
  back: <path d="M15 4l-8 8 8 8" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  more: <path d="M9 5l7 7-7 7" />,
  ajustes: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.800" /><circle cx="8" cy="17" r="2.800" /></>,
  listo: <path d="M5 13l4.500 4.500L19 7" />,
  corona: <path d="M4 18l-1-11 5.500 4L12 4l3.500 7L21 7l-1 11z" />,
  corazon: <path d="M12 20C5 15 3 11.500 3 8.500 3 6 5 4.500 7 4.500c2 0 3.800 1.100 5 3 1.200-1.900 3-3 5-3 2 0 4 1.500 4 4 0 3-2 6.500-9 11.500z" />,
  compartir: <path d="M12 15V3M8 6.500L12 3l4 3.500M8 10H5v11h14V10h-3" />,
  // Juegos
  control: <><path d="M7 7h10c3 0 4.500 3 4.500 7.500 0 3.500-3 4-4.500 1.500l-1-1.500H8L7 16c-1.500 2.500-4.500 2-4.500-1.500C2.500 10 4 7 7 7z" /><path d="M8 9.500v3M6.500 11h3M16 11h.01" /></>,
  paleta: <><circle cx="9.500" cy="9" r="6" fill="currentColor" /><path d="M14 13.500l5.500 6" strokeWidth="5" /><path d="M20 5.500h.01" strokeWidth="4.500" /></>,
  red: <><circle cx="6" cy="8.500" r="3" fill="currentColor" /><path d="M12 12v8.500M3 20.500h18M10.500 4.500c4.500-.8 8 2.500 8.500 8" /></>,
  metegol: <><path d="M2.500 9h19" /><circle cx="12" cy="4.500" r="2" /><path d="M9 9v6h6V9M10.500 15v5M13.500 15v5" /></>,
  pelota: <><circle cx="12" cy="12" r="9" /><path d="M12 7.500l4.300 3.100-1.600 5H9.300l-1.600-5zM12 3v4.500M20.500 9.300l-4.200 1.300M17.500 19l-2.800-3.400M6.500 19l2.800-3.400M3.500 9.300l4.200 1.300" /></>,
  dado: <><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M8.500 8.500h.01M15.500 15.500h.01M12 12h.01M15.500 8.500h.01M8.500 15.500h.01" /></>,
}
export type IconName = keyof typeof PATHS

export const Icon = ({ name, size = 24 }: { name: IconName; size?: number }) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>
)

/** Los juegos los inventan ellos: se adivina el dibujo por el nombre y, si no, va un dado. */
export function gameIcon(g: Pick<Game, 'name'>): IconName {
  const n = g.name.toLowerCase()
  return /fifa|play|consola|video|fc ?\d/.test(n) ? 'control' : /ping|tenis de mesa|p[aá]del/.test(n) ? 'paleta' : /tenis|v[oó]ley/.test(n) ? 'red'
    : /metegol|futbol[ií]n/.test(n) ? 'metegol' : /penal|f[uú]tbol|jueguito|pelota|arco/.test(n) ? 'pelota' : 'dado'
}
