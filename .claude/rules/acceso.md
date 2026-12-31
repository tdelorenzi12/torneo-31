---
paths:
  - "src/lib/{db,install,memory,config}.ts"
  - "src/views/{Story,Home,Login,Install,Organize,Tournament,Waiting,Votes}.tsx"
  - "public/*.webmanifest"
  - "index.html"
  - "supabase/**"
---
# Entrar, invitar, privacidad y sala de espera

- `players.name` es el apodo: lo elige cada uno al sumarse, lo cambia cuando quiere y es lo único que ven los demás. El mail nunca se muestra.
- Se invita con un solo link para el grupo (`group_invites`, arriba en Invitar): lleva un código secreto, y quien lo abre crea su cuenta y elige su nombre entre los que faltan (`group`, `isGuest`). Un nombre elegido no se vuelve a elegir. El código lo pone la base; el dueño lo cambia o lo apaga. Deja de abrir cuando entraron todos o se cerró el torneo, y con él no se ven partidos ni respuestas. La dirección sin código no muestra nada: si dejara elegir nombre, cualquiera que la conozca ocuparía un lugar. `guess_player` compara el mail con `player_hints` solo para sugerir cuál es.
- Solo entra quien el organizador anotó en Jugadores. Además del link del grupo, cada jugador nace con su código en `player_invites` (lo lee solo el dueño) y se le manda por `/t/:slug#i=<código>` desde Invitar. Sirve hasta que alguien se vincula; Desvincular lo cambia. Un mail en una lista no alcanzaría: nadie verifica los mails al registrarse.
- `get_tournament` devuelve nulo a quien no es dueño, ni jugador vinculado, ni trae una invitación sin usar o el código del grupo, igual que si el torneo no existiera (`Locked`). Toda función nueva que lea datos del torneo tiene que comprobar `is_member`.
- El dueño es el único que se suma sin ningún código, eligiéndose de la lista.
- En el celular la app se usa instalada: quien abre el link en el navegador ve solo `Install` (`needsInstall`), con una salida chica para seguir ahí. En una computadora se usa en el navegador. Es comodidad, no seguridad: lo que ve cada uno lo decide siempre la base.
- La cuenta se crea adentro de la app, porque en iPhone y iPad el ícono no comparte la sesión con el navegador. La invitación llega de dos maneras: `manifest.webmanifest` no lleva `start_url` a propósito, así el ícono guarda la dirección completa; `app.webmanifest`, para los demás, abre `/` y `lastTournament` sigue desde ahí. Si se pierde, se pega (`PasteInvite`).
- Son dos órdenes del organizador, en dos momentos (`Opening`), porque quiso que entren a la mañana y se juegue a la tarde. **Abrir la app** (`tournaments.opened_at`): entran todos, con aviso, y usan fotos y cuentas. **Sortear y arrancar** (`started_at`, `notStarted`): recién ahí se sortea, se ven partidos y respuestas ajenas y se cargan resultados. Entre las dos ningún teléfono sortea, ni el del dueño: lo frena `first_draw`. Volver a la sala de espera deshace las dos.
- Hasta que se abre, los demás se hacen la cuenta, contestan el cuestionario y quedan en la sala de espera: `get_tournament` no les manda partidos, actividades, fotos ni respuestas ajenas, un disparador (`wait_for_opening`) no los deja tocar partidos ni fotos, y los avisos de partidos le llegan solo al dueño (esos, hasta arrancar). Una función nueva que muestre algo del juego comprueba `can_play`, no solo `is_member`. El organizador usa todo desde antes.
- Mientras se espera se votan los juegos ("Me gusta" o "No me va"; sin marcar es que no opinó) y se proponen otros. Se lee con `get_votes` y se escribe con `vote_game`, `propose_game` y `want_idea`, hasta que se abre la app. Los votos ajenos los ve solo el dueño; las propuestas y quién las pidió, todos. `game_key` junta las repetidas aunque estén escritas distinto (mayúsculas, tildes, signos, artículo, plural).
- Una propuesta nunca entra sola: el dueño la suma o la descarta (`decide_idea`). Quien la pidió ya queda con el juego votado.
- Si se suma un juego antes de arrancar, a quien ya contestó se le pregunta solo por ese (`newGames`: el juego no figura en su respuesta; lo que da igual se guarda vacío). Por eso `submit_survey` acepta respuestas hasta arrancar, aunque ya hayan contestado todos.
- Arrancar cierra el cuestionario con las respuestas que haya, y recién ahí se sortea con quienes estén activos: quien no contestó no frena a nadie. Antes, "No viene" (`setActive`) baja también `survey_size`, así el cuestionario no se cierra para los demás. Para abrir o arrancar no puede haber resultados cargados de prueba. Mientras nadie jugó se puede volver a la sala de espera.
- Las frases de la sala de espera son chistes internos: viven en `lobby_lines` (se cambian por SQL, sin publicar) y las lee `get_lobby` solo para quien ya tiene cuenta. No escribirlas en el repo, tampoco en pruebas ni en capturas.
- En la sala de espera no hay nada del torneo para tocar: solo Mi cuenta, votar los juegos, activar los avisos y lo que falte de la entrada. Va con la foto de Boni, que eligió el dueño.
- Con mala señal la sesión guardada puede no renovarse, y la librería avisa como si no hubiera cuenta. Eso no es quedar afuera (`hasAccount`): se muestra la carga con "Probar de nuevo", nunca `Locked`. Lo que lee se corta a los 10 segundos (`patient`); lo que guarda, no.
