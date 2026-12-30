/** Medidas de la app abierta desde el ícono, en puntos. `arriba` y `abajo` es lo que tapan la cámara y la barra del sistema. */
export type Celular = { nombre: string; ancho: number; alto: number; arriba?: number; abajo?: number; costados?: number; /** Solo para las pantallas donde se escribe. */ teclado?: boolean }
export const celulares: Celular[] = [
  { nombre: 'iPhone SE viejo', ancho: 320, alto: 548 },
  { nombre: 'iPhone SE', ancho: 375, alto: 647 },
  { nombre: 'iPhone 13, barra de estado aparte', ancho: 390, alto: 797, abajo: 34 },
  { nombre: 'iPhone 13, pantalla entera', ancho: 390, alto: 844, arriba: 47, abajo: 34 },
  { nombre: 'iPhone 17 Pro', ancho: 402, alto: 874, arriba: 62, abajo: 34 },
  { nombre: 'iPhone 17 Pro Max', ancho: 440, alto: 956, arriba: 62, abajo: 34 },
  { nombre: 'Android chico', ancho: 360, alto: 616 },
  { nombre: 'Galaxy S25', ancho: 360, alto: 756, abajo: 24 },
  { nombre: 'Galaxy Fold cerrado', ancho: 344, alto: 858, abajo: 24 },
  { nombre: 'Pixel 9', ancho: 412, alto: 891, abajo: 24 },
  { nombre: 'Android con el teclado abierto', ancho: 360, alto: 340, teclado: true },
  { nombre: 'iPhone acostado', ancho: 844, alto: 390, abajo: 21, costados: 47 },
  { nombre: 'iPad', ancho: 820, alto: 1156, abajo: 20 },
]

/** Corre dentro de la página y devuelve todo lo que se ve cortado, tapado o fuera de lugar. */
export function revisar(c: Celular): string[] {
  const W = innerWidth, H = innerHeight, arriba = c.arriba ?? 0, abajo = c.abajo ?? 0, lados = c.costados ?? 0, mal = new Set<string>()
  const di = (el: Element) => { const t = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40); return `<${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className ? '.' + el.className.split(' ')[0] : ''}> "${t}"` }
  const encima = document.querySelector('.ny') // el saludo de Año Nuevo tapa todo a propósito
  const seVe = (el: Element) => (!encima || encima.contains(el)) && !el.closest('[inert], .confetti, [aria-hidden=true]') && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  const px = (n: number) => Math.round(n * 10) / 10
  const todos = [...document.querySelectorAll('body *')].filter(seVe)

  if (c.teclado && !todos.some(el => el.matches('input:not([type=file], [type=checkbox])'))) return []

  if (document.documentElement.scrollWidth > W) mal.add(`la página mide ${document.documentElement.scrollWidth} de ancho y la pantalla ${W}`)
  for (const el of todos) {
    // Con menos de 16, el iPhone agranda toda la página al tocar el campo y la deja así.
    if (el.matches('input:not([type=file], [type=checkbox]), select, textarea') && parseFloat(getComputedStyle(el).fontSize) < 16) mal.add(`letra de ${getComputedStyle(el).fontSize} en ${di(el.closest('label') ?? el)}`)
    const s = getComputedStyle(el)
    if (!['visible', 'clip'].includes(s.overflowX) && !el.matches('.pager, .slides, input, svg, .says *') && el.scrollWidth > el.clientWidth + 1) mal.add(`se sale ${el.scrollWidth - el.clientWidth} px de costado: ${di(el)}`)
    if (!el.closest('.says') && s.webkitLineClamp !== 'none' && s.webkitLineClamp && el.scrollHeight > el.clientHeight + 3) mal.add(`título recortado: ${di(el)}`)
    if (el.matches('.board li') && el.querySelector('.says')!.getBoundingClientRect().height > el.getBoundingClientRect().height) mal.add(`el texto pisa al de al lado: ${di(el)}`)
    if (el.matches('button:not(.link), .pick, summary') && el.getBoundingClientRect().height < 40) mal.add(`botón de ${px(el.getBoundingClientRect().height)} de alto: ${di(el)}`)
  }

  // Los textos: adentro de la pantalla y de su propia tarjeta o botón, y sin palabras partidas al medio.
  const puestos: { q: DOMRect; el: Element; en: Element | null }[] = []
  const marco = (el: Element | null): Element | null => !el || /auto|scroll/.test(getComputedStyle(el).overflowY) ? el : marco(el.parentElement)
  const textos = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (textos.nextNode()) {
    const nodo = textos.currentNode as Text, el = nodo.parentElement!
    if (!nodo.data.trim() || !seVe(el) || el.closest('script, style')) continue
    const r = document.createRange(); r.selectNodeContents(nodo)
    const caja = el.closest('button, .pick, .card, .now, .player, .ticket, .block, .host, .pay, .toast, .version, .role')?.getBoundingClientRect()
    const en = marco(el)
    for (const q of r.getClientRects()) {
      const pisa = puestos.find(o => o.el !== el && o.en === en && Math.min(q.right, o.q.right) - Math.max(q.left, o.q.left) > 4 && Math.min(q.bottom, o.q.bottom) - Math.max(q.top, o.q.top) > 9 + (q.height + o.q.height) * 0.08) // el renglón es más alto que la letra
      if (pisa) mal.add(`textos encimados: ${di(el)} y ${di(pisa.el)}`)
      puestos.push({ q, el, en })
      if (q.left < 4 + lados || q.right > W - 4 - lados) mal.add(`texto pegado o fuera del borde (${px(q.left)} a ${px(q.right)} de ${W}): ${di(el)}`)
      if (caja && !el.closest('.says') && (q.left < caja.left - 1 || q.right > caja.right + 1 || q.top < caja.top - 3 || q.bottom > caja.bottom + 3)) mal.add(`texto fuera de su caja: ${di(el)}`)
    }
    for (const p of nodo.data.matchAll(/[^\s,-]{2,16}(?![^\s,-])/g)) {
      if (p.index && !/[\s,-]/.test(nodo.data[p.index - 1])) continue // el final de una palabra larguísima
      r.setStart(nodo, p.index); r.setEnd(nodo, p.index + p[0].length)
      if (new Set([...r.getClientRects()].map(q => Math.round(q.top))).size > 1) mal.add(`palabra partida "${p[0]}": ${di(el)}`)
    }
  }

  // Lo que está fijo no puede quedar debajo de la cámara ni de la barra del sistema.
  for (const el of document.querySelectorAll('nav button, .shell > header > *, .story-top > *, .story-foot > :not(.boni), .screen > .bar > *, .modal .shut, .ny .primary, .tour > .tip button')) {
    if (!seVe(el) || (H <= 480 && el.closest('.story'))) continue // ahí se desplazan con el resto
    const q = el.getBoundingClientRect()
    if (!q.height) continue
    const piso = el.matches('nav button') ? H - Math.max(0, abajo - 14) : H - abajo
    if (q.top < arriba - 1 || q.bottom > piso + 1) mal.add(`tapado por el sistema (${px(q.top)} a ${px(q.bottom)} de ${H}): ${di(el)}`)
    if (q.left < lados - 1 || q.right > W - lados + 1) mal.add(`tapado al costado: ${di(el)}`)
  }

  // Todo lo que se desplaza llega hasta el final, y cada control se puede tocar.
  for (const el of todos) if (/auto|scroll/.test(getComputedStyle(el).overflowY) && !el.matches('.pager')) {
    if (el.clientHeight < 90) mal.add(`queda un hueco de ${el.clientHeight} px para leer: ${di(el)}`)
    el.scrollTop = 1e6
    const nav = el.matches('.tab') ? document.querySelector('nav')!.getBoundingClientRect().top : H - abajo
    const ultimo = Math.max(...[...el.querySelectorAll('button, p, b, li, input, label, summary')].filter(seVe).map(x => x.getBoundingClientRect().bottom))
    if (ultimo > nav + 1) mal.add(`el final queda tapado ${px(ultimo - nav)} px: ${di(el)}`)
    el.scrollTop = 0
  }
  for (const el of todos) if (el.matches('button:not(:disabled), input, select, a, summary')) {
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
    const q = el.getBoundingClientRect(), arribaDeTodo = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)
    if (!arribaDeTodo || !(el.contains(arribaDeTodo) || arribaDeTodo.contains(el) || arribaDeTodo.closest('label')?.contains(el))) mal.add(`no se puede tocar: ${di(el)}${arribaDeTodo ? `, lo tapa ${di(arribaDeTodo)}` : ''}`)
  }
  for (const el of todos) if (el.scrollTop) el.scrollTop = 0
  scrollTo(0, 0)
  return [...mal]
}
