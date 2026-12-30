-- Un solo link para mandar al grupo: quien lo abre se hace la cuenta y elige su nombre entre los que todavía no entraron.
-- El código es lo que lo mantiene privado: sin él no se ve ningún nombre. Deja de abrir solo cuando ya entraron todos.
create table public.group_invites (
  tournament_id uuid primary key references public.tournaments (id) on delete cascade,
  code text not null unique default replace(gen_random_uuid()::text, '-', '')
);
alter table public.group_invites enable row level security;
revoke all on public.group_invites from anon, authenticated;
-- El dueño lo crea, lo apaga o lo cambia (borrar y crear), pero el código lo pone siempre la base.
grant select, delete, insert (tournament_id) on public.group_invites to authenticated;
create policy "dueño del torneo" on public.group_invites for all to authenticated
  using (tournament_id in (select id from public.tournaments where owner_id = (select auth.uid())))
  with check (tournament_id in (select id from public.tournaments where owner_id = (select auth.uid())));
insert into public.group_invites (tournament_id) select id from public.tournaments where closed_at is null;

-- El código es el del grupo y queda alguien sin entrar. Uso interno.
create function public.group_open(p_tournament uuid, p_invite text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.group_invites i join public.tournaments t on t.id = i.tournament_id
     where t.id = p_tournament and i.code = p_invite and t.closed_at is null)
     and exists (select 1 from public.players where tournament_id = p_tournament and active and user_id is null);
$$;
revoke execute on function public.group_open(uuid, text) from public, anon, authenticated;

-- Quién parece ser la cuenta que entró, comparando su mail con el apodo y las palabras de cada jugador sin cuenta.
-- Es solo una ayuda para encontrarse en la lista: nadie verifica los mails. Si hay empate o nada coincide, no sugiere. Uso interno.
create function public.guess_player(p_tournament uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  with mail as (
    select regexp_replace(translate(lower(split_part(u.email, '@', 1)), 'áéíóúüñ', 'aeiouun'), '[^a-z]', '', 'g') as m
      from auth.users u where u.id = (select auth.uid())
  ), words as (
    select distinct p.id, w
      from public.players p
      left join public.player_hints h on h.player_id = p.id
      cross join lateral regexp_split_to_table(translate(lower(p.name || ' ' || coalesce(h.words, '')), 'áéíóúüñ', 'aeiouun'), '[^a-z]+') w
     where p.tournament_id = p_tournament and p.active and p.user_id is null and length(w) >= 4
  ), scores as (
    select id, sum(n) as score from (
      select words.id, (select max(k) from generate_series(4, length(w)) k where position(left(w, k) in m) > 0) as n
        from words cross join mail) x
     where n is not null group by id
  ), best as (
    select id, count(*) over () as ties from scores where score = (select max(score) from scores)
  )
  select id from best where ties = 1;
$$;
revoke execute on function public.guess_player(uuid) from public, anon, authenticated;

-- Igual que antes, y además abre con el link del grupo. `group`: se está mirando con él; `guess`, a quién se parece el mail.
-- Quien todavía no se sumó no ve partidos, actividades ni respuestas aunque el torneo haya empezado: ese link lo tienen varios.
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
    'group', case when v.by_group then jsonb_build_object('guess', public.guess_player(t.id)) end,
    'album', case when public.can_play(t.id) then (select count(*) || ' ' || coalesce(max(f.ready_at)::text, '') from public.photos f where f.tournament_id = t.id and f.ready_at is not null) end,
    'answered', coalesce((select jsonb_agg(a.player_id) from public.survey_answers a where a.tournament_id = t.id), '[]'),
    -- Hasta que termina, cada uno ve solo lo suyo.
    'answers', coalesce((select jsonb_object_agg(a.player_id, a.choices)
        from public.survey_answers a join public.players p on p.id = a.player_id
       where a.tournament_id = t.id and ((t.survey_done_at is not null and v.ok) or p.user_id = (select auth.uid()))), '{}')
  )
  from public.tournaments t cross join lateral (select not public.is_member(t.id) and public.invited_player(t.id, p_invite) is null and public.group_open(t.id, p_invite) as by_group) g
    cross join lateral (select g.by_group, not g.by_group and (t.opened_at is not null or coalesce(t.owner_id = (select auth.uid()), false)) as ok) v
  where t.slug = p_slug and (v.by_group or public.is_member(t.id) or public.invited_player(t.id, p_invite) is not null);
$$;

-- Igual que antes, y con el link del grupo se suma como el jugador que eligió, si sigue libre.
create or replace function public.join_tournament(p_slug text, p_player uuid, p_name text, p_invite text default null) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  t public.tournaments;
  v_id uuid;
  v_player uuid;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if v_user is null then raise exception 'Primero entrá con tu mail.'; end if;
  -- El bloqueo ordena a quienes se suman al mismo tiempo.
  select * into t from public.tournaments where slug = p_slug for update;
  if found then
    select id into v_id from public.players where tournament_id = t.id and user_id = v_user;
    if found then return v_id; end if;
    v_player := case when t.owner_id = v_user then p_player else public.invited_player(t.id, p_invite) end;
    if v_player is null and t.owner_id <> v_user and public.group_open(t.id, p_invite) then
      select id into v_player from public.players where id = p_player and tournament_id = t.id and active and user_id is null;
      if v_player is null then raise exception 'Ese nombre ya lo tomó otra persona. Elegí el tuyo.'; end if;
    end if;
  end if;
  if t.id is null or (v_player is null and t.owner_id <> v_user) then
    raise exception 'Esa invitación ya se usó o no sirve. Pedile otra a quien organiza.';
  end if;

  if v_name <> '' and exists (select 1 from public.players where tournament_id = t.id and lower(name) = lower(v_name) and id is distinct from v_player) then
    raise exception 'Ese apodo ya lo usa otra persona.';
  end if;
  if char_length(v_name) > 24 or (v_name = '' and v_player is null) then raise exception 'Escribí tu apodo, de hasta 24 letras.'; end if;

  if v_player is not null then
    update public.players set user_id = v_user, name = coalesce(nullif(v_name, ''), name)
     where id = v_player and tournament_id = t.id and active and user_id is null returning id into v_id;
    if v_id is null then raise exception 'Ese nombre ya lo tomó otra persona.'; end if;
    return v_id;
  end if;

  if t.closed_at is not null then raise exception 'El torneo está cerrado.'; end if;
  if (select count(*) from public.players where tournament_id = t.id and active) >= t.survey_size then
    raise exception 'Ya están los % jugadores.', t.survey_size;
  end if;
  insert into public.players (tournament_id, name, user_id) values (t.id, v_name, v_user) returning id into v_id;
  return v_id;
end;
$$;
