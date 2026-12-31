-- Avisos cortos al celular de lo que pasa: un juego propuesto o sumado, fotos nuevas y equipos sorteados.
-- Lo que viene seguido se junta en uno solo: las propuestas esperan 3 minutos desde el aviso anterior; las fotos, 15.
-- `told_at`: cuándo se avisó. Vacío: falta. Lo que ya estaba no se avisa.
alter table public.game_ideas add column told_at timestamptz, add column proposed_by uuid references public.players (id) on delete set null;
create index on public.game_ideas (proposed_by);
alter table public.photos add column told_at timestamptz;
update public.game_ideas set told_at = now();
update public.photos set told_at = now() where ready_at is not null;

-- Las cuentas de los que juegan y de quien organiza, menos una. Uso interno.
create function public.people_but(p_tournament uuid, p_but uuid) returns uuid[]
language sql stable security definer set search_path = ''
as $$
  select array(select x.id from (
      select user_id as id from public.players where tournament_id = p_tournament and active
      union select owner_id from public.tournaments where id = p_tournament) x
    where x.id is not null and x.id is distinct from p_but);
$$;

-- Manda ya mismo, también en la sala de espera. Uso interno: lo de los partidos y las fotos va por push_people.
create function public.push_now(p_tournament uuid, p_users uuid[], p_title text, p_body text, p_hash text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id text := 'partido-' || gen_random_uuid();
begin
  if not exists (select 1 from public.push_phones where tournament_id = p_tournament and user_id = any (p_users)) then return; end if;
  -- Sin `at`, push_tick no se lo manda a todos.
  insert into public.push_notices (id, until, title, body, hash) values (v_id, now() + interval '2 hours', p_title, p_body, p_hash);
  insert into public.push_sends (phone_id, notice_id)
  select id, v_id from public.push_phones where tournament_id = p_tournament and user_id = any (p_users);
  perform public.push_wake();
exception when others then
  raise warning 'No se pudo avisar: %', sqlerrm;
end;
$$;

-- Igual que antes: mientras no empezó, le llega solo a quien organiza.
create or replace function public.push_people(p_tournament uuid, p_users uuid[], p_title text, p_body text, p_hash text) returns void
language sql security definer set search_path = ''
as $$
  select public.push_now(p_tournament, case when opened_at is not null then p_users else array(select unnest(p_users) intersect select owner_id) end, p_title, p_body, p_hash)
    from public.tournaments where id = p_tournament;
$$;

-- "Fede propuso Truco". Las que llegan antes de los 3 minutos quedan para push_tick.
create function public.announce_ideas(p_tournament uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_by uuid[];
  v_names text[];
  v_who public.players;
begin
  perform pg_advisory_xact_lock(hashtext('public.novedades'));
  if exists (select 1 from public.tournaments where id = p_tournament and (opened_at is not null or closed_at is not null))
     or exists (select 1 from public.game_ideas where tournament_id = p_tournament and told_at > now() - interval '3 minutes') then return; end if;
  with told as (
    update public.game_ideas i set told_at = now()
     where i.tournament_id = p_tournament and i.told_at is null and not i.declined and i.game_id is null
       and exists (select 1 from public.idea_votes v where v.idea_id = i.id)
    returning i.name, i.proposed_by)
  select array_agg(name), array_agg(distinct proposed_by) into v_names, v_by from told;
  if v_names is null then return; end if;
  if cardinality(v_by) = 1 then select * into v_who from public.players where id = v_by[1]; end if;
  perform public.push_now(p_tournament, public.people_but(p_tournament, v_who.user_id),
    case when v_who.id is null then case when cardinality(v_names) = 1 then 'Proponen ' || v_names[1] else 'Hay ' || cardinality(v_names) || ' juegos propuestos' end
      else v_who.name || ' propuso ' || case when cardinality(v_names) = 1 then v_names[1] else cardinality(v_names) || ' juegos' end end,
    case when cardinality(v_names) = 1 then 'Andá a votarlo.' else 'Andá a votarlos.' end, 'votar');
exception when others then
  -- Un aviso que falla nunca impide proponer.
  raise warning 'No se pudo avisar: %', sqlerrm;
end;
$$;

-- "Ana subió 8 fotos". Espera a que termine de subirlas (45 segundos sin ninguna nueva, o 4 minutos) y no repite antes de los 15.
create function public.announce_photos(p_tournament uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_n int;
  v_by uuid[];
  v_who public.players;
begin
  perform pg_advisory_xact_lock(hashtext('public.novedades'));
  if exists (select 1 from public.photos where tournament_id = p_tournament and told_at > now() - interval '15 minutes')
     or not (select max(ready_at) < now() - interval '45 seconds' or min(ready_at) < now() - interval '4 minutes'
               from public.photos where tournament_id = p_tournament and told_at is null) then return; end if;
  with told as (update public.photos set told_at = now() where tournament_id = p_tournament and told_at is null and ready_at is not null returning player_id)
  select count(*), array_agg(distinct player_id) into v_n, v_by from told;
  if v_n = 0 then return; end if;
  if cardinality(v_by) = 1 then select * into v_who from public.players where id = v_by[1]; end if;
  perform public.push_people(p_tournament, public.people_but(p_tournament, v_who.user_id),
    case when v_who.id is null then case when v_n = 1 then 'Hay una foto nueva' else 'Hay ' || v_n || ' fotos nuevas' end
      else v_who.name || ' subió ' || case when v_n = 1 then 'una foto' else v_n || ' fotos' end end,
    case when v_n = 1 then 'Andá a verla.' else 'Andá a verlas.' end, 'galeria');
exception when others then
  raise warning 'No se pudo avisar: %', sqlerrm;
end;
$$;

-- Igual que antes, y además avisa lo que se fue juntando. Va al final: nada de esto puede frenar los avisos con hora.
create or replace function public.push_tick() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_tournament uuid;
begin
  insert into public.push_sends (phone_id, notice_id)
  select p.id, n.id from public.push_notices n join public.push_phones p on p.created_at <= n.at
   where now() >= n.at and now() < n.until
  on conflict do nothing;
  if exists (select 1 from public.push_sends s join public.push_notices n on n.id = s.notice_id
              where s.done_at is null and s.tries < 6 and now() < coalesce(n.until, s.queued_at + interval '10 minutes')) then
    perform public.push_wake();
  end if;
  for v_tournament in select distinct tournament_id from public.game_ideas where told_at is null loop perform public.announce_ideas(v_tournament); end loop;
  for v_tournament in select distinct tournament_id from public.photos where told_at is null and ready_at is not null loop perform public.announce_photos(v_tournament); end loop;
end;
$$;

-- Igual que antes, pero anota quién la propuso y avisa. Una que ya no pedía nadie cuenta como nueva.
create or replace function public.propose_game(p_tournament uuid, p_name text) returns void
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
  update public.game_ideas set proposed_by = v_me, told_at = null
   where id = v_idea and not exists (select 1 from public.idea_votes where idea_id = v_idea);
  insert into public.idea_votes (idea_id, player_id) values (v_idea, v_me) on conflict do nothing;
  perform public.announce_ideas(p_tournament);
end;
$$;

-- Quien organiza sumó un juego.
create function public.announce_game() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_open boolean;
begin
  select opened_at is not null into v_open from public.tournaments where id = new.tournament_id and closed_at is null;
  if found then
    perform public.push_now(new.tournament_id, public.people_but(new.tournament_id, auth.uid()), 'Juego nuevo: ' || new.name,
      case when v_open then 'Andá a verlo.' else 'Andá a votarlo.' end, case when v_open then 'partidos' else 'votar' end);
  end if;
  return null;
exception when others then
  raise warning 'No se pudo avisar: %', sqlerrm;
  return null;
end;
$$;
create trigger announce_game after insert on public.games for each row when (new.enabled) execute function public.announce_game();

-- Se sortearon los equipos: ese partido arranca. A quien los sorteó no le avisa. Los resultados ya los anuncia announce_result.
create function public.announce_teams() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.push_people(new.tournament_id, public.people_but(new.tournament_id, auth.uid()),
    'Arranca ' || (select name from public.games where id = new.game_id), public.names_of(new.side_a) || ' vs. ' || public.names_of(new.side_b), 'partido/' || new.id);
  return null;
exception when others then
  raise warning 'No se pudo avisar: %', sqlerrm;
  return null;
end;
$$;
create trigger announce_teams after update of teams_at on public.matches
  for each row when (old.teams_at is null and new.teams_at is not null and new.score_a is null) execute function public.announce_teams();

revoke execute on function public.people_but(uuid, uuid), public.push_now(uuid, uuid[], text, text, text), public.announce_ideas(uuid), public.announce_photos(uuid),
  public.announce_game(), public.announce_teams() from public, anon, authenticated;
