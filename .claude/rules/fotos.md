---
paths:
  - "src/lib/{album,photo}.ts"
  - "src/views/{Gallery,Face}.tsx"
  - "supabase/**/*fotos*"
---
# Selfies y fotos: cómo se suben, quién las ve y los topes

- Selfie: el teléfono la recorta a 256 px (`photo.ts`) y va a `player_photos` con `set_photo`. `get_photos` se pide solo cuando cambia algún `photo_at`. `Face` la muestra sola a partir del contexto `Photos`.
- Fotos: cada una es de un partido, de un juego o de la noche. El celular la achica (`shrink`: hasta 480 KB, más una miniatura) y sube las dos a `fotos`, un bucket privado. `photos` no tiene políticas: se escribe con `add_photo`, `finish_photo` y `delete_photo`, se lee con `get_album`, y los archivos los cuida `photo_allowed`. Borra quien la subió o el organizador.
- Cualquiera del torneo descarga una foto (desde la foto en grande) o varias (`PickPhotos`, `#elegir`). Usa la misma caché: si los 8 bajan un álbum lleno son menos de 2 GB. En iPhone y iPad se guardan con el menú de compartir (`saveFiles`), que pide un toque reciente: si bajarlas tardó, el botón queda en "Guardar". Son las fotos ya achicadas, no las originales.
- Los topes están en `photo_limits` (70 por persona, 500 en total) y no se nombran en ninguna pantalla. Salen del plan gratis: 1 GB guardado y, lo que se acaba primero, 5 GB de descarga por mes. Pasarse puede frenar toda la app. Por eso cada celular baja cada foto una sola vez (caché `fotos`, que se borra al salir de la cuenta) y las miniaturas recién cuando se ven.
- Comentarios: cualquiera del torneo lee y comenta cualquier foto; borra quien lo escribió o el organizador. `photo_comments` no tiene políticas: llegan con `get_album` y se escriben con `add_comment` y `delete_comment`. `album`, en `get_tournament`, cambia también con ellos. Al subir una sola foto se ofrece comentarla ahí mismo; al subir varias, no.
- El campo de comentar va arriba de la lista, con lo último primero, para que no lo tape el teclado.
