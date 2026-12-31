---
name: mantenimiento
description: Revisión mensual del repo y los servicios de Boni Day. Usar cuando pidan mantenimiento, actualizar dependencias, revisar la seguridad o ver los pull requests de Dependabot.
---
# Mantenimiento

Una vez por mes, o antes de volver a usar la app en un torneo. Nada de esto se hace con un torneo en curso.

1. **Dependencias.** Mirar los pull requests de Dependabot. Leer qué cambió en cada versión mayor. Con los chequeos en verde, juntarlos en una sola publicación (`/publicar`). `@playwright/test` va a la par del navegador: correr `npm run test:pantallas` después de instalarlo.
2. **Alertas.** En GitHub, pestaña Security: dependencias, código y secretos. Una alerta de algo que no llega a la app publicada se descarta con el motivo escrito.
3. **Base.** Avisos de seguridad y de rendimiento de Supabase (`get_advisors`). Los esperados están en `CLAUDE.md`. El plan gratis pausa un proyecto que pasa días sin uso: comprobar que siga activo.
4. **Base y repo iguales.** `list_migrations` contra `supabase/migrations/`, y la función `avisos` contra el repo.
5. **Node.** `.nvmrc` y `engines` de `package.json` en una versión con soporte largo que Vercel acepte.
6. **Guía.** Lo que dicen `CLAUDE.md`, `.claude/rules/` y las skills sigue siendo cierto. Lo que ya no, se borra.

Al terminar, contarle al dueño qué se actualizó y qué necesita su decisión.
