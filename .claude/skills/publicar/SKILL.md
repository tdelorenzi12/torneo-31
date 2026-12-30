---
name: publicar
description: Publicar Boni Day en Vercel o volver a la versión anterior. Usar cuando pidan publicar, subir al sitio, sacar una vista previa o deshacer una publicación.
---
# Publicar

Producción: https://boni-day.vercel.app (proyecto `torneo-31`). Publicar o volver atrás necesita el OK del dueño en esa misma conversación. Mergear no es ese OK.

## Antes
1. El commit está en `main` y su chequeo de GitHub está en verde.
2. Si ese commit trae una migración nueva, ya está aplicada (ver `/migrar`). Nunca el sitio antes que la base.
3. Anotar el deployment de producción actual: es a donde se vuelve si algo sale mal.

## Cómo
Mirar primero si Vercel está conectado a GitHub (el proyecto tiene `link`).

**Conectado:** cada rama saca una vista previa y mergear a `main` publica. No hay nada más que hacer que comprobarlo.

**Sin conectar** (así estaba el 30/12/2026): mergear no publica y un deployment con `gitSource` falla. Crear el deployment con un solo archivo, `vercel.json`:

```json
{
  "framework": null,
  "installCommand": "rm -rf app && git clone https://github.com/tdelorenzi12/torneo-31.git app && cd app && git checkout <SHA> && npm ci",
  "buildCommand": "cd app && npm test && npm run build",
  "outputDirectory": "app/dist",
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

Sin el `rm -rf app` falla por la caché. Primero sin `target`, que es una vista previa, y recién después con `target: production`.

## Comprobar
- Los nombres de `/assets/*` del sitio son iguales a los de `npm run build` en ese commit.
- El link del torneo abre sin pedir login de Vercel, y sin cuenta no muestra ningún dato.
- No cargar datos de prueba en el torneo real.

## Volver atrás
Volver a poner en producción el deployment anotado antes. La base no vuelve sola: si hubo migración, avisar qué queda distinto.
