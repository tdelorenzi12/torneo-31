// Al abrir una sesión en la nube: instala las dependencias si faltan. En una computadora no hace nada.
import { execSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()
if (process.env.CLAUDE_CODE_REMOTE === 'true' && !existsSync(`${root}/node_modules`)) {
  try { execSync('npm ci --no-audit --no-fund', { cwd: root, stdio: 'ignore' }) }
  catch { console.log('No se pudieron instalar las dependencias: correr npm ci.') }
}
