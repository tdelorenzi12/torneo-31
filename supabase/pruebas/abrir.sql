-- Hasta que el dueño abre el torneo, los demás entran y contestan el cuestionario, y nada más. Gente inventada.
create function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-4000-9000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.entra(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(pg_temp.id(n)::text, ''), true);
  execute 'set local role ' || case when n is null then 'anon' else 'authenticated' end;
end $$;
create function pg_temp.dice(q text) returns text language plpgsql as $$
begin execute q; return 'anduvo'; exception when others then return sqlerrm; end $$;

create function pg_temp.avisos(p_t uuid, p_title text) returns bigint language sql as $$
  select count(*) from public.push_sends d join public.push_notices a on a.id = d.notice_id join public.push_phones p on p.id = d.phone_id where p.tournament_id = p_t and a.title like p_title $$;

do $$
declare
  t uuid := pg_temp.id(9); s text := 'espera-abcdefghjkmn'; g uuid := pg_temp.id(8); m uuid := pg_temp.id(7); f uuid := pg_temp.id(6); q_sorteo text;
  x jsonb; code text; n int; q text; cerrado text := 'El torneo todavía no empezó.';
begin
  -- 0 organiza y juega; 1 y 2 juegan; 3 todavía no entró.
  insert into auth.users (id, email) select pg_temp.id(i), i || '@espera' from generate_series(0, 3) i;
  insert into public.tournaments (id, owner_id, slug, name, survey_size) values (t, pg_temp.id(0), s, 'Espera', 4);
  insert into public.games (id, tournament_id, name) values (g, t, 'Dardos');
  insert into public.players (id, tournament_id, name, user_id) select pg_temp.id(i), t, 'E' || i, case when i < 3 then pg_temp.id(i) end from generate_series(0, 3) i;
  for i in 0..2 loop
    perform pg_temp.entra(i);
    perform public.save_push(s, 'https://fcm.googleapis.com/espera' || i, repeat('a', 87), repeat('b', 22), false);
  end loop;

  -- El cuestionario se contesta igual, y nadie ve lo ajeno aunque ya hayan respondido todos.
  for i in 0..2 loop perform pg_temp.entra(i); perform public.submit_survey(t, jsonb_build_object(g, jsonb_build_array(pg_temp.id((i + 1) % 3)))); end loop;
  reset role;
  select i.code into code from public.player_invites i where player_id = pg_temp.id(3);
  perform pg_temp.entra(3);
  perform public.join_tournament(s, null, '', code);
  perform public.set_alias(t, 'Tarde');
  assert public.submit_survey(t, '{}'), 'responde el último';
  x := public.get_tournament(s);
  assert (select count(*) from jsonb_object_keys(x -> 'answers')) = 1 and jsonb_array_length(x -> 'answered') = 4, 'solo ve lo que eligió';
  assert not (x ->> 'drawn')::boolean and x -> 'tournament' ->> 'opened_at' is null, 'sin partidos y sin empezar';
  q := format('select public.first_draw(%L, %L)', t, jsonb_build_array(
    jsonb_build_object('game_id', g, 'side_a', array[pg_temp.id(0)], 'side_b', array[pg_temp.id(1)], 'position', 0),
    jsonb_build_object('game_id', g, 'side_a', array[pg_temp.id(2)], 'side_b', array[pg_temp.id(3)], 'position', 1)));
  q_sorteo := q;
  assert pg_temp.dice(q) = cerrado, 'no sortea';
  update public.tournaments set opened_at = now() where id = t; get diagnostics n = row_count;
  assert n = 0, 'un jugador no lo abre';

  -- Las frases de la espera: solo para quien ya entró.
  reset role;
  insert into public.lobby_lines values (t, array['Una', 'Dos']);
  perform pg_temp.entra(1);
  assert public.get_lobby(s) = array['Una', 'Dos'] and public.get_lobby('otro') = '{}', 'el jugador las lee';
  assert pg_temp.dice('select * from public.lobby_lines') like 'permission denied%', 'pero no la tabla';
  perform pg_temp.entra(0);
  assert cardinality(public.get_lobby(s)) = 2, 'el dueño también';
  perform pg_temp.entra(4);
  assert public.get_lobby(s) = '{}', 'alguien de afuera, no';
  perform pg_temp.entra(null);
  assert pg_temp.dice(format('select public.get_lobby(%L)', s)) like 'permission denied%', 'ni sin cuenta';

  -- El dueño usa todo. Los demás no ven ni tocan nada de eso.
  perform pg_temp.entra(0);
  insert into public.matches (id, tournament_id, game_id, side_a, side_b) values (m, t, g, array[pg_temp.id(1)], array[pg_temp.id(2)]);
  insert into public.news (tournament_id, body) values (t, 'Hola');
  perform public.record_result(m, 3, 1, false);
  perform public.add_photo(f, t);
  reset role;
  insert into storage.objects (bucket_id, name) select 'fotos', unnest(public.photo_files(p)) from public.photos p where p.id = f;
  assert (select array_agg(distinct p.user_id) from public.push_sends d join public.push_phones p on p.id = d.phone_id where p.tournament_id = t) = array[pg_temp.id(0)], 'los resultados de prueba avisan solo al dueño';
  perform pg_temp.entra(0);
  perform public.finish_photo(f);
  x := public.get_tournament(s);
  assert jsonb_array_length(x -> 'matches') = 1 and jsonb_array_length(x -> 'news') = 1 and x ->> 'album' like '1 %', 'el dueño ve todo';
  perform pg_temp.entra(1);
  x := public.get_tournament(s);
  assert x -> 'matches' = '[]' and x -> 'news' = '[]' and x ->> 'album' is null and (x ->> 'drawn')::boolean, 'un jugador, no';
  assert public.get_album(s) is null and not exists (select 1 from storage.objects where name like t || '%'), 'ni las fotos';
  foreach q in array array[format('select public.record_result(%L, 0, 1, true)', m), format('select public.add_photo(%L, %L)', pg_temp.id(5), t)] loop
    assert pg_temp.dice(q) <> 'anduvo', 'no puede: ' || q;
  end loop;
  assert pg_temp.dice(format('select public.add_photo(%L, %L)', pg_temp.id(5), t)) = cerrado, 'ni sumar fotos';
  assert pg_temp.dice(format('select public.can_play(%L)', t)) like 'permission denied%', 'interna';
  perform pg_temp.entra(0);
  update public.matches set score_a = null, score_b = null, review = null, played_at = null where id = m;
  perform pg_temp.entra(1);
  assert pg_temp.dice(format('select public.record_result(%L, 1, 0, false)', m)) = cerrado, 'no carga resultados';

  -- Abrir: les avisa a todos y pueden usar la app, pero los partidos esperan. Volver a guardar lo mismo no avisa de nuevo.
  perform pg_temp.entra(0);
  update public.tournaments set opened_at = now() where id = t;
  update public.tournaments set opened_at = now() where id = t;
  reset role;
  assert pg_temp.avisos(t, '¡Ya podés entrar%') = 3 and pg_temp.avisos(t, '¡Arrancó%') = 0, 'un aviso por celular, y no dice que arrancó';
  perform pg_temp.entra(1);
  x := public.get_tournament(s);
  assert jsonb_array_length(x -> 'news') = 1 and x ->> 'album' like '1 %' and jsonb_array_length(public.get_album(s) -> 'photos') = 1, 'ya usa la app';
  assert x -> 'matches' = '[]' and (select count(*) from jsonb_object_keys(x -> 'answers')) = 1, 'sin partidos ni respuestas ajenas';
  perform public.add_photo(pg_temp.id(5), t);
  assert pg_temp.dice(format('select public.record_result(%L, 1, 0, false)', m)) = cerrado, 'no carga resultados';
  update public.tournaments set started_at = now() where id = t; get diagnostics n = row_count;
  assert n = 0, 'un jugador no lo arranca';
  -- Lo que quien organiza pruebe con partidos no le llega a nadie más.
  reset role; delete from public.push_sends d using public.push_phones p where p.id = d.phone_id and p.tournament_id = t;
  perform pg_temp.entra(0);
  perform public.record_result(m, 2, 1, false);
  reset role;
  assert not exists (select 1 from public.push_sends d join public.push_phones p on p.id = d.phone_id where p.tournament_id = t and p.user_id <> pg_temp.id(0)), 'nadie se entera del partido';
  perform pg_temp.entra(0);
  delete from public.matches where id = m;
  assert pg_temp.dice(q_sorteo) = cerrado, 'ni el teléfono de quien organiza sortea solo';
  perform pg_temp.entra(1);
  assert pg_temp.dice(q_sorteo) = cerrado, 'ni el de un jugador';

  -- Volver a la espera deshace también el arranque, y no se arranca sin abrir.
  perform pg_temp.entra(0);
  update public.tournaments set started_at = now() where id = t;
  update public.tournaments set opened_at = null where id = t;
  assert (select started_at is null from public.tournaments where id = t), 'se deshace';
  update public.tournaments set started_at = now() where id = t;
  assert (select started_at is null from public.tournaments where id = t), 'sin abrir no arranca';
  update public.tournaments set opened_at = now() where id = t;

  -- Arrancar: otro aviso, se sortea y queda todo a la vista.
  reset role; delete from public.push_sends d using public.push_phones p where p.id = d.phone_id and p.tournament_id = t;
  perform pg_temp.entra(0);
  update public.tournaments set started_at = now() where id = t;
  update public.tournaments set started_at = now() where id = t;
  reset role;
  assert pg_temp.avisos(t, '¡Arrancó%') = 3 and pg_temp.avisos(t, '¡Ya podés%') = 0, 'solo el del arranque';
  perform pg_temp.entra(1);
  assert pg_temp.dice(q_sorteo) = 'anduvo', 'ahora sí sortea';
  x := public.get_tournament(s);
  assert jsonb_array_length(x -> 'matches') = 2 and (select count(*) from jsonb_object_keys(x -> 'answers')) = 4, 'ya ve todo';
  perform public.record_result((select (e ->> 'id')::uuid from jsonb_array_elements(x -> 'matches') e where e -> 'side_b' ? pg_temp.id(1)::text), 1, 0, false);

  -- Las dos juntas: un solo aviso.
  perform pg_temp.entra(0);
  update public.tournaments set opened_at = null where id = t;
  reset role; delete from public.push_sends d using public.push_phones p where p.id = d.phone_id and p.tournament_id = t;
  update public.tournaments set opened_at = now(), started_at = now() where id = t;
  assert pg_temp.avisos(t, '%') = 3 and pg_temp.avisos(t, '¡Arrancó%') = 3, 'uno solo';
end $$;
