-- Avisos de juegos propuestos, fotos y equipos. Gente inventada.
create function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-4000-8abd-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.entra(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(pg_temp.id(n)::text, ''), true);
  execute 'set local role ' || case when n is null then 'anon' else 'authenticated' end;
end $$;
-- Lo que salió desde la última vez: "título | texto | adónde lleva | a quiénes".
create function pg_temp.salio() returns text language plpgsql as $$
declare x text;
begin
  reset role;
  select string_agg(l, ' + ' order by l) into x from (
    select n.title || ' | ' || n.body || ' | ' || n.hash || ' | ' || string_agg(right(p.user_id::text, 1), '' order by p.user_id) l
      from public.push_sends d join public.push_phones p on p.id = d.phone_id join public.push_notices n on n.id = d.notice_id
     where p.tournament_id = pg_temp.id(9) group by n.id) s;
  delete from public.push_sends d using public.push_phones p where p.id = d.phone_id and p.tournament_id = pg_temp.id(9);
  return coalesce(x, 'nada');
end $$;
create function pg_temp.foto(n int, quien int) returns void language plpgsql as $$
begin
  perform pg_temp.entra(quien);
  perform public.add_photo(pg_temp.id(n), pg_temp.id(9));
  reset role;
  insert into storage.objects (bucket_id, name) select 'fotos', unnest(public.photo_files(p)) from public.photos p where p.id = pg_temp.id(n);
  perform pg_temp.entra(quien);
  perform public.finish_photo(pg_temp.id(n));
  reset role;
end $$;

do $$
declare
  t uuid := pg_temp.id(9); g uuid := pg_temp.id(8); m uuid := pg_temp.id(7); x text; n int;
begin
  -- 0 organiza y juega; 1, 2 y 3 juegan. Todos con avisos.
  insert into auth.users (id, email) select pg_temp.id(k), k || '@novedades' from generate_series(0, 3) k;
  insert into public.tournaments (id, owner_id, slug, name, survey_size) values (t, pg_temp.id(0), 'novedades-abcdefghjkmn', 'Novedades', 4);
  insert into public.players (id, tournament_id, name, user_id) select pg_temp.id(k), t, 'N' || k, pg_temp.id(k) from generate_series(0, 3) k;
  for k in 0..3 loop
    perform pg_temp.entra(k);
    perform public.save_push('novedades-abcdefghjkmn', 'https://fcm.googleapis.com/novedades' || k, repeat('a', 87), repeat('b', 22), false);
  end loop;

  -- En la sala de espera: la primera sale en el momento, a todos menos a quien la propuso.
  perform pg_temp.entra(1); perform public.propose_game(t, 'truco');
  x := pg_temp.salio(); assert x = 'N1 propuso Truco | Andá a votarlo. | votar | 023', x;
  -- Sumarse a una ya avisada no avisa. Las siguientes esperan y salen juntas.
  perform pg_temp.entra(2); perform public.propose_game(t, 'TRUCO'); perform public.propose_game(t, 'pool'); perform public.propose_game(t, 'dardos');
  reset role; perform public.push_tick();
  x := pg_temp.salio(); assert x = 'nada', x;
  update public.game_ideas set told_at = told_at - interval '4 minutes' where tournament_id = t;
  perform public.push_tick(); perform public.push_tick();
  x := pg_temp.salio(); assert x = 'N2 propuso 2 juegos | Andá a votarlos. | votar | 013', x;
  -- De varios, a todos. La que se arrepintió no cuenta.
  perform pg_temp.entra(3); perform public.propose_game(t, 'tejo'); perform public.propose_game(t, 'bochas');
  perform pg_temp.entra(1); perform public.propose_game(t, 'generala');
  perform pg_temp.entra(3); perform public.want_idea((select (e ->> 'id')::uuid from jsonb_array_elements(public.get_votes('novedades-abcdefghjkmn') -> 'ideas') e where e ->> 'name' = 'Bochas'), false);
  reset role; update public.game_ideas set told_at = told_at - interval '4 minutes' where tournament_id = t;
  perform public.push_tick();
  x := pg_temp.salio(); assert x = 'Hay 2 juegos propuestos | Andá a votarlos. | votar | 0123', x;

  -- La lista de la app dice quién y cuándo.
  perform pg_temp.entra(1);
  assert (select e ->> 'who' = pg_temp.id(1)::text and e ->> 'at' is not null from jsonb_array_elements(public.get_votes('novedades-abcdefghjkmn') -> 'ideas') e where e ->> 'name' = 'Truco'), 'quién y cuándo';
  assert public.get_tournament('novedades-abcdefghjkmn') -> 'games' = '[]', 'sin juegos';

  -- Quien organiza suma un juego.
  perform pg_temp.entra(0); insert into public.games (id, tournament_id, name, team_size) values (g, t, 'Metegol', 2);
  x := pg_temp.salio(); assert x = 'Juego nuevo: Metegol | Andá a votarlo. | votar | 123', x;

  -- Antes de empezar, lo que quien organiza prueba con partidos no le llega a nadie más.
  perform pg_temp.entra(0);
  insert into public.matches (id, tournament_id, game_id, side_a, side_b) values (m, t, g, array[pg_temp.id(0), pg_temp.id(1)], array[pg_temp.id(2), pg_temp.id(3)]);
  perform public.draw_teams(m);
  x := pg_temp.salio(); assert x = 'nada', x;
  update public.matches set teams_at = null where id = m;
  update public.tournaments set opened_at = now(), started_at = now() where id = t;
  x := pg_temp.salio(); assert x like '¡Arrancó el torneo!%', x;

  -- Ya empezado: los equipos, a todos menos a quien los sorteó, y una sola vez.
  perform pg_temp.entra(2); perform public.draw_teams(m); perform public.draw_teams(m);
  x := pg_temp.salio(); assert x like 'Arranca Metegol | N_ y N_ vs. N_ y N_ | partido/' || m || ' | 013', x;
  update public.matches set score_a = 1, score_b = 0, played_at = now() where id = m;
  x := pg_temp.salio(); assert x like 'Resultado de Metegol%' and x not like '%+%', 'el resultado, una sola vez: ' || x;

  -- Las fotos esperan a que termine de subirlas y salen juntas.
  for k in 11..13 loop perform pg_temp.foto(k, 1); end loop;
  perform public.push_tick();
  x := pg_temp.salio(); assert x = 'nada', 'todavía puede estar subiendo: ' || x;
  update public.photos set ready_at = ready_at - interval '1 minute' where tournament_id = t;
  perform public.push_tick(); perform public.push_tick();
  x := pg_temp.salio(); assert x = 'N1 subió 3 fotos | Andá a verlas. | galeria | 023', x;
  -- Otra enseguida espera los 15 minutos.
  perform pg_temp.foto(14, 2);
  update public.photos set ready_at = ready_at - interval '1 minute' where tournament_id = t;
  perform public.push_tick();
  x := pg_temp.salio(); assert x = 'nada', x;
  update public.photos set told_at = told_at - interval '16 minutes' where tournament_id = t;
  perform public.push_tick();
  x := pg_temp.salio(); assert x = 'N2 subió una foto | Andá a verla. | galeria | 013', x;
  update public.photos set told_at = told_at - interval '16 minutes' where tournament_id = t;
  perform pg_temp.foto(15, 2); perform pg_temp.foto(16, 3);
  update public.photos set ready_at = ready_at - interval '1 minute' where tournament_id = t;
  perform public.push_tick();
  x := pg_temp.salio(); assert x = 'Hay 2 fotos nuevas | Andá a verlas. | galeria | 0123', x;

  -- Con el torneo empezado, un juego nuevo lleva a los partidos.
  perform pg_temp.entra(0); insert into public.games (tournament_id, name) values (t, 'Penales');
  x := pg_temp.salio(); assert x = 'Juego nuevo: Penales | Andá a verlo. | partidos | 123', x;

  -- Nadie las llama desde afuera.
  select count(*) into n from unnest(array['people_but(uuid,uuid)', 'push_now(uuid,uuid[],text,text,text)', 'push_people(uuid,uuid[],text,text,text)', 'announce_ideas(uuid)', 'announce_photos(uuid)', 'announce_game()', 'announce_teams()', 'push_tick()']) f
   where has_function_privilege('authenticated', 'public.' || f, 'execute') or has_function_privilege('anon', 'public.' || f, 'execute');
  assert n = 0, 'internas';
end $$;
