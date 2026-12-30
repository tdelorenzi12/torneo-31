-- Usuarios: cada persona entra con su mail, se vincula a un jugador, responde el cuestionario
-- y carga los resultados de sus propios partidos. Todo lo demás sigue siendo del dueño (RLS).
-- Quien no es dueño nunca escribe en las tablas: solo pasa por las funciones de este archivo.

-- Quién puede crear torneos. Arranca con quienes ya tienen uno; se agrega gente solo por SQL.
create table public.admins (user_id uuid primary key references auth.users (id) on delete cascade);
insert into public.admins select distinct owner_id from public.tournaments;
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
grant select on public.admins to authenticated;
create policy "ver si soy admin" on public.admins for select to authenticated using (user_id = (select auth.uid()));
create policy "solo un admin crea torneos" on public.tournaments as restrictive for insert to authenticated
  with check (exists (select 1 from public.admins where user_id = (select auth.uid())));

alter table public.tournaments
  add column survey_size int not null default 7 check (survey_size between 2 and 30),
  add column survey_done_at timestamptz;

alter table public.players add column user_id uuid references auth.users (id) on delete set null;
-- En parejas, los cuatro del partido salen del sorteo y los equipos se sortean recién al jugarlo.
-- Mientras teams_at es nulo, side_a y side_b son provisorios y no se muestran.
alter table public.matches add column teams_at timestamptz;

create unique index on public.players (tournament_id, user_id);
create index on public.players (user_id);

-- Respuestas: {"<juego>": ["<primera opción>", "<segunda>"]}. Sin permisos ni políticas a propósito:
-- ni el dueño las lee antes de tiempo. Salen por get_tournament cuando el cuestionario termina.
create table public.survey_answers (
  player_id uuid primary key references public.players (id) on delete cascade,
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  choices jsonb not null,
  answered_at timestamptz not null default now()
);
create index on public.survey_answers (tournament_id);
alter table public.survey_answers enable row level security;
revoke all on public.survey_answers from anon, authenticated;

-- Selfies, chicas y ya recortadas por el teléfono. Van aparte para no viajar en cada actualización del torneo:
-- players.photo_at avisa cuándo cambió. Solo se leen y escriben por get_photos y set_photo.
alter table public.players add column photo_at timestamptz;
create table public.player_photos (
  player_id uuid primary key references public.players (id) on delete cascade,
  image text not null check (char_length(image) <= 80000 and image ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$')
);
alter table public.player_photos enable row level security;
revoke all on public.player_photos from anon, authenticated;

-- Las ve quien tenga el link, igual que el resto del torneo.
create function public.get_photos(p_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(p.id, f.image), '{}')
    from public.tournaments t join public.players p on p.tournament_id = t.id join public.player_photos f on f.player_id = p.id
   where t.slug = p_slug and p.photo_at is not null;
$$;
revoke execute on function public.get_photos(text) from public;
grant execute on function public.get_photos(text) to anon, authenticated;

-- Guarda la foto de quien entró; sin foto, la borra.
create function public.set_photo(p_tournament uuid, p_image text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid;
begin
  select id into v_me from public.players where tournament_id = p_tournament and user_id = auth.uid();
  if v_me is null then raise exception 'Primero sumate al torneo.'; end if;
  if p_image is null then
    delete from public.player_photos where player_id = v_me;
  else
    insert into public.player_photos (player_id, image) values (v_me, p_image)
    on conflict (player_id) do update set image = excluded.image;
  end if;
  update public.players set photo_at = case when p_image is null then null else clock_timestamp() end where id = v_me;
exception when check_violation then
  raise exception 'No pudimos usar esa foto. Probá con otra.';
end;
$$;
revoke execute on function public.set_photo(uuid, text) from public, anon;
grant execute on function public.set_photo(uuid, text) to authenticated;

-- Igual que antes, más lo del cuestionario. De los jugadores dice si tienen cuenta, nunca cuál.
create or replace function public.get_tournament(p_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'tournament', to_jsonb(t) - 'owner_id',
    'games', coalesce((select jsonb_agg(to_jsonb(g) order by g.position, g.id) from public.games g where g.tournament_id = t.id), '[]'),
    'players', coalesce((select jsonb_agg(to_jsonb(p) - 'user_id' || jsonb_build_object('linked', p.user_id is not null) order by p.created_at, p.id) from public.players p where p.tournament_id = t.id), '[]'),
    'matches', coalesce((select jsonb_agg(to_jsonb(m) order by m.position, m.id) from public.matches m where m.tournament_id = t.id), '[]'),
    'news', coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc) from public.news n where n.tournament_id = t.id), '[]'),
    'expenses', coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at) from public.expenses e where e.tournament_id = t.id), '[]'),
    'me', (select p.id from public.players p where p.tournament_id = t.id and p.user_id = (select auth.uid())),
    'answered', coalesce((select jsonb_agg(a.player_id) from public.survey_answers a where a.tournament_id = t.id), '[]'),
    -- Hasta que termina, cada uno ve solo lo suyo.
    'answers', coalesce((select jsonb_object_agg(a.player_id, a.choices)
        from public.survey_answers a join public.players p on p.id = a.player_id
       where a.tournament_id = t.id and (t.survey_done_at is not null or p.user_id = (select auth.uid()))), '{}')
  )
  from public.tournaments t where t.slug = p_slug;
$$;

-- Los torneos de quien entró: los propios y aquellos donde juega.
create function public.my_tournaments() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'admin', exists (select 1 from public.admins where user_id = (select auth.uid())),
    'tournaments', coalesce((
      select jsonb_agg(jsonb_build_object('slug', t.slug, 'name', t.name, 'event_date', t.event_date) order by t.created_at desc)
        from public.tournaments t
       where t.owner_id = (select auth.uid())
          or exists (select 1 from public.players p where p.tournament_id = t.id and p.user_id = (select auth.uid()))), '[]'));
$$;

-- Vincula la cuenta con un jugador: uno ya cargado que nadie tomó (p_player) o uno nuevo.
-- p_name es el apodo con el que lo ve todo el torneo; con p_player puede ir vacío y queda el cargado.
create function public.join_tournament(p_slug text, p_player uuid, p_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  t public.tournaments;
  v_id uuid;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if v_user is null then raise exception 'Primero entrá con tu mail.'; end if;
  -- El bloqueo ordena a quienes se suman al mismo tiempo.
  select * into t from public.tournaments where slug = p_slug for update;
  if not found then raise exception 'No encontramos este torneo.'; end if;
  select id into v_id from public.players where tournament_id = t.id and user_id = v_user;
  if found then return v_id; end if;

  if v_name <> '' and exists (select 1 from public.players where tournament_id = t.id and lower(name) = lower(v_name) and id is distinct from p_player) then
    raise exception 'Ese apodo ya está. Si sos vos, elegilo de la lista; si no, usá otro.';
  end if;
  if char_length(v_name) > 24 or (v_name = '' and p_player is null) then raise exception 'Escribí tu apodo, de hasta 24 letras.'; end if;

  if p_player is not null then
    update public.players set user_id = v_user, name = coalesce(nullif(v_name, ''), name)
     where id = p_player and tournament_id = t.id and active and user_id is null returning id into v_id;
    if v_id is null then raise exception 'Ese nombre ya lo tomó otra persona. Si sos vos, avisale a quien organiza.'; end if;
    return v_id;
  end if;

  if t.closed_at is not null then raise exception 'El torneo está cerrado.'; end if;
  if (select count(*) from public.players where tournament_id = t.id and active) >= t.survey_size then
    raise exception 'Ya están los % jugadores. Avisale a quien organiza.', t.survey_size;
  end if;
  insert into public.players (tournament_id, name, user_id) values (t.id, v_name, v_user) returning id into v_id;
  return v_id;
end;
$$;

-- Cambia el apodo de quien entró.
create function public.set_alias(p_tournament uuid, p_name text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
begin
  if char_length(v_name) not between 1 and 24 then raise exception 'Escribí tu apodo, de hasta 24 letras.'; end if;
  update public.players set name = v_name where tournament_id = p_tournament and user_id = auth.uid();
  if not found then raise exception 'Primero sumate al torneo.'; end if;
exception when unique_violation then
  raise exception 'Ese apodo ya lo usa otra persona.';
end;
$$;
revoke execute on function public.set_alias(uuid, text) from public, anon;
grant execute on function public.set_alias(uuid, text) to authenticated;

-- Guarda las respuestas de quien entró. Cuando respondió el último, cierra el cuestionario.
create function public.submit_survey(p_tournament uuid, p_choices jsonb) returns boolean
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
  if t.survey_done_at is not null or t.closed_at is not null or exists (select 1 from public.matches where tournament_id = t.id) then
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

-- Resultado de un partido propio. p_fix confirma que se quiere cambiar uno ya cargado;
-- sin eso, si otro lo cargó primero no se pisa. Puntajes nulos lo dejan sin jugar.
create function public.record_result(p_match uuid, p_a int, p_b int, p_fix boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  m public.matches;
  g public.games;
begin
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'No se guardó: ese partido se volvió a sortear. Fijate cuál quedó.'; end if;
  if not exists (select 1 from public.players where tournament_id = m.tournament_id and user_id = auth.uid() and active
                   and id = any (m.side_a || m.side_b)) then
    raise exception 'Solo podés cargar los partidos que jugás vos.';
  end if;
  if exists (select 1 from public.tournaments where id = m.tournament_id and closed_at is not null) then
    raise exception 'El torneo está cerrado.';
  end if;
  select * into g from public.games where id = m.game_id;
  if not g.enabled then raise exception 'Ese juego ya no cuenta.'; end if;
  if cardinality(m.side_a) = 2 and m.teams_at is null then raise exception 'Primero sorteen los equipos.'; end if;
  if m.score_a is not null and not coalesce(p_fix, false) then raise exception 'Ese resultado ya lo cargaron. Si está mal, tocá Corregir.'; end if;
  if (p_a is null) <> (p_b is null) or p_a not between 0 and 99999 or p_b not between 0 and 99999 then raise exception 'Completá los dos puntajes.'; end if;
  if p_a = p_b and not g.allow_draw then raise exception 'En % no hay empate: tiene que haber un ganador.', g.name; end if;
  -- Corregir conserva la hora original: de ese orden salen los partidos sugeridos.
  update public.matches set score_a = p_a, score_b = p_b, played_at = case when p_a is null then null else coalesce(played_at, now()) end where id = m.id;
  update public.tournaments set tiebreak_winner = null where id = m.tournament_id and tiebreak_winner is not null;
end;
$$;

-- Sortea los equipos de un partido de parejas. Lo toca cualquiera de los cuatro, o el dueño, una sola vez:
-- si ya estaba sorteado no cambia nada, así nadie prueba hasta que le guste.
-- Quienes se eligieron tienen más chances, y menos si ya fueron pareja en este juego.
create function public.draw_teams(p_match uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  m public.matches;
  p uuid[];
  v_a uuid[];
  v_b uuid[];
begin
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'Ese partido se volvió a sortear. Fijate cuál quedó.'; end if;
  if not exists (select 1 from public.tournaments where id = m.tournament_id and owner_id = auth.uid())
     and not exists (select 1 from public.players where tournament_id = m.tournament_id and user_id = auth.uid() and active and id = any (m.side_a || m.side_b)) then
    raise exception 'Los equipos los sortea alguien que juega ese partido.';
  end if;
  if exists (select 1 from public.tournaments where id = m.tournament_id and closed_at is not null) then raise exception 'El torneo está cerrado.'; end if;
  if m.score_a is not null then raise exception 'Ese partido ya se jugó.'; end if;
  if m.teams_at is not null or cardinality(m.side_a) <> 2 then return; end if;

  p := m.side_a || m.side_b;
  with splits (a, b) as (values (array[p[1], p[2]], array[p[3], p[4]]), (array[p[1], p[3]], array[p[2], p[4]]), (array[p[1], p[4]], array[p[2], p[3]])),
  pairs as (select s.a, s.b, x.duo from splits s cross join lateral (values (s.a), (s.b)) as x (duo)),
  -- 3 puntos por primera opción, 2 por segunda, 2 más si se eligieron los dos (igual que affinity en rules.ts).
  votes as (
    select q.a, q.b, q.duo,
           coalesce((select case v.ord when 1 then 3 else 2 end from public.survey_answers s, jsonb_array_elements_text(s.choices -> m.game_id::text) with ordinality as v (id, ord) where s.player_id = q.duo[1] and v.id = q.duo[2]::text), 0) as x,
           coalesce((select case v.ord when 1 then 3 else 2 end from public.survey_answers s, jsonb_array_elements_text(s.choices -> m.game_id::text) with ordinality as v (id, ord) where s.player_id = q.duo[2] and v.id = q.duo[1]::text), 0) as y,
           exists (select 1 from public.matches o where o.game_id = m.game_id and o.teams_at is not null and (o.side_a @> q.duo or o.side_b @> q.duo)) as again
      from pairs q),
  weights as (select a, b, (1 + sum(x + y + case when x > 0 and y > 0 then 2 else 0 end)) * case when bool_or(again) then 0.2 else 1 end as w from votes group by a, b)
  select a, b into v_a, v_b from weights order by -ln(1 - random()) / w limit 1;
  update public.matches set side_a = v_a, side_b = v_b, teams_at = now() where id = m.id;
end;
$$;

-- Primer sorteo de los partidos, apenas termina el cuestionario. Lo arma el teléfono de cualquier jugador con las
-- reglas de rules.ts; acá se comprueba que sea parejo. El primero que llega vale y los demás no cambian nada.
create function public.first_draw(p_tournament uuid, p_matches jsonb) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  t public.tournaments;
begin
  select * into t from public.tournaments where id = p_tournament for update;
  if not exists (select 1 from public.players where tournament_id = p_tournament and user_id = auth.uid() and active) then
    raise exception 'Primero sumate al torneo.';
  end if;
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

revoke execute on function public.draw_teams(uuid), public.first_draw(uuid, jsonb) from public, anon;
grant execute on function public.draw_teams(uuid), public.first_draw(uuid, jsonb) to authenticated;
revoke execute on function public.my_tournaments(), public.join_tournament(text, uuid, text), public.submit_survey(uuid, jsonb), public.record_result(uuid, int, int, boolean) from public, anon;
grant execute on function public.my_tournaments(), public.join_tournament(text, uuid, text), public.submit_survey(uuid, jsonb), public.record_result(uuid, int, int, boolean) to authenticated;
