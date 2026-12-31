import { defineConfig, devices } from '@playwright/test'

// La app se compila apuntando a una dirección que no existe: estas pruebas no pueden llegar a la base real.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? '100%' : undefined, // en GitHub la máquina es solo para esto
  reporter: 'list',
  use: {
    ...devices['iPhone 13'],
    baseURL: 'http://localhost:4174',
  },
  // En GitHub las medidas corren también en WebKit, el motor de los iPhone.
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', launchOptions: process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {} } },
    ...(process.env.CI ? [{ name: 'webkit', testMatch: 'medidas.e2e.ts', use: { browserName: 'webkit' as const } }] : []),
  ],
  webServer: {
    command: 'npx vite build --outDir dist/e2e && npx vite preview --outDir dist/e2e --port 4174 --strictPort',
    url: 'http://localhost:4174',
    env: { VITE_SUPABASE_URL: 'http://base.invalid', VITE_SUPABASE_KEY: 'prueba', VITE_SPLASH_MS: '1' },
  },
})
