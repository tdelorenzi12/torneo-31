-- Un gasto o un pago lo cambia o borra solo quien lo cargó, o quien organiza. Haberlo pagado o cobrado ya no alcanza. Lo demás queda igual.
create or replace function public.save_expense(p_tournament uuid, p_id uuid, p_concept text, p_amount numeric, p_paid_by uuid, p_kind text, p_shares jsonb, p_seen timestamptz, p_again boolean) returns uuid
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
    if not v_owner and (v_me is null or v_me is distinct from v_old.created_by) then raise exception 'Lo puede cambiar solo quien lo cargó o quien organiza.'; end if;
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

create or replace function public.delete_expense(p_id uuid) returns void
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
     and (v_me is null or v_me is distinct from v_old.created_by) then
    raise exception 'Lo puede borrar solo quien lo cargó o quien organiza.';
  end if;
  delete from public.expenses where id = p_id;
end;
$$;
