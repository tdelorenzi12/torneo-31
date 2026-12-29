# Guía para Claude Code

Textos de la interfaz en español rioplatense. El organizador carga todo; los invitados solo miran con el link.

## Dónde está cada cosa
- `src/lib/rules.ts`: reglas puras (sorteo, puntos, campeón, cuentas). Todo cambio de reglas va acá, con su prueba en `rules.test.ts`.
- `src/lib/db.ts`: Supabase. Los invitados leen con la función `get_tournament(slug)`; el dueño escribe directo en las tablas (RLS).
- `src/views/Home.tsx`: login y lista de torneos. `src/views/Tournament.tsx`: el torneo (`/t/:slug`).
- `supabase/migrations/`: esquema. Proyecto `qykepftvznrzrbtskgqt` (São Paulo). La migración inicial ya está aplicada.

## Reglas
- Ganar 3, empatar 1, perder 0. En parejas suman los dos. Cada juego da hasta 6 puntos por persona, juegue los partidos que juegue.
- Hay campeón solo si se sortearon todos los juegos activos y se jugó todo, o si el organizador cerró el torneo.
- Al cerrar gana el mejor rendimiento (logrados / posibles) entre quienes jugaron al menos la mitad de sus partidos.
- Empate en la punta: el resto elige una prueba y el organizador carga quién ganó. Cambiar un resultado borra ese desempate.
- Quien se va queda afuera. Lo jugado se conserva y se sortea de nuevo solo lo pendiente.
- Solo FIFA admite empates (editable por juego).

## Cuidado
- `get_tournament` es SECURITY DEFINER a propósito: el slug lleva 12 caracteres al azar. El aviso del linter de Supabase por esa función es esperado.
- `src/lib/config.ts` solo lleva datos públicos (el repo es público). Nunca la clave `service_role` ni una `sb_secret_`.
- Antes de publicar: `npm test && npm run build`.
