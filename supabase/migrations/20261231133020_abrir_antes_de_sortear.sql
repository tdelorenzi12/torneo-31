-- Abrir y arrancar son dos órdenes. opened_at: entran todos y usan la app. started_at: se sortean los partidos y se cargan resultados.
alter table public.tournaments add column started_at timestamptz;
update public.tournaments set started_at = opened_at where opened_at is not null;

-- Volver a la sala de espera deshace también el arranque, venga de donde venga: si no, al abrir de nuevo se sortearía solo.
create function public.start_needs_opening() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.opened_at is null then new.started_at := null; end if;
  return new;
end;
$$;
revoke execute on function public.start_needs_opening() from public, anon, authenticated;
create trigger start_needs_opening before insert or update on public.tournaments for each row execute function public.start_needs_opening();

-- Igual que antes, pero los partidos esperan al arranque; las fotos y los gastos, solo a que se abra.
create or replace function public.wait_for_opening() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null and exists (select 1 from public.tournaments
      where id = new.tournament_id and owner_id <> auth.uid() and (opened_at is null or (tg_table_name = 'matches' and started_at is null))) then
    raise exception 'El torneo todavía no empezó.';
  end if;
  return new;
end;
$$;

-- Al abrir y al arrancar, un aviso a todos. Si se hacen juntas, sale solo el del arranque.
create or replace function public.announce_opening() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.push_people(new.id, array(select user_id from public.players where tournament_id = new.id and active and user_id is not null),
    '¡Ya podés entrar a Boni Day! 🎉', 'Se abrió la app: entrá a conocerla. Los partidos se sortean más tarde.', 'hoy');
  return null;
end;
$$;
drop trigger announce_opening on public.tournaments;
create trigger announce_opening after update of opened_at on public.tournaments
  for each row when (old.opened_at is null and new.opened_at is not null and new.started_at is null) execute function public.announce_opening();

create function public.announce_start() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.push_people(new.id, array(select user_id from public.players where tournament_id = new.id and active and user_id is not null),
    '¡Arrancó el torneo! 🏆', 'Entrá a Boni Day y fijate contra quién te toca.', 'hoy');
  return null;
end;
$$;
revoke execute on function public.announce_start() from public, anon, authenticated;
create trigger announce_start after update on public.tournaments
  for each row when (old.started_at is null and new.started_at is not null) execute function public.announce_start();

-- Igual que antes, pero los avisos de partidos, hasta que arranca, le llegan solo a quien organiza: los demás todavía no los ven.
create or replace function public.push_people(p_tournament uuid, p_users uuid[], p_title text, p_body text, p_hash text) returns void
language sql security definer set search_path = ''
as $$
  select public.push_now(p_tournament, case when opened_at is not null and (started_at is not null or p_hash not like 'partido/%') then p_users
      else array(select unnest(p_users) intersect select owner_id) end, p_title, p_body, p_hash)
    from public.tournaments where id = p_tournament;
$$;

-- Igual que antes, pero recién con la orden de arrancar.
create or replace function public.first_draw(p_tournament uuid, p_matches jsonb) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  t public.tournaments;
begin
  select * into t from public.tournaments where id = p_tournament for update;
  if not exists (select 1 from public.players where tournament_id = p_tournament and user_id = auth.uid() and active) then
    raise exception 'Primero sumate al torneo.';
  end if;
  -- También para quien organiza: su teléfono puede tener abierta la versión que sorteaba al abrir.
  if t.started_at is null then raise exception 'El torneo todavía no empezó.'; end if;
  if t.survey_done_at is null or t.closed_at is not null or exists (select 1 from public.matches where tournament_id = t.id) then return false; end if;
  if jsonb_typeof(p_matches) is distinct from 'array' or jsonb_array_length(p_matches) > 1000 then raise exception 'Sorteo inválido.'; end if;

  insert into public.matches (tournament_id, game_id, side_a, side_b, position)
  select t.id, x.game_id, x.side_a, x.side_b, x.position
    from jsonb_to_recordset(p_matches) as x (game_id uuid, side_a uuid[], side_b uuid[], position int);

  if exists ( -- solo juegos activos, con su formato y con jugadores activos que no se repiten
    select 1 from public.matches m join public.games g on g.id = m.game_id
     where m.tournament_id = t.id and (not g.enabled or cardinality(m.side_a) <> g.team_size
        or (select count(distinct p.id) from public.players p where p.tournament_id = t.id and p.active and p.id = any (m.side_a || m.side_b)) <> g.team_size * 2)
  ) or exists ( -- en cada juego entran todos y nadie juega más de uno que otro
    select 1 from (
      select m.game_id, p.id, count(*) filter (where p.id = any (m.side_a || m.side_b)) as n
        from public.matches m join public.players p on p.tournament_id = t.id and p.active
       where m.tournament_id = t.id group by m.game_id, p.id) c
     group by c.game_id having min(n) = 0 or max(n) - min(n) > 1
  ) then raise exception 'Sorteo inválido.'; end if;
  return exists (select 1 from public.matches where tournament_id = t.id);
end;
$$;

-- Igual que antes, pero se puede contestar hasta que arranca, no hasta que se abre.
create or replace function public.submit_survey(p_tournament uuid, p_choices jsonb) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  t public.tournaments;
  v_me uuid;
  v_clean jsonb;
  v_active int;
begin
  select * into t from public.tournaments where id = p_tournament for update;
  select id into v_me from public.players where tournament_id = p_tournament and user_id = auth.uid() and active;
  if v_me is null then raise exception 'Primero sumate al torneo.'; end if;
  if (t.survey_done_at is not null and t.started_at is not null) or t.closed_at is not null or exists (select 1 from public.matches where tournament_id = t.id) then
    raise exception 'El cuestionario ya se cerró.';
  end if;
  select count(*) into v_active from public.players where tournament_id = t.id and active;
  if v_active < t.survey_size then raise exception 'Todavía faltan jugadores para poder responder.'; end if;
  if jsonb_typeof(p_choices) is distinct from 'object' then raise exception 'Respuesta inválida.'; end if;

  -- Se guarda solo lo válido: juegos de este torneo y hasta dos personas distintas que no sean uno mismo.
  select coalesce(jsonb_object_agg(g.id, coalesce((
      select jsonb_agg(x.id order by x.ord) from (
        select p.id, min(c.ord) as ord
          from jsonb_array_elements_text(case when jsonb_typeof(p_choices -> g.id::text) = 'array' then p_choices -> g.id::text else '[]' end) with ordinality as c (pid, ord)
          join public.players p on p.id::text = c.pid and p.tournament_id = t.id and p.active and p.id <> v_me
         group by p.id order by 2 limit 2) x), '[]')), '{}')
    into v_clean from public.games g where g.tournament_id = t.id and g.enabled;

  insert into public.survey_answers (player_id, tournament_id, choices) values (v_me, t.id, v_clean)
  on conflict (player_id) do update set choices = excluded.choices, answered_at = now();

  if not exists (select 1 from public.players p where p.tournament_id = t.id and p.active
                   and not exists (select 1 from public.survey_answers a where a.player_id = p.id)) then
    update public.tournaments set survey_done_at = now() where id = t.id;
    return true;
  end if;
  return false;
end;
$$;

-- Igual que antes, pero los partidos y las respuestas ajenas llegan recién al arrancar.
create or replace function public.get_tournament(p_slug text, p_invite text default null) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'tournament', to_jsonb(t) - 'owner_id',
    'games', coalesce((select jsonb_agg(to_jsonb(g) order by g.position, g.id) from public.games g where g.tournament_id = t.id), '[]'),
    'players', coalesce((select jsonb_agg(to_jsonb(p) - 'user_id' || jsonb_build_object('linked', p.user_id is not null) order by p.created_at, p.id) from public.players p where p.tournament_id = t.id), '[]'),
    'matches', coalesce((select jsonb_agg(to_jsonb(m) order by m.position, m.id) from public.matches m where m.tournament_id = t.id and v.live), '[]'),
    'drawn', exists (select 1 from public.matches m where m.tournament_id = t.id),
    'news', coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc) from public.news n where n.tournament_id = t.id and v.ok), '[]'),
    'expenses', coalesce((select jsonb_agg(to_jsonb(e) || jsonb_build_object('shares', (select jsonb_object_agg(x.player_id, x.weight) from public.expense_shares x where x.expense_id = e.id)) order by e.created_at, e.id)
        from public.expenses e where e.tournament_id = t.id and public.can_play(t.id)), '[]'),
    'me', (select p.id from public.players p where p.tournament_id = t.id and p.user_id = (select auth.uid())),
    'invited', case when not public.is_member(t.id) then public.invited_player(t.id, p_invite) end,
    'group', case when v.by_group then jsonb_build_object('guess', public.guess_player(t.id)) end,
    'album', case when public.can_play(t.id) then (select count(*) || ' ' || coalesce(max(f.ready_at)::text, '') from public.photos f where f.tournament_id = t.id and f.ready_at is not null) end,
    'answered', coalesce((select jsonb_agg(a.player_id) from public.survey_answers a where a.tournament_id = t.id), '[]'),
    -- Hasta que termina, cada uno ve solo lo suyo.
    'answers', coalesce((select jsonb_object_agg(a.player_id, a.choices)
        from public.survey_answers a join public.players p on p.id = a.player_id
       where a.tournament_id = t.id and ((t.survey_done_at is not null and v.live) or p.user_id = (select auth.uid()))), '{}')
  )
  from public.tournaments t cross join lateral (select not public.is_member(t.id) and public.invited_player(t.id, p_invite) is null and public.group_open(t.id, p_invite) as by_group) g
    cross join lateral (select coalesce(t.owner_id = (select auth.uid()), false) as mine) o
    cross join lateral (select g.by_group, not g.by_group and (t.opened_at is not null or o.mine) as ok, not g.by_group and (t.started_at is not null or o.mine) as live) v
  where t.slug = p_slug and (v.by_group or public.is_member(t.id) or public.invited_player(t.id, p_invite) is not null);
$$;
