// Datos públicos: viajan al navegador. Los permisos los controla la base (RLS).
// Nunca poner acá la clave service_role ni una sb_secret_.
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? 'https://qykepftvznrzrbtskgqt.supabase.co'
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY ?? 'sb_publishable_QDUBYao2DooIsKQOfhE2aA_t239sDmV'
