---
paths:
  - "src/lib/{rules,rules.test,rounds.test,todos.test,db,types}.ts"
  - "src/views/{Today,Matches,Table,Tournament,Organize,Story,Tour}.tsx"
  - "supabase/**"
  - "e2e/**"
---
# Reglas del torneo: puntos, sorteo, tabla, cuestionario y resultados

- Ganar 1, empatar 0,5, perder 0 (el 1 lo eligió el dueño). En parejas suman los dos. Un juego con dos partidos por persona da hasta 2: pesa el doble que uno con uno. A quien le toca un partido de más, cada uno le vale menos (`winPoints`), así todos pueden llegar a lo mismo. "Cómo se puntúa" arma el texto con los juegos que hay.
- Partidos por persona (`rounds`, de 1 a 4 en pantalla, arranca en 1): son por juego y los mismos para todos. Si no da justo, juegan de más los menos posibles y se reparte entre los juegos (`drawGames`). Con 7 y uno: 4 partidos en los uno contra uno y 2 en parejas, y uno juega dos.
- Se cambian cuando sea, también con el juego empezado, en Organizar, Juegos: `changeRounds` mueve lo menos posible y `set_rounds` guarda todo junto. No toca lo jugado ni lo que ya tiene equipos. Al subir solo suma; al bajar saca lo que sobra. Cambiar `games.rounds` por otro lado deja partidos de menos (`needsRedraw` lo avisa).
- Todos juegan cada juego al menos una vez, con cualquier formato y aunque cambien la gente o los juegos (`todos.test.ts`). Si a alguien le falta partido, Hoy le pide al organizador volver a sortear (`needsRedraw`), y antes de cerrar se ve a quién le falta jugar (`unplayed`). Un juego en parejas necesita cuatro personas.
- Los juegos son abiertos: se agregan durante el día, tantos como quieran.
- Hay campeón solo cuando el organizador cierra el torneo, aunque ya se haya jugado todo. No se puede cerrar con juegos sin sortear.
- Al cerrar gana el mejor rendimiento (logrados / posibles) entre quienes jugaron al menos la mitad de sus partidos.
- En la tabla nadie comparte puesto. Con los mismos puntos va primero quien jugó menos, después a quien le fue mejor en los partidos entre los empatados y al final por apodo (`standings`). Eso ordena la tabla, no define al campeón.
- Empate en la punta al cerrar: el resto elige una prueba y el organizador carga quién ganó. Cambiar un resultado borra ese desempate.
- Quien se va queda afuera. Lo jugado se conserva y se sortea de nuevo solo lo pendiente.
- Solo FIFA admite empates (editable por juego).
- "Para jugar ya" sale de repasar los resultados por `played_at`: un partido sugerido sigue sugerido hasta que se juega. Corregir un resultado conserva su hora. Propone lo que deja a menos gente mirando, y sortear los equipos (`teams_at`) cuenta como estar jugando: ese partido pasa al frente aunque no fuera el sugerido. Nada vence por tiempo: se puede parar horas y seguir.
- Cuestionario: se abre cuando hay `survey_size` jugadores (7) y termina solo cuando responden todos los activos. Hasta ahí nadie ve respuestas ajenas, ni el dueño; después las ven todos los del torneo.
- Con el torneo arrancado (`started_at`) y el cuestionario terminado, el primer teléfono de un jugador que se entera sortea los partidos (`first_draw`, que comprueba que sea parejo). `drawVoted` junta en los partidos a quienes se eligieron, sin cambiar cuántos juega cada uno.
- En parejas el sorteo define los cuatro de cada partido. Los equipos los sortea la base al momento de jugar (`draw_teams`), una sola vez y con más chances para quienes se eligieron. Hasta entonces `teams_at` es nulo y los lados no se muestran (`needsTeams`).
- Un resultado lo carga cualquiera de los que juegan y lo confirma alguien del otro lado (`matches.review`). Suma desde que se carga: si nadie contesta, vale. Lo que carga el organizador en un partido que no juega no necesita confirmación; en los que juega es uno más.
- Si no coinciden (`disputed`), no suma hasta que lo define `referee`: alguien al azar con cuenta que no jugó ese partido. Si no lo vio, o pasan 3 minutos sin respuesta, se pasa a otro (`pass_referee`); si no queda nadie, define el organizador. Coincidir es el mismo ganador; el puntaje se compara solo si lo pusieron los dos.
- Mientras nadie contestó lo corrige el lado que lo cargó. Ya confirmado o definido, solo el organizador.
- Lo que se espera de alguien sale de `asksFor`: abre la hoja sola, va en Hoy como próximo paso y llega como aviso al celular de esa cuenta (`push_phones.user_id`, que se completa al abrir la app). Si el aviso falla, el resultado se guarda igual.
