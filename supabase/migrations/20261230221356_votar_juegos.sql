-- En la sala de espera cada uno marca qué juegos le gustan y cuáles no le van, y propone otros. Sumarlos lo decide quien organiza.
create table public.game_votes (
  game_id uuid not null references public.games (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  vote text not null check (vote in ('gusta', 'no')),
  primary key (game_id, player_id)
);
create index on public.game_votes (player_id);

-- `key` junta lo mismo escrito distinto. `game_id`: el juego que salió de esta propuesta.
create table public.game_ideas (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  key text not null check (key <> ''),
  declined boolean not null default false,
  game_id uuid references public.games (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tournament_id, key)
);
create index on public.game_ideas (game_id);

create table public.idea_votes (
  idea_id uuid not null references public.game_ideas (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  primary key (idea_id, player_id)
);
create index on public.idea_votes (player_id);

-- Sin políticas a propósito: todo pasa por las funciones de abajo.
alter table public.game_votes enable row level security;
alter table public.game_ideas enable row level security;
alter table public.idea_votes enable row level security;
revoke all on public.game_votes, public.game_ideas, public.idea_votes from anon, authenticated;

-- "El Ping-Pong", "ping pong" y "PINGPONG" son lo mismo: sin artículo, mayúsculas, tildes, signos ni la s del final. Uso interno.
create function public.game_key(p_name text) returns text
language sql immutable set search_path = ''
as $$
  select regexp_replace(regexp_replace(regexp_replace(normalize(lower(btrim(coalesce(p_name, ''))), nfd),
    '^(el|la|los|las|al)\s+', ''), '[^a-z0-9]', '', 'g'), '(.)s$', '\1');
$$;
revoke execute on function public.game_key(text) from public, anon, authenticated;

-- El jugador de quien llama, si todavía se puede votar. Uso interno.
create function public.voter(p_tournament uuid) returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid;
begin
  select id into v_me from public.players where tournament_id = p_tournament and user_id = auth.uid() and active;
  if v_me is null then raise exception 'Primero sumate al torneo.'; end if;
  if exists (select 1 from public.tournaments where id = p_tournament and (opened_at is not null or closed_at is not null)) then
    raise exception 'La votación ya terminó.';
  end if;
  return v_me;
end;
$$;
revoke execute on function public.voter(uuid) from public, anon, authenticated;

-- Los votos ajenos los ve solo quien organiza; las propuestas y quién las pidió, todos los del torneo.
-- `game`: ya está entre los juegos. `off`: es uno que quien organiza había sacado.
create function public.get_votes(p_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'games', coalesce((select jsonb_object_agg(x.game_id, x.votes) from (
        select v.game_id, jsonb_object_agg(v.player_id, v.vote) as votes
          from public.game_votes v join public.games g on g.id = v.game_id join public.players p on p.id = v.player_id
         where g.tournament_id = t.id and p.active and (t.owner_id = (select auth.uid()) or p.user_id = (select auth.uid()))
         group by v.game_id) x), '{}'),
    'ideas', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'declined', i.declined, 'by', b.ids,
          'game', (select g.id from public.games g where g.tournament_id = t.id and g.enabled and (g.id = i.game_id or public.game_key(g.name) = i.key) limit 1),
          'off', (select g.id from public.games g where g.tournament_id = t.id and not g.enabled and (g.id = i.game_id or public.game_key(g.name) = i.key) limit 1))
          order by jsonb_array_length(b.ids) desc, i.created_at, i.id)
        from public.game_ideas i cross join lateral (
          select coalesce(jsonb_agg(p.id order by p.created_at, p.id), '[]') as ids
            from public.idea_votes v join public.players p on p.id = v.player_id where v.idea_id = i.id and p.active) b
       where i.tournament_id = t.id and jsonb_array_length(b.ids) > 0), '[]'))
    from public.tournaments t where t.slug = p_slug and public.is_member(t.id);
$$;

-- Sin voto, lo borra.
create function public.vote_game(p_game uuid, p_vote text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid;
begin
  v_me := public.voter((select tournament_id from public.games where id = p_game and enabled));
  if p_vote is null then
    delete from public.game_votes where game_id = p_game and player_id = v_me;
  else
    insert into public.game_votes (game_id, player_id, vote) values (p_game, v_me, p_vote)
    on conflict (game_id, player_id) do update set vote = excluded.vote;
  end if;
end;
$$;

-- Si alguien ya la propuso, aunque la haya escrito distinto, se suma a esa.
create function public.propose_game(p_tournament uuid, p_name text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := public.voter(p_tournament);
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_key text := public.game_key(p_name);
  v_game text;
  v_idea uuid;
begin
  if v_key = '' or char_length(v_name) > 40 then raise exception 'Escribí el nombre del juego, de hasta 40 letras.'; end if;
  select name into v_game from public.games where tournament_id = p_tournament and enabled and public.game_key(name) = v_key limit 1;
  if found then raise exception '% ya está en la lista: votalo arriba.', v_game; end if;
  if (select count(*) from public.idea_votes v join public.game_ideas i on i.id = v.idea_id where v.player_id = v_me and i.game_id is null) >= 10 then
    raise exception 'Ya pediste diez juegos. Sacá alguno para proponer otro.';
  end if;
  -- El update vacío espera a quien la esté proponiendo a la vez y devuelve la misma fila.
  insert into public.game_ideas (tournament_id, name, key) values (p_tournament, upper(left(v_name, 1)) || substr(v_name, 2), v_key)
  on conflict (tournament_id, key) do update set key = excluded.key returning id into v_idea;
  insert into public.idea_votes (idea_id, player_id) values (v_idea, v_me) on conflict do nothing;
end;
$$;

-- "Yo también", o arrepentirse. Una propuesta que ya no pide nadie deja de verse.
create function public.want_idea(p_idea uuid, p_on boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid;
begin
  v_me := public.voter((select tournament_id from public.game_ideas where id = p_idea));
  if p_on then insert into public.idea_votes (idea_id, player_id) values (p_idea, v_me) on conflict do nothing;
  else delete from public.idea_votes where idea_id = p_idea and player_id = v_me; end if;
end;
$$;

-- Lo que decide quien organiza: descartarla, volver a tenerla en cuenta, o sumarla como ese juego.
-- Al sumarla, a quienes la pidieron el juego nuevo ya les queda votado.
create function public.decide_idea(p_idea uuid, p_declined boolean, p_game uuid default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_tournament uuid;
begin
  select i.tournament_id into v_tournament from public.game_ideas i join public.tournaments t on t.id = i.tournament_id
   where i.id = p_idea and t.owner_id = auth.uid();
  if v_tournament is null then raise exception 'Solo puede quien organiza.'; end if;
  if p_game is not null and not exists (select 1 from public.games where id = p_game and tournament_id = v_tournament) then raise exception 'Ese juego ya no está.'; end if;
  update public.game_ideas set declined = p_declined, game_id = coalesce(p_game, game_id) where id = p_idea;
  if p_game is not null then
    insert into public.game_votes (game_id, player_id, vote) select p_game, player_id, 'gusta' from public.idea_votes where idea_id = p_idea
    on conflict do nothing;
  end if;
end;
$$;
revoke execute on function public.get_votes(text), public.vote_game(uuid, text), public.propose_game(uuid, text), public.want_idea(uuid, boolean), public.decide_idea(uuid, boolean, uuid) from public, anon;
grant execute on function public.get_votes(text), public.vote_game(uuid, text), public.propose_game(uuid, text), public.want_idea(uuid, boolean), public.decide_idea(uuid, boolean, uuid) to authenticated;

-- Igual que antes, pero hasta que empieza se puede contestar aunque ya hayan respondido todos: si se suma un juego, falta esa pregunta.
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
  if (t.survey_done_at is not null and t.opened_at is not null) or t.closed_at is not null or exists (select 1 from public.matches where tournament_id = t.id) then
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
