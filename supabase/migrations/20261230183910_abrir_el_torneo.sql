-- El torneo se arma antes y se abre después: hasta que el dueño dice "comenzar", los demás solo entran, se sacan la foto
-- y contestan el cuestionario. opened_at vacío: todavía no empezó. Se escribe con las políticas del dueño, como closed_at.
alter table public.tournaments add column opened_at timestamptz;

-- Quien llama es del torneo y ya puede usarlo. El dueño, siempre. Uso interno.
create function public.can_play(p_tournament uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.tournaments where id = p_tournament
    and (owner_id = (select auth.uid()) or (opened_at is not null and public.is_member(id))));
$$;
revoke execute on function public.can_play(uuid) from public, anon, authenticated;

-- Va en un disparador para que valga por cualquier camino: cargar, confirmar, definir, sortear equipos, el primer sorteo y las fotos.
-- Sin auth.uid() es la base misma o alguien por SQL.
create function public.wait_for_opening() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null and exists (select 1 from public.tournaments
      where id = new.tournament_id and opened_at is null and owner_id <> auth.uid()) then
    raise exception 'El torneo todavía no empezó.';
  end if;
  return new;
end;
$$;
revoke execute on function public.wait_for_opening() from public, anon, authenticated;
create trigger wait_for_opening before insert or update on public.matches for each row execute function public.wait_for_opening();
-- Solo al sumar una: borrar un jugador o un juego también toca las fotos.
create trigger wait_for_opening before insert on public.photos for each row execute function public.wait_for_opening();

-- Igual que antes, pero mientras no empezó, a quien no es el dueño no le llegan partidos, actividades, fotos ni respuestas ajenas.
-- `drawn`: ya hay partidos, aunque no se los muestre. Con partidos sorteados el cuestionario no se contesta.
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
    'expenses', coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at) from public.expenses e where e.tournament_id = t.id and t.owner_id = (select auth.uid())), '[]'),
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

create or replace function public.get_album(p_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'by', f.player_id, 'game', f.game_id, 'match', f.match_id, 'at', f.created_at) order by f.created_at desc, f.id)
      from public.photos f where f.tournament_id = t.id and f.ready_at is not null), '[]'))
    from public.tournaments t where t.slug = p_slug and public.can_play(t.id);
$$;

create or replace function public.photo_allowed(p_file text, p_action text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.photos f
      join public.tournaments t on t.id = f.tournament_id
      left join public.players p on p.id = f.player_id
     where f.id = substring(p_file from '^[0-9a-f-]{36}/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:-m)?\.jpg$')::uuid
       and p_file = any (public.photo_files(f))
       and case p_action
         when 'ver' then public.can_play(t.id)
         when 'subir' then p.user_id = (select auth.uid()) and f.ready_at is null
         when 'borrar' then (select auth.uid()) in (p.user_id, t.owner_id)
         else false end
  );
$$;

-- Igual que antes, pero mientras no empezó los avisos de los partidos le llegan solo al dueño, que es quien puede estar probando.
create or replace function public.push_people(p_tournament uuid, p_users uuid[], p_title text, p_body text, p_hash text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id text := 'partido-' || gen_random_uuid();
  v_users uuid[];
begin
  select case when opened_at is not null then p_users else array(select unnest(p_users) intersect select owner_id) end
    into v_users from public.tournaments where id = p_tournament;
  if not exists (select 1 from public.push_phones where tournament_id = p_tournament and user_id = any (v_users)) then return; end if;
  -- Sin `at`, push_tick no se lo manda a todos.
  insert into public.push_notices (id, until, title, body, hash) values (v_id, now() + interval '2 hours', p_title, p_body, p_hash);
  insert into public.push_sends (phone_id, notice_id)
  select id, v_id from public.push_phones where tournament_id = p_tournament and user_id = any (v_users);
  perform public.push_wake();
exception when others then
  raise warning 'No se pudo avisar: %', sqlerrm;
end;
$$;

-- Al comenzar, a todos les llega el aviso. También si se abre por SQL.
create function public.announce_opening() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.push_people(new.id, array(select user_id from public.players where tournament_id = new.id and active and user_id is not null),
    '¡Arrancó el torneo! 🏆', 'Entrá a Boni Day y fijate contra quién te toca.', 'hoy');
  return null;
end;
$$;
revoke execute on function public.announce_opening() from public, anon, authenticated;
create trigger announce_opening after update of opened_at on public.tournaments
  for each row when (old.opened_at is null and new.opened_at is not null) execute function public.announce_opening();
