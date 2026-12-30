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
- `Votes.tsx`: votar y proponer juegos en la sala de espera (`#votar`). Es la misma pantalla para todos; a quien organiza le suma quién votó qué y qué hacer con las propuestas.
- `Install.tsx` y `src/lib/install.ts`: instalar la app desde el link, y volver al torneo al abrir el ícono.
- `Gallery.tsx` y `src/lib/album.ts`: las fotos (la sección Galería, la hoja de la cámara, las de un juego, las de un partido y verlas en grande); subirlas, bajarlas y guardarlas en el celular.
- `NewYear.tsx`: Año Nuevo (invitación en Hoy, activar avisos, cuenta regresiva y saludo). `src/lib/push.ts`: el permiso y la suscripción del celular. `public/sw.js`: muestra el aviso con la app cerrada y una pantalla propia sin conexión; no guarda páginas.
- `supabase/functions/avisos/`: manda los avisos pendientes. Se publica aparte, con `verify_jwt` en false.
- `supabase/migrations/`: esquema. Proyecto `qykepftvznrzrbtskgqt` (São Paulo). Solo quien está en la tabla `admins` crea torneos; se agrega gente por SQL. Las migraciones van antes que el sitio, y el nombre del archivo lleva la versión con la que quedó en la base.

## Reglas
- Ganar 3, empatar 1, perder 0. En parejas suman los dos. Cada juego da hasta 6 puntos por persona, juegue los partidos que juegue.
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

- `players.name` es el apodo: lo elige cada uno al sumarse, lo cambia cuando quiere y es lo único que ven los demás. El mail nunca se muestra.
- Se invita con un solo link para el grupo (`group_invites`, arriba en Invitar): lleva un código secreto, y quien lo abre crea su cuenta y elige su nombre entre los que faltan (`group`, `isGuest`). Un nombre elegido no se vuelve a elegir. El código lo pone la base; el dueño lo cambia o lo apaga. Deja de abrir cuando entraron todos o se cerró el torneo, y con él no se ven partidos ni respuestas. La dirección sin código no muestra nada: si dejara elegir nombre, cualquiera que la conozca ocuparía un lugar. `guess_player` compara el mail con `player_hints` solo para sugerir cuál es.
- Solo entra quien el organizador anotó en Jugadores. Además del link del grupo, cada jugador nace con su código en `player_invites` (lo lee solo el dueño) y se le manda por `/t/:slug#i=<código>` desde Invitar. Sirve hasta que alguien se vincula; Desvincular lo cambia. Un mail en una lista no alcanzaría: nadie verifica los mails al registrarse.
- `get_tournament` devuelve nulo a quien no es dueño, ni jugador vinculado, ni trae una invitación sin usar o el código del grupo, igual que si el torneo no existiera (`Locked`). Toda función nueva que lea datos del torneo tiene que comprobar `is_member`.
- El dueño es el único que se suma sin ningún código, eligiéndose de la lista.
- En el celular la app se usa instalada: quien abre el link en el navegador ve solo `Install` (`needsInstall`), con una salida chica para seguir ahí. En una computadora se usa en el navegador. Es comodidad, no seguridad: lo que ve cada uno lo decide siempre la base.
- La cuenta se crea adentro de la app, porque en iPhone y iPad el ícono no comparte la sesión con el navegador. La invitación llega de dos maneras: `manifest.webmanifest` no lleva `start_url` a propósito, así el ícono guarda la dirección completa; `app.webmanifest`, para los demás, abre `/` y `lastTournament` sigue desde ahí. Si se pierde, se pega (`PasteInvite`).
- Selfie: el teléfono la recorta a 256 px (`photo.ts`) y va a `player_photos` con `set_photo`. `get_photos` se pide solo cuando cambia algún `photo_at`. `Face` la muestra sola a partir del contexto `Photos`.
- Fotos: cada una es de un partido, de un juego o de la noche. El celular la achica (`shrink`: hasta 480 KB, más una miniatura) y sube las dos a `fotos`, un bucket privado. `photos` no tiene políticas: se escribe con `add_photo`, `finish_photo` y `delete_photo`, se lee con `get_album`, y los archivos los cuida `photo_allowed`. Borra quien la subió o el organizador.
- Cualquiera del torneo descarga una foto (desde la foto en grande) o varias (`PickPhotos`, `#elegir`). Usa la misma caché: si los 8 bajan un álbum lleno son menos de 2 GB. En iPhone y iPad se guardan con el menú de compartir (`saveFiles`), que pide un toque reciente: si bajarlas tardó, el botón queda en "Guardar". Son las fotos ya achicadas, no las originales.
- Los topes están en `photo_limits` (70 por persona, 500 en total) y no se nombran en ninguna pantalla. Salen del plan gratis: 1 GB guardado y, lo que se acaba primero, 5 GB de descarga por mes. Pasarse puede frenar toda la app. Por eso cada celular baja cada foto una sola vez (caché `fotos`, que se borra al salir de la cuenta) y las miniaturas recién cuando se ven.
- El torneo empieza cuando el organizador toca Comenzar (`tournaments.opened_at`). Hasta entonces los demás se hacen la cuenta, contestan el cuestionario y quedan en la sala de espera: `get_tournament` no les manda partidos, actividades, fotos ni respuestas ajenas, un disparador (`wait_for_opening`) no los deja tocar partidos ni fotos, y los avisos de partidos le llegan solo al dueño. Una función nueva que muestre algo del juego comprueba `can_play`, no solo `is_member`. El organizador usa todo desde antes.
- Mientras se espera se votan los juegos ("Me gusta" o "No me va"; sin marcar es que no opinó) y se proponen otros. Se lee con `get_votes` y se escribe con `vote_game`, `propose_game` y `want_idea`, hasta que empieza. Los votos ajenos los ve solo el dueño; las propuestas y quién las pidió, todos. `game_key` junta las repetidas aunque estén escritas distinto (mayúsculas, tildes, signos, artículo, plural).
- Una propuesta nunca entra sola: el dueño la suma o la descarta (`decide_idea`). Quien la pidió ya queda con el juego votado.
- Si se suma un juego antes de comenzar, a quien ya contestó se le pregunta solo por ese (`newGames`: el juego no figura en su respuesta; lo que da igual se guarda vacío). Por eso `submit_survey` acepta respuestas hasta comenzar, aunque ya hayan contestado todos.
- Comenzar cierra el cuestionario con las respuestas que haya, y recién ahí se sortea con quienes estén activos: quien no contestó no frena a nadie. Antes, "No viene" (`setActive`) baja también `survey_size`, así el cuestionario no se cierra para los demás. Para comenzar no puede haber resultados cargados de prueba. Mientras nadie jugó se puede volver a la sala de espera.
- Cuentas se abre solo desde Inicio, con el rectángulo que muestra el saldo propio y "beta" (`Bills`, lo eligió el dueño): no va en la barra. La usan todos los del torneo desde que empieza. Un gasto dice quién pagó y entre quiénes, en partes iguales, por partes o por montos (`expense_shares`); un pago entre dos es otra fila, de tipo `payment`. Los saldos no se guardan: salen de `owed`, `balances` y `settleUp`, en pesos enteros, y suman siempre cero.
- Se escribe solo con `save_expense` y `delete_expense`. Cualquiera carga un gasto; lo cambia o borra quien lo cargó, quien pagó o el organizador. Un pago lo anota una de las dos partes o el organizador, y le avisa a la otra. El id lo pone el celular, así un reintento no duplica; si ya hay uno parecido devuelve cuál y se pregunta.
- El campeón paga `discount`% menos, pero solo en lo que se divide en partes iguales y recién con el torneo cerrado. La diferencia la pone el resto de ese gasto. `tournaments.payers` quedó sin uso.
- Cuestionario: se abre cuando hay `survey_size` jugadores (7) y termina solo cuando responden todos los activos. Hasta ahí nadie ve respuestas ajenas, ni el dueño; después las ven todos los del torneo.
- Con el torneo empezado y el cuestionario terminado, el primer teléfono de un jugador que se entera sortea los partidos (`first_draw`, que comprueba que sea parejo). `drawVoted` junta en los partidos a quienes se eligieron, sin cambiar cuántos juega cada uno.
- En parejas el sorteo define los cuatro de cada partido. Los equipos los sortea la base al momento de jugar (`draw_teams`), una sola vez y con más chances para quienes se eligieron. Hasta entonces `teams_at` es nulo y los lados no se muestran (`needsTeams`).
- Avisos al celular: textos y horas están en `push_notices` (se cambian por SQL, sin publicar) y las horas de la pantalla en `NewYear.tsx`. pg_cron llama a `push_tick` cada minuto esa noche; `push_sends` evita repetir y reintenta. En el iPhone solo llegan si la app se agregó al inicio, que además guarda la sesión aparte de Safari. No cambiar `push_key`: dejaría a todos sin avisos.
- Un resultado lo carga cualquiera de los que juegan y lo confirma alguien del otro lado (`matches.review`). Suma desde que se carga: si nadie contesta, vale. Lo que carga el organizador en un partido que no juega no necesita confirmación; en los que juega es uno más.
- Si no coinciden (`disputed`), no suma hasta que lo define `referee`: alguien al azar con cuenta que no jugó ese partido. Si no lo vio, o pasan 3 minutos sin respuesta, se pasa a otro (`pass_referee`); si no queda nadie, define el organizador. Coincidir es el mismo ganador; el puntaje se compara solo si lo pusieron los dos.
- Cuando un resultado queda firme (confirmado, definido, o cargado por el organizador sin jugar) se les anuncia a todos: aviso al celular desde la base (disparador `announce_result`) y cartel de seis segundos para quien tiene la app abierta (`announced`, `Results`). Las dos reglas tienen que coincidir. Lo que nadie confirmó suma y figura en Actividades con "falta confirmar", pero no se anuncia.
- Mientras nadie contestó lo corrige el lado que lo cargó. Ya confirmado o definido, solo el organizador.
- Lo que se espera de alguien sale de `asksFor`: abre la hoja sola, va en Hoy como próximo paso y llega como aviso al celular de esa cuenta (`push_phones.user_id`, que se completa al abrir la app). Si el aviso falla, el resultado se guarda igual.

## Diseño
- Look de juego de fiesta: violeta, Lilita One + Nunito, botones con relieve, un color por juego y un personaje por persona.
- La portada y las pantallas de instalar llevan de fondo la foto de Boni (`public/boni.webp`, componente `Boni`): sin la otra persona que salía y con los bordes ya transparentes. No se le cambian la cara, el cuerpo ni el gesto. Es pública, como el ícono.
- El logo de la app es `Medal` (`src/img/medalla.webp`): Boni asomado de un círculo amarillo, elegido por el dueño. Va al cargar (al menos 2,5 segundos desde que se ve, `SPLASH_MS`: lo pidió el dueño), en la lista de torneos y en `Locked`. El personaje con corona es solo de los jugadores. La vista previa del link es `public/vista-previa.jpg`; si cambia la imagen, cambiarle el nombre, porque WhatsApp guarda la vieja.
- Los textos no nombran marcas ni modelos de celular. Los pasos que necesita solo un tipo de teléfono se muestran solo ahí, hablando de "este celular".
- La app lleva de la mano: `Welcome` abre sola lo que falta (`missingStep`) y Hoy muestra un solo próximo paso. Antes de sumar un botón a una sección, pensar si no es un paso de Hoy.
- Actividades (resultados y avisos del organizador) va arriba de todo en Hoy, antes del próximo paso: lo pidió el dueño. Muestra tres y el resto se abre aparte.
- Las frases de la sala de espera son chistes internos: viven en `lobby_lines` (se cambian por SQL, sin publicar) y las lee `get_lobby` solo para quien ya tiene cuenta. No escribirlas en el repo, tampoco en pruebas ni en capturas.
- En la sala de espera no hay nada del torneo para tocar: solo Mi cuenta, votar los juegos, activar los avisos y lo que falte de la entrada. Va con la foto de Boni, que eligió el dueño.
- Navegación como en el iPhone: cuatro secciones que se pasan deslizando (Inicio, Partidos, Tabla, Galería), iguales para todos; las pantallas entran desde la derecha y se vuelve con la flecha o el gesto; un partido se abre en una hoja que se cierra arrastrando. Lo de organizar va en su botón, nunca en la barra. En el medio de la barra va la cámara, que no es una sección: abre una hoja. Lo que se abre encima de otra cosa sin cerrarla (`…/foto/<id>`, `…/camara`) lo separa `layers`.
- Las secciones reemplazan la dirección (`#tabla`); lo que se abre encima se apila en el historial. Siempre con `go` y `back`.
- Ningún campo con letra de menos de 16 px: el iPhone agranda toda la página al tocarlo y en la app instalada queda así, cortada. Nada fijo debajo de la cámara ni de la barra del sistema: usar `--top`, `--bottom` y `--side`.
- Lo que ocupa toda la pantalla (`.shell`, `.story`, `.screen`) lleva fondo propio: de ahí saca el iPhone el color de la barra de estado.
- Una pantalla nueva se agrega a `e2e/escenas.ts`: `medidas.e2e.ts` la mide en 13 tamaños de celular.
- En la historia, el botón va abajo salvo donde se escribe: ahí va pegado al campo, para que no lo tape el teclado.
- Cada pantalla pide una sola cosa. Para cargar un partido alcanza con tocar a quien ganó (se guarda 1-0 y no se muestra puntaje).
- En el teléfono (`localStorage`) quedan solo recuerdos sin permisos: si no quiso foto, si ya vio el sorteo y a qué torneo volver. Ese último lleva la invitación solo hasta que se usa. Los permisos salen de `mine`, el jugador vinculado a la cuenta.
- Compartir o guardar en el celular es siempre el ícono solo, sin texto (`Share`). Los botones que guardan datos sí dicen Guardar.
- Los avisos flotantes van arriba y nunca llevan botones, porque taparían a otros. Deshacer un resultado va en la hoja de ese partido.

## Cuidado
- `get_tournament` es SECURITY DEFINER a propósito y se puede llamar sin cuenta para abrir una invitación. El aviso del linter de Supabase por esa función es esperado, igual que por las demás funciones para jugadores: cada una comprueba `auth.uid()`. `lobby_lines`, `survey_answers`, `player_hints`, `photos`, `expense_shares`, `game_votes`, `game_ideas`, `idea_votes` y las tablas `push_*` no tienen políticas a propósito. La función `avisos` no verifica quién llama porque no recibe nada: solo vacía la cola.
- Con mala señal la sesión guardada puede no renovarse, y la librería avisa como si no hubiera cuenta. Eso no es quedar afuera (`hasAccount`): se muestra la carga con "Probar de nuevo", nunca `Locked`. Lo que lee se corta a los 10 segundos (`patient`); lo que guarda, no.
- `src/lib/config.ts` solo lleva datos públicos (el repo es público). Nunca la clave `service_role` ni una `sb_secret_`.
- Antes de publicar: `npm test && npm run build`.

## Cómo se trabaja
- Una rama por cambio y un pull request a `main`. Mergear, migrar la base y publicar los decide el dueño.
- Antes de cambiar la base, `/migrar`. Para publicar, `/publicar`. Qué correr según lo que cambió, `/probar`.
- `npm run dev` sin `.env.local` usa la base real: no cargar datos de prueba ahí.
- Una dependencia, un hook o una skill se suma cuando resuelve un problema que ya apareció.
