-- Torneos: solo el dueño lee y escribe sus tablas.
-- Los invitados leen un torneo a través de get_tournament(slug), que exige conocer el link.

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9-]{12,80}$'),
  name text not null check (char_length(name) between 1 and 60),
  event_date date,
  discount numeric not null default 20 check (discount between 0 and 100),
  payers int check (payers >= 2),
  closed_at timestamptz,
  tiebreak_challenge text check (char_length(tiebreak_challenge) <= 200),
  tiebreak_winner uuid,
  created_at timestamptz not null default now()
);
create index on public.tournaments (owner_id);

create table public.games (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  team_size int not null default 1 check (team_size in (1, 2)),
  allow_draw boolean not null default false,
  rounds int not null default 2 check (rounds between 1 and 6),
  enabled boolean not null default true,
  note text not null default '' check (char_length(note) <= 200),
  position int not null default 0,
  unique (tournament_id, id)
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 24),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tournament_id, id)
);
create unique index on public.players (tournament_id, lower(name));

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null,
  game_id uuid not null,
  side_a uuid[] not null check (cardinality(side_a) between 1 and 2),
  side_b uuid[] not null check (cardinality(side_b) between 1 and 2),
  score_a int check (score_a >= 0),
  score_b int check (score_b >= 0),
  played_at timestamptz,
  position int not null default 0,
  foreign key (tournament_id, game_id) references public.games (tournament_id, id) on delete cascade,
  check ((score_a is null) = (score_b is null)),
  check (cardinality(side_a) = cardinality(side_b)),
  check (not (side_a && side_b))
);
create index on public.matches (tournament_id, game_id);

create table public.news (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now()
);
create index on public.news (tournament_id);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  concept text not null check (char_length(concept) between 1 and 60),
  amount numeric not null check (amount > 0),
  created_at timestamptz not null default now()
);
create index on public.expenses (tournament_id);

alter table public.tournaments enable row level security;
alter table public.games enable row level security;
alter table public.players enable row level security;
alter table public.matches enable row level security;
alter table public.news enable row level security;
alter table public.expenses enable row level security;

revoke all on public.tournaments, public.games, public.players, public.matches, public.news, public.expenses from anon, authenticated;
grant select, insert, update, delete on public.tournaments, public.games, public.players, public.matches, public.news, public.expenses to authenticated;

create policy "dueño" on public.tournaments for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array['games', 'players', 'matches', 'news', 'expenses'] loop
    execute format(
      'create policy "dueño del torneo" on public.%I for all to authenticated
         using (tournament_id in (select id from public.tournaments where owner_id = (select auth.uid())))
         with check (tournament_id in (select id from public.tournaments where owner_id = (select auth.uid())))', t);
  end loop;
end $$;

-- Lectura pública por link. SECURITY DEFINER a propósito: el slug lleva una parte al azar y
-- no hay forma de listar torneos sin conocerlo. No devuelve quién es el dueño.
create function public.get_tournament(p_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'tournament', to_jsonb(t) - 'owner_id',
    'games', coalesce((select jsonb_agg(to_jsonb(g) order by g.position, g.id) from public.games g where g.tournament_id = t.id), '[]'),
    'players', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at, p.id) from public.players p where p.tournament_id = t.id), '[]'),
    'matches', coalesce((select jsonb_agg(to_jsonb(m) order by m.position, m.id) from public.matches m where m.tournament_id = t.id), '[]'),
    'news', coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc) from public.news n where n.tournament_id = t.id), '[]'),
    'expenses', coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at) from public.expenses e where e.tournament_id = t.id), '[]')
  )
  from public.tournaments t where t.slug = p_slug;
$$;
revoke execute on function public.get_tournament(text) from public;
grant execute on function public.get_tournament(text) to anon, authenticated;

-- Reemplaza de una sola vez los partidos pendientes de los juegos indicados.
-- Los ya jugados no se tocan. Corre con los permisos de quien llama (RLS).
create function public.replace_pending(p_tournament uuid, p_games uuid[], p_matches jsonb) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  delete from public.matches
   where tournament_id = p_tournament and game_id = any (p_games) and score_a is null;
  insert into public.matches (tournament_id, game_id, side_a, side_b, position)
  select p_tournament, x.game_id, x.side_a, x.side_b, x.position
    from jsonb_to_recordset(p_matches) as x (game_id uuid, side_a uuid[], side_b uuid[], position int);
  update public.tournaments set tiebreak_winner = null where id = p_tournament;
end;
$$;
revoke execute on function public.replace_pending(uuid, uuid[], jsonb) from public, anon;
grant execute on function public.replace_pending(uuid, uuid[], jsonb) to authenticated;
