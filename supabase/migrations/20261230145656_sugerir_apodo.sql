-- Palabras que ayudan a reconocer a cada jugador por su mail (nombre, apellido). Son datos de personas:
-- se cargan por SQL, no van en el repo, y nadie las lee desde la app (sin políticas a propósito).
create table public.player_hints (
  player_id uuid primary key references public.players (id) on delete cascade,
  words text not null
);
alter table public.player_hints enable row level security;
revoke all on public.player_hints from anon, authenticated;

-- Qué jugador sin cuenta parece ser quien entró, comparando su mail con el apodo y las palabras de cada uno.
-- Suma las letras que coinciden desde el comienzo de cada palabra (mínimo 4). Si hay empate o nada coincide, no sugiere.
create function public.suggest_player(p_slug text) returns uuid
language sql stable security definer set search_path = '' as $$
  with mail as (
    select regexp_replace(translate(lower(split_part(u.email, '@', 1)), 'áéíóúüñ', 'aeiouun'), '[^a-z]', '', 'g') as m
      from auth.users u where u.id = (select auth.uid())
  ), words as (
    select distinct p.id, w
      from public.tournaments t
      join public.players p on p.tournament_id = t.id and p.active and p.user_id is null
      left join public.player_hints h on h.player_id = p.id
      cross join lateral regexp_split_to_table(translate(lower(p.name || ' ' || coalesce(h.words, '')), 'áéíóúüñ', 'aeiouun'), '[^a-z]+') w
     where t.slug = p_slug and t.closed_at is null and length(w) >= 4
       and not exists (select 1 from public.players x where x.tournament_id = t.id and x.user_id = (select auth.uid()))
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
revoke execute on function public.suggest_player(text) from public, anon;
grant execute on function public.suggest_player(text) to authenticated;
