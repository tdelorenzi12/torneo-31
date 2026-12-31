# Guía para Claude Code

Textos de la interfaz en español rioplatense. El organizador maneja todo. Cada jugador entra con su mail, responde el cuestionario y carga solo los resultados de sus partidos. El torneo es privado: sin invitación o cuenta vinculada no se ve nada.

## Dónde está cada cosa
- `src/lib/rules.ts`: reglas puras (sorteo, puntos, campeón, cuentas). Todo cambio de reglas va acá, con su prueba en `rules.test.ts`.
- `src/lib/db.ts`: Supabase. Los del torneo leen con la función `get_tournament(slug, invitación)`; el dueño escribe directo en las tablas (RLS) y el resto solo por funciones: `join_tournament`, `set_alias`, `submit_survey`, `first_draw`, `draw_teams`, `record_result`, `confirm_result` y `pass_referee`. El organizador también carga resultados con `record_result`.
- `src/views/Tournament.tsx`: el torneo (`/t/:slug`) y qué se abre encima. `Nav.tsx`: direcciones, transiciones, secciones que se deslizan, pantallas y hojas.
- `Story.tsx`: la entrada (portada, cuenta, selfie, apodo, cuestionario), el sorteo contado y Mi cuenta. `Today.tsx`: Inicio, que en el código y en esta guía también es Hoy, con dirección `#hoy` (actividades, cuentas, lo que toca ahora, tu día como tablero). `Matches.tsx`: partidos y la hoja de cada uno. `Table.tsx`: la tabla. `Money.tsx`: las cuentas (saldos, gastos y pagos).
- `Home.tsx`: lista de torneos. `Login.tsx`: el formulario de entrar o crear cuenta. `Icon.tsx`: dibujos; el de cada juego lo elige el organizador (`games.icon`) y, si no eligió, sale del nombre.
- `src/views/Organize.tsx`: lo del organizador, una cosa por pantalla (jugadores, juegos, cuestionario, invitar, cierre). `Face.tsx`: los personajes.
- `Waiting.tsx`: la sala de espera hasta que empieza el torneo, y el cartel de que arrancó.
- `Tour.tsx`: el recorrido que muestra la app la primera vez que cada uno entra con el torneo empezado.
- `Votes.tsx`: votar y proponer juegos en la sala de espera (`#votar`). Es la misma pantalla para todos; a quien organiza le suma quién votó qué y qué hacer con las propuestas.
- `Install.tsx` y `src/lib/install.ts`: instalar la app desde el link, y volver al torneo al abrir el ícono.
- `Bell.tsx`: la campanita y la lista de notificaciones (`#novedades`).
- `Pops.tsx`: los carteles que salen solos con la app abierta (juegos propuestos, fotos, equipos sorteados, resultados).
- `Gallery.tsx` y `src/lib/album.ts`: las fotos (la sección Galería, la hoja de la cámara, las de un juego, las de un partido y verlas en grande); subirlas, bajarlas, guardarlas en el celular y comentarlas.
- `NewYear.tsx`: Año Nuevo (invitación en Hoy, activar avisos, cuenta regresiva y saludo). `src/lib/push.ts`: el permiso y la suscripción del celular. `public/sw.js`: muestra el aviso con la app cerrada y una pantalla propia sin conexión; no guarda páginas.
- `supabase/functions/avisos/`: manda los avisos pendientes. Se publica aparte, con `verify_jwt` en false.
- `supabase/migrations/`: esquema. Proyecto `qykepftvznrzrbtskgqt` (São Paulo). Solo quien está en la tabla `admins` crea torneos; se agrega gente por SQL. Las migraciones van antes que el sitio, y el nombre del archivo lleva la versión con la que quedó en la base.
- `scripts/sitio.mjs`: después de cada publicación, GitHub comprueba con esto que producción tenga la versión nueva y que sin cuenta no muestre datos. Solo lee.

## Lo que vale siempre
- El repo es público: ningún secreto, mail, teléfono, nombre real ni link de invitación en el código, las pruebas, los commits o los pull requests. `src/lib/config.ts` lleva solo datos públicos: nunca la clave `service_role` ni una `sb_secret_`.
- El torneo es privado: toda función nueva que lea datos comprueba `is_member`, y si muestra algo del juego, `can_play`.
- `get_tournament` es SECURITY DEFINER a propósito y se puede llamar sin cuenta para abrir una invitación. El aviso del linter de Supabase por esa función es esperado, igual que por las demás funciones para jugadores: cada una comprueba `auth.uid()`. `lobby_lines`, `survey_answers`, `player_hints`, `photos`, `photo_comments`, `expense_shares`, `game_votes`, `game_ideas`, `idea_votes` y las tablas `push_*` no tienen políticas a propósito. La función `avisos` no verifica quién llama porque no recibe nada: solo vacía la cola.
- `npm run dev` sin `.env.local` usa la base real: no cargar datos de prueba ahí.
- Mergear a `main` publica solo, en menos de un minuto. Antes de publicar: `npm test && npm run build`.

## Reglas por tema
Están en `.claude/rules/` y se cargan solas al abrir los archivos de cada tema. Si hace falta una sin abrir el código, leerla ahí. Una decisión nueva se anota en la de su tema, no acá.
- `juego.md`: puntos, sorteo, tabla, cuestionario, resultados y quién los confirma.
- `acceso.md`: entrar, invitar, instalar, sala de espera, votar juegos.
- `fotos.md`, `cuentas.md` y `avisos.md`: cada una lo suyo.
- `pantallas.md`: diseño, textos y navegación.

## Cómo se trabaja
- Una rama por cambio y un pull request a `main`. Mergear, migrar la base y publicar los decide el dueño.
- Antes de cambiar la base, `/migrar`. Para publicar, `/publicar`. Qué correr según lo que cambió, `/probar`.
- Una migración la revisa además el agente `revisor-base`, que mira permisos y privacidad con ojos nuevos.
- Una dependencia, un hook o una skill se suma cuando resuelve un problema que ya apareció.
