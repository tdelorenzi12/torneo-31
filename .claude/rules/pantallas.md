---
paths:
  - "src/views/**"
  - "src/styles.css"
  - "src/main.tsx"
  - "index.html"
  - "public/**"
  - "e2e/**"
---
# Diseño y navegación de la app

- Look de juego de fiesta: violeta, Lilita One + Nunito, botones con relieve, un color por juego y un personaje por persona.
- La portada y las pantallas de instalar llevan de fondo la foto de Boni (`public/boni.webp`, componente `Boni`): sin la otra persona que salía y con los bordes ya transparentes. No se le cambian la cara, el cuerpo ni el gesto. Es pública, como el ícono.
- El logo de la app es `Medal` (`src/img/medalla.webp`): Boni asomado de un círculo amarillo, elegido por el dueño. Va al cargar (al menos 2,5 segundos desde que se ve, `SPLASH_MS`: lo pidió el dueño), en la lista de torneos y en `Locked`. El personaje con corona es solo de los jugadores. La vista previa del link es `public/vista-previa.jpg`; si cambia la imagen, cambiarle el nombre, porque WhatsApp guarda la vieja.
- Los textos no nombran marcas ni modelos de celular. Los pasos que necesita solo un tipo de teléfono se muestran solo ahí, hablando de "este celular".
- La app lleva de la mano: `Welcome` abre sola lo que falta (`missingStep`) y Hoy muestra un solo próximo paso. Antes de sumar un botón a una sección, pensar si no es un paso de Hoy.
- Actividades (resultados y avisos del organizador) va arriba de todo en Hoy, antes del próximo paso: lo pidió el dueño. Muestra tres y el resto se abre aparte.
- El recorrido (`Tour`) ilumina la app de verdad, no láminas: al cambiar algo que explica (`STOPS`), revisar que siga diciendo la verdad. Sale una vez por celular, se puede saltar siempre y se repite desde Mi cuenta. Mientras dura no se abre sola ninguna hoja ni sale ningún cartel de resultados. El partido de práctica no llama a la base.
- Navegación como en el iPhone: cuatro secciones que se pasan deslizando (Inicio, Partidos, Tabla, Galería), iguales para todos; las pantallas entran desde la derecha y se vuelve con la flecha o el gesto; un partido se abre en una hoja que se cierra arrastrando. Lo de organizar va en su botón, nunca en la barra. En el medio de la barra va la cámara, que no es una sección: abre una hoja. Lo que se abre encima de otra cosa sin cerrarla (`…/foto/<id>`, `…/camara`) lo separa `layers`.
- Las secciones reemplazan la dirección (`#tabla`); lo que se abre encima se apila en el historial. Siempre con `go` y `back`.
- Ningún campo con letra de menos de 16 px: el iPhone agranda toda la página al tocarlo y en la app instalada queda así, cortada. Nada fijo debajo de la cámara ni de la barra del sistema: usar `--top`, `--bottom` y `--side`.
- Lo que ocupa toda la pantalla (`.shell`, `.story`, `.screen`) lleva fondo propio: de ahí saca el iPhone el color de la barra de estado.
- Una pantalla nueva se agrega a `e2e/escenas.ts`: `medidas.e2e.ts` la mide en 13 tamaños de celular.
- En la historia, el botón va abajo salvo donde se escribe: ahí va pegado al campo, para que no lo tape el teclado.
- Cada pantalla pide una sola cosa. Para cargar un partido alcanza con tocar a quien ganó (se guarda 1-0 y no se muestra puntaje).
- En el teléfono (`localStorage`) quedan solo recuerdos sin permisos: si no quiso foto, si ya vio el sorteo, si ya vio el recorrido, hasta dónde leyó las notificaciones y a qué torneo volver. Ese último lleva la invitación solo hasta que se usa. Los permisos salen de `mine`, el jugador vinculado a la cuenta.
- Compartir o guardar en el celular es siempre el ícono solo, sin texto (`Share`). Los botones que guardan datos sí dicen Guardar.
- Los avisos flotantes van arriba y nunca llevan botones, porque taparían a otros. Deshacer un resultado va en la hoja de ese partido.
