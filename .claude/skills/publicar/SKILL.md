---
name: publicar
description: Publicar Boni Day o volver a la versión anterior. Usar cuando pidan publicar, mergear, subir al sitio, sacar una vista previa, un arreglo urgente o deshacer una publicación.
---
# Publicar

Producción: https://boni-day.vercel.app (proyecto `torneo-31` de Vercel). Vercel está conectado a GitHub: **mergear a `main` publica solo** y cada rama saca su vista previa. Por eso mergear necesita el OK del dueño.

## Antes de mergear
1. Los chequeos del pull request están en verde y la rama tiene lo último de `main`.
2. Si trae una migración, ya está aplicada en la base (`/migrar`). Nunca el sitio antes que la base.
3. Si cambió `supabase/functions/avisos/`, se publica aparte: mergear no la toca.
4. Anotar el deployment de producción actual (`list_deployments`, `target: production`): es a donde se vuelve si algo sale mal.

## Después
- El trabajo `sitio` de GitHub espera a que producción tenga ese commit y comprueba, sin escribir nada, que abra y que sin cuenta no muestre datos. Si falla, mirar el deployment en Vercel.
- Cambios de pantalla: mirar una captura o pedirle al dueño que la abra. No cargar datos de prueba en el torneo real.
- La app instalada toma la versión nueva al volver a abrirla. Quien la tiene abierta sigue con la anterior.

## Arreglo urgente
Si hay gente usando la app y la versión nueva está rota, primero volver atrás y después arreglar.

Para arreglar sin volver atrás: rama desde `main`, el cambio más chico posible, `npm test && npm run build` y la prueba de pantallas que cubra lo que cambió. Pull request, OK del dueño y mergear. Los chequeos completos tardan unos cuatro minutos: esperar al menos `app`, que tarda uno, y decirle al dueño qué quedó sin comprobar.

Si producción tiene Deployment Checks activados, Vercel no publica hasta que terminen. Para no esperar: Vercel, el deployment, Force Promote. Lo toca el dueño.

## Volver atrás
1. Con el OK del dueño, volver a poner en producción el deployment anotado (`request_rollback`, o en Vercel: Instant Rollback). Tarda segundos. En el plan gratis se puede volver solo al inmediatamente anterior.
2. Después de volver atrás, **Vercel deja de publicar solo lo que se mergea**. Con el arreglo ya mergeado, promover ese deployment (`request_promote`): eso también reactiva la publicación automática.
3. La base no vuelve sola: si hubo migración, avisar qué queda distinto.
