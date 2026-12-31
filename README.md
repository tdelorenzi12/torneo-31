# Boni Day

App para organizar torneos de juegos entre amigos: sorteo, posiciones, novedades y cuentas.
React + TypeScript + Vite, base de datos en Supabase, publicada en Vercel: https://boni-day.vercel.app

```bash
npm install
npm run dev               # http://localhost:5173
npm test                  # reglas del torneo
npm run build             # tipos y compilación
npm run test:pantallas    # la app en un teléfono simulado (la primera vez: npx playwright install chromium)
npm run test:migraciones  # la base, en un Postgres local
```

**Cuidado:** `npm run dev` usa la base real. Para trabajar con otra, copiar `.env.example` como `.env.local`.

## Cómo se trabaja
1. Una rama por cambio y un pull request a `main`.
2. GitHub corre en cada pull request las reglas y la compilación (`app`), las pantallas en 13 tamaños de celular (`pantallas`) y la base con sus permisos (`migraciones`). Vercel saca una vista previa.
3. **Mergear a `main` publica.** Después, el trabajo `sitio` comprueba que producción haya quedado bien. El paso a paso está en [publicar](.claude/skills/publicar/SKILL.md) y, si cambia la base, en [migrar](.claude/skills/migrar/SKILL.md).

## Cómo está armada
```mermaid
flowchart LR
  T[Celular<br/>React] -->|clave pública| S[Supabase<br/>cuentas, base con permisos, fotos]
  S -->|cada minuto, si hay algo| A[Función avisos] -->|aviso| T
  G[main en GitHub] -->|publica| V[Vercel] -->|página| T
```
No hay servidor propio. Las reglas del torneo son funciones puras en `src/lib/rules.ts` y los permisos viven en la base, en `supabase/migrations/`.

## Claude Code
- [`CLAUDE.md`](CLAUDE.md): dónde está cada cosa y lo que vale siempre. Las reglas de cada tema están en [`.claude/rules/`](.claude/rules) y se cargan solas al tocar esos archivos.
- `/probar`, `/migrar`, `/publicar` y `/mantenimiento`: los procedimientos, en `.claude/skills/`.
- `revisor-base`: un agente que revisa los permisos de cada migración antes de aplicarla.
- `.claude/hooks/`: instala las dependencias en la nube, revisa tipos y pruebas al terminar, y pide permiso antes de tocar la base o el sitio reales.
- `claro`: el estilo de las respuestas. Se cambia con `/output-style`.
- `.mcp.json`: Supabase en modo solo lectura. La primera vez se autoriza con `/mcp`.

## Seguridad y uso
Las fallas se reportan en privado: ver [SECURITY.md](SECURITY.md). El código se puede leer, pero no tiene licencia para reutilizarlo, y las fotos tampoco.
