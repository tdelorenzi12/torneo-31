import { torneo } from './torneo.ts'

/** Cada pantalla de la app, con los datos que más la aprietan: siete jugadores, nombres largos, juegos largos y montos grandes. */
export type Escena = {
  nombre: string; hash?: string; ruta?: string; datos?: unknown
  /** Con cuenta, como quien organiza, o sin nada. */
  quien?: 'dueño' | 'jugador' | 'nadie'
  /** En el navegador en vez de desde el ícono. */
  navegador?: boolean; android?: boolean; agente?: string
  hora?: string; avisos?: 'default' | 'granted' | 'denied'
  /** Lo que contesta get_votes. Sin esto, nadie votó. */
  votos?: unknown
  /** Nunca vio el recorrido. */
  recorrido?: boolean
  /** Botones que se tocan antes de medir, por su texto o su nombre. */
  tocar?: string[]
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const nombres = ['Tomas', 'Maximiliano Fernández', 'Juan Ignacio de la Vega', 'Fede', 'Ana', 'ElChichiDeLosApostoles24', 'Beto']
export const players = nombres.map((name, i) => ({ id: id(21 + i), name, active: true, linked: true, photo_at: null as string | null }))
const p = players.map(x => x.id)
const games = [['FIFA', 1], ['Ping pong', 1], ['Fútbol tenis', 2], ['Metegol', 2], ['Dardos', 1], ['Carrera de embolsados con obstáculos', 1]]
  .map(([name, team_size], i) => ({ id: id(11 + i), name, team_size, allow_draw: !i, rounds: 1, enabled: true, note: '', position: i }))
const tournament = { ...torneo.tournament, name: "Boni DAY at. hecke's house" }
const T = (h: number) => `2026-12-31T${String(h).padStart(2, '0')}:00:00Z`

let n = 100
const m = (g: number, a: number[], b: number[], r?: [number, number], extra: object = {}) => ({ id: id(++n), game_id: id(11 + g), side_a: a.map(i => p[i]), side_b: b.map(i => p[i]), score_a: r?.[0] ?? null, score_b: r?.[1] ?? null, played_at: r ? T(12) : null, position: n, teams_at: null as string | null, ...extra })
const duelo = m(0, [0], [1]), largos = m(5, [2], [5]), cuatro = m(2, [0, 2], [1, 5]), parejas = m(3, [0, 2], [1, 5], undefined, { teams_at: T(13) })
const jugado = m(1, [1], [5], [11, 9]), jugadoPar = m(3, [1, 2], [5, 6], [10, 8], { teams_at: T(12) })
const confirmar = m(4, [0], [5], [2, 1], { review: 'pending', review_at: T(15), loaded_by: p[5] })
const discusion = m(4, [2], [5], [2, 1], { review: 'disputed', review_at: T(15), loaded_by: p[5], alt_a: 1, alt_b: 3, alt_by: p[2], referee: p[0] })
const miDiscusion = m(4, [0], [5], [2, 1], { review: 'disputed', review_at: T(12), loaded_by: p[5], alt_a: 1, alt_b: 3, alt_by: p[0], referee: p[1] })

const gasto = (n: number, concept: string, amount: number, paid: number, kind: string, shares: Record<number, number>, extra: object = {}) => ({ id: id(n), concept, amount, kind, paid_by: p[paid], shares: Object.fromEntries(Object.entries(shares).map(([i, w]) => [p[+i], w])), created_by: p[paid], updated_by: p[paid], created_at: T(16), updated_at: T(16), ...extra })
const todos = Object.fromEntries(p.map((_, i) => [i, 1]))
const base = { ...torneo, tournament, games, players, me: p[0], matches: [] as object[], drawn: false, answered: [] as string[], answers: {},
  news: [{ id: id(41), body: 'Arrancamos a las 15 en lo de Hecke: traigan hielo, vasos y la paleta de ping pong', created_at: T(14) }],
  expenses: [gasto(51, 'Comida, bebidas y hielo para la noche del treinta y uno, todo', 1234567, 5, 'equal', todos), gasto(52, 'Carbón', 40000, 0, 'equal', { 0: 1, 1: 1, 2: 1 }, { created_by: null, updated_by: p[1], updated_at: T(17) }),
    gasto(53, 'Taxi', 9000, 2, 'parts', { 1: 2, 5: 1 }), gasto(54, 'Supermercado', 90000, 2, 'exact', { 0: 40000, 1: 50000 }), gasto(55, 'Pago', 25000, 1, 'payment', { 5: 25000 })] }
const caja = [51, 52, 53, 54, 55].map(id)
const pocos = { ...base, expenses: [base.expenses[1]], album: '0 ', players: players.slice(0, 3).map((x, i) => ({ ...x, linked: !i })) }
const abierto = base
const respuestas = Object.fromEntries(p.map((x, i) => [x, Object.fromEntries(games.map(g => [g.id, [p[(i + 1) % 7], p[(i + 2) % 7]]]))]))
const sorteado = { ...base, tournament: { ...tournament, survey_done_at: T(11) }, answered: p, answers: respuestas, album: '14 x', matches: [jugado, jugadoPar, duelo, largos, cuatro, parejas] }
const faltaAlguien = { ...sorteado, news: [], games: games.filter(g => g.name !== 'Dardos') }
const alEmpezar = { ...sorteado, matches: [duelo, largos, cuatro], news: [] }
const PRACTICA = ['Mostrame', 'Siguiente', 'Siguiente', 'Boni', 'Guardar: Boni']
const con = (x: object) => ({ ...sorteado, matches: [...sorteado.matches, x] })
const final = { ...sorteado, matches: [m(0, [5], [1], [3, 1]), m(1, [5], [2], [3, 1]), m(4, [0], [3], [1, 0]), m(5, [4], [6], [1, 0])], games: games.filter(g => g.team_size === 1), tournament: { ...sorteado.tournament, closed_at: T(22) } }
const empate = { ...final, matches: [m(0, [5], [1], [3, 1]), m(1, [2], [6], [3, 1]), m(4, [0], [3], [1, 0]), m(5, [4], [1], [1, 0])] }
/** La app abierta, sin sortear. */
const abierta = { ...base, tournament: { ...tournament, survey_size: 7, survey_done_at: T(1), opened_at: T(12), started_at: null }, answered: p, matches: [], news: [], drawn: false }
const espera = { ...base, album: null, expenses: [], tournament: { ...tournament, opened_at: null, survey_size: 7 }, answered: [p[0]], news: [], players: players.map((x, i) => ({ ...x, linked: i % 3 !== 1 })) }
const listos = { ...espera, tournament: { ...espera.tournament, survey_done_at: T(11) }, answered: p, answers: respuestas, players }
const invitado = { ...pocos, me: null, invited: p[5], players }
const grupo = { ...base, me: null, group: { guess: p[2] }, players: players.map((x, i) => ({ ...x, linked: !i })) }
// Ocho en parejas fijas, con los nombres más largos juntos.
const ocho = [...players, { ...players[0], id: id(28), name: 'Constantino de los Santos' }], duplas = [[0, 5], [1, 2], [3, 4], [6, 7]].map(d => d.map(i => ocho[i].id))
const liga = games.slice(0, 5).map(g => ({ ...g, team_size: 2, rounds: 3, allow_draw: false }))
const fijas = { ...sorteado, players: ocho, games: liga, answered: ocho.map(x => x.id), matches: liga.flatMap(g => [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2]].map(([a, b], i) =>
  ({ ...m(0, [], [], i < 2 ? [1, 0] : undefined), game_id: g.id, side_a: duplas[a], side_b: duplas[b], teams_at: '1970-01-01T00:00:00+00:00' }))) }
const fijasFin = { ...fijas, matches: fijas.matches.map(x => ({ ...x, score_a: 1, score_b: 0, played_at: T(20) })), tournament: { ...fijas.tournament, closed_at: T(22) } }
const code = '#i=0123456789abcdef0123456789abcdef'

const idea = (n: number, name: string, by: number[], extra: object = {}) => ({ id: id(n), name, by: by.map(i => p[i]), declined: false, game: null, off: null, ...extra })
const votos = {
  games: Object.fromEntries(games.slice(0, 5).map((g, i) => [g.id, Object.fromEntries(p.slice(0, 6 - i).map((x, j) => [x, (i + j) % 3 ? 'gusta' : 'no']))])),
  ideas: [idea(71, 'Truco', [0, 1, 2, 5], { at: T(12), who: p[1] }), idea(72, 'Campeonato de penales con los ojos vendados', [2, 5], { at: T(13), who: p[2] }), idea(73, 'Pool', [3]), idea(74, 'Tejo', [4], { declined: true })],
}

export const escenas: Escena[] = [
  ...['hoy', 'partidos', 'tabla', 'galeria', 'cuentas', 'organizar', 'jugadores', 'juegos', 'cuestionario', 'invitar', 'cierre', 'nuevo', 'gasto', 'pago', 'reparto', 'perfil', 'novedades']
    .map((hash): Escena => ({ nombre: `organizador, faltan jugadores: ${hash}`, hash: '#' + hash, datos: pocos, quien: 'dueño' })),
  { nombre: 'notificaciones: de un jugador', hash: '#novedades', datos: sorteado },
  { nombre: 'cuentas: de un jugador', hash: '#cuentas', datos: sorteado },
  { nombre: 'cuentas: sin gastos', hash: '#cuentas', datos: { ...sorteado, expenses: [] } },
  { nombre: 'cuentas: por anotar un pago', hash: '#cuentas', datos: sorteado, tocar: ['Ya le pagué'] },
  ...['en partes iguales', 'cambiado por otro', 'por partes', 'por montos', 'un pago'].map((x, i): Escena => ({ nombre: 'gasto: ' + x, hash: '#gasto/' + caja[i], datos: sorteado })),
  { nombre: 'gasto: ya no está', hash: '#gasto/' + id(59), datos: sorteado },
  ...['iguales', 'por partes', 'por montos'].map((x, i): Escena => ({ nombre: 'cambiar un gasto: ' + x, hash: `#gasto/${caja[i ? i + 1 : 0]}/cambiar`, datos: sorteado, quien: 'dueño' })),
  { nombre: 'gasto nuevo: falta el nombre', hash: '#gasto', datos: sorteado, tocar: ['Agregar gasto'] },
  { nombre: 'organizador: un juego abierto', hash: '#juegos', datos: sorteado, quien: 'dueño', tocar: ['Carrera de embolsados'] },
  { nombre: 'organizador: un partido más por persona', hash: '#juegos', datos: sorteado, quien: 'dueño', tocar: ['Carrera de embolsados', '2'] },
  { nombre: 'organizador: agregar un juego', hash: '#juegos', datos: sorteado, quien: 'dueño', tocar: ['+ Agregar un juego'] },
  { nombre: 'organizador: alguien quedó sin partido', datos: faltaAlguien, quien: 'dueño' },
  { nombre: 'organizador: a quién le falta jugar', hash: '#cierre', datos: faltaAlguien, quien: 'dueño' },
  { nombre: 'organizador: jugadores sorteados', hash: '#jugadores', datos: sorteado, quien: 'dueño' },
  { nombre: 'organizador: quitar a alguien', hash: '#jugadores', datos: sorteado, quien: 'dueño', tocar: ['Se va'] },
  { nombre: 'organizador: elegir quién sos', datos: { ...pocos, me: null, players: players.map(x => ({ ...x, linked: false })) }, quien: 'dueño', tocar: ['Sumarme'] },
  { nombre: 'perfil: cambiar el apodo', hash: '#perfil', datos: sorteado, tocar: ['Cambiar mi apodo'] },
  { nombre: 'perfil: cambiar la foto', hash: '#perfil', datos: sorteado, tocar: ['Ponerme una foto'] },
  { nombre: 'cuestionario', datos: abierto },
  { nombre: 'cuestionario: en parejas y con dos elegidos', datos: abierto, tocar: ['Me da igual', 'Me da igual', 'Maximiliano', 'ElChichi'] },
  { nombre: 'cuestionario: último juego', datos: abierto, tocar: ['Me da igual', 'Me da igual', 'Me da igual', 'Me da igual', 'Me da igual'] },
  { nombre: 'hoy: ya elegí', datos: { ...abierto, answered: [p[0]] } },
  ...['hoy', 'partidos', 'tabla', 'galeria', 'perfil'].map((hash): Escena => ({ nombre: `jugador, sorteado: ${hash}`, hash: '#' + hash, datos: sorteado })),
  { nombre: 'tabla: mismos puntos', hash: '#tabla', datos: { ...sorteado, matches: [m(0, [0], [1], [1, 0]), m(0, [4], [3], [1, 0]), m(1, [1], [6], [1, 0]), m(1, [2], [5])] } },
  { nombre: 'tabla: cómo se puntúa', hash: '#tabla', datos: { ...sorteado, games: games.filter(g => g.name !== 'Carrera de embolsados con obstáculos').map(g => ({ ...g, allow_draw: false })), matches: [jugado, jugadoPar, duelo, cuatro] }, tocar: ['Cómo se puntúa'] },
  { nombre: 'tabla: cómo se puntúa, con distintos partidos por persona', hash: '#tabla', datos: { ...sorteado, games: games.map((g, i) => ({ ...g, rounds: i % 3 + 1 })), matches: [jugado, jugadoPar, m(0, [0], [1]), m(0, [0], [2])] }, tocar: ['Cómo se puntúa'] },
  { nombre: 'tabla: cómo se puntúa, con uno que repite', hash: '#tabla', datos: { ...sorteado, games: games.slice(0, 1).map(g => ({ ...g, allow_draw: false })), matches: [m(0, [0], [1], [1, 0]), m(0, [2], [3], [1, 0]), m(0, [4], [5], [1, 0]), m(0, [0], [6])] }, tocar: ['Cómo se puntúa'] },
  { nombre: 'jugador que ya vio el sorteo', datos: con({ ...jugado, id: id(90), side_a: [p[0]] }) },
  { nombre: 'sin conexión', datos: sorteado, quien: 'dueño' },
  { nombre: 'sorteo: lo más votado', hash: '#grupos', datos: sorteado },
  { nombre: 'sorteo: uno contra uno', hash: '#grupos', datos: sorteado, tocar: ['Ver los partidos'] },
  { nombre: 'sorteo: parejas', hash: '#grupos', datos: sorteado, tocar: ['Ver los partidos', 'Siguiente juego', 'Siguiente juego'] },
  { nombre: 'partido: quién ganó', hash: '#partido/' + duelo.id, datos: sorteado },
  { nombre: 'partido: puntaje', hash: '#partido/' + duelo.id, datos: sorteado, tocar: ['Anotar el puntaje'] },
  { nombre: 'partido: nombres largos', hash: '#partido/' + largos.id, datos: sorteado, quien: 'dueño' },
  { nombre: 'partido: sortear equipos', hash: '#partido/' + cuatro.id, datos: sorteado },
  { nombre: 'partido: parejas', hash: '#partido/' + parejas.id, datos: sorteado },
  { nombre: 'partido: parejas con puntaje', hash: '#partido/' + parejas.id, datos: sorteado, tocar: ['Anotar el puntaje'] },
  { nombre: 'partido: jugado', hash: '#partido/' + jugadoPar.id, datos: sorteado, quien: 'dueño' },
  { nombre: 'partido: corregir', hash: '#partido/' + jugadoPar.id, datos: sorteado, quien: 'dueño', tocar: ['Corregir'] },
  { nombre: 'partido: con fotos', hash: '#partido/' + jugadoPar.id, datos: sorteado },
  { nombre: 'cámara: de qué es la foto', hash: '#camara', datos: sorteado },
  { nombre: 'álbum: elegir', hash: '#elegir', datos: sorteado, tocar: ['Todas', 'Todas', 'Todas'] },
  { nombre: 'álbum: elegir de un juego', hash: '#elegir/' + games[5].id, datos: sorteado },
  { nombre: 'álbum: un juego', hash: '#album/' + games[5].id, datos: sorteado },
  { nombre: 'álbum: vacío', hash: '#album/' + games[4].id, datos: sorteado },
  { nombre: 'álbum: una foto', hash: `#foto/${id(204)}`, datos: sorteado },
  { nombre: 'álbum: una foto propia', hash: `#foto/${id(200)}`, datos: sorteado, tocar: ['Borrar'] },
  { nombre: 'álbum: una foto comentada', hash: `#foto/${id(202)}`, datos: sorteado },
  { nombre: 'comentarios: de una foto', hash: `#foto/${id(202)}`, datos: sorteado, tocar: ['3 comentarios'] },
  { nombre: 'comentarios: quien organiza', hash: `#foto/${id(202)}`, datos: sorteado, quien: 'dueño', tocar: ['3 comentarios', 'Borrar'] },
  { nombre: 'comentarios: ninguno', hash: `#foto/${id(204)}`, datos: sorteado, tocar: ['Comentar'] },
  { nombre: 'partido: confirmar', datos: con(confirmar) },
  { nombre: 'partido: me toca definir', datos: con(discusion) },
  { nombre: 'partido: no coincidimos', hash: '#partido/' + miDiscusion.id, datos: con(miDiscusion) },
  ...['hoy', 'tabla', 'cuentas'].map((hash): Escena => ({ nombre: `terminado: ${hash}`, hash: '#' + hash, quien: 'dueño', datos: { ...final, tournament: { ...final.tournament, tiebreak_winner: p[5] } } })),
  ...['hoy', 'partidos', 'tabla', 'novedades'].map((hash): Escena => ({ nombre: `parejas fijas: ${hash}`, hash: '#' + hash, datos: fijas })),
  { nombre: 'parejas fijas: cómo se puntúa', hash: '#tabla', datos: fijas, tocar: ['Cómo se puntúa'] },
  { nombre: 'parejas fijas: el sorteo', hash: '#grupos', datos: fijas },
  { nombre: 'parejas fijas: el sorteo de un juego', hash: '#grupos', datos: fijas, tocar: ['Ver los partidos'] },
  { nombre: 'parejas fijas: un juego abierto', hash: '#juegos', datos: fijas, quien: 'dueño', tocar: ['Metegol'] },
  { nombre: 'parejas fijas: un partido', hash: '#partido/' + fijas.matches[2].id, datos: fijas },
  { nombre: 'parejas fijas: por arrancar', hash: '#comienzo', datos: { ...abierta, players: ocho, games: liga.map(g => ({ ...g, rounds: 1 })), answered: ocho.map(x => x.id) }, quien: 'dueño' },
  { nombre: 'parejas fijas: a medio armar', hash: '#comienzo', datos: { ...abierta, players: ocho, games: liga.map(g => ({ ...g, rounds: 1 })), answered: ocho.map(x => x.id) }, quien: 'dueño', tocar: ['Maximiliano', 'Constantino', 'ElChichi'] },
  { nombre: 'parejas fijas: ya cargadas', hash: '#comienzo', datos: { ...abierta, players: ocho, games: liga, answered: ocho.map(x => x.id), matches: fijas.matches.map(x => ({ ...x, score_a: null, score_b: null, played_at: null })) }, quien: 'dueño' },
  ...['hoy', 'tabla', 'cuentas'].map((hash): Escena => ({ nombre: `parejas fijas, terminado: ${hash}`, hash: '#' + hash, datos: fijasFin })),
  { nombre: 'parejas fijas: empate', hash: '#tabla', quien: 'dueño', datos: { ...fijasFin, matches: fijasFin.matches.map((x, i) => ![0, 2, 6].includes(i) ? x : { ...x, score_a: 0, score_b: 1 }) } },
  { nombre: 'empate en la punta', hash: '#tabla', datos: empate, quien: 'dueño' },
  { nombre: 'espera: la sala', datos: espera },
  { nombre: 'espera: falta activar los avisos', datos: espera, avisos: 'default', navegador: true },
  { nombre: 'espera: cuestionario a medias', datos: { ...espera, answered: [] }, tocar: ['Cerrar'] },
  { nombre: 'espera: mi cuenta', hash: '#perfil', datos: espera },
  { nombre: 'espera: lo que ve quien organiza', hash: '#espera', datos: espera, quien: 'dueño' },
  { nombre: 'comenzar: faltan responder', hash: '#comienzo', datos: espera, quien: 'dueño' },
  { nombre: 'comenzar: con partidos de prueba', hash: '#comienzo', datos: { ...espera, matches: sorteado.matches, drawn: true }, quien: 'dueño' },
  { nombre: 'comenzar: uno no viene', hash: '#comienzo', datos: { ...espera, players: espera.players.map((x, i) => ({ ...x, active: i !== 1 })) }, quien: 'dueño', tocar: ['No viene'] },
  { nombre: 'comenzar: abierta, falta arrancar', hash: '#comienzo', datos: abierta, quien: 'dueño' },
  { nombre: 'abierta sin sortear: inicio de quien organiza', datos: abierta, quien: 'dueño' },
  { nombre: 'abierta sin sortear: inicio de un jugador', datos: abierta },
  { nombre: 'abierta sin sortear: partidos', hash: '#partidos', datos: abierta },
  { nombre: 'abierta sin sortear: recorrido', datos: abierta, recorrido: true },
  { nombre: 'abierta sin sortear: recorrido de los partidos', datos: abierta, recorrido: true, tocar: ['Mostrame', 'Siguiente'] },
  { nombre: 'comenzar: ya empezó', hash: '#comienzo', datos: sorteado, quien: 'dueño' },
  { nombre: 'comenzar: todo listo', datos: listos, quien: 'dueño' },
  { nombre: 'espera: ya voté', datos: espera, votos },
  { nombre: 'espera: ya voté y falta activar los avisos', datos: espera, votos, avisos: 'default', navegador: true },
  { nombre: 'espera: un juego nuevo', datos: { ...listos, answers: { [p[0]]: { [games[0].id]: [] } } }, tocar: ['Cerrar'] },
  { nombre: 'cuestionario: un juego nuevo', datos: { ...listos, answers: { [p[0]]: Object.fromEntries(games.slice(0, 5).map(g => [g.id, []])) } } },
  { nombre: 'notificaciones: en la espera', hash: '#novedades', datos: espera, votos },
  { nombre: 'notificaciones: vacías', hash: '#novedades', datos: espera },
  { nombre: 'votar: por primera vez', hash: '#votar', datos: espera },
  { nombre: 'votar: con propuestas', hash: '#votar', datos: espera, votos },
  { nombre: 'votar: quien organiza', hash: '#votar', datos: espera, quien: 'dueño', votos },
  { nombre: 'votar: sumar uno', hash: '#votar', datos: espera, quien: 'dueño', votos, tocar: ['Sumar al torneo'] },
  { nombre: 'votar: ya empezó', hash: '#votar', datos: sorteado, quien: 'dueño', votos },
  { nombre: 'hoy: cómo va la votación', datos: espera, quien: 'dueño', votos },
  { nombre: 'invitación: portada', hash: code, datos: invitado, quien: 'nadie' },
  { nombre: 'invitación: crear cuenta', hash: code, datos: invitado, quien: 'nadie', tocar: ['Sumarme'] },
  { nombre: 'invitación: ya tengo cuenta', hash: code, datos: invitado, quien: 'nadie', tocar: ['Ya tengo cuenta'] },
  { nombre: 'invitación: foto', hash: code, datos: invitado },
  { nombre: 'invitación: apodo', hash: code, datos: invitado, tocar: ['Prefiero este personaje'] },
  { nombre: 'link del grupo: portada', hash: code, datos: grupo, quien: 'nadie' },
  { nombre: 'link del grupo: quién sos', hash: code, datos: grupo },
  { nombre: 'invitar: cambiar el link del grupo', hash: '#invitar', datos: pocos, quien: 'dueño', tocar: ['Cambiar o apagar el link'] },
  { nombre: 'cargando' },
  { nombre: 'cargando sin señal' },
  { nombre: 'solo para invitados', datos: null, quien: 'nadie', tocar: ['Tengo una invitación'] },
  { nombre: 'cuenta que no está en la lista', datos: null, tocar: ['Tengo una invitación'] },
  { nombre: 'inicio sin cuenta', ruta: '/', quien: 'nadie', tocar: ['Tengo una invitación'] },
  { nombre: 'inicio con torneos', ruta: '/' },
  { nombre: 'instalar', hash: code, datos: invitado, quien: 'nadie', navegador: true },
  { nombre: 'instalar: invitación usada', hash: code, datos: null, quien: 'nadie', navegador: true },
  { nombre: 'instalar en Android', hash: code, datos: invitado, quien: 'nadie', navegador: true, android: true },
  { nombre: 'instalar en Android, a mano', hash: code, datos: invitado, quien: 'nadie', navegador: true, android: true, tocar: ['Instalar'] },
  { nombre: 'adentro de otra aplicación', hash: code, datos: invitado, quien: 'nadie', navegador: true, android: true, agente: '; wv' },
  { nombre: 'avisos: activar', hash: '#avisos', datos: sorteado, avisos: 'default' },
  { nombre: 'avisos: listo', hash: '#avisos', datos: sorteado, avisos: 'granted', navegador: true },
  { nombre: 'avisos: bloqueados', hash: '#avisos', datos: sorteado, avisos: 'denied' },
  ...['bienvenida', 'inicio', 'partidos', 'práctica'].map((x, i): Escena => ({ nombre: 'recorrido: ' + x, datos: alEmpezar, recorrido: true, tocar: ['Mostrame', 'Siguiente', 'Siguiente'].slice(0, i) })),
  ...['práctica guardada', 'tabla', 'fotos', 'cuentas', 'final'].map((x, i): Escena => ({ nombre: 'recorrido: ' + x, datos: alEmpezar, recorrido: true, tocar: [...PRACTICA, 'Siguiente', 'Siguiente', 'Siguiente', 'Terminar'].slice(0, 5 + i) })),
  { nombre: 'recorrido: tabla empezada', datos: con(confirmar), recorrido: true, tocar: [...PRACTICA, 'Siguiente'] },
  { nombre: 'hoy, la última media hora', datos: { ...abierto, answered: [p[0]] }, hora: '2027-01-01T02:45:00Z' },
  { nombre: 'cuenta regresiva', datos: sorteado, hora: '2027-01-01T02:59:52Z' },
  { nombre: 'feliz año', datos: sorteado, hora: '2027-01-01T03:00:30Z' },
]

// Catorce fotos: de la noche, del juego de nombre largo y de un partido.
const fotos = Array.from({ length: 14 }, (_, i) => ({ id: id(200 + i), by: p[i % 7], game: i % 3 === 1 ? games[5].id : i % 3 ? jugadoPar.game_id : null, match: i % 3 === 2 ? jugadoPar.id : null, at: T(23 - i),
  comments: i % 5 !== 2 ? [] : [[1, '¡Qué momento!'], [5, 'Esa cara es de los que ya se comieron todo el asado y todavía preguntan a qué hora sale la picada, el postre y el brindis. No lo puedo creer: hay que imprimirla en grande y colgarla en el quincho.'], [0, 'jajajajajajajajajajajajajajajajajajajajajajaja']].map(([by, text], j) => ({ id: id(300 + i * 10 + j), by: p[by as number], text, at: T(20 + j) })) }))

export const slug = tournament.slug
export const direccion = (e: Escena) => (e.ruta ?? `/t/${slug}`) + (e.hash ?? '')
/** Lo que contesta la base simulada. */
export function respuesta(e: Escena, url: string): unknown {
  if (url.includes('/rpc/get_tournament')) return e.datos ?? null
  if (url.includes('/rpc/my_tournaments')) return { admin: true, tournaments: [{ slug, name: tournament.name, event_date: '2026-12-31' }, { slug: 'otro', name: 'Campeonato de verano en la costa', event_date: '2027-02-01' }] }
  if (url.includes('/rpc/push_info')) return { key: null, phones: 7 }
  if (url.includes('/rest/v1/tournaments')) return e.quien === 'dueño' ? [{ id: tournament.id }] : []
  if (url.includes('/rest/v1/player_invites')) return p.map(x => ({ player_id: x, code: 'a'.repeat(32) }))
  if (url.includes('/rest/v1/group_invites')) return [{ code: 'b'.repeat(32) }]
  // Inventadas, del largo de las reales: las reales no van al repo.
  if (url.includes('/rpc/get_lobby')) return ['Pensé que venían a jugar y no a comerse todo el asado']
  if (url.includes('/rpc/get_votes')) return e.votos ?? { games: {}, ideas: [] }
  if (url.includes('/rpc/get_photos')) return {}
  if (url.includes('/rpc/get_album')) return { photos: fotos }
  return null
}

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9$) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'
/** Corre antes que la app: la hora, la cuenta y si se abrió desde el ícono. `clave` es donde la librería guarda la sesión. */
export const preludio = (e: Escena, clave: string) => `(() => {
  const real = Date, salto = ${Date.parse(e.hora ?? T(18))} - real.now()
  window.Date = class extends real { constructor(...a) { a.length ? super(...a) : super(real.now() + salto) } static now() { return real.now() + salto } }
  const poner = (o, k, v) => Object.defineProperty(o, k, { value: v, configurable: true })
  poner(navigator, 'userAgent', ${JSON.stringify(e.android ? ANDROID.replace('$', e.agente ?? '') : IPHONE)})
  poner(navigator, 'standalone', ${!e.navegador})
  if (!window.Notification) window.Notification = class {}
  if (!window.PushManager) window.PushManager = class {}
  poner(Notification, 'permission', ${JSON.stringify(e.avisos ?? 'granted')})
  ${e.recorrido ? '' : `localStorage.setItem('recorrido:${slug}', '1')`}
  localStorage.setItem('sinfoto:${slug}', '1'); localStorage.setItem('avisos:${slug}', '1')
  ${e.quien === 'nadie' ? '' : `sessionStorage.setItem('en-el-navegador', '1')
  const usuario = { id: '${id(99)}', aud: 'authenticated', email: 'un.mail.bastante.largo.de.prueba@example.com', app_metadata: {}, user_metadata: {}, created_at: '${T(1)}' }
  localStorage.setItem('${clave}', JSON.stringify({ access_token: 'a.eyJleHAiOjk5OTk5OTk5OTl9.b', refresh_token: 'r', token_type: 'bearer', expires_in: 9e8, expires_at: 9999999999, user: usuario }))`}
})()`
