import type { Game } from '../lib/types'

// Un trazo grueso y redondeado para todos, del color del texto.
const PATHS = {
  hoy: <path d="M4 11.500L12 4.500l8 7M6 10v9.500h12V10M10 19.500v-5h4v5" />,
  partidos: <><path d="M5 5l9 9M19 5l-9 9" /><path d="M4 16l4 4M20 16l-4 4M6 18l4-4M18 18l-4-4" /></>,
  fotos: <><path d="M3.500 8h4l1.800-3h5.400l1.800 3h4v11.500h-17z" /><circle cx="12" cy="13.300" r="3.300" /></>,
  galeria: <><rect x="3" y="4" width="18" height="16" rx="3.500" /><circle cx="8.500" cy="9.500" r="1.300" /><path d="M3.500 17l4.500-4 3.500 3 4-4.500 5 5" /></>,
  copas: <path d="M5 3h6l-.6 6a2.400 2.400 0 0 1-4.800 0zM8 11.500V20M5.500 20h5M14 6h5.500l-.6 5.500a2.200 2.200 0 0 1-4.300 0zM16.700 13.500V21M14.500 21h4.500" />,
  tabla: <path d="M4 20v-7h5v7M9 20V6h6v14M15 20v-9h5v9M3 20h18" />,
  cuentas: <><circle cx="12" cy="12" r="9" /><path d="M15 9.2c-.6-1-1.700-1.400-3-1.400-1.700 0-3 .8-3 2.100 0 2.900 6 1.300 6 4.200 0 1.300-1.300 2.100-3 2.100-1.400 0-2.600-.5-3.100-1.500M12 6v12" /></>,
  back: <path d="M15 4l-8 8 8 8" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  more: <path d="M9 5l7 7-7 7" />,
  ajustes: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.800" /><circle cx="8" cy="17" r="2.800" /></>,
  listo: <path d="M5 13l4.500 4.500L19 7" />,
  corona: <path d="M4 18l-1-11 5.500 4L12 4l3.500 7L21 7l-1 11z" />,
  corazon: <path d="M12 20C5 15 3 11.500 3 8.500 3 6 5 4.500 7 4.500c2 0 3.800 1.100 5 3 1.200-1.900 3-3 5-3 2 0 4 1.500 4 4 0 3-2 6.500-9 11.500z" />,
  campana: <><path d="M5 17.500c1.500-1.500 2-3 2-7a5 5 0 0 1 10 0c0 4 .5 5.500 2 7z" /><path d="M10 21h4M12 3v2" /></>,
  comentario: <path d="M6.500 4.500h11a3.500 3.500 0 0 1 3.500 3.500v5a3.500 3.500 0 0 1-3.500 3.500H12L7 20.500v-4h-.5A3.500 3.500 0 0 1 3 13V8a3.500 3.500 0 0 1 3.500-3.500z" />,
  puntos: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="4" />,
  descargar: <path d="M12 3v12M7.500 10.500L12 15l4.500-4.500M4.500 17v3.500h15V17" />,
  compartir: <path d="M12 15V3M8 6.500L12 3l4 3.500M8 10H5v11h14V10h-3" />,
  // Juegos
  control: <><path d="M7 7h10c3 0 4.500 3 4.500 7.500 0 3.500-3 4-4.500 1.500l-1-1.500H8L7 16c-1.500 2.500-4.500 2-4.500-1.500C2.500 10 4 7 7 7z" /><path d="M8 9.500v3M6.500 11h3M16 11h.01" /></>,
  paleta: <><circle cx="9.500" cy="9" r="6" fill="currentColor" /><path d="M14 13.500l5.500 6" strokeWidth="5" /><path d="M20 5.500h.01" strokeWidth="4.500" /></>,
  red: <><circle cx="6" cy="8.500" r="3" fill="currentColor" /><path d="M12 12v8.500M3 20.500h18M10.500 4.500c4.500-.8 8 2.500 8.500 8" /></>,
  metegol: <><path d="M2.500 9h19" /><circle cx="12" cy="4.500" r="2" /><path d="M9 9v6h6V9M10.500 15v5M13.500 15v5" /></>,
  pelota: <><circle cx="12" cy="12" r="9" /><path d="M12 7.500l4.300 3.100-1.600 5H9.300l-1.600-5zM12 3v4.500M20.500 9.300l-4.200 1.300M17.500 19l-2.800-3.400M6.500 19l2.800-3.400M3.500 9.300l4.200 1.300" /></>,
  dado: <><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M8.500 8.500h.01M15.500 15.500h.01M12 12h.01M15.500 8.500h.01M8.500 15.500h.01" /></>,
  dardos: <><path d="M15.500 5.600A9 9 0 1 0 18.400 8.500" /><path d="M11.500 9.200A4 4 0 1 0 14.800 12.500" /><path d="M11 13l7.500-7.500M18.500 5.500V2.500M18.500 5.500h3" /></>,
  cartas: <><rect x="8.500" y="3" width="12" height="16" rx="2.500" /><path d="M5 7.500l-1.500.6c-.8.3-1.200 1.100-.9 1.900l3.600 10c.3.8 1.100 1.200 1.900.9l3.400-1.200" /><path d="M14.500 8.800l1.500 2.200-1.500 2.200-1.500-2.200z" fill="currentColor" /></>,
  pool: <><circle cx="12" cy="12" r="9" fill="currentColor" /><circle cx="12" cy="12" r="4.500" fill="var(--c, #fff)" stroke="none" /><path d="M12 10.500h.01M12 13.500h.01" strokeWidth="2.200" /></>,
  basquet: <><circle cx="12" cy="12" r="9" /><path d="M12 3v18M3 12h18M5.800 5.800c3.300 3.500 3.300 8.900 0 12.400M18.200 5.800c-3.300 3.500-3.300 8.900 0 12.400" strokeWidth="2" /></>,
  bolos: <><path d="M7.500 3c1.500 0 2.300 1.100 2.300 2.500 0 1.700-.8 2.200-.8 3.700 0 2 2 3.300 2 6.300 0 2-.6 4-1.300 5.500H5.300C4.600 19.500 4 17.500 4 15.500c0-3 2-4.300 2-6.300 0-1.500-.8-2-.8-3.700C5.200 4.100 6 3 7.500 3z" /><circle cx="17" cy="16.500" r="4" fill="currentColor" /></>,
  bochas: <><circle cx="7.500" cy="15" r="4.500" /><circle cx="17" cy="15.500" r="4" fill="currentColor" /><path d="M12.500 6h.01" strokeWidth="5" /></>,
  ajedrez: <><circle cx="12" cy="6.500" r="3.500" /><path d="M8 11h8M10.500 11c0 3.500-1 5-3 6.500h9c-2-1.500-3-3-3-6.500M5.500 21h13" /></>,
  vaso: <><path d="M5 8h14l-2 13H7zM4 8h16" /><path d="M6 13h12" /><path d="M12 3.500h.01" strokeWidth="4" /></>,
  microfono: <><rect x="8.500" y="2.500" width="7" height="12" rx="3.500" fill="currentColor" /><path d="M5 11.500c0 4 3 6.500 7 6.500s7-2.500 7-6.500M12 18v3.500" /></>,
  fuerza: <path d="M7 9v6M17 9v6M3.500 10.500v3M20.500 10.500v3M7 12h10" strokeWidth="3.200" />,
  cronometro: <><circle cx="12" cy="14" r="7.500" /><path d="M12 14V10M9.500 2.500h5M19 6.500l-1 1" /></>,
  copa: <><path d="M7 3.500h10V9c0 3-2 5-5 5s-5-2-5-5zM7 5H3.500c0 3 1 5 3.800 5M17 5h3.500c0 3-1 5-3.800 5M12 14v6M8 20.500h8" /></>,
}
export type IconName = keyof typeof PATHS

export const Icon = ({ name, size = 24 }: { name: IconName; size?: number }) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>
)

/** Los dibujos que se pueden elegir para un juego, con el nombre que lee el lector de pantalla. */
export const GAME_ICONS = {
  dardos: 'Dardos', control: 'Control de consola', paleta: 'Paleta', pelota: 'Pelota de fútbol', red: 'Red', metegol: 'Metegol',
  cartas: 'Cartas', dado: 'Dado', pool: 'Bola de pool', basquet: 'Pelota de básquet', bolos: 'Bolos', bochas: 'Bochas',
  ajedrez: 'Ajedrez', vaso: 'Vaso', microfono: 'Micrófono', fuerza: 'Pesa', cronometro: 'Cronómetro', copa: 'Copa',
} satisfies Partial<Record<IconName, string>>
export type GameIcon = keyof typeof GAME_ICONS

/** El dibujo que eligió el organizador. Si no eligió, se adivina por el nombre y, si no, va un dado. */
export function gameIcon(g: Pick<Game, 'name' | 'icon'>): GameIcon {
  if (g.icon && Object.hasOwn(GAME_ICONS, g.icon)) return g.icon as GameIcon
  const n = g.name.toLowerCase()
  return /dardo/.test(n) ? 'dardos' : /truco|cartas|naipes|p[oó]ker|chinch[oó]n|escoba|\buno\b/.test(n) ? 'cartas' : /\bpool\b|billar/.test(n) ? 'pool' : /b[aá]squet/.test(n) ? 'basquet'
    : /bowling|\bbolos/.test(n) ? 'bolos' : /tejo|bocha/.test(n) ? 'bochas' : /ajedrez/.test(n) ? 'ajedrez' : /beer|birra/.test(n) ? 'vaso' : /karaoke/.test(n) ? 'microfono' : /pulseada/.test(n) ? 'fuerza'
    : /fifa|play|consola|video|fc ?\d/.test(n) ? 'control' : /ping|tenis de mesa|p[aá]del/.test(n) ? 'paleta' : /tenis|v[oó]ley/.test(n) ? 'red'
    : /metegol|futbol[ií]n/.test(n) ? 'metegol' : /penal|f[uú]tbol|jueguito|pelota|arco/.test(n) ? 'pelota' : 'dado'
}
