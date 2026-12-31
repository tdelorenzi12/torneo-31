-- Cambiar los partidos por persona con el juego empezado. Gente inventada.
create function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-4000-b000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.entra(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.id(n)::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.dice(q text) returns text language plpgsql as $$
begin execute q; return 'anduvo'; exception when others then return sqlerrm; end $$;

do $$
declare
  t uuid := pg_temp.id(9); g uuid := pg_temp.id(8); jugado uuid := pg_temp.id(11); pendiente uuid := pg_temp.id(12); nuevo uuid; r text;
  suma jsonb := jsonb_build_array(jsonb_build_object('side_a', array[pg_temp.id(0)], 'side_b', array[pg_temp.id(2)], 'position', 2));
begin
  insert into auth.users (id, email) select pg_temp.id(i), i || '@partidos' from generate_series(0, 3) i;
  insert into public.tournaments (id, owner_id, slug, name, opened_at, started_at) values (t, pg_temp.id(0), 'partidos-abcdefghjkmn', 'Partidos', now(), now());
  insert into public.games (id, tournament_id, name) values (g, t, 'Dardos');
  insert into public.players (id, tournament_id, name, user_id) select pg_temp.id(i), t, 'P' || i, pg_temp.id(i) from generate_series(0, 3) i;
  insert into public.matches (id, tournament_id, game_id, side_a, side_b, score_a, score_b, position) values
    (jugado, t, g, array[pg_temp.id(0)], array[pg_temp.id(1)], 1, 0, 0), (pendiente, t, g, array[pg_temp.id(2)], array[pg_temp.id(3)], null, null, 1);

  perform pg_temp.entra(1);
  assert pg_temp.dice(format('select public.set_rounds(%L, 2, %L, %L, %L)', g, array[jugado, pendiente], '{}', suma)) = 'Ese juego ya no está.', 'un jugador no puede';
  perform pg_temp.entra(0);
  assert pg_temp.dice(format('select public.set_rounds(%L, 2, %L, %L, %L)', g, array[jugado], '{}', suma)) like 'Los partidos acaban%', 'con datos viejos no toca nada';
  perform public.set_rounds(g, 2, array[pendiente, jugado], '{}', suma);
  assert (select rounds from public.games where id = g) = 2 and (select count(*) from public.matches where game_id = g) = 3, 'suma';
  -- El mismo pedido dos veces no duplica.
  assert pg_temp.dice(format('select public.set_rounds(%L, 2, %L, %L, %L)', g, array[jugado, pendiente], '{}', suma)) like 'Los partidos acaban%', 'no duplica';
  select id into nuevo from public.matches where game_id = g and id not in (jugado, pendiente);
  r := pg_temp.dice(format('select public.set_rounds(%L, 1, %L, %L, %L)', g, array[jugado, pendiente, nuevo], array[jugado, nuevo], '[]'));
  assert r like 'Justo empezó%' and (select rounds from public.games where id = g) = 2 and (select count(*) from public.matches where game_id = g) = 3, 'lo jugado no se saca, y no queda nada a medias';
  update public.matches set teams_at = now() where id = nuevo;
  assert pg_temp.dice(format('select public.set_rounds(%L, 1, %L, %L, %L)', g, array[jugado, pendiente, nuevo], array[nuevo], '[]')) like 'Justo empezó%', 'ni lo empezado';
  update public.matches set teams_at = null where id = nuevo;
  perform public.set_rounds(g, 1, array[jugado, pendiente, nuevo], array[nuevo], '[]');
  assert (select rounds from public.games where id = g) = 1 and (select score_a from public.matches where id = jugado) = 1 and (select count(*) from public.matches where game_id = g) = 2, 'saca lo que sobra';
  assert pg_temp.dice(format('select public.set_rounds(%L, 9, %L, %L, %L)', g, array[jugado, pendiente], '{}', '[]')) <> 'anduvo', 'con un tope';
  update public.tournaments set closed_at = now() where id = t;
  assert pg_temp.dice(format('select public.set_rounds(%L, 2, %L, %L, %L)', g, array[jugado, pendiente], '{}', suma)) = 'El torneo está cerrado.', 'cerrado no';
end $$;
