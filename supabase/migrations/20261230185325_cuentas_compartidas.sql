-- Cuentas compartidas: cada gasto dice quién pagó y entre quiénes se divide. Un pago entre dos personas es una fila más, de tipo 'payment':
-- lo pone quien paga y le toca entero a quien cobra. Los saldos no se guardan: salen siempre de estas filas (balances, en rules.ts).
-- Se escribe solo con save_expense y delete_expense. Montos en pesos enteros, para que lo que se ve sume justo.
alter table public.expenses
  add column kind text not null default 'equal' check (kind in ('equal', 'parts', 'exact', 'payment')),
  add column paid_by uuid not null,
  add column created_by uuid references public.players (id) on delete set null,
  add column updated_by uuid references public.players (id) on delete set null,
  add column updated_at timestamptz not null default clock_timestamp(),
  add constraint expenses_whole check (amount = trunc(amount) and amount <= 1000000000),
  add foreign key (tournament_id, paid_by) references public.players (tournament_id, id) deferrable initially deferred,
  add unique (tournament_id, id);
create index on public.expenses (tournament_id, paid_by);
create index on public.expenses (created_by);
create index on public.expenses (updated_by);

-- weight: 1 en partes iguales, cuántas partes, o el monto exacto, según el tipo. Quien no está, no paga.
create table public.expense_shares (
  expense_id uuid not null,
  tournament_id uuid not null,
  player_id uuid not null,
  weight bigint not null check (weight > 0),
  primary key (expense_id, player_id),
  foreign key (tournament_id, expense_id) references public.expenses (tournament_id, id) on delete cascade,
  -- Sin cascada: no se puede borrar a alguien que está en una cuenta. Se comprueba al final, para poder borrar el torneo entero.
  foreign key (tournament_id, player_id) references public.players (tournament_id, id) deferrable initially deferred
);
create index on public.expense_shares (tournament_id, player_id);
create index on public.expense_shares (tournament_id, expense_id);
alter table public.expense_shares enable row level security;
revoke all on public.expense_shares from anon, authenticated;
revoke insert, update, delete on public.expenses from authenticated;

create trigger wait_for_opening before insert or update on public.expenses for each row execute function public.wait_for_opening();

-- Guarda un gasto o un pago. El id lo elige el celular, así reintentar con mala señal no lo duplica.
-- p_seen: la versión que se estaba editando, o nulo si es nuevo. Si alguien lo cambió en el medio, no lo pisa.
-- Si ya hay uno que parece el mismo no guarda y devuelve cuál, salvo que se confirme con p_again.
create function public.save_expense(p_tournament uuid, p_id uuid, p_concept text, p_amount numeric, p_paid_by uuid, p_kind text, p_shares jsonb, p_seen timestamptz, p_again boolean) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select id from public.players where tournament_id = p_tournament and user_id = auth.uid());
  v_owner boolean := exists (select 1 from public.tournaments where id = p_tournament and owner_id = auth.uid());
  v_pay boolean := p_kind = 'payment';
  v_concept text := case when p_kind = 'payment' then 'Pago' else trim(p_concept) end;
  v_to uuid; v_twin uuid; v_people int; v_sum numeric; v_top numeric; v_money text;
  v_old public.expenses;
begin
  if auth.uid() is null or not public.is_member(p_tournament) then raise exception 'No sos parte de este torneo.'; end if;
  if not public.can_play(p_tournament) then raise exception 'El torneo todavía no empezó.'; end if;
  if coalesce(v_concept, '') = '' or char_length(v_concept) > 60 then raise exception 'Poné qué se compró.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> trunc(p_amount) or p_amount > 1000000000 then raise exception 'Ese monto no se puede cargar.'; end if;
  if p_kind is null or p_kind not in ('equal', 'parts', 'exact', 'payment') then raise exception 'Elegí cómo se divide.'; end if;
  if p_paid_by is null or not exists (select 1 from public.players where id = p_paid_by and tournament_id = p_tournament) then raise exception 'Elegí quién pagó.'; end if;

  select count(*), sum(x.value::numeric), max(x.value::numeric) into v_people, v_sum, v_top from jsonb_each_text(p_shares) x;
  if v_people = 0 or v_people <> (select count(*) from jsonb_object_keys(p_shares) k join public.players p on p.id = k::uuid and p.tournament_id = p_tournament) then
    raise exception 'Elegí entre quiénes se divide.';
  end if;
  if exists (select 1 from jsonb_each_text(p_shares) x where x.value::numeric <= 0 or x.value::numeric <> trunc(x.value::numeric))
     or (p_kind = 'equal' and v_top <> 1) or (p_kind = 'parts' and v_top > 99) then
    raise exception 'Revisá cómo se divide.';
  end if;
  if p_kind in ('exact', 'payment') and v_sum <> p_amount then raise exception 'Los montos no suman el total.'; end if;
  if v_pay then
    select k::uuid into v_to from jsonb_object_keys(p_shares) k limit 1;
    if v_people <> 1 or v_to = p_paid_by then raise exception 'Un pago es de una persona a otra.'; end if;
    if not v_owner and v_me is distinct from p_paid_by and v_me is distinct from v_to then raise exception 'Un pago lo anota quien paga o quien cobra.'; end if;
  end if;

  -- De a uno por torneo: si dos cargan lo mismo a la vez, el segundo ve al primero.
  perform pg_advisory_xact_lock(hashtextextended('gastos ' || p_tournament, 0));
  select * into v_old from public.expenses where id = p_id;
  if found then
    if v_old.tournament_id <> p_tournament then raise exception 'Ese gasto no es de este torneo.'; end if;
    -- Un pago no se edita: si ya está, es un reintento.
    if v_old.kind = 'payment' then return null; end if;
    if v_pay then raise exception 'Un gasto no se puede convertir en un pago.'; end if;
    if not v_owner and (v_me is null or (v_me is distinct from v_old.created_by and v_me <> v_old.paid_by)) then raise exception 'Lo puede cambiar quien lo cargó, quien pagó o quien organiza.'; end if;
    -- Si la última versión es de uno mismo, es un reintento.
    if v_old.updated_at is distinct from p_seen and v_old.updated_by is distinct from v_me then raise exception 'Alguien cambió este gasto recién. Volvé a abrirlo.'; end if;
    update public.expenses set concept = v_concept, amount = p_amount, paid_by = p_paid_by, kind = p_kind, updated_by = v_me, updated_at = clock_timestamp() where id = p_id;
    delete from public.expense_shares where expense_id = p_id;
  else
    if p_seen is not null then raise exception 'Ese gasto ya se borró.'; end if;
    if not coalesce(p_again, false) then
      select e.id into v_twin from public.expenses e
       where e.tournament_id = p_tournament and e.amount = p_amount and (e.kind = 'payment') = v_pay
         and case when v_pay then e.paid_by = p_paid_by and exists (select 1 from public.expense_shares x where x.expense_id = e.id and x.player_id = v_to)
                  else e.paid_by = p_paid_by or lower(e.concept) = lower(v_concept) end
       order by e.created_at desc limit 1;
      if found then return v_twin; end if;
    end if;
    insert into public.expenses (id, tournament_id, concept, amount, kind, paid_by, created_by, updated_by)
    values (p_id, p_tournament, v_concept, p_amount, p_kind, p_paid_by, v_me, v_me);
  end if;
  insert into public.expense_shares (expense_id, tournament_id, player_id, weight)
  select p_id, p_tournament, x.key::uuid, x.value::bigint from jsonb_each_text(p_shares) x;

  -- Un pago le avisa a la otra parte. Los gastos no avisan: serían demasiados.
  if v_pay then
    v_money := '$' || replace(to_char(p_amount, 'FM9,999,999,999'), ',', '.');
    if v_me is distinct from v_to then
      perform public.push_people(p_tournament, array(select user_id from public.players where id = v_to and user_id is not null),
        'Te pagaron ' || v_money, public.names_of(array[p_paid_by]) || ' te pagó. Mirá cómo quedaron las cuentas.', 'cuentas');
    end if;
    if v_me is distinct from p_paid_by then
      perform public.push_people(p_tournament, array(select user_id from public.players where id = p_paid_by and user_id is not null),
        'Quedó anotado tu pago', 'Le pagaste ' || v_money || ' a ' || public.names_of(array[v_to]) || '.', 'cuentas');
    end if;
  end if;
  return null;
end;
$$;

-- Si ya no está, no hay nada que hacer: también sirve para reintentar.
create function public.delete_expense(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_old public.expenses;
  v_me uuid;
begin
  select * into v_old from public.expenses where id = p_id;
  if not found then return; end if;
  if auth.uid() is null or not public.can_play(v_old.tournament_id) then raise exception 'No sos parte de este torneo.'; end if;
  select id into v_me from public.players where tournament_id = v_old.tournament_id and user_id = auth.uid();
  if not exists (select 1 from public.tournaments where id = v_old.tournament_id and owner_id = auth.uid())
     and (v_me is null or (v_me is distinct from v_old.created_by and v_me <> v_old.paid_by
       and not (v_old.kind = 'payment' and exists (select 1 from public.expense_shares where expense_id = p_id and player_id = v_me)))) then
    raise exception 'Lo puede borrar quien lo cargó, quien pagó o quien organiza.';
  end if;
  delete from public.expenses where id = p_id;
end;
$$;
revoke execute on function public.save_expense(uuid, uuid, text, numeric, uuid, text, jsonb, timestamptz, boolean), public.delete_expense(uuid) from public, anon;
grant execute on function public.save_expense(uuid, uuid, text, numeric, uuid, text, jsonb, timestamptz, boolean), public.delete_expense(uuid) to authenticated;

-- Igual que antes, pero los gastos les llegan a todos los del torneo cuando empezó, con entre quiénes se divide cada uno.
create or replace function public.get_tournament(p_slug text, p_invite text default null) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'tournament', to_jsonb(t) - 'owner_id',
    'games', coalesce((select jsonb_agg(to_jsonb(g) order by g.position, g.id) from public.games g where g.tournament_id = t.id), '[]'),
    'players', coalesce((select jsonb_agg(to_jsonb(p) - 'user_id' || jsonb_build_object('linked', p.user_id is not null) order by p.created_at, p.id) from public.players p where p.tournament_id = t.id), '[]'),
    'matches', coalesce((select jsonb_agg(to_jsonb(m) order by m.position, m.id) from public.matches m where m.tournament_id = t.id and v.ok), '[]'),
    'drawn', exists (select 1 from public.matches m where m.tournament_id = t.id),
    'news', coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc) from public.news n where n.tournament_id = t.id and v.ok), '[]'),
    'expenses', coalesce((select jsonb_agg(to_jsonb(e) || jsonb_build_object('shares', (select jsonb_object_agg(x.player_id, x.weight) from public.expense_shares x where x.expense_id = e.id)) order by e.created_at, e.id)
        from public.expenses e where e.tournament_id = t.id and public.can_play(t.id)), '[]'),
    'me', (select p.id from public.players p where p.tournament_id = t.id and p.user_id = (select auth.uid())),
    'invited', case when not public.is_member(t.id) then public.invited_player(t.id, p_invite) end,
    'album', case when public.can_play(t.id) then (select count(*) || ' ' || coalesce(max(f.ready_at)::text, '') from public.photos f where f.tournament_id = t.id and f.ready_at is not null) end,
    'answered', coalesce((select jsonb_agg(a.player_id) from public.survey_answers a where a.tournament_id = t.id), '[]'),
    -- Hasta que termina, cada uno ve solo lo suyo.
    'answers', coalesce((select jsonb_object_agg(a.player_id, a.choices)
        from public.survey_answers a join public.players p on p.id = a.player_id
       where a.tournament_id = t.id and ((t.survey_done_at is not null and v.ok) or p.user_id = (select auth.uid()))), '{}')
  )
  from public.tournaments t cross join lateral (select t.opened_at is not null or coalesce(t.owner_id = (select auth.uid()), false) as ok) v
  where t.slug = p_slug and (public.is_member(t.id) or public.invited_player(t.id, p_invite) is not null);
$$;
