-- Para la lista de notificaciones: cuándo se sumó cada juego, y cuándo y quién propuso los otros. Los juegos que ya estaban quedan sin fecha.
alter table public.games add column created_at timestamptz;
alter table public.games alter column created_at set default now();

-- Igual que antes, más `at` y `who` en cada propuesta.
create or replace function public.get_votes(p_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'games', coalesce((select jsonb_object_agg(x.game_id, x.votes) from (
        select v.game_id, jsonb_object_agg(v.player_id, v.vote) as votes
          from public.game_votes v join public.games g on g.id = v.game_id join public.players p on p.id = v.player_id
         where g.tournament_id = t.id and p.active and (t.owner_id = (select auth.uid()) or p.user_id = (select auth.uid()))
         group by v.game_id) x), '{}'),
    'ideas', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'declined', i.declined, 'by', b.ids, 'at', i.created_at, 'who', i.proposed_by,
          'game', (select g.id from public.games g where g.tournament_id = t.id and g.enabled and (g.id = i.game_id or public.game_key(g.name) = i.key) limit 1),
          'off', (select g.id from public.games g where g.tournament_id = t.id and not g.enabled and (g.id = i.game_id or public.game_key(g.name) = i.key) limit 1))
          order by jsonb_array_length(b.ids) desc, i.created_at, i.id)
        from public.game_ideas i cross join lateral (
          select coalesce(jsonb_agg(p.id order by p.created_at, p.id), '[]') as ids
            from public.idea_votes v join public.players p on p.id = v.player_id where v.idea_id = i.id and p.active) b
       where i.tournament_id = t.id and jsonb_array_length(b.ids) > 0), '[]'))
    from public.tournaments t where t.slug = p_slug and public.is_member(t.id);
$$;
