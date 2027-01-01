import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import vercel from './vercel.json' with { type: 'json' }

// La vista previa local, que es la que abren las pruebas de pantallas, manda los mismos encabezados que el sitio publicado.
// Solo cambia la dirección de la base por la que se esté usando.
export default defineConfig(({ mode }) => {
  const base = loadEnv(mode, process.cwd()).VITE_SUPABASE_URL
  const headers = Object.fromEntries(vercel.headers[0].headers.map(({ key, value }) =>
    [key, base ? value.replace(/https:\/\/\w+\.supabase\.co wss:\/\/\w+\.supabase\.co/, `${base} ${base.replace(/^http/, 'ws')}`) : value]))
  return { plugins: [react()], preview: { headers } }
})
