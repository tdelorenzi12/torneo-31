---
paths:
  - "src/views/Money.tsx"
  - "src/lib/rules.ts"
  - "supabase/**/*cuentas*"
  - "supabase/**/*gastos*"
---
# Gastos, saldos y pagos

- Cuentas se abre solo desde Inicio, con el rectángulo que muestra el saldo propio (`Bills`, lo eligió el dueño): no va en la barra. La usan todos los del torneo desde que empieza. Un gasto dice quién pagó y entre quiénes, en partes iguales, por partes o por montos (`expense_shares`); un pago entre dos es otra fila, de tipo `payment`. Los saldos no se guardan: salen de `owed`, `balances` y `settleUp`, en pesos enteros, y suman siempre cero.
- Se escribe solo con `save_expense` y `delete_expense`. Cualquiera carga un gasto, también uno que pagó otro; lo cambia o borra solo quien lo cargó (`created_by`) o el organizador, y con los pagos es igual: lo pidió el dueño. Un pago lo anota una de las dos partes o el organizador, y le avisa a la otra. El id lo pone el celular, así un reintento no duplica; si ya hay uno parecido devuelve cuál y se pregunta.
- El campeón paga `discount`% menos, pero solo en lo que se divide en partes iguales y recién con el torneo cerrado. La diferencia la pone el resto de ese gasto. `tournaments.payers` quedó sin uso.
