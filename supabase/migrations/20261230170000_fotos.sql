-- La galería: fotos de los partidos y de la noche. Las ve solo quien es del torneo.
-- Los archivos van a un lugar privado de Storage; acá queda de quién es cada una, de qué partido y si terminó de subir.
create table public.photos (
  id uuid primary key,
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  player_id uuid references public.players (id) on delete set null,
  game_id uuid references public.games (id) on delete set null,
  match_id uuid references public.matches (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Vacío mientras sube: hasta entonces no la ve nadie.
  ready_at timestamptz
);
create index on public.photos (tournament_id, created_at desc);
create index on public.photos (player_id);
create index on public.photos (game_id);
create index on public.photos (match_id);
-- Sin políticas a propósito: se lee y se escribe solo por las funciones de abajo.
alter table public.photos enable row level security;
revoke all on public.photos from anon, authenticated;

-- El tope por archivo lo pone Storage aunque alguien no use la app.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 512000, array['image/jpeg']);

-- Cada foto son dos archivos: <torneo>/<foto>.jpg, y -m.jpg, la miniatura.
create function public.photo_files(p public.photos) returns text[]
language sql immutable set search_path = ''
as $$ select array[p.tournament_id || '/' || p.id || '.jpg', p.tournament_id || '/' || p.id || '-m.jpg'] $$;
revoke execute on function public.photo_files(public.photos) from public, anon, authenticated;

-- Qué puede hacer quien llama con un archivo. La usan las políticas de Storage.
-- Subir: solo lo que reservó con add_photo, que es donde se controla el tope, y nunca pisar una ya subida.
create function public.photo_allowed(p_file text, p_action text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.photos f
      join public.tournaments t on t.id = f.tournament_id
      left join public.players p on p.id = f.player_id
     where f.id = substring(p_file from '^[0-9a-f-]{36}/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:-m)?\.jpg$')::uuid
       and p_file = any (public.photo_files(f))
       and case p_action
         when 'ver' then public.is_member(t.id)
         when 'subir' then p.user_id = (select auth.uid()) and f.ready_at is null
         when 'borrar' then (select auth.uid()) in (p.user_id, t.owner_id)
         else false end
  );
$$;
revoke execute on function public.photo_allowed(text, text) from public, anon;
grant execute on function public.photo_allowed(text, text) to authenticated;

create policy "fotos: ver" on storage.objects for select to authenticated using (bucket_id = 'fotos' and public.photo_allowed(name, 'ver'));
create policy "fotos: subir" on storage.objects for insert to authenticated with check (bucket_id = 'fotos' and public.photo_allowed(name, 'subir'));
create policy "fotos: borrar" on storage.objects for delete to authenticated using (bucket_id = 'fotos' and public.photo_allowed(name, 'borrar'));

-- Los topes. El plan gratis da 1 GB de espacio y 5 GB de descarga por mes; con 500 fotos se usa cerca de la mitad en el peor caso.
-- `total` cuenta todos los torneos, porque comparten el mismo plan.
create function public.photo_limits(out total int, out own int) language sql immutable set search_path = ''
as $$ select 500, 70 $$;
revoke execute on function public.photo_limits() from public, anon, authenticated;

-- Reserva el lugar de una foto antes de subirla. El id lo pone el teléfono, así un reintento no la duplica.
create function public.add_photo(p_id uuid, p_tournament uuid, p_match uuid default null, p_game uuid default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid;
  v_game uuid;
  l record;
begin
  select id into v_me from public.players where tournament_id = p_tournament and user_id = auth.uid();
  if v_me is null then raise exception 'Primero sumate al torneo.'; end if;
  -- De a una, para que dos a la vez no se pasen del tope.
  perform pg_advisory_xact_lock(hashtext('public.photos'));
  if exists (select 1 from public.photos where id = p_id and player_id = v_me) then return; end if;
  -- Las que quedaron a medio subir y sin ningún archivo no ocupan lugar.
  delete from public.photos f where f.ready_at is null and f.created_at < now() - interval '1 hour'
     and not exists (select 1 from storage.objects o where o.bucket_id = 'fotos' and o.name = any (public.photo_files(f)));
  select * into l from public.photo_limits();
  if (select count(*) from public.photos) >= l.total then
    raise exception 'La galería está llena. Para sumar otra foto hay que borrar alguna.';
  end if;
  if (select count(*) from public.photos where player_id = v_me) >= l.own then
    raise exception 'No entran más fotos tuyas. Borrá alguna para sumar otra.';
  end if;
  -- De un partido, de un juego o de la noche. Si justo se borró ese partido o ese juego, la foto queda igual.
  select id into v_game from public.games where id = p_game and tournament_id = p_tournament;
  if p_match is not null then
    select id, game_id into p_match, v_game from public.matches where id = p_match and tournament_id = p_tournament;
  end if;
  insert into public.photos (id, tournament_id, player_id, game_id, match_id) values (p_id, p_tournament, v_me, v_game, p_match);
end;
$$;
revoke execute on function public.add_photo(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.add_photo(uuid, uuid, uuid, uuid) to authenticated;

-- Ya subió: la empiezan a ver todos.
create function public.finish_photo(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare f public.photos;
begin
  select x.* into f from public.photos x join public.players p on p.id = x.player_id where x.id = p_id and p.user_id = auth.uid();
  if f.id is null then raise exception 'Esa foto ya no está.'; end if;
  if (select count(*) from storage.objects o where o.bucket_id = 'fotos' and o.name = any (public.photo_files(f))) < 2 then
    raise exception 'La foto no terminó de subir. Probá de nuevo.';
  end if;
  update public.photos set ready_at = clock_timestamp() where id = p_id and ready_at is null;
end;
$$;
revoke execute on function public.finish_photo(uuid) from public, anon;
grant execute on function public.finish_photo(uuid) to authenticated;

-- La borra quien la subió o quien organiza. Los archivos se borran antes, por Storage: si quedara alguno, ocuparía lugar sin contarse.
create function public.delete_photo(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare f public.photos;
begin
  select x.* into f from public.photos x join public.tournaments t on t.id = x.tournament_id left join public.players p on p.id = x.player_id
   where x.id = p_id and auth.uid() in (p.user_id, t.owner_id);
  if f.id is null then
    if exists (select 1 from public.photos x where x.id = p_id and public.is_member(x.tournament_id)) then raise exception 'Solo la borra quien la subió o quien organiza.'; end if;
    return; -- ya no está
  end if;
  if exists (select 1 from storage.objects o where o.bucket_id = 'fotos' and o.name = any (public.photo_files(f))) then
    raise exception 'No se pudo borrar la foto. Probá de nuevo.';
  end if;
  delete from public.photos where id = p_id;
end;
$$;
revoke execute on function public.delete_photo(uuid) from public, anon;
grant execute on function public.delete_photo(uuid) to authenticated;

-- La lista, de la más nueva a la más vieja. Va aparte de get_tournament, que se pide cada 20 segundos.
create function public.get_album(p_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'by', f.player_id, 'game', f.game_id, 'match', f.match_id, 'at', f.created_at) order by f.created_at desc, f.id)
      from public.photos f where f.tournament_id = t.id and f.ready_at is not null), '[]'))
    from public.tournaments t where t.slug = p_slug and public.is_member(t.id);
$$;
revoke execute on function public.get_album(text) from public, anon;
grant execute on function public.get_album(text) to authenticated;

-- Igual que antes, más `album`: cambia cuando se suma o se borra una foto, y ahí el teléfono pide la lista.
create or replace function public.get_tournament(p_slug text, p_invite text default null) returns jsonb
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
    'invited', case when not public.is_member(t.id) then public.invited_player(t.id, p_invite) end,
    'album', case when public.is_member(t.id) then (select count(*) || ' ' || coalesce(max(f.ready_at)::text, '') from public.photos f where f.tournament_id = t.id and f.ready_at is not null) end,
    'answered', coalesce((select jsonb_agg(a.player_id) from public.survey_answers a where a.tournament_id = t.id), '[]'),
    -- Hasta que termina, cada uno ve solo lo suyo.
    'answers', coalesce((select jsonb_object_agg(a.player_id, a.choices)
        from public.survey_answers a join public.players p on p.id = a.player_id
       where a.tournament_id = t.id and (t.survey_done_at is not null or p.user_id = (select auth.uid()))), '{}')
  )
  from public.tournaments t
  where t.slug = p_slug and (public.is_member(t.id) or public.invited_player(t.id, p_invite) is not null);
$$;
