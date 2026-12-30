// Al terminar: si quedaron cambios en src/ sin guardar en git, los tipos y las pruebas tienen que pasar.
import { execSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const { stop_hook_active } = JSON.parse(readFileSync(0, 'utf8'))
const cwd = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()
if (stop_hook_active || !existsSync(`${cwd}/node_modules`)) process.exit(0) // avisa una sola vez
if (!execSync('git status --porcelain -- src', { cwd, encoding: 'utf8' }).trim()) process.exit(0)

for (const args of [['tsc', '--noEmit'], ['vitest', 'run']]) {
  const r = spawnSync('npx', ['--no-install', ...args], { cwd, encoding: 'utf8' })
  if (r.status !== 0) {
    console.error(`Falla ${args.join(' ')}. Arreglalo antes de terminar.\n${(r.stdout + r.stderr).slice(-3000)}`)
    process.exit(2)
  }
}
