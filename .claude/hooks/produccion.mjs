// Antes de tocar la base o el sitio reales, siempre pregunta. Las consultas de solo lectura y las vistas previas pasan.
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { tool_name, tool_input } = JSON.parse(readFileSync(0, 'utf8'))
const tool = tool_name.split('__').pop()

/** Las funciones propias: un select que llama a una puede escribir (borrar un gasto, mandar un aviso). Salen de las migraciones, así las nuevas entran solas. */
function ownFunctions() {
  const dir = fileURLToPath(new URL('../../supabase/migrations/', import.meta.url))
  const sql = readdirSync(dir).filter(f => f.endsWith('.sql')).map(f => readFileSync(dir + f, 'utf8')).join('\n')
  return new Set([...sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?(\w+)/gi)].map(m => m[1].toLowerCase()))
}
// Leer con estas no cambia nada.
const READS = new Set(['get_tournament', 'get_album', 'get_lobby', 'get_photos', 'get_votes', 'my_tournaments', 'push_info', 'is_member', 'can_play', 'photo_limits', 'game_key'])

function onlyReads(sql) {
  if (!/^\s*(select|with)\b/i.test(sql) || /;\s*\S/.test(sql)) return false
  if (/\b(insert|update|delete|merge|into|alter|drop|create|truncate|grant|revoke|call|copy|lock|setval|nextval|set_config|pg_(terminate|cancel)_backend)\b/i.test(sql)) return false
  if (/\b(cron|net|vault)\s*\.\s*\w+\s*\(|\b(dblink\w*|lo_\w+)\s*\(/i.test(sql)) return false
  const own = ownFunctions()
  return ![...sql.matchAll(/"?(\w+)"?\s*\(/g)].some(m => own.has(m[1].toLowerCase()) && !READS.has(m[1].toLowerCase()))
}

const reads = tool === 'execute_sql' && onlyReads(String(tool_input?.query ?? ''))
const preview = tool === 'create_deployment' && !/"target"\s*:\s*"production"/i.test(JSON.stringify(tool_input ?? {}))

if (!reads && !preview) {
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'ask',
      permissionDecisionReason: `${tool} cambia la base o el sitio reales. Hace falta el OK del dueño.`,
    },
  }))
}
