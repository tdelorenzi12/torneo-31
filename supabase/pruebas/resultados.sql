-- Cargar, confirmar, discutir y definir un resultado. Gente inventada, en la base que se borra al terminar.
create function pg_temp.como(n int) returns void language sql as $$ select set_config('request.jwt.claim.sub', case when n is null then '' else ('00000000-0000-4000-8000-00000000000' || n) end, true) $$;
create function pg_temp.u(n int) returns uuid language sql as $$ select ('00000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function pg_temp.falla(q text, espera text) returns void language plpgsql as $$
begin
  begin execute q; exception when raise_exception then
    if sqlerrm not like espera then raise exception 'Se esperaba "%" y dijo "%"', espera, sqlerrm; end if;
    return;
  end;
  raise exception 'Tenía que fallar: %', q;
end $$;

-- 0 organiza y juega; 1 a 4 juegan. 5 no juega.
insert into auth.users (id, email) select pg_temp.u(n), n || '@prueba' from generate_series(0, 5) n;
insert into public.tournaments (id, owner_id, slug, name, opened_at, started_at) values (pg_temp.u(9), pg_temp.u(0), 'prueba-abcdefghjkmn', 'Prueba', now(), now());
insert into public.players (id, tournament_id, name, user_id) select pg_temp.u(n), pg_temp.u(9), 'J' || n, pg_temp.u(n) from generate_series(0, 4) n;
insert into public.games (id, tournament_id, name, allow_draw) values (pg_temp.u(8), pg_temp.u(9), 'Ping pong', false);
insert into public.matches (id, tournament_id, game_id, side_a, side_b) values
  (pg_temp.u(7), pg_temp.u(9), pg_temp.u(8), array[pg_temp.u(1)], array[pg_temp.u(2)]),
  (pg_temp.u(6), pg_temp.u(9), pg_temp.u(8), array[pg_temp.u(0)], array[pg_temp.u(1)]);
do $$ begin
  for n in 0..4 loop perform pg_temp.como(n); perform public.save_push('prueba-abcdefghjkmn', 'https://fcm.googleapis.com/' || n, repeat('a', 87), repeat('b', 22), false); end loop;
  assert (select count(distinct user_id) = 5 from public.push_phones), 'cada celular queda a nombre de su cuenta';
end $$;

do $$
declare
  m public.matches;
  duelo uuid := pg_temp.u(7); propio uuid := pg_temp.u(6);
  primero uuid;
  avisos int;
  volver text := 'select public.record_result(''' || pg_temp.u(7) || ''', null, null, true)';
begin
  -- Carga 1 y confirma 2.
  perform pg_temp.como(5); perform pg_temp.falla(format('select public.record_result(%L, 1, 0, false)', duelo), 'Solo podés%');
  perform pg_temp.como(null); perform pg_temp.falla(format('select public.record_result(%L, 1, 0, false)', duelo), 'Solo podés%');
  perform pg_temp.como(1); perform public.record_result(duelo, 3, 1, false);
  select * into m from public.matches where id = duelo;
  assert m.review = 'pending' and m.score_a = 3 and m.played_at is not null, 'pendiente';
  assert (select array_agg(p.user_id) from public.push_sends s join public.push_phones p on p.id = s.phone_id) = array[pg_temp.u(2)], 'el aviso va solo al rival';
  assert (select body = 'J1 cargó: J1 le ganó a J2 3 a 1. Tocá para confirmar.' and hash = 'partido/' || duelo from public.push_notices where id like 'partido-%'), 'texto del aviso';
  perform public.push_tick();
  assert (select count(*) = 1 from public.push_sends), 'el reloj no se lo manda a todos';
  assert (select public.push_claim() -> 'items' -> 0 ->> 'url') = '/t/prueba-abcdefghjkmn#partido/' || duelo, 'el aviso abre el partido';
  perform pg_temp.falla(format('select public.confirm_result(%L, 3, 1)', duelo), '%acaba de cambiar%'); -- nadie se confirma solo
  perform pg_temp.como(3); perform pg_temp.falla(format('select public.confirm_result(%L, 3, 1)', duelo), 'Solo confirman%');
  perform pg_temp.como(2); perform pg_temp.falla(format('select public.confirm_result(%L, 2, 1)', duelo), '%acaba de cambiar%');
  perform pg_temp.falla(volver, '%ya no lo podés borrar%');
  perform public.confirm_result(duelo, 3, 1);
  assert (select review = 'ok' from public.matches where id = duelo), 'confirmado';
  perform pg_temp.falla(format('select public.record_result(%L, 0, 1, true)', duelo), '%ya está confirmado%');
  perform pg_temp.como(1); perform pg_temp.falla(volver, '%ya no lo podés borrar%');

  -- Quien organiza borra. Después cargan los dos a la vez lo mismo, uno con puntaje.
  perform pg_temp.como(0); perform public.record_result(duelo, null, null, true);
  select * into m from public.matches where id = duelo;
  assert m.score_a is null and m.review is null and m.loaded_by is null, 'borrado';
  perform pg_temp.como(1); perform public.record_result(duelo, 1, 0, false);
  perform pg_temp.como(2); perform public.record_result(duelo, 5, 2, false);
  select * into m from public.matches where id = duelo;
  assert m.review = 'ok' and m.score_a = 5 and m.score_b = 2, 'coinciden y queda el puntaje';

  -- No coinciden: define alguien de afuera, y si no lo vio pasa a otro.
  perform pg_temp.como(0); perform public.record_result(duelo, null, null, true);
  perform pg_temp.como(1); perform public.record_result(duelo, 1, 0, false);
  delete from public.push_sends;
  perform pg_temp.como(2); perform public.record_result(duelo, 0, 1, false);
  select * into m from public.matches where id = duelo;
  primero := m.referee;
  assert m.review = 'disputed' and m.score_a = 1 and m.alt_a = 0 and primero in (pg_temp.u(0), pg_temp.u(3), pg_temp.u(4)), 'en discusión';
  assert (select array_agg(p.user_id order by p.user_id) from public.push_sends s join public.push_phones p on p.id = s.phone_id)
       = (select array_agg(x order by x) from unnest(array[primero, pg_temp.u(1)]) x), 'avisa al tercero y a quien cargó';
  perform pg_temp.falla(format('select public.record_result(%L, 0, 1, true)', duelo), '%definiendo otra persona%');
  perform pg_temp.falla(volver, '%ya no lo podés borrar%');
  perform pg_temp.falla(format('select public.pass_referee(%L, %L)', duelo, primero), '%ratito%');
  perform set_config('request.jwt.claim.sub', primero::text, true); perform public.pass_referee(duelo, primero);
  select * into m from public.matches where id = duelo;
  assert m.referee <> primero and m.referee <> all (m.side_a || m.side_b) and cardinality(m.asked) = 2, 'pasa a otro';
  perform public.pass_referee(duelo, primero); -- doble toque: no lo pasa dos veces
  assert (select referee = m.referee from public.matches where id = duelo), 'doble toque';
  if primero <> pg_temp.u(0) then perform pg_temp.falla(format('select public.record_result(%L, 0, 1, true)', duelo), 'Gracias%'); end if;
  -- Sin respuesta en 3 minutos lo puede pedir uno de los que jugaron.
  update public.matches set review_at = now() - interval '4 minutes' where id = duelo;
  perform pg_temp.como(2); perform public.pass_referee(duelo, m.referee);
  select * into m from public.matches where id = duelo;
  assert cardinality(m.asked) = 3, 'todos consultados';
  perform set_config('request.jwt.claim.sub', m.referee::text, true); perform public.pass_referee(duelo, m.referee);
  select * into m from public.matches where id = duelo;
  assert m.review = 'disputed' and m.referee is null, 'no queda nadie: define quien organiza';
  perform pg_temp.como(3); perform pg_temp.falla(format('select public.record_result(%L, 0, 1, true)', duelo), 'Gracias%');
  perform pg_temp.como(0); perform public.record_result(duelo, 0, 1, true);
  select * into m from public.matches where id = duelo;
  assert m.review = 'ruled' and m.score_b = 1 and m.alt_a is null, 'definido';
  perform pg_temp.como(1); perform pg_temp.falla(format('select public.record_result(%L, 1, 0, true)', duelo), '%ya está confirmado%');

  -- Quien cargó le da la razón al otro sin esperar al tercero, que después ya no puede tocar nada.
  perform pg_temp.como(0); perform public.record_result(duelo, null, null, true);
  perform pg_temp.como(1); perform public.record_result(duelo, 1, 0, false);
  perform pg_temp.como(2); perform public.record_result(duelo, 0, 1, true);
  select referee into primero from public.matches where id = duelo;
  perform pg_temp.como(1); perform public.confirm_result(duelo, 0, 1);
  select * into m from public.matches where id = duelo;
  assert m.review = 'ok' and m.score_b = 1, 'le dio la razón';
  if primero <> pg_temp.u(0) then
    perform set_config('request.jwt.claim.sub', primero::text, true);
    perform pg_temp.falla(format('select public.record_result(%L, 1, 0, true)', duelo), 'Gracias%');
  end if;

  -- Cuando juega, quien organiza es uno más: carga, le confirman, y en una discusión no decide.
  perform pg_temp.como(0); perform public.record_result(propio, 1, 0, false);
  assert (select review = 'pending' from public.matches where id = propio), 'también le confirman';
  perform pg_temp.falla(format('select public.confirm_result(%L, 1, 0)', propio), '%acaba de cambiar%');
  perform public.record_result(propio, null, null, true);
  perform public.record_result(propio, 1, 0, false);
  perform pg_temp.como(1); perform public.record_result(propio, 0, 1, false);
  perform pg_temp.como(0); perform pg_temp.falla(format('select public.record_result(%L, 1, 0, true)', propio), '%definiendo otra persona%');

  -- Un aviso que falla no impide guardar.
  perform public.record_result(duelo, null, null, true);
  alter table public.push_notices rename to push_notices_x;
  perform pg_temp.como(1); perform public.record_result(duelo, 1, 0, false);
  alter table public.push_notices_x rename to push_notices;
  assert (select review = 'pending' from public.matches where id = duelo), 'guardó igual';

  -- Cerrado no se toca.
  update public.tournaments set closed_at = now() where id = pg_temp.u(9);
  perform pg_temp.como(2); perform pg_temp.falla(format('select public.confirm_result(%L, 1, 0)', duelo), '%cerrado%');
end $$;

-- A quién le llega cada resultado firme.
create function pg_temp.llego(p_titulo text) returns text language sql as $$
  select coalesce(string_agg(right(p.user_id::text, 1), '' order by p.user_id), '') from public.push_sends s
    join public.push_phones p on p.id = s.phone_id join public.push_notices n on n.id = s.notice_id where n.title = p_titulo $$;
create function pg_temp.limpiar() returns void language sql as $$ delete from public.push_sends; delete from public.push_notices where id like 'partido-%' $$;

do $$
declare
  duelo uuid := pg_temp.u(7);
  m public.matches;
begin
  update public.tournaments set closed_at = null where id = pg_temp.u(9);
  perform pg_temp.como(0); perform public.record_result(duelo, null, null, true); perform pg_temp.limpiar();

  -- Cargado sin confirmar: todavía no se anuncia. Confirmado: a todos, una vez.
  perform pg_temp.como(1); perform public.record_result(duelo, 3, 1, false);
  assert pg_temp.llego('Resultado de Ping pong') = '', 'sin confirmar no se anuncia';
  perform pg_temp.como(2); perform public.confirm_result(duelo, 3, 1); perform public.confirm_result(duelo, 3, 1);
  assert pg_temp.llego('Resultado de Ping pong') = '01234', 'confirmado llega a todos, una vez';
  assert (select body = 'J1 le ganó a J2 3 a 1.' and hash = 'partido/' || duelo from public.push_notices where title = 'Resultado de Ping pong'), 'texto';

  -- Una corrección también se cuenta; borrar, no.
  perform pg_temp.limpiar(); perform pg_temp.como(0); perform public.record_result(duelo, 1, 3, true);
  assert pg_temp.llego('Resultado corregido: Ping pong') = '01234', 'corregido';
  perform pg_temp.limpiar(); perform public.record_result(duelo, null, null, true);
  assert not exists (select 1 from public.push_sends), 'borrar no se anuncia';

  -- Lo que carga quien organiza sin jugar ya queda firme. Quien se fue no recibe nada.
  update public.players set active = false where id = pg_temp.u(4);
  perform public.record_result(duelo, 1, 0, false);
  assert pg_temp.llego('Resultado de Ping pong') = '0123', 'cargado por quien organiza';
  update public.players set active = true where id = pg_temp.u(4);

  -- En discusión nadie se entera; cuando se define, cada celular recibe un solo aviso.
  perform public.record_result(duelo, null, null, true); perform pg_temp.limpiar();
  perform pg_temp.como(1); perform public.record_result(duelo, 1, 0, false);
  perform pg_temp.como(2); perform public.record_result(duelo, 0, 1, false);
  assert pg_temp.llego('Resultado de Ping pong') = '' and (select review = 'disputed' from public.matches where id = duelo), 'en discusión';
  perform pg_temp.limpiar(); select * into m from public.matches where id = duelo;
  perform set_config('request.jwt.claim.sub', m.referee::text, true); perform public.record_result(duelo, 0, 1, true);
  assert pg_temp.llego('Resultado de Ping pong') = '034' and pg_temp.llego('Resultado definido: Ping pong') = '12', 'definido';
end $$;
