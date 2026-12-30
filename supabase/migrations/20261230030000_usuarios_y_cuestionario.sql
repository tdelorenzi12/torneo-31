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

-- Vincula la cuenta con un jugador: uno ya cargado que nadie tomó (p_player) o uno nuevo (p_name).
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

  if p_player is not null then
    update public.players set user_id = v_user
     where id = p_player and tournament_id = t.id and active and user_id is null returning id into v_id;
    if v_id is null then raise exception 'Ese nombre ya lo tomó otra persona. Si sos vos, avisale a quien organiza.'; end if;
    return v_id;
  end if;

  if char_length(v_name) not between 1 and 24 then raise exception 'Escribí tu nombre, de hasta 24 letras.'; end if;
  if t.closed_at is not null then raise exception 'El torneo está cerrado.'; end if;
  if exists (select 1 from public.players where tournament_id = t.id and lower(name) = lower(v_name)) then
    raise exception 'Ese nombre ya está. Si sos vos, elegilo de la lista; si no, usá otro.';
  end if;
  if (select count(*) from public.players where tournament_id = t.id and active) >= t.survey_size then
    raise exception 'Ya están los % jugadores. Avisale a quien organiza.', t.survey_size;
  end if;
  insert into public.players (tournament_id, name, user_id) values (t.id, v_name, v_user) returning id into v_id;
  return v_id;
end;
$$;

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
  if m.score_a is not null and not coalesce(p_fix, false) then raise exception 'Ese resultado ya lo cargaron. Si está mal, tocá Corregir.'; end if;
  if (p_a is null) <> (p_b is null) or p_a not between 0 and 99999 or p_b not between 0 and 99999 then raise exception 'Completá los dos puntajes.'; end if;
  if p_a = p_b and not g.allow_draw then raise exception 'En % no hay empate: tiene que haber un ganador.', g.name; end if;
  -- Corregir conserva la hora original: de ese orden salen los partidos sugeridos.
  update public.matches set score_a = p_a, score_b = p_b, played_at = case when p_a is null then null else coalesce(played_at, now()) end where id = m.id;
  update public.tournaments set tiebreak_winner = null where id = m.tournament_id and tiebreak_winner is not null;
end;
$$;

revoke execute on function public.my_tournaments(), public.join_tournament(text, uuid, text), public.submit_survey(uuid, jsonb), public.record_result(uuid, int, int, boolean) from public, anon;
grant execute on function public.my_tournaments(), public.join_tournament(text, uuid, text), public.submit_survey(uuid, jsonb), public.record_result(uuid, int, int, boolean) to authenticated;
