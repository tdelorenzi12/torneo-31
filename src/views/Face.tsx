import { createContext, useContext, useId } from 'react'
import medalla from '../img/medalla.webp'

/** El logo de la app: Boni asomado de un círculo amarillo. */
export const Medal = ({ size, onReady }: { size: number; onReady?: () => void }) => <img className="medal" src={medalla} width={size} height={size * 17 / 14} alt="" onLoad={onReady} onError={onReady} />

// Personajes de los jugadores: forma y color salen del orden en que se cargaron. Con selfie, la foto va dentro de esa forma.
const COLORS = ['#22c7a9', '#ff5c8a', '#ff9d2e', '#4aa8ff', '#b6e34b', '#c98b5e', '#ff8ad0', '#ff7a59', '#9ad9ff', '#c9a6ff', '#7ee0a1', '#f4b183']
const INK = '#2b1055'
const MOUTH = { happy: 'M28 52q10 9 20 0', calm: 'M28 55h20', sad: 'M28 58q10 -9 20 0' }

export type Mood = keyof typeof MOUTH

/** Selfie de cada jugador, en el mismo orden que la lista. */
export const Photos = createContext<(string | undefined)[]>([])

export function Face({ index, size = 44, mood = 'happy', crown = false, photo }: { index: number; size?: number; mood?: Mood; crown?: boolean; photo?: string }) {
  const saved = useContext(Photos)[index], id = useId()
  const image = photo ?? saved
  const i = Math.max(0, index), fill = COLORS[i % COLORS.length], shape = i % 5
  const top = crown ? -22 : 0
  const body = shape === 3 ? <path d="M38 7l29 22-6 40H15L9 29z" strokeWidth="7" strokeLinejoin="round" />
    : shape === 4 ? <path d="M22 8h32l15 28-15 32H22L7 36z" strokeWidth="7" strokeLinejoin="round" />
    : <rect x="4" y="4" width="68" height="68" rx={[26, 34, 14][shape]} />
  return (
    <svg className={`face${image && mood === 'sad' ? ' gray' : ''}`} width={size} height={(size * (76 - top)) / 76} viewBox={`0 ${top} 76 ${76 - top}`} aria-hidden="true">
      {crown && <path d="M18 8l3-22 11 11 6-15 6 15 11-11 3 22z" className="crown" />}
      {image ? <>
        <mask id={id}><g fill="#fff" stroke={shape > 2 ? '#fff' : 'none'}>{body}</g></mask>
        <g mask={`url(#${id})`}><image href={image} x="2" y="2" width="72" height="72" preserveAspectRatio="xMidYMid slice" /></g>
        <g fill="none" stroke={fill} className="rim">{body}</g>
      </> : <>
        <g fill={fill} stroke={shape > 2 ? fill : 'none'}>{body}</g>
        {i % 7 === 5 ? <><circle cx="38" cy="34" r="13" fill="#fff" /><circle cx="40" cy="36" r="6.5" fill={INK} /></>
          : <><circle cx="27" cy="34" r="9" fill="#fff" /><circle cx="49" cy="34" r="9" fill="#fff" /><circle cx="29" cy="36" r="4.5" fill={INK} /><circle cx="51" cy="36" r="4.5" fill={INK} /></>}
        <path d={MOUTH[mood]} fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
      </>}
    </svg>
  )
}
