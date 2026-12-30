// Lo que devuelve get_tournament(slug), con gente inventada.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const names = ['Ana', 'Beto', 'Maximiliano Fernández', 'Dani']

export const torneo = {
  tournament: {
    id: id(1), slug: 'prueba-abcdefghjkmn', name: 'Torneo de prueba', event_date: '2026-12-31', discount: 20, payers: null,
    closed_at: null, tiebreak_challenge: null, tiebreak_winner: null, created_at: '2026-12-30T12:00:00Z',
    survey_size: 7, survey_done_at: null,
  },
  games: [
    { id: id(11), name: 'FIFA', team_size: 1, allow_draw: true, rounds: 2, enabled: true, note: '', position: 0 },
    { id: id(12), name: 'Metegol', team_size: 2, allow_draw: false, rounds: 2, enabled: true, note: '', position: 1 },
  ],
  players: names.map((name, i) => ({ id: id(21 + i), name, active: true, linked: false })),
  matches: [
    { id: id(31), game_id: id(11), side_a: [id(21)], side_b: [id(22)], score_a: 3, score_b: 1, played_at: '2026-12-31T15:00:00Z', position: 0 },
    { id: id(32), game_id: id(11), side_a: [id(23)], side_b: [id(24)], score_a: null, score_b: null, played_at: null, position: 1 },
    { id: id(33), game_id: id(12), side_a: [id(21), id(23)], side_b: [id(22), id(24)], score_a: null, score_b: null, played_at: null, position: 2 },
  ],
  news: [{ id: id(41), body: 'Arrancamos a las 15', created_at: '2026-12-31T14:00:00Z' }],
  expenses: [{ id: id(51), concept: 'Comida', amount: 40000 }],
  me: null, answered: [], answers: {},
}
