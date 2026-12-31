-- Comentarios en las fotos: los lee y los escribe cualquiera del torneo. Borra quien lo escribió o quien organiza.
create table public.photo_comments (
  id uuid primary key,
  photo_id uuid not null references public.photos (id) on delete cascade,
  player_id uuid references public.players (id) on delete set null,
  body text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default clock_timestamp()
);
create index on public.photo_comments (photo_id, created_at);
create index on public.photo_comments (player_id);
-- Sin políticas a propósito: se lee con get_album y se escribe solo por las funciones de abajo.
alter table public.photo_comments enable row level security;
revoke all on public.photo_comments from anon, authenticated;

-- El id lo pone el teléfono, así un reintento no lo repite.
create function public.add_comment(p_id uuid, p_photo uuid, p_body text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid;
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
begin
  select p.id into v_me from public.photos f join public.players p on p.tournament_id = f.tournament_id and p.user_id = auth.uid()
   where f.id = p_photo and f.ready_at is not null and public.can_play(f.tournament_id);
  if v_me is null then raise exception 'Esa foto ya no está.'; end if;
  if char_length(v_body) not between 1 and 200 then raise exception 'Escribí un comentario de hasta 200 letras.'; end if;
  perform pg_advisory_xact_lock(hashtext('public.photo_comments'), hashtext(v_me::text)); -- de a uno, para que muchos a la vez no se pasen del tope
  -- Muy por encima de lo que se escribe en una noche: solo para que nadie llene la base.
  if (select count(*) from public.photo_comments where player_id = v_me) >= 500 then raise exception 'No entran más comentarios tuyos.'; end if;
  insert into public.photo_comments (id, photo_id, player_id, body) values (p_id, p_photo, v_me, v_body) on conflict (id) do nothing;
end;
$$;
revoke execute on function public.add_comment(uuid, uuid, text) from public, anon;
grant execute on function public.add_comment(uuid, uuid, text) to authenticated;

-- Si no es suyo, o ya no está, no hace nada: la app muestra el botón solo a quien puede.
create function public.delete_comment(p_id uuid) returns void
language sql security definer set search_path = ''
as $$
  delete from public.photo_comments c using public.photos f, public.tournaments t
   where c.id = p_id and f.id = c.photo_id and t.id = f.tournament_id and public.can_play(t.id)
     and (t.owner_id = (select auth.uid()) or exists (select 1 from public.players p where p.id = c.player_id and p.user_id = (select auth.uid())));
$$;
revoke execute on function public.delete_comment(uuid) from public, anon;
grant execute on function public.delete_comment(uuid) to authenticated;

-- Igual que antes, más los comentarios de cada foto, del más viejo al más nuevo.
create or replace function public.get_album(p_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'by', f.player_id, 'game', f.game_id, 'match', f.match_id, 'at', f.created_at,
        'comments', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'by', c.player_id, 'text', c.body, 'at', c.created_at) order by c.created_at, c.id) from public.photo_comments c where c.photo_id = f.id), '[]')) order by f.created_at desc, f.id)
      from public.photos f where f.tournament_id = t.id and f.ready_at is not null), '[]'))
    from public.tournaments t where t.slug = p_slug and public.can_play(t.id);
$$;

-- Igual que antes, pero `album` cambia también con los comentarios, y ahí el teléfono pide la lista.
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
    'album', case when public.can_play(t.id) then (select count(*) || ' ' || coalesce(max(f.ready_at)::text, '') from public.photos f where f.tournament_id = t.id and f.ready_at is not null)
        || (select ' ' || count(*) || ' ' || coalesce(max(c.created_at)::text, '') from public.photo_comments c join public.photos f on f.id = c.photo_id where f.tournament_id = t.id and f.ready_at is not null) end,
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
