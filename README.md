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
2. GitHub corre las pruebas, la compilación, las pantallas y las migraciones. Se mergea en verde.
3. Mergear no publica. El paso a paso está en [publicar](.claude/skills/publicar/SKILL.md) y, si cambia la base, en [migrar](.claude/skills/migrar/SKILL.md).

## Claude Code
- [`CLAUDE.md`](CLAUDE.md): dónde está cada cosa, reglas del torneo y diseño.
- `/probar`, `/migrar` y `/publicar`: los procedimientos, en `.claude/skills/`.
- `.claude/hooks/`: instala las dependencias en la nube, revisa tipos y pruebas al terminar, y pide permiso antes de tocar la base o el sitio reales.
- `.mcp.json`: Supabase en modo solo lectura. La primera vez se autoriza con `/mcp`.
