-- Un resultado lo carga cualquiera de los que juegan y lo confirma alguien del otro lado.
-- Si no coinciden, decide una tercera persona al azar que no jugó ese partido.
-- Mientras nadie conteste, el resultado cargado vale: el torneo no se frena por un celular guardado.
--
-- review: null = cargado por quien organiza o sin jugar; pending = falta que confirme el otro lado;
-- disputed = no coinciden y no suma puntos; ok = confirmado por los dos lados; ruled = lo definió un tercero.
alter table public.matches
  add column review text check (review in ('pending', 'disputed', 'ok', 'ruled')),
  add column review_at timestamptz,
  add column loaded_by uuid,
  -- La otra versión, mientras se discute. La primera queda en score_a y score_b.
  add column alt_a int check (alt_a >= 0),
  add column alt_b int check (alt_b >= 0),
  add column alt_by uuid,
  -- Quién define, y a quiénes ya se les preguntó. Sin referee en una discusión, define quien organiza.
  add column referee uuid,
  add column asked uuid[] not null default '{}';

-- De quién es cada celular, para avisarle a una persona. Se completa solo la próxima vez que abra la app.
alter table public.push_phones add column user_id uuid references auth.users (id) on delete set null;
create index on public.push_phones (user_id);
-- La cuenta con la que está abierta la app cuando save_push anota el celular, o nadie si salió.
create function public.push_phone_owner() returns trigger
language plpgsql security definer set search_path = ''
as $$ begin new.user_id := auth.uid(); return new; end; $$;
create trigger push_phone_owner before insert or update of p256dh on public.push_phones for each row execute function public.push_phone_owner();
revoke execute on function public.push_phone_owner() from public, anon, authenticated;
-- Qué se abre al tocar el aviso.
alter table public.push_notices add column hash text;
update public.push_notices set hash = 'feliz' where id = 'feliz';

-- Le avisa ya mismo a estas personas. Un aviso que falla nunca impide guardar un resultado.
create function public.push_people(p_tournament uuid, p_users uuid[], p_title text, p_body text, p_hash text) returns void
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

-- "Fede y Ana"
create function public.names_of(p_players uuid[]) returns text
language sql stable security definer set search_path = ''
as $$ select string_agg(p.name, ' y ' order by x.ord) from unnest(p_players) with ordinality as x (id, ord) join public.players p on p.id = x.id; $$;

-- "Fede le ganó a Ana 3 a 1". Igual que sentence() en shared.tsx: 1-0 y 0-0 son resultados sin puntaje.
create function public.told_result(m public.matches, p_a int, p_b int) returns text
language sql stable security definer set search_path = ''
as $$
  select case when p_a = p_b then public.names_of(m.side_a) || ' y ' || public.names_of(m.side_b) || ' empataron'
    else public.names_of(case when p_a > p_b then m.side_a else m.side_b end) || case when cardinality(m.side_a) > 1 then ' le ganaron a ' else ' le ganó a ' end
      || public.names_of(case when p_a > p_b then m.side_b else m.side_a end) end
    || case when p_a + p_b > 1 then ' ' || greatest(p_a, p_b) || ' a ' || least(p_a, p_b) else '' end;
$$;

-- Le pide al otro lado que confirme.
create function public.ask_rivals(p_match uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  m public.matches;
begin
  select * into m from public.matches where id = p_match;
  perform public.push_people(m.tournament_id,
    array(select user_id from public.players where id = any (case when m.loaded_by = any (m.side_a) then m.side_b else m.side_a end) and user_id is not null),
    '¿Fue así? ' || (select name from public.games where id = m.game_id),
    public.names_of(array[m.loaded_by]) || ' cargó: ' || public.told_result(m, m.score_a, m.score_b) || '. Tocá para confirmar.', 'partido/' || m.id);
end;
$$;

-- Elige al azar quién define, entre quienes tienen cuenta, no jugaron el partido y no fueron consultados.
-- Si no queda nadie, define quien organiza.
create function public.ask_referee(p_match uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  m public.matches;
  v_ref public.players;
  v_game text;
begin
  select * into m from public.matches where id = p_match;
  select * into v_ref from public.players
   where tournament_id = m.tournament_id and active and user_id is not null and id <> all (m.side_a || m.side_b) and id <> all (m.asked)
   order by random() limit 1;
  update public.matches set review = 'disputed', review_at = now(), referee = v_ref.id,
    asked = case when v_ref.id is null then asked else asked || v_ref.id end where id = m.id;
  select name into v_game from public.games where id = m.game_id;
  perform public.push_people(m.tournament_id,
    array[coalesce(v_ref.user_id, (select owner_id from public.tournaments where id = m.tournament_id))],
    'Te toca definir a vos ⚖️', public.names_of(m.side_a) || ' y ' || public.names_of(m.side_b) || ' no se ponen de acuerdo en ' || v_game || '. ¿Cómo salió?', 'partido/' || m.id);
end;
$$;

-- Carga, contesta, define o corrige un resultado, según quién llama y cómo está el partido.
-- p_fix confirma que se quiere cambiar uno ya cargado. Puntajes nulos lo dejan sin jugar.
create or replace function public.record_result(p_match uuid, p_a int, p_b int, p_fix boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  m public.matches;
  g public.games;
  t public.tournaments;
  v_me uuid;
  v_owner boolean;
  v_side int; -- 1 juega en side_a, 2 en side_b, nulo no juega
  v_by int;   -- de qué lado es quien lo cargó
  v_agree boolean;
begin
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'No se guardó: ese partido se volvió a sortear. Fijate cuál quedó.'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  v_owner := coalesce(t.owner_id = auth.uid(), false);
  select id into v_me from public.players where tournament_id = m.tournament_id and user_id = auth.uid() and active;
  v_side := case when v_me = any (m.side_a) then 1 when v_me = any (m.side_b) then 2 end;
  v_by := case when m.loaded_by = any (m.side_a) then 1 when m.loaded_by = any (m.side_b) then 2 end;
  if v_side is null and not v_owner and (m.review is distinct from 'disputed' or v_me is null or m.referee is distinct from v_me) then
    if v_me = any (m.asked) then raise exception 'Gracias, pero ya no hace falta: se definió o lo ve otra persona.'; end if;
    raise exception 'Solo podés cargar los partidos que jugás vos.';
  end if;
  if t.closed_at is not null then raise exception 'El torneo está cerrado.'; end if;
  select * into g from public.games where id = m.game_id;
  if not g.enabled then raise exception 'Ese juego ya no cuenta.'; end if;
  if cardinality(m.side_a) = 2 and m.teams_at is null and m.score_a is null then raise exception 'Primero sorteen los equipos.'; end if;
  if (p_a is null) <> (p_b is null) or p_a not between 0 and 99999 or p_b not between 0 and 99999 then raise exception 'Completá los dos puntajes.'; end if;
  if p_a = p_b and not g.allow_draw then raise exception 'En % no hay empate: tiene que haber un ganador.', g.name; end if;

  -- Dejarlo sin jugar: quien lo cargó mientras nadie contestó, o quien organiza.
  if p_a is null then
    if m.score_a is null then return; end if;
    if not (coalesce(m.review = 'pending' and v_side = v_by, false)
            or (v_owner and (v_side is null or coalesce(m.review not in ('pending', 'disputed'), true) or (m.review = 'disputed' and m.referee is null)))) then
      raise exception 'Ese resultado ya no lo podés borrar. Avisale a quien organiza.';
    end if;
    update public.matches set score_a = null, score_b = null, played_at = null, review = null, review_at = null, loaded_by = null,
      alt_a = null, alt_b = null, alt_by = null, referee = null, asked = '{}' where id = m.id;
    return;
  end if;

  -- El primero que llega. Lo que carga quien organiza sin jugar no necesita confirmación.
  if m.score_a is null then
    update public.matches set score_a = p_a, score_b = p_b, played_at = now(), loaded_by = v_me, alt_a = null, alt_b = null, alt_by = null, referee = null, asked = '{}',
      review = case when v_side is null then null else 'pending' end, review_at = now() where id = m.id;
    if v_side is not null then perform public.ask_rivals(m.id); end if;
    return;
  end if;

  -- Quién ganó tiene que coincidir. El puntaje, solo si lo pusieron los dos.
  v_agree := sign(p_a - p_b) = sign(m.score_a - m.score_b) and ((p_a = m.score_a and p_b = m.score_b) or p_a + p_b <= 1 or m.score_a + m.score_b <= 1);

  -- Define el tercero, o quien organiza si no juega ese partido o no queda a quién preguntarle.
  if m.review = 'disputed' then
    if not (v_me is not distinct from m.referee and v_me is not null) and not (v_owner and (v_side is null or m.referee is null)) then
      raise exception 'Ese resultado lo está definiendo otra persona.';
    end if;
    update public.matches set score_a = p_a, score_b = p_b, review = 'ruled', review_at = now(), referee = v_me, alt_a = null, alt_b = null, alt_by = null where id = m.id;
    perform public.push_people(m.tournament_id, array(select user_id from public.players where id = any (m.side_a || m.side_b) and user_id is not null and user_id <> auth.uid()),
      'Resultado definido: ' || g.name, public.told_result(m, p_a, p_b) || '. Lo definió ' || coalesce(public.names_of(array[v_me]), 'quien organiza') || '.', 'partido/' || m.id);
    return;
  end if;

  if m.review = 'pending' and v_side is not null then
    if v_side = v_by then
      if p_a = m.score_a and p_b = m.score_b then return; end if;
      if not coalesce(p_fix, false) then raise exception 'Ese resultado ya lo cargaron. Si está mal, tocá Corregir.'; end if;
      update public.matches set score_a = p_a, score_b = p_b, loaded_by = v_me, review_at = now() where id = m.id;
      perform public.ask_rivals(m.id);
    elsif v_agree then
      update public.matches set review = 'ok', review_at = now(),
        score_a = case when m.score_a + m.score_b <= 1 then p_a else m.score_a end, score_b = case when m.score_a + m.score_b <= 1 then p_b else m.score_b end where id = m.id;
    else
      update public.matches set alt_a = p_a, alt_b = p_b, alt_by = v_me where id = m.id;
      perform public.ask_referee(m.id);
      perform public.push_people(m.tournament_id, array(select user_id from public.players where id = any (case v_by when 1 then m.side_a else m.side_b end) and user_id is not null),
        'No coinciden en ' || g.name, public.names_of(array[v_me]) || ' dice: ' || public.told_result(m, p_a, p_b) || '. Lo define '
          || coalesce(public.names_of(array[(select referee from public.matches where id = m.id)]), 'quien organiza') || '.', 'partido/' || m.id);
    end if;
    return;
  end if;

  -- Ya definido.
  if not v_owner then
    if v_agree then return; end if; -- lo mandaron dos a la vez
    raise exception 'Ese resultado ya está confirmado. Si está mal, lo corrige quien organiza.';
  end if;
  if not coalesce(p_fix, false) then raise exception 'Ese resultado ya lo cargaron. Si está mal, tocá Corregir.'; end if;
  update public.matches set score_a = p_a, score_b = p_b, review = null, review_at = now(), loaded_by = null, referee = null, asked = '{}' where id = m.id;
end;
$$;

-- "Sí, fue así": acepta la versión del otro lado, que tiene que ser la que se está viendo.
-- Durante una discusión sirve para darle la razón al otro sin esperar al tercero.
create function public.confirm_result(p_match uuid, p_a int, p_b int) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  m public.matches;
  v_me uuid;
  v_loader boolean;
begin
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'Ese partido se volvió a sortear. Fijate cuál quedó.'; end if;
  select id into v_me from public.players where tournament_id = m.tournament_id and user_id = auth.uid() and active and id = any (m.side_a || m.side_b);
  if v_me is null then raise exception 'Solo confirman los que juegan ese partido.'; end if;
  if exists (select 1 from public.tournaments where id = m.tournament_id and closed_at is not null) then raise exception 'El torneo está cerrado.'; end if;
  v_loader := (v_me = any (m.side_a)) = (m.loaded_by = any (m.side_a));
  if m.review in ('pending', 'disputed') and not v_loader and p_a = m.score_a and p_b = m.score_b then null;
  elsif m.review = 'disputed' and v_loader and p_a = m.alt_a and p_b = m.alt_b then null;
  elsif m.review in ('ok', 'ruled') and p_a = m.score_a and p_b = m.score_b then return; -- ya lo confirmó la pareja
  else raise exception 'Ese resultado acaba de cambiar. Fijate cómo quedó.';
  end if;
  update public.matches set score_a = p_a, score_b = p_b, review = 'ok', review_at = now(), alt_a = null, alt_b = null, alt_by = null, referee = null where id = m.id;
end;
$$;

-- Que decida otro: lo pide el tercero si no lo vio, o los que juegan y quien organiza si pasaron 3 minutos sin respuesta.
-- p_from es a quién se estaba esperando: si ya cambió, no hace nada.
create function public.pass_referee(p_match uuid, p_from uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  m public.matches;
  v_me uuid;
begin
  select * into m from public.matches where id = p_match for update;
  if not found or m.review is distinct from 'disputed' or m.referee is null or m.referee is distinct from p_from then return; end if;
  if exists (select 1 from public.tournaments where id = m.tournament_id and closed_at is not null) then raise exception 'El torneo está cerrado.'; end if;
  select id into v_me from public.players where tournament_id = m.tournament_id and user_id = auth.uid() and active;
  if v_me is distinct from m.referee then
    if not coalesce(v_me = any (m.side_a || m.side_b), false) and not exists (select 1 from public.tournaments where id = m.tournament_id and owner_id = auth.uid()) then
      raise exception 'Solo lo pueden pedir los que juegan ese partido.';
    end if;
    if m.review_at > now() - interval '3 minutes' then raise exception 'Denle un ratito más para contestar.'; end if;
  end if;
  perform public.ask_referee(m.id);
end;
$$;

revoke execute on function public.push_people(uuid, uuid[], text, text, text), public.names_of(uuid[]), public.told_result(public.matches, int, int),
  public.ask_rivals(uuid), public.ask_referee(uuid), public.confirm_result(uuid, int, int), public.pass_referee(uuid, uuid) from public, anon, authenticated;
grant execute on function public.confirm_result(uuid, int, int), public.pass_referee(uuid, uuid) to authenticated;

-- Igual que antes, pero la dirección que abre el aviso sale de `hash`.
create or replace function public.push_claim() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_items jsonb;
begin
  with due as (
    select s.phone_id, s.notice_id, coalesce(n.until, s.queued_at + interval '10 minutes') as until
      from public.push_sends s join public.push_notices n on n.id = s.notice_id
     where s.done_at is null and s.tries < 6 and (s.claimed_at is null or s.claimed_at < now() - interval '50 seconds')
       and now() < coalesce(n.until, s.queued_at + interval '10 minutes')
     for update of s skip locked
  ), taken as (
    update public.push_sends s set claimed_at = now(), tries = s.tries + 1
      from due where s.phone_id = due.phone_id and s.notice_id = due.notice_id
    returning s.phone_id, s.notice_id, due.until
  )
  select coalesce(jsonb_agg(jsonb_build_object('phone', p.id, 'notice', n.id, 'endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth,
           'title', n.title, 'body', n.body, 'ttl', greatest(1, extract(epoch from taken.until - now())::int),
           'url', '/t/' || t.slug || coalesce('#' || n.hash, ''))), '[]')
    into v_items
    from taken join public.push_phones p on p.id = taken.phone_id join public.push_notices n on n.id = taken.notice_id
    join public.tournaments t on t.id = p.tournament_id;
  return jsonb_build_object('key', (select jsonb_build_object('public', k.public, 'private', k.private) from public.push_key k), 'items', v_items);
end;
$$;

-- El día del torneo, cada minuto se reintenta lo que no salió. Las horas van en UTC.
select cron.schedule('avisos-del-dia', '* * 31 12 *', 'select public.push_tick()');
select cron.schedule('avisos-de-madrugada', '* 0-11 1 1 *', 'select public.push_tick()');
