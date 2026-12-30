-- El torneo es privado: lo ve y lo usa solo el dueño y quien se sumó con su invitación.
-- Cada jugador tiene un código propio que sirve una sola vez, hasta que alguien se vincula con él.
create table public.player_invites (
  player_id uuid primary key references public.players (id) on delete cascade,
  code text not null unique default replace(gen_random_uuid()::text, '-', '')
);
alter table public.player_invites enable row level security;
revoke all on public.player_invites from anon, authenticated;
grant select on public.player_invites to authenticated;
create policy "dueño del torneo" on public.player_invites for select to authenticated
  using (player_id in (select p.id from public.players p join public.tournaments t on t.id = p.tournament_id where t.owner_id = (select auth.uid())));

-- Cada jugador nuevo nace con su invitación. Al desvincular una cuenta se cambia, así el link anterior no vuelve a servir.
create function public.renew_invite() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.player_invites (player_id) values (new.id)
  on conflict (player_id) do update set code = excluded.code;
  return null;
end;
$$;
revoke execute on function public.renew_invite() from public, anon, authenticated;
create trigger new_invite after insert on public.players for each row execute function public.renew_invite();
create trigger renew_invite after update of user_id on public.players for each row
  when (old.user_id is not null and new.user_id is null) execute function public.renew_invite();
insert into public.player_invites (player_id) select id from public.players;

-- Quien llama es el dueño o tiene su cuenta vinculada a un jugador. Uso interno de las demás funciones.
create function public.is_member(p_tournament uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.tournaments where id = p_tournament and owner_id = (select auth.uid()))
      or exists (select 1 from public.players where tournament_id = p_tournament and user_id = (select auth.uid()));
$$;
revoke execute on function public.is_member(uuid) from public, anon, authenticated;

-- A quién le corresponde una invitación que todavía no se usó.
create function public.invited_player(p_tournament uuid, p_invite text) returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.id from public.player_invites i join public.players p on p.id = i.player_id
   where i.code = p_invite and p.tournament_id = p_tournament and p.active and p.user_id is null;
$$;
revoke execute on function public.invited_player(uuid, text) from public, anon, authenticated;

-- Igual que antes, pero a quien no es del torneo ni trae una invitación le contesta lo mismo que si no existiera.
-- `invited`: de quién es la invitación, para que la entrada lo salude y se sume como esa persona.
drop function public.get_tournament(text);
create function public.get_tournament(p_slug text, p_invite text default null) returns jsonb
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
    'answered', coalesce((select jsonb_agg(a.player_id) from public.survey_answers a where a.tournament_id = t.id), '[]'),
    -- Hasta que termina, cada uno ve solo lo suyo.
    'answers', coalesce((select jsonb_object_agg(a.player_id, a.choices)
        from public.survey_answers a join public.players p on p.id = a.player_id
       where a.tournament_id = t.id and (t.survey_done_at is not null or p.user_id = (select auth.uid()))), '{}')
  )
  from public.tournaments t
  where t.slug = p_slug and (public.is_member(t.id) or public.invited_player(t.id, p_invite) is not null);
$$;
revoke execute on function public.get_tournament(text, text) from public;
grant execute on function public.get_tournament(text, text) to anon, authenticated;

create or replace function public.get_photos(p_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(p.id, f.image), '{}')
    from public.tournaments t join public.players p on p.tournament_id = t.id join public.player_photos f on f.player_id = p.id
   where t.slug = p_slug and p.photo_at is not null and public.is_member(t.id);
$$;

-- Vincula la cuenta con el jugador de la invitación. Solo el dueño puede sumarse sin ella: elige uno de la lista
-- (p_player) o se agrega. p_name es el apodo con el que lo ve todo el torneo; con un jugador ya cargado puede ir vacío.
drop function public.join_tournament(text, uuid, text);
create function public.join_tournament(p_slug text, p_player uuid, p_name text, p_invite text default null) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  t public.tournaments;
  v_id uuid;
  v_player uuid;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if v_user is null then raise exception 'Primero entrá con tu mail.'; end if;
  -- El bloqueo ordena a quienes se suman al mismo tiempo.
  select * into t from public.tournaments where slug = p_slug for update;
  if found then
    select id into v_id from public.players where tournament_id = t.id and user_id = v_user;
    if found then return v_id; end if;
    v_player := case when t.owner_id = v_user then p_player else public.invited_player(t.id, p_invite) end;
  end if;
  if t.id is null or (v_player is null and t.owner_id <> v_user) then
    raise exception 'Esa invitación ya se usó o no sirve. Pedile otra a quien organiza.';
  end if;

  if v_name <> '' and exists (select 1 from public.players where tournament_id = t.id and lower(name) = lower(v_name) and id is distinct from v_player) then
    raise exception 'Ese apodo ya lo usa otra persona.';
  end if;
  if char_length(v_name) > 24 or (v_name = '' and v_player is null) then raise exception 'Escribí tu apodo, de hasta 24 letras.'; end if;

  if v_player is not null then
    update public.players set user_id = v_user, name = coalesce(nullif(v_name, ''), name)
     where id = v_player and tournament_id = t.id and active and user_id is null returning id into v_id;
    if v_id is null then raise exception 'Ese nombre ya lo tomó otra persona.'; end if;
    return v_id;
  end if;

  if t.closed_at is not null then raise exception 'El torneo está cerrado.'; end if;
  if (select count(*) from public.players where tournament_id = t.id and active) >= t.survey_size then
    raise exception 'Ya están los % jugadores.', t.survey_size;
  end if;
  insert into public.players (tournament_id, name, user_id) values (t.id, v_name, v_user) returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.join_tournament(text, uuid, text, text) from public, anon;
grant execute on function public.join_tournament(text, uuid, text, text) to authenticated;

-- La invitación ya dice quién es cada uno: no hace falta adivinarlo por el mail.
drop function public.suggest_player(text);

-- Los avisos también son solo para los del torneo.
create or replace function public.push_info(p_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('key', (select k.public from public.push_key k),
    'phones', (select count(*) from public.push_phones p where p.tournament_id = t.id))
    from public.tournaments t where t.slug = p_slug and public.is_member(t.id);
$$;

create or replace function public.save_push(p_slug text, p_endpoint text, p_p256dh text, p_auth text, p_hello boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_tournament uuid;
  v_phone uuid;
begin
  -- El bloqueo hace que el límite de abajo valga también si entran muchos juntos.
  select id into v_tournament from public.tournaments where slug = p_slug for update;
  if v_tournament is null or not public.is_member(v_tournament) then raise exception 'Primero entrá al torneo con tu cuenta.'; end if;
  -- Solo los servicios de avisos de los navegadores: si no, se podría hacer que la función llame a cualquier lado.
  if p_endpoint !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/' then
    raise exception 'Este navegador no puede recibir avisos.';
  end if;
  select id into v_phone from public.push_phones where endpoint = p_endpoint;
  if v_phone is null and (select count(*) from public.push_phones where tournament_id = v_tournament) >= 100 then
    raise exception 'Ya hay demasiados celulares con avisos.';
  end if;
  insert into public.push_phones (tournament_id, endpoint, p256dh, auth) values (v_tournament, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set tournament_id = excluded.tournament_id, p256dh = excluded.p256dh, auth = excluded.auth
  returning id into v_phone;
  if p_hello then
    insert into public.push_sends (phone_id, notice_id) values (v_phone, 'hola')
    on conflict (phone_id, notice_id) do update set queued_at = now(), claimed_at = null, done_at = null, tries = 0, status = null
      where public.push_sends.queued_at < now() - interval '15 seconds';
    if found then perform public.push_wake(); end if;
  end if;
end;
$$;
revoke execute on function public.push_info(text), public.save_push(text, text, text, text, boolean) from anon;
