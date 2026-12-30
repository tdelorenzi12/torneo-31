import { defineConfig, devices } from '@playwright/test'

// La app se compila apuntando a una dirección que no existe: estas pruebas no pueden llegar a la base real.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    ...devices['iPhone 13'],
    browserName: 'chromium',
    baseURL: 'http://localhost:4174',
    launchOptions: process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {},
  },
  webServer: {
    command: 'npx vite build --outDir dist/e2e && npx vite preview --outDir dist/e2e --port 4174 --strictPort',
    url: 'http://localhost:4174',
    env: { VITE_SUPABASE_URL: 'http://base.invalid', VITE_SUPABASE_KEY: 'prueba' },
  },
})
