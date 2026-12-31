export type Tournament = {
  id: string; slug: string; name: string; event_date: string | null
  discount: number; payers: number | null; closed_at: string | null
  tiebreak_challenge: string | null; tiebreak_winner: string | null; created_at: string
  /** Con cuántos jugadores se abre el cuestionario, y cuándo terminó. */
  survey_size: number; survey_done_at: string | null
  /** Cuándo lo abrió quien organiza. Nulo: los demás están en la sala de espera. */
  opened_at?: string | null
  /** Cuándo dio la orden de arrancar. Nulo: ya se puede usar la app, pero no hay partidos ni resultados. */
  started_at?: string | null
}
export type Game = {
  id: string; name: string; team_size: 1 | 2; allow_draw: boolean
  rounds: number; enabled: boolean; note: string; position: number
  /** El dibujo elegido. Vacío: se adivina por el nombre. */
  icon?: string | null
  /** Cuándo se sumó. Vacío: antes de que se anotara. */
  created_at?: string | null
}
export type Player = { id: string; name: string; active: boolean; /** Ya tiene cuenta. */ linked?: boolean; /** Cuándo cambió su foto. */ photo_at?: string | null }
export type Match = {
  id: string; game_id: string; side_a: string[]; side_b: string[]
  score_a: number | null; score_b: number | null; played_at: string | null; position: number
  /** En parejas, cuándo se sortearon los equipos. Antes de eso, los lados son provisorios. */
  teams_at?: string | null
  /** Cómo está el resultado: falta que confirme el otro lado, no coinciden, confirmado, o definido por un tercero. Vacío: lo cargó quien organiza. */
  review?: 'pending' | 'disputed' | 'ok' | 'ruled' | null
  review_at?: string | null
  loaded_by?: string | null
  /** La versión del otro lado, mientras no coinciden. */
  alt_a?: number | null; alt_b?: number | null; alt_by?: string | null
  /** Quién define. En una discusión sin nadie, define quien organiza. */
  referee?: string | null
}
export type News = { id: string; body: string; created_at: string }
export type Expense = {
  id: string; concept: string; /** En pesos enteros. */ amount: number
  /** Cómo se divide: partes iguales, tantas partes cada uno o montos exactos. `payment` es un pago entre dos: pone `paid_by` y cobra el único de `shares`. */
  kind: 'equal' | 'parts' | 'exact' | 'payment'
  paid_by: string
  /** Entre quiénes, con su parte: 1, cuántas partes o el monto. */
  shares: Record<string, number>
  /** Jugadores. Vacío: quien organiza, sin jugar. */
  created_by: string | null; updated_by: string | null
  created_at: string; updated_at: string
}
export type Vote = 'gusta' | 'no'
/** Un juego que propusieron. `by`: quiénes lo pidieron. `game`: ya está en el torneo. `off`: es uno que quien organiza había sacado. */
export type Idea = { id: string; name: string; by: string[]; declined: boolean; game: string | null; off: string | null
  /** Cuándo se propuso y quién. */
  at?: string; who?: string | null }
/** Lo que se vota en la sala de espera: por juego, qué marcó cada uno. A quien no organiza le llega solo lo suyo. */
export type Ballot = { games: Record<string, Record<string, Vote>>; ideas: Idea[] }
/** Por juego, a quién eligió: primera y segunda opción. */
export type Choices = Record<string, string[]>
export type Snapshot = {
  tournament: Tournament; games: Game[]; players: Player[]
  matches: Match[]; news: News[]; expenses: Expense[]
  /** Jugador vinculado a la cuenta que mira. Es lo único que da permiso para cargar sus partidos. */
  me: string | null
  /** De quién es la invitación con la que se está mirando, si todavía no se sumó. */
  invited?: string | null
  /** Se está mirando con el link del grupo, sin haberse sumado. `guess`: a qué jugador se parece el mail. */
  group?: { guess: string | null } | null
  /** Ya hay partidos sorteados, aunque todavía no se muestren. */
  drawn?: boolean
  /** Cambia cuando se suma o se borra una foto de la galería. Vacío si no se puede ver. */
  album?: string | null
  /** Quiénes respondieron. Las respuestas ajenas llegan recién cuando termina el cuestionario. */
  answered: string[]; answers: Record<string, Choices>
}
