// Datos públicos: viajan al navegador. Los permisos los controla la base (RLS).
// Nunca poner acá la clave service_role ni una sb_secret_.
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? 'https://qykepftvznrzrbtskgqt.supabase.co'
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY ?? 'sb_publishable_QDUBYao2DooIsKQOfhE2aA_t239sDmV'
/** Lo mínimo que se ve a Boni al abrir la app. Las pruebas lo acortan. */
export const SPLASH_MS = Number(import.meta.env.VITE_SPLASH_MS ?? 2500)
