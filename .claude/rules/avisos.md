---
paths:
  - "src/views/{Bell,Pops,NewYear}.tsx"
  - "src/lib/push.ts"
  - "public/sw.js"
  - "supabase/functions/**"
  - "supabase/**/*avis*"
  - "supabase/**/*novedades*"
  - "supabase/**/*campanita*"
---
# Avisos al celular, carteles y campanita

- Avisos al celular: textos y horas están en `push_notices` (se cambian por SQL, sin publicar) y las horas de la pantalla en `NewYear.tsx`. pg_cron llama a `push_tick` cada minuto esa noche; `push_sends` evita repetir y reintenta. En el iPhone solo llegan si la app se agregó al inicio, que además guarda la sesión aparte de Safari. No cambiar `push_key`: dejaría a todos sin avisos.
- Cuando un resultado queda firme (confirmado, definido, o cargado por el organizador sin jugar) se les anuncia a todos: aviso al celular desde la base (disparador `announce_result`) y cartel de seis segundos para quien tiene la app abierta (`announced`, `Pops`). Las dos reglas tienen que coincidir. Lo que nadie confirmó suma y figura en Actividades con "falta confirmar", pero no se anuncia.
- Además se avisa a todos, menos a quien lo hizo: un juego propuesto (`announce_ideas`) o sumado (`announce_game`), también en la sala de espera; las fotos (`announce_photos`) y los equipos sorteados (`announce_teams`), con el torneo empezado. Van en una línea y qué ir a ver, sin más: lo pidió el dueño.
- Lo que viene seguido sale junto: las propuestas, 3 minutos después del aviso anterior; las fotos, cuando termina de subirlas y con 15 minutos entre avisos. Lo pendiente (`told_at` vacío) lo manda `push_tick`. El cartel de fotos, como mucho uno por minuto.
- La campanita va arriba, al lado de la cara, también en la sala de espera: lo pidió el dueño. La lista sale de lo que cada uno ya puede ver (`novelties`), no de los avisos mandados, así que está aunque no se activen; un aviso nuevo se suma también ahí. Lo leído queda en el teléfono (`leidas:`) y lo propio no cuenta. Actividades en Inicio muestra solo resultados y avisos del organizador, y su "Ver todo" abre la misma lista.
- Un comentario va a la campanita de quien subió esa foto y de quienes también la comentaron, junto por foto. No manda aviso al celular, para no llenarlos de avisos.
- `push_people` avisa solo a quien organiza hasta que se abre la app y, si es de un partido, hasta que arranca; `push_now` avisa siempre.
