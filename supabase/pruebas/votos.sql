-- Votar y proponer juegos en la sala de espera. Gente inventada.
create function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-4000-8abc-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.entra(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(pg_temp.id(n)::text, ''), true);
  execute 'set local role ' || case when n is null then 'anon' else 'authenticated' end;
end $$;
create function pg_temp.dice(q text) returns text language plpgsql as $$
begin execute q; return 'anduvo'; exception when others then return sqlerrm; end $$;

do $$
declare
  t uuid := pg_temp.id(9); s text := 'votos-abcdefghjkmn'; g uuid := pg_temp.id(8); sacado uuid := pg_temp.id(7); nuevo uuid := pg_temp.id(6);
  x jsonb; q text; i uuid; otra uuid;
begin
  -- 0 organiza y juega; 1 y 2 juegan; 3 es de afuera.
  insert into auth.users (id, email) select pg_temp.id(k), k || '@votos' from generate_series(0, 3) k;
  insert into public.tournaments (id, owner_id, slug, name, survey_size) values (t, pg_temp.id(0), s, 'Votos', 3);
  insert into public.games (id, tournament_id, name, enabled) values (g, t, 'Fútbol tenis', true), (sacado, t, 'Jueguitos', false);
  insert into public.players (id, tournament_id, name, user_id) select pg_temp.id(k), t, 'V' || k, pg_temp.id(k) from generate_series(0, 2) k;

  assert public.game_key(' El  Ping-Pong ') = public.game_key('pingpong') and public.game_key('Dardos') = public.game_key('DARDO')
    and public.game_key('Piñata') = 'pinata' and public.game_key('🎱') = '' and public.game_key('Truco') <> public.game_key('Tute'), 'junta lo mismo escrito distinto';

  -- Cada uno ve su voto; el dueño, todos.
  perform pg_temp.entra(1);
  perform public.vote_game(g, 'no'); perform public.vote_game(g, 'gusta');
  perform pg_temp.entra(2);
  perform public.vote_game(g, 'no');
  assert public.get_votes(s) -> 'games' = jsonb_build_object(g, jsonb_build_object(pg_temp.id(2), 'no')), 'solo el propio';
  perform pg_temp.entra(0);
  assert public.get_votes(s) -> 'games' = jsonb_build_object(g, jsonb_build_object(pg_temp.id(1), 'gusta', pg_temp.id(2), 'no')), 'el dueño ve todos';
  perform pg_temp.entra(2);
  perform public.vote_game(g, null);
  assert public.get_votes(s) -> 'games' = '{}', 'se puede sacar';
  assert pg_temp.dice(format('select public.vote_game(%L, ''otro'')', g)) <> 'anduvo' and pg_temp.dice(format('select public.vote_game(%L, ''no'')', sacado)) <> 'anduvo', 'ni otro valor ni un juego que no está';

  -- Las repetidas se juntan, y quedan primero las más pedidas.
  perform public.propose_game(t, 'pool');
  perform pg_temp.entra(1);
  perform public.propose_game(t, 'el truco'); perform public.propose_game(t, 'TRUCO ');
  perform pg_temp.entra(2);
  perform public.propose_game(t, 'Trúco');
  x := public.get_votes(s) -> 'ideas';
  assert jsonb_array_length(x) = 2 and x -> 0 ->> 'name' = 'El truco' and x -> 0 -> 'by' = jsonb_build_array(pg_temp.id(1), pg_temp.id(2)) and x -> 1 ->> 'name' = 'Pool', 'dos pidieron truco';
  assert pg_temp.dice(format('select public.propose_game(%L, ''Futbol-Tenis'')', t)) = 'Fútbol tenis ya está en la lista: votalo arriba.', 'uno que ya está';
  assert pg_temp.dice(format('select public.propose_game(%L, ''!!'')', t)) like 'Escribí%' and pg_temp.dice(format('select public.propose_game(%L, %L)', t, repeat('a', 41))) like 'Escribí%', 'sin nombre o larguísimo';
  otra := (x -> 1 ->> 'id')::uuid; i := (x -> 0 ->> 'id')::uuid;
  perform public.want_idea(otra, false);
  assert jsonb_array_length(public.get_votes(s) -> 'ideas') = 1, 'la que no pide nadie no se ve';
  perform public.want_idea(otra, true);
  perform public.propose_game(t, 'jueguito');
  assert exists (select 1 from jsonb_array_elements(public.get_votes(s) -> 'ideas') e where e ->> 'off' = sacado::text and e ->> 'game' is null), 'es uno que se había sacado';
  for k in 1..7 loop perform public.propose_game(t, 'inventado ' || k); end loop;
  assert pg_temp.dice(format('select public.propose_game(%L, ''uno más'')', t)) like 'Ya pediste diez%', 'con tope';

  -- Decide solo el dueño. Nadie toca las tablas.
  foreach q in array array[format('select public.decide_idea(%L, true)', i), 'select * from public.game_votes', 'select * from public.game_ideas', 'select * from public.idea_votes',
      format('select public.voter(%L)', t), 'select public.game_key(''a'')', format('insert into public.games (tournament_id, name) values (%L, ''Truco'')', t)] loop
    assert pg_temp.dice(q) <> 'anduvo', 'no puede: ' || q;
  end loop;
  perform pg_temp.entra(3);
  assert public.get_votes(s) is null, 'de afuera no ve nada';
  foreach q in array array[format('select public.vote_game(%L, ''no'')', g), format('select public.propose_game(%L, ''Pool'')', t), format('select public.want_idea(%L, true)', i), format('select public.decide_idea(%L, true)', i)] loop
    assert pg_temp.dice(q) <> 'anduvo', 'de afuera no puede: ' || q;
  end loop;
  perform pg_temp.entra(null);
  assert pg_temp.dice(format('select public.get_votes(%L)', s)) like 'permission denied%', 'ni sin cuenta';

  -- Todos contestaron con quién jugar; después entra un juego nuevo y se puede contestar esa pregunta.
  for k in 0..2 loop perform pg_temp.entra(k); perform public.submit_survey(t, jsonb_build_object(g, jsonb_build_array(pg_temp.id((k + 1) % 3)))); end loop;
  perform pg_temp.entra(0);
  perform public.decide_idea(otra, true);
  insert into public.games (id, tournament_id, name, team_size) values (nuevo, t, 'Truco', 2);
  perform public.decide_idea(i, false, nuevo);
  x := public.get_votes(s);
  assert x -> 'games' -> nuevo::text = jsonb_build_object(pg_temp.id(1), 'gusta', pg_temp.id(2), 'gusta'), 'a quienes lo pidieron ya les queda votado';
  assert (select e ->> 'game' from jsonb_array_elements(x -> 'ideas') e where e ->> 'id' = i::text) = nuevo::text, 'ya está sumado';
  assert (select (e ->> 'declined')::boolean from jsonb_array_elements(x -> 'ideas') e where e ->> 'id' = otra::text), 'descartada';
  perform pg_temp.entra(1);
  x := public.get_tournament(s) -> 'answers' -> pg_temp.id(1)::text;
  assert not x ? nuevo::text and x ? g::text, 'le falta el juego nuevo';
  perform public.submit_survey(t, x || jsonb_build_object(nuevo, jsonb_build_array(pg_temp.id(0))));
  x := public.get_tournament(s) -> 'answers' -> pg_temp.id(1)::text;
  assert x -> nuevo::text = jsonb_build_array(pg_temp.id(0)) and x -> g::text = jsonb_build_array(pg_temp.id(2)), 'se suma a lo que ya había elegido';

  -- Al abrir la app se termina la votación; el cuestionario sigue hasta que arranca. Lo votado queda.
  perform pg_temp.entra(0);
  update public.tournaments set opened_at = now() where id = t;
  perform pg_temp.entra(1);
  assert pg_temp.dice(format('select public.vote_game(%L, ''no'')', g)) = 'La votación ya terminó.', 'abierta ya no se vota';
  perform public.submit_survey(t, public.get_tournament(s) -> 'answers' -> pg_temp.id(1)::text);
  perform pg_temp.entra(0);
  update public.tournaments set opened_at = now(), started_at = now() where id = t;
  perform pg_temp.entra(1);
  assert pg_temp.dice(format('select public.vote_game(%L, ''no'')', g)) = 'La votación ya terminó.' and pg_temp.dice(format('select public.propose_game(%L, ''Tejo'')', t)) = 'La votación ya terminó.', 'cerrada';
  assert pg_temp.dice(format('select public.submit_survey(%L, ''{}'')', t)) = 'El cuestionario ya se cerró.', 'y el cuestionario';
  perform pg_temp.entra(0);
  assert public.get_votes(s) -> 'games' ? g::text, 'lo votado queda';
  delete from public.games where id = nuevo;
  assert (select e ->> 'game' from jsonb_array_elements(public.get_votes(s) -> 'ideas') e where e ->> 'id' = i::text) is null, 'sin el juego vuelve a ser propuesta';
  reset role;
end $$;
