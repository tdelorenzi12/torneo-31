---
name: probar
description: Probar Boni Day sin tocar el torneo real. Usar antes de un pull request, al cambiar pantallas, reglas o base, o cuando pidan QA.
---
# Probar

Nunca contra la base real: ahí está el torneo de verdad.

| Cambió | Correr |
| --- | --- |
| `src/lib/rules.ts` | `npm test`, con una prueba nueva para la regla |
| Pantallas o estilos | `npm run test:pantallas` y mirar una captura a 390 px de ancho |
| `supabase/migrations/` | `npm run test:migraciones` |
| `.github/workflows/` | mirar la corrida en el pull request; cada acción va fijada por su commit |
| `scripts/sitio.mjs` | `node scripts/sitio.mjs --prueba` después de compilar |
| Cualquier cosa | `npm test && npm run build` |

En GitHub corre todo en cada pull request, en tres trabajos a la vez: `app` (reglas y compilación), `pantallas` y `migraciones`. Mientras se trabaja, acá alcanza con correr lo que toca el cambio.

- `test:pantallas` abre la app en un teléfono simulado, con un torneo inventado (`e2e/torneo.ts`) en lugar de Supabase. Si cambia lo que devuelve `get_tournament`, actualizar ese archivo.
- `medidas.e2e.ts` abre cada pantalla de `e2e/escenas.ts` en 13 tamaños y falla si algo queda cortado, tapado o imposible de tocar. Con `FOTOS=carpeta` guarda las capturas. En GitHub corre también en WebKit, el motor de los iPhone. No reproduce el zoom del iPhone al tocar un campo: por eso revisa el tamaño de la letra.
- Si falta el navegador: `npx playwright install chromium`. En las sesiones de Claude en la nube ya está: usar `CHROMIUM=/opt/pw-browsers/chromium npm run test:pantallas`.
- `test:migraciones` necesita un Postgres local vacío. Usa `PGHOST`, `PGUSER` y `PGPASSWORD`, y se niega a correr si no es local.
- No cubren: teléfonos reales, el registro real de Supabase ni cargar resultados desde la pantalla. Eso se prueba a mano y se dice qué quedó sin probar.
