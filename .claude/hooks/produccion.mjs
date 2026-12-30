// Antes de tocar la base o el sitio reales, siempre pregunta. Las consultas de solo lectura y las vistas previas pasan.
import { readFileSync } from 'node:fs'

const { tool_name, tool_input } = JSON.parse(readFileSync(0, 'utf8'))
const tool = tool_name.split('__').pop()

const sql = String(tool_input?.query ?? '')
const onlyReads = /^\s*select\b/i.test(sql)
  && !/;\s*\S/.test(sql)
  && !/\b(insert|update|delete|into|alter|drop|create|truncate|grant|revoke|replace_pending|join_tournament|submit_survey|record_result)\b/i.test(sql)
const preview = !/"target"\s*:\s*"production"/i.test(JSON.stringify(tool_input ?? {}))

if (!(tool === 'execute_sql' && onlyReads) && !(tool === 'create_deployment' && preview)) {
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'ask',
      permissionDecisionReason: `${tool} cambia la base o el sitio reales. Hace falta el OK del dueño.`,
    },
  }))
}
