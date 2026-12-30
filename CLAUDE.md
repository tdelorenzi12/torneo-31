# Guía para Claude Code

Textos de la interfaz en español rioplatense. El organizador maneja todo. Cada jugador entra con su mail, responde el cuestionario y carga solo los resultados de sus partidos. Con el link se puede mirar sin cuenta.

## Dónde está cada cosa
- `src/lib/rules.ts`: reglas puras (sorteo, puntos, campeón, cuentas). Todo cambio de reglas va acá, con su prueba en `rules.test.ts`.
- `src/lib/db.ts`: Supabase. Todos leen con la función `get_tournament(slug)`; el dueño escribe directo en las tablas (RLS) y el resto solo por funciones: `join_tournament`, `set_alias`, `submit_survey`, `first_draw`, `draw_teams` y `record_result`.
- `src/views/Home.tsx`: lista de torneos. `Login.tsx`: entrar o crear cuenta. `Join.tsx`: sumarse, cuestionario e informe de quién juega con quién. `src/views/Tournament.tsx`: el torneo (`/t/:slug`): tabla, partidos, cuentas y novedades.
- `src/views/Organize.tsx`: lo del organizador, una cosa por pantalla (jugadores, juegos, cuestionario, invitar, cierre). `Face.tsx`: los personajes.
- `supabase/migrations/`: esquema. Proyecto `qykepftvznrzrbtskgqt` (São Paulo). Solo quien está en la tabla `admins` crea torneos; se agrega gente por SQL. Las migraciones van antes que el sitio, y el nombre del archivo lleva la versión con la que quedó en la base.

## Reglas
- Ganar 3, empatar 1, perder 0. En parejas suman los dos. Cada juego da hasta 6 puntos por persona, juegue los partidos que juegue.
- Un solo partido por persona en cada juego (`rounds` = 1, sin opción en pantalla). Si no da justo, juegan de más los menos posibles y se reparte entre los juegos (`drawGames`). Con 7: 4 partidos en los uno contra uno y 2 en parejas, y uno juega dos.
- Los juegos son abiertos: se agregan durante el día, tantos como quieran.
- Hay campeón solo cuando el organizador cierra el torneo, aunque ya se haya jugado todo. No se puede cerrar con juegos sin sortear.
- Al cerrar gana el mejor rendimiento (logrados / posibles) entre quienes jugaron al menos la mitad de sus partidos.
- Empate en la punta: el resto elige una prueba y el organizador carga quién ganó. Cambiar un resultado borra ese desempate.
- Quien se va queda afuera. Lo jugado se conserva y se sortea de nuevo solo lo pendiente.
- Solo FIFA admite empates (editable por juego).
- "Para jugar ya" sale de repasar los resultados por `played_at`: un partido sugerido sigue sugerido hasta que se juega. Corregir un resultado conserva su hora.

- `players.name` es el apodo: lo elige cada uno al sumarse, lo cambia cuando quiere y es lo único que ven los demás. El mail nunca se muestra.
- Selfie: el teléfono la recorta a 256 px (`photo.ts`) y va a `player_photos` con `set_photo`. `get_photos` se pide solo cuando cambia algún `photo_at`. `Face` la muestra sola a partir del contexto `Photos`.
- Cuestionario: se abre cuando hay `survey_size` jugadores (7) y termina solo cuando responden todos los activos. Hasta ahí nadie ve respuestas ajenas, ni el dueño; después las ve todo el mundo.
- Terminado el cuestionario, el primer teléfono de un jugador que se entera sortea los partidos (`first_draw`, que comprueba que sea parejo). `drawVoted` junta en los partidos a quienes se eligieron, sin cambiar cuántos juega cada uno.
- En parejas el sorteo define los cuatro de cada partido. Los equipos los sortea la base al momento de jugar (`draw_teams`), una sola vez y con más chances para quienes se eligieron. Hasta entonces `teams_at` es nulo y los lados no se muestran (`needsTeams`).
- Un resultado ya cargado no se pisa sin tocar Corregir. Cualquiera de los que juegan ese partido lo puede corregir.

## Diseño
- Look de juego de fiesta: violeta, Lilita One + Nunito, botones con relieve, un color por juego y un personaje por persona.
- La barra de abajo tiene cuatro secciones iguales para todos. Lo de organizar va en su botón, nunca en la barra.
- Cada pantalla pide una sola cosa. Para cargar un partido alcanza con tocar a quien ganó (se guarda 1-0 y no se muestra puntaje).
- "¿Quién sos?" se guarda solo en el teléfono (`localStorage`) y no da permisos (eso sale de `mine`, el jugador vinculado a la cuenta): muestra cuándo te toca y tus partidos.
- Los avisos flotantes van arriba y nunca llevan botones, porque taparían a otros. Deshacer un resultado va fijo en Partidos.

## Cuidado
- `get_tournament` es SECURITY DEFINER a propósito: el slug lleva 12 caracteres al azar. El aviso del linter de Supabase por esa función es esperado, igual que por las demás funciones para jugadores: cada una comprueba `auth.uid()`. `survey_answers` no tiene políticas a propósito.
- `src/lib/config.ts` solo lleva datos públicos (el repo es público). Nunca la clave `service_role` ni una `sb_secret_`.
- Antes de publicar: `npm test && npm run build`.
