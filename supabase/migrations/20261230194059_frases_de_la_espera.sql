-- Las frases que van pasando en la sala de espera. Son chistes de los amigos: se cargan por SQL y no van al repo, que es público.
create table public.lobby_lines (
  tournament_id uuid primary key references public.tournaments (id) on delete cascade,
  lines text[] not null check (cardinality(lines) > 0)
);
-- Sin políticas a propósito: se leen solo con get_lobby.
alter table public.lobby_lines enable row level security;
revoke all on public.lobby_lines from anon, authenticated;

-- Solo para quien ya tiene su cuenta en el torneo. Con la invitación sin usar todavía no: el link lo puede abrir cualquiera.
create function public.get_lobby(p_slug text) returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce((select l.lines from public.lobby_lines l join public.tournaments t on t.id = l.tournament_id
    where t.slug = p_slug and public.is_member(t.id)), '{}');
$$;
revoke execute on function public.get_lobby(text) from public, anon;
grant execute on function public.get_lobby(text) to authenticated;
