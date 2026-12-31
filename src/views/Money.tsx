import { useState, type FormEvent } from 'react'
import { run, rpc, supabase } from '../lib/db'
import { balances, outcome, owed, parseAmount, settleUp, type Transfer } from '../lib/rules'
import type { Expense, Snapshot } from '../lib/types'
import { Face } from './Face'
import { Confirm, indexOf, money, nameOf, names, num, useOnce, type Props } from './shared'

/** El campeón, si el torneo ya cerró. Hasta entonces nadie tiene descuento. */
export const championOf = (s: Snapshot) => { const r = outcome(s, !!s.tournament.closed_at, s.tournament.tiebreak_winner); return r.kind === 'champion' ? [r.player, ...(r.mate ? [r.mate] : [])].map(p => p.id) : [] }
const shareOf = (s: Snapshot, x: Pick<Expense, 'id' | 'amount' | 'kind' | 'shares'>) => owed(x, championOf(s), Number(s.tournament.discount))
/** El que cobra, en un pago. */
const payee = (x: Expense) => Object.keys(x.shares)[0]
const canTouch = (s: Snapshot, edit: boolean, x: Expense) => edit || (!!s.me && x.created_by === s.me)
const when = (at: string) => new Date(at).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
const who = (s: Snapshot, id: string) => id === s.me ? 'Vos' : nameOf(s, id)
const paidLine = (s: Snapshot, x: Expense) => x.paid_by === s.me ? 'Pagaste vos' : `Pagó ${nameOf(s, x.paid_by)}`
const payLine = (s: Snapshot, t: { from: string; to: string }) => t.from === s.me ? `Le pagaste a ${nameOf(s, t.to)}` : t.to === s.me ? `${nameOf(s, t.from)} te pagó` : `${nameOf(s, t.from)} le pagó a ${nameOf(s, t.to)}`

type Draft = Pick<Expense, 'id' | 'concept' | 'amount' | 'paid_by' | 'kind' | 'shares'>
/** Guarda, salvo que ya haya uno que parece el mismo: ahí devuelve cuál. */
const store = (s: Snapshot, x: Draft, seen: string | null, again: boolean) =>
  rpc('save_expense', { p_tournament: s.tournament.id, p_id: x.id, p_concept: x.concept, p_amount: x.amount, p_paid_by: x.paid_by, p_kind: x.kind, p_shares: x.shares, p_seen: seen, p_again: again }) as Promise<string | null>
const payment = (t: Transfer): Omit<Draft, 'id'> => ({ concept: '', amount: t.amount, paid_by: t.from, kind: 'payment', shares: { [t.to]: t.amount } })

/** Ya hay uno igual: antes de cargar otro, se pregunta. */
function Twin({ s, id, busy, again, same }: { s: Snapshot; id: string; busy: boolean; again: () => void; same: () => void }) {
  const x = s.expenses.find(x => x.id === id)
  return (
    <div className="warn stack" role="alert">
      <b>¿No es este, que ya está cargado?</b>
      {x && <p>{x.kind === 'payment' ? payLine(s, { from: x.paid_by, to: payee(x) }) : `${x.concept}. ${paidLine(s, x)}`}: {money(x.amount)}, el {when(x.created_at)}.</p>}
      <button type="button" onClick={same}>Es el mismo, no cargarlo</button>
      <button type="button" disabled={busy} onClick={again}>Es otro, cargarlo</button>
    </div>
  )
}

/** Cuentas: cómo estás, quién le paga a quién y todos los gastos. */
export function Money(props: Props) {
  const { s, edit, go } = props, t = s.tournament, me = s.me
  const champion = championOf(s), discount = Number(t.discount)
  const net = balances(s, champion, discount), plan = settleUp(net)
  const spent = s.expenses.filter(x => x.kind !== 'payment'), total = spent.reduce((sum, x) => sum + x.amount, 0)
  const mine = me ? net[me] ?? 0 : 0, part = me ? spent.reduce((sum, x) => sum + (shareOf(s, x)[me] ?? 0), 0) : 0
  const ofMine = (x: Transfer) => !!me && (x.from === me || x.to === me)
  return (
    <div className="money stack">
      {me ? <div className={`sum ${mine < 0 ? 'owes' : mine > 0 ? 'gets' : ''}`}>
        <span>{mine < 0 ? 'Debés' : mine > 0 ? 'Te deben' : s.expenses.length ? 'Estás a mano' : 'Todavía no hay gastos'}</span>
        {mine !== 0 && <b className="pts">{money(Math.abs(mine))}</b>}
        {total > 0 ? <small>Gastaron {money(total)} entre todos. Tu parte es {money(part)}.</small> : <small>Cargá lo que compraste y la app hace la división.</small>}
      </div> : <div className="sum"><span>Gastaron entre todos</span><b className="pts">{money(total)}</b></div>}
      <button className="primary" onClick={() => go('gasto')}>+ Cargar un gasto</button>

      {plan.length > 0 && <section>
        <h2>Para quedar a mano</h2>
        {!t.closed_at && discount > 0 && <p className="mute">Puede cambiar: cuando haya campeón, paga {num(discount)}% menos en lo que se divide en partes iguales.</p>}
        {[...plan.filter(ofMine), ...plan.filter(x => !ofMine(x))].map(x => <Due key={x.from + x.to} {...props} t={x} />)}
      </section>}
      {s.expenses.length > 0 && <section>
        <h2>Cómo está cada uno</h2>
        {s.players.filter(p => p.active || net[p.id] || s.expenses.some(x => x.paid_by === p.id || p.id in x.shares)).map(p => ({ p, n: net[p.id] ?? 0 })).sort((a, b) => b.n - a.n).map(({ p, n }) => (
          <div className="line row" key={p.id}><Face index={indexOf(s, p.id)} size={40} crown={champion.includes(p.id)} /><span className="grow">{who(s, p.id)}</span>
            <span className={`net ${n < 0 ? 'minus' : n > 0 ? 'plus' : ''}`}><small>{n < 0 ? 'debe' : n > 0 ? 'le deben' : 'a mano'}</small>{n !== 0 && <b>{money(Math.abs(n))}</b>}</span></div>
        ))}
      </section>}
      {s.expenses.length > 0 && <section>
        <h2>Los gastos</h2>
        <div className="list spent">{[...s.expenses].reverse().map(x => {
          const pay = x.kind === 'payment', n = Object.keys(x.shares).length
          return <button key={x.id} onClick={() => go('gasto/' + x.id)}><Face index={indexOf(s, x.paid_by)} size={40} /><span className="grow"><b>{pay ? payLine(s, { from: x.paid_by, to: payee(x) }) : x.concept}</b>{!pay && <small className="under">{paidLine(s, x)}, {n === 1 ? `para ${me && me in x.shares ? 'vos' : nameOf(s, payee(x))}` : `entre ${n}`}</small>}</span><b>{money(x.amount)}</b></button>
        })}</div>
      </section>}
      {(me || edit) && s.players.length > 1 && s.expenses.length > 0 && <button className="link" onClick={() => go('pago')}>Anotar un pago por otro monto</button>}
      {champion.length > 0 && discount > 0 && total > 0 && <p className="mute">{champion.length > 1 ? `Ganaron ${names(champion.map(id => nameOf(s, id)))}, así que pagan` : champion[0] === me ? 'Ganaste vos, así que pagás' : `Ganó ${nameOf(s, champion[0])}, así que paga`} {num(discount)}% menos en lo que se divide en partes iguales. Ya está descontado.</p>}
      {edit && <button className="link" onClick={() => go('reparto')}>Cambiar el descuento del campeón</button>}
    </div>
  )
}

/** Un pago que falta, con el botón para quien paga, quien cobra o quien organiza. */
function Due({ s, edit, save, t }: Props & { t: Transfer }) {
  // El mismo id mientras se reintenta: con mala señal no queda anotado dos veces.
  const [id, setId] = useState(() => crypto.randomUUID())
  const [twin, setTwin] = useState('')
  const [busy, once] = useOnce()
  const can = edit || (!!s.me && (t.from === s.me || t.to === s.me))
  const pay = (again: boolean) => once(async () => {
    let found: string | null = null
    if (await save(async () => { found = await store(s, { id, ...payment(t) }, null, again) }, '')) { if (found) return setTwin(found); setId(crypto.randomUUID()) }
    setTwin('')
  })
  return (
    <div className="due stack">
      <div className="row"><span className="faces"><Face index={indexOf(s, t.from)} size={40} /><Face index={indexOf(s, t.to)} size={40} /></span>
        <span className="grow">{t.from === s.me ? <>Le tenés que pagar a <b>{nameOf(s, t.to)}</b></> : t.to === s.me ? <><b>{nameOf(s, t.from)}</b> te tiene que pagar</> : <><b>{nameOf(s, t.from)}</b> le paga a <b>{nameOf(s, t.to)}</b></>}</span>
        <b className="much">{money(t.amount)}</b></div>
      {can && !twin && <Confirm disabled={busy} onConfirm={() => pay(false)}>{t.from === s.me ? 'Ya le pagué' : t.to === s.me ? 'Ya me pagó' : 'Ya le pagó'}</Confirm>}
      {twin && <Twin s={s} id={twin} busy={busy} again={() => pay(true)} same={() => setTwin('')} />}
    </div>
  )
}

const Gone = () => <p>Este gasto ya no está: alguien lo borró.</p>

/** Un gasto o un pago ya cargado. */
export function ExpenseDetail({ s, edit, save, go, back, id }: Props & { id: string }) {
  const x = s.expenses.find(x => x.id === id)
  if (!x) return <Gone />
  const pay = x.kind === 'payment', part = shareOf(s, x), changed = x.updated_at !== x.created_at && x.updated_by
  return (
    <div className="money stack">
      <div className="sum"><span>{pay ? payLine(s, { from: x.paid_by, to: payee(x) }) : x.concept}</span><b className="pts">{money(x.amount)}</b>{!pay && <small>{paidLine(s, x)}</small>}</div>
      {!pay && <section><h2>A cada uno le toca</h2>
        {Object.keys(part).sort((a, b) => nameOf(s, a).localeCompare(nameOf(s, b), 'es')).map(p => <div className="line row" key={p}><Face index={indexOf(s, p)} size={40} /><span className="grow">{who(s, p)}{x.kind === 'parts' && <small className="mute"> · {x.shares[p]} {x.shares[p] === 1 ? 'parte' : 'partes'}</small>}</span><b>{money(part[p])}</b></div>)}
      </section>}
      <p className="mute">Lo {pay ? 'anotó' : 'cargó'} {x.created_by ? nameOf(s, x.created_by) : 'quien organiza'} el {when(x.created_at)}.{changed && x.updated_by !== x.created_by && ` Después lo cambió ${nameOf(s, x.updated_by!)}.`}</p>
      {canTouch(s, edit, x) ? <>
        {!pay && <button className="primary" onClick={() => go(`gasto/${x.id}/cambiar`)}>Cambiar</button>}
        <Confirm onConfirm={async () => { if (await save(() => rpc('delete_expense', { p_id: x.id }), 'Borrado')) back() }}>{pay ? 'Borrar este pago' : 'Borrar este gasto'}</Confirm>
      </> : <p className="mute">Solo lo puede {pay ? 'borrar quien lo anotó' : 'cambiar o borrar quien lo cargó'}, o quien organiza.</p>}
    </div>
  )
}

const KINDS = [['equal', 'Iguales'], ['parts', 'Por partes'], ['exact', 'Montos']] as const
const plain = (n: number) => n.toLocaleString('es-AR')
/** Lo escrito, en pesos enteros. */
const whole = (text: string) => Math.round(parseAmount(text) ?? 0)

/** Cargar un gasto, o cambiar uno. Arranca con lo más común: pagaste vos y se divide entre todos por igual. */
export function ExpenseForm(props: Props & { id?: string }) {
  const [old] = useState(() => props.s.expenses.find(x => x.id === props.id))
  if (old && !canTouch(props.s, props.edit, old)) return <p>Este gasto lo puede cambiar solo quien lo cargó o quien organiza.</p>
  return props.id && !old ? <Gone /> : <Fields {...props} old={old} />
}

function Fields({ s, save, back, old }: Props & { old?: Expense }) {
  const people = s.players.filter(p => p.active || (old && (p.id === old.paid_by || p.id in old.shares)))
  const [id] = useState(() => old?.id ?? crypto.randomUUID())
  const [concept, setConcept] = useState(old?.concept ?? '')
  const [amount, setAmount] = useState(old ? plain(old.amount) : '')
  const [payer, setPayer] = useState(old?.paid_by ?? s.me ?? '')
  const [kind, setKind] = useState<Expense['kind']>(old?.kind ?? 'equal')
  const [parts, setParts] = useState<Record<string, number>>(() => Object.fromEntries(people.map(p => [p.id, old ? (p.id in old.shares ? (old.kind === 'parts' ? old.shares[p.id] : 1) : 0) : 1])))
  const [exact, setExact] = useState<Record<string, string>>(() => old?.kind === 'exact' ? Object.fromEntries(Object.entries(old.shares).map(([p, n]) => [p, plain(n)])) : {})
  const [error, setError] = useState('')
  const [twin, setTwin] = useState('')
  const [busy, once] = useOnce()

  const value = whole(amount), amounts = Object.fromEntries(people.map(p => [p.id, whole(exact[p.id] ?? '')]))
  const left = value - Object.values(amounts).reduce((a, b) => a + b, 0)
  const raw = kind === 'exact' ? amounts : kind === 'parts' ? parts : Object.fromEntries(people.map(p => [p.id, parts[p.id] ? 1 : 0]))
  const shares = Object.fromEntries(Object.entries(raw).filter(([, n]) => n > 0)), count = Object.keys(shares).length
  const each = value && count && kind !== 'exact' ? shareOf(s, { id, amount: value, kind, shares }) : {}
  const everyone = people.every(p => parts[p.id])

  const send = (again: boolean) => {
    const bad = !concept.trim() ? 'Poné qué se compró.' : !value ? 'Escribí el monto así: 15000 o 15.000.' : value > 1e9 ? 'Ese monto es demasiado grande.' : !payer ? 'Elegí quién pagó.'
      : !count ? 'Elegí entre quiénes se divide.'
      : kind === 'exact' && Object.entries(exact).some(([, x]) => x.trim() && !/^\$?\s*0+$/.test(x.trim()) && !parseAmount(x)) ? 'Hay un monto que no se entiende. Escribilo así: 15000 o 15.000.'
      : kind === 'exact' && left ? left > 0 ? `Faltan repartir ${money(left)}.` : `Repartiste ${money(-left)} de más.` : ''
    setError(bad)
    if (bad) return
    once(async () => {
      let found: string | null = null
      if (!await save(async () => { found = await store(s, { id, concept: concept.trim(), amount: value, paid_by: payer, kind, shares }, old?.updated_at ?? null, again) }, '')) return
      if (found) setTwin(found); else back()
    })
  }
  // Tocar algo después de la pregunta la saca: puede que ya no se parezca.
  const touch = <T,>(set: (x: T) => void) => (x: T) => { setTwin(''); setError(''); set(x) }
  return (
    <form className="stack form money" onSubmit={(e: FormEvent) => { e.preventDefault(); send(false) }}>
      <label>¿Qué se compró?<input maxLength={60} value={concept} onChange={e => touch(setConcept)(e.target.value)} placeholder="Bebidas" /></label>
      <label>¿Cuánto salió?<input inputMode="decimal" autoComplete="off" value={amount} onChange={e => touch(setAmount)(e.target.value)} placeholder="15.000" />{value > 0 && <small className="mute">Son {money(value)}</small>}</label>
      <div className="stack"><h2>¿Quién pagó?</h2>
        <div className="who" role="group" aria-label="Quién pagó">{people.map(p => <button key={p.id} type="button" aria-pressed={payer === p.id} onClick={() => touch(setPayer)(p.id)}><Face index={indexOf(s, p.id)} size={44} />{who(s, p.id)}</button>)}</div>
      </div>
      <div className="stack"><h2>¿Entre quiénes?</h2>
        <div className="kinds" role="group" aria-label="Cómo se divide">{KINDS.map(([k, label]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => touch(setKind)(k)}>{label}</button>)}</div>
        {kind === 'equal' ? <>
          <div className="who" role="group" aria-label="Entre quiénes se divide">{people.map(p => <button key={p.id} type="button" aria-pressed={!!parts[p.id]} onClick={() => touch(setParts)({ ...parts, [p.id]: parts[p.id] ? 0 : 1 })}><Face index={indexOf(s, p.id)} size={44} mood={parts[p.id] ? 'happy' : 'sad'} />{who(s, p.id)}<small>{!parts[p.id] ? 'no paga' : each[p.id] !== undefined ? money(each[p.id]) : 'paga'}</small></button>)}</div>
          <button type="button" className="link" onClick={() => touch(setParts)(Object.fromEntries(people.map(p => [p.id, everyone ? 0 : 1])))}>{everyone ? 'Sacar a todos' : 'Poner a todos'}</button>
        </> : people.map(p => (
          <div className="line row item" key={p.id}><Face index={indexOf(s, p.id)} size={40} /><span className="grow">{who(s, p.id)}{kind === 'parts' && value > 0 && <small className="mute under">{money(each[p.id] ?? 0)}</small>}</span>
            {kind === 'parts' ? <span className="row count"><button type="button" className="round" aria-label={`Una parte menos para ${nameOf(s, p.id)}`} disabled={!parts[p.id]} onClick={() => touch(setParts)({ ...parts, [p.id]: parts[p.id] - 1 })}>−</button><b>{parts[p.id]}</b><button type="button" className="round" aria-label={`Una parte más para ${nameOf(s, p.id)}`} disabled={parts[p.id] >= 99} onClick={() => touch(setParts)({ ...parts, [p.id]: parts[p.id] + 1 })}>+</button></span>
              : <input className="cash" inputMode="decimal" autoComplete="off" aria-label={`Cuánto le toca a ${nameOf(s, p.id)}`} placeholder="0" value={exact[p.id] ?? ''} onChange={e => touch(setExact)({ ...exact, [p.id]: e.target.value })} />}
          </div>
        ))}
        {kind === 'exact' && value > 0 && <p role="status"><b>{left > 0 ? `Faltan repartir ${money(left)}` : left < 0 ? `Repartiste ${money(-left)} de más` : 'Suma justo'}</b></p>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {twin ? <Twin s={s} id={twin} busy={busy} again={() => send(true)} same={back} /> : <button className="primary" disabled={busy}>{old ? 'Guardar' : 'Agregar gasto'}</button>}
    </form>
  )
}

/** Un pago por el monto que sea. Un jugador anota solo los suyos; quien organiza, cualquiera. */
export function PaymentForm({ s, edit, save, back }: Props) {
  const [id] = useState(() => crypto.randomUUID())
  const [from, setFrom] = useState(s.me ?? '')
  const [to, setTo] = useState('')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')
  const [twin, setTwin] = useState('')
  const [busy, once] = useOnce()
  const people = s.players.filter(p => p.active || s.expenses.some(x => x.paid_by === p.id || p.id in x.shares)), value = whole(amount)
  // Si uno mismo no está en ninguno de los dos lados, el otro lado tiene que ser uno.
  const pick = (side: 'from' | 'to', x: string) => {
    setTwin(''); setError('')
    let a = side === 'from' ? x : from, b = side === 'to' ? x : to
    if (a === b) { if (side === 'from') b = ''; else a = '' }
    if (!edit && s.me && a !== s.me && b !== s.me) { if (side === 'from') b = s.me; else a = s.me }
    setFrom(a); setTo(b)
  }
  const send = (again: boolean) => {
    const bad = !from ? 'Elegí quién pagó.' : !to ? 'Elegí quién cobró.' : !value ? 'Escribí el monto así: 15000 o 15.000.' : value > 1e9 ? 'Ese monto es demasiado grande.' : ''
    setError(bad)
    if (bad) return
    once(async () => {
      let found: string | null = null
      if (!await save(async () => { found = await store(s, { id, ...payment({ from, to, amount: value }) }, null, again) }, '')) return
      if (found) setTwin(found); else back()
    })
  }
  return (
    <form className="stack form money" onSubmit={(e: FormEvent) => { e.preventDefault(); send(false) }}>
      {([['from', '¿Quién pagó?', from], ['to', '¿A quién?', to]] as const).map(([side, title, value]) => (
        <div className="stack" key={side}><h2>{title}</h2><div className="who" role="group" aria-label={title}>{people.map(p => <button key={p.id} type="button" aria-pressed={value === p.id} onClick={() => pick(side, p.id)}><Face index={indexOf(s, p.id)} size={44} />{who(s, p.id)}</button>)}</div></div>
      ))}
      <label>¿Cuánto?<input inputMode="decimal" autoComplete="off" value={amount} onChange={e => { setTwin(''); setError(''); setAmount(e.target.value) }} placeholder="15.000" />{value > 0 && <small className="mute">Son {money(value)}</small>}</label>
      {error && <p className="error" role="alert">{error}</p>}
      {twin ? <Twin s={s} id={twin} busy={busy} again={() => send(true)} same={back} /> : <button className="primary" disabled={busy}>Anotar el pago</button>}
    </form>
  )
}

export function Discount({ s, save }: Props) {
  const t = s.tournament
  return (
    <div className="stack">
      <p>Cuando cierres el torneo, el campeón paga este porcentaje menos en cada gasto que se divide en partes iguales. La diferencia la ponen los demás de ese gasto.</p>
      <label>Descuento del campeón (%)<input key={t.discount} type="number" min="0" max="100" inputMode="numeric" defaultValue={t.discount} onBlur={e => { if (!e.target.value) return void (e.target.value = String(t.discount)); const v = Math.min(100, Math.max(0, +e.target.value)); if (v !== Number(t.discount)) save(() => run(supabase.from('tournaments').update({ discount: v }).eq('id', t.id))) }} /></label>
    </div>
  )
}
