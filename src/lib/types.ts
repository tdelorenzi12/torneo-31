export type Tournament = {
  id: string; slug: string; name: string; event_date: string | null
  discount: number; payers: number | null; closed_at: string | null
  tiebreak_challenge: string | null; tiebreak_winner: string | null; created_at: string
}
export type Game = {
  id: string; name: string; team_size: 1 | 2; allow_draw: boolean
  rounds: number; enabled: boolean; note: string; position: number
}
export type Player = { id: string; name: string; active: boolean }
export type Match = {
  id: string; game_id: string; side_a: string[]; side_b: string[]
  score_a: number | null; score_b: number | null; played_at: string | null; position: number
}
export type News = { id: string; body: string; created_at: string }
export type Expense = { id: string; concept: string; amount: number }
export type Snapshot = {
  tournament: Tournament; games: Game[]; players: Player[]
  matches: Match[]; news: News[]; expenses: Expense[]
}
