import { useState, type FormEvent } from 'react'
import { run, supabase } from '../lib/db'
import { outcome, parseAmount, splitExpenses } from '../lib/rules'
import { Face } from './Face'
import { Icon } from './Icon'
import { Confirm, indexOf, money, num, useOnce, type Props } from './shared'

/** Cuentas: cuánto paga cada uno y de dónde sale. Solo para quien organiza. */
export function Money({ s, edit, save, go }: Props) {
  const t = s.tournament
  const bill = splitExpenses(s.expenses, t.payers ?? s.players.length, Number(t.discount))
  const total = s.expenses.reduce((sum, x) => sum + Number(x.amount), 0)
  const result = outcome(s, !!t.closed_at, t.tiebreak_winner)
  return (
    <>
      {bill ? <>
        <div className="pay winner">
          {result.kind === 'champion' ? <Face index={indexOf(s, result.player.id)} size={64} crown /> : <Icon name="corona" size={44} />}
          <span className="grow">{result.kind === 'champion' ? result.player.name : 'El campeón'} paga</span><span className="pts">{money(bill.champion)}</span>
        </div>
        <div className="pay"><span className="grow">Los demás, cada uno</span><span className="pts">{money(bill.others)}</span></div>
        <p className="light">{money(bill.total)} entre {bill.payers}. El campeón tiene {num(Number(t.discount))}% menos sobre su parte. Redondeado para arriba.</p>
      </> : <div className="card stack"><h2>Todavía no hay cuentas</h2><p>Cuando haya gastos cargados, acá se ve cuánto paga cada uno. El campeón paga {num(Number(t.discount))}% menos.</p></div>}
      {s.expenses.length > 0 && <section className="card">
        <h2>Los gastos</h2>
        {s.expenses.map(x => <div className="line row item" key={x.id}><span className="grow">{x.concept}</span><b>{money(Number(x.amount))}</b>{edit && <Confirm onConfirm={() => save(() => run(supabase.from('expenses').delete().eq('id', x.id)), 'Borrado')}>Borrar</Confirm>}</div>)}
        <div className="row total"><span className="grow">Total</span><b>{money(total)}</b></div>
      </section>}
      {edit && <><button className="wide" onClick={() => go('gasto')}>+ Cargar un gasto</button><button className="link light" onClick={() => go('reparto')}>Cambiar quiénes pagan y el descuento</button></>}
    </>
  )
}

export function NewExpense({ s, save, back }: Props) {
  const [concept, setConcept] = useState('')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')
  const [busy, once] = useOnce()
  const add = (e: FormEvent) => {
    e.preventDefault()
    const value = parseAmount(amount)
    if (!concept.trim()) return setError('Poné qué se compró.')
    if (!value) return setError('Escribí el monto así: 15000 o 15.000.')
    setError('')
    once(async () => { if (await save(() => run(supabase.from('expenses').insert({ tournament_id: s.tournament.id, concept: concept.trim(), amount: value })), `Gasto agregado: ${money(value)}`)) back() })
  }
  return (
    <form className="stack form" onSubmit={add}>
      <label>¿Qué se compró?<input maxLength={60} value={concept} onChange={e => setConcept(e.target.value)} placeholder="Bebidas" /></label>
      <label>¿Cuánto salió?<input inputMode="decimal" autoComplete="off" value={amount} onChange={e => setAmount(e.target.value)} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>Agregar gasto</button>
    </form>
  )
}

export function Split({ s, save }: Props) {
  const t = s.tournament
  const setT = (f: object) => save(() => run(supabase.from('tournaments').update(f).eq('id', t.id)))
  return (
    <div className="stack">
      <label>Personas que pagan<input key={t.payers} type="number" min="2" inputMode="numeric" defaultValue={t.payers ?? ''} placeholder={`${s.players.length} (todos los jugadores)`} onBlur={e => { const v = e.target.value ? Math.max(2, +e.target.value) : null; if (v !== t.payers) setT({ payers: v }) }} /></label>
      <label>Descuento del campeón (%)<input key={'d' + t.discount} type="number" min="0" max="100" inputMode="numeric" defaultValue={t.discount} onBlur={e => { if (!e.target.value) return void (e.target.value = String(t.discount)); const v = Math.min(100, Math.max(0, +e.target.value)); if (v !== Number(t.discount)) setT({ discount: v }) }} /></label>
    </div>
  )
}
