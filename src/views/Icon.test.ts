import { expect, it } from 'vitest'
import { gameIcon } from './Icon'

it('el dibujo sale del nombre hasta que el organizador elige otro', () => {
  const names = ['Dardos', 'Truco', 'FIFA', 'Fútbol tenis', 'Metegol', 'Tejo', 'Penales', 'Algo raro']
  expect(names.map(name => gameIcon({ name }))).toEqual(['dardos', 'cartas', 'control', 'red', 'metegol', 'bochas', 'pelota', 'dado'])
  expect(gameIcon({ name: 'Dardos', icon: 'copa' })).toBe('copa')
  // Un dibujo que esta versión no conoce, o uno que no es de juegos, no rompe la pantalla.
  expect(['nuevo', 'close', 'constructor'].map(icon => gameIcon({ name: 'Dardos', icon }))).toEqual(['dardos', 'dardos', 'dardos'])
})
