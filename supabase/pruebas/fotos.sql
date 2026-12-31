-- La galería: quién ve, sube y borra, y los topes. Entrando como lo hace la app, con gente inventada.
create function pg_temp.entra(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', case when n is null then '' else '00000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0') end, true);
  execute 'set local role ' || case when n is null then 'anon' else 'authenticated' end;
end $$;
create function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.dice(q text) returns text language plpgsql as $$
begin execute q; return ''; exception when others then return sqlerrm; end $$;
create function pg_temp.sube(f uuid) returns void language sql as $$
  insert into storage.objects (bucket_id, name) values ('fotos', pg_temp.id(9) || '/' || f || '.jpg'), ('fotos', pg_temp.id(9) || '/' || f || '-m.jpg') $$;

-- 0 organiza y juega; 1 y 2 juegan; 3 tiene cuenta pero no es del torneo. 4 organiza otro.
insert into auth.users (id, email) select pg_temp.id(n), n || '@fotos' from generate_series(0, 4) n;
insert into public.tournaments (id, owner_id, slug, name, opened_at, started_at) values (pg_temp.id(9), pg_temp.id(0), 'fotos-abcdefghjkmn', 'Fotos', now(), now()), (pg_temp.id(10), pg_temp.id(4), 'otro-abcdefghjkmn', 'Otro', now(), now());
insert into public.players (id, tournament_id, name, user_id) select pg_temp.id(n), pg_temp.id(9), 'F' || n, pg_temp.id(n) from generate_series(0, 2) n;
insert into public.players (id, tournament_id, name, user_id) values (pg_temp.id(4), pg_temp.id(10), 'F4', pg_temp.id(4));
insert into public.games (id, tournament_id, name) values (pg_temp.id(8), pg_temp.id(9), 'Dardos');
insert into public.matches (id, tournament_id, game_id, side_a, side_b) values (pg_temp.id(7), pg_temp.id(9), pg_temp.id(8), array[pg_temp.id(1)], array[pg_temp.id(2)]);

do $$
declare
  s text := 'fotos-abcdefghjkmn'; t uuid := pg_temp.id(9);
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid; antes text; n int;
begin
  assert (select not public and file_size_limit = 512000 and allowed_mime_types = array['image/jpeg'] from storage.buckets where id = 'fotos'), 'privado, liviano y solo fotos';

  perform pg_temp.entra(1);
  assert pg_temp.dice(format('select pg_temp.sube(%L)', a)) like '%row-level security%', 'sin reservar no se sube';
  perform public.add_photo(a, t, pg_temp.id(7));
  perform public.add_photo(a, t, pg_temp.id(7)); -- reintento
  assert pg_temp.dice(format('select public.finish_photo(%L)', a)) like '%no terminó%', 'sin archivos no se publica';
  assert pg_temp.dice(format('insert into storage.objects (bucket_id, name) values (''fotos'', %L)', t || '/' || a || '-x.jpg')) like '%row-level security%', 'ni con otro nombre';
  assert pg_temp.dice(format('insert into storage.objects (bucket_id, name) values (''fotos'', %L)', pg_temp.id(10) || '/' || a || '.jpg')) like '%row-level security%', 'ni en otro torneo';
  assert pg_temp.dice('insert into storage.objects (bucket_id, name) values (''fotos'', ''cualquiera.jpg'')') like '%row-level security%', 'ni suelto';
  antes := public.get_tournament(s) ->> 'album';
  assert jsonb_array_length(public.get_album(s) -> 'photos') = 0, 'a medio subir no se ve';

  perform pg_temp.entra(2);
  assert pg_temp.dice(format('select pg_temp.sube(%L)', a)) like '%row-level security%', 'nadie sube en la reserva de otro';
  assert pg_temp.dice(format('select public.finish_photo(%L)', a)) like '%ya no está%', 'ni la publica';

  perform pg_temp.entra(1);
  perform pg_temp.sube(a);
  perform public.finish_photo(a);
  assert public.get_tournament(s) ->> 'album' <> antes, 'avisa que hay una nueva';
  assert pg_temp.dice(format('insert into storage.objects (bucket_id, name) values (''fotos'', %L)', t || '/' || a || '.jpg')) like '%row-level security%', 'ya publicada no se pisa';
  update storage.objects set metadata = '{}'; get diagnostics n = row_count;
  assert n = 0, 'ni se cambia';

  perform pg_temp.entra(2);
  assert public.get_album(s) -> 'photos' -> 0 @> jsonb_build_object('id', a, 'by', pg_temp.id(1), 'game', pg_temp.id(8), 'match', pg_temp.id(7)), 'la ve otro del torneo';
  assert (select count(*) from storage.objects) = 2, 'y baja los archivos';
  delete from storage.objects; get diagnostics n = row_count;
  assert n = 0 and pg_temp.dice(format('select public.delete_photo(%L)', a)) like 'Solo la borra%', 'pero no la borra';
  assert pg_temp.dice('select * from public.photos') like 'permission denied%', 'la tabla no se lee directo';

  -- De afuera: con cuenta, organizando otro torneo o sin cuenta.
  foreach n in array array[3, 4] loop
    perform pg_temp.entra(n);
    assert public.get_album(s) is null and (select count(*) from storage.objects) = 0, 'de afuera no se ve nada';
    assert pg_temp.dice(format('select public.add_photo(%L, %L)', b, t)) = 'Primero sumate al torneo.', 'ni se sube';
    delete from storage.objects; perform public.delete_photo(a);
  end loop;
  perform pg_temp.entra(null);
  assert (select count(*) from storage.objects) = 0, 'sin cuenta tampoco';
  assert pg_temp.dice(format('select public.get_album(%L)', s)) like 'permission denied%', 'ni la lista';
  assert pg_temp.dice(format('select public.add_photo(%L, %L)', b, t)) like 'permission denied%', 'ni reservar';
  reset role;
  assert (select count(*) from public.photos) = 1 and (select count(*) from storage.objects where bucket_id = 'fotos') = 2, 'nadie de afuera borró';
  -- Con la invitación todavía sin usar se ve la portada, no las fotos.
  insert into public.players (id, tournament_id, name) values (pg_temp.id(5), t, 'F5');
  select code into antes from public.player_invites where player_id = pg_temp.id(5);
  perform pg_temp.entra(null);
  assert public.get_tournament(s, antes) ->> 'invited' is not null and public.get_tournament(s, antes) ->> 'album' is null, 'la invitación sola no muestra la galería';

  -- Se sortea de nuevo: la foto queda, con su juego.
  reset role;
  delete from public.matches where id = pg_temp.id(7);
  assert (select match_id is null and game_id = pg_temp.id(8) from public.photos where id = a), 'la foto sobrevive al partido';

  -- Quien organiza borra cualquiera, primero los archivos.
  perform pg_temp.entra(0);
  assert pg_temp.dice(format('select public.delete_photo(%L)', a)) like 'No se pudo%', 'con archivos no se borra la fila';
  delete from storage.objects where name like '%' || a || '%';
  perform public.delete_photo(a); perform public.delete_photo(a);
  assert jsonb_array_length(public.get_album(s) -> 'photos') = 0, 'borrada';

  -- El tope por persona cuenta también las reservas, y el que llega no afecta a los demás.
  perform pg_temp.entra(1);
  for i in 1..70 loop c := gen_random_uuid(); perform public.add_photo(c, t); end loop;
  assert pg_temp.dice(format('select public.add_photo(%L, %L)', b, t)) like 'No entran más%', 'tope por persona';
  perform public.add_photo(c, t); -- reintentar la última no molesta
  perform pg_temp.entra(2);
  perform public.add_photo(b, t, null, pg_temp.id(8));
  reset role;
  assert (select game_id = pg_temp.id(8) and match_id is null from public.photos where id = b), 'de un juego, sin partido';
  -- El tope de todos, contando otros torneos.
  reset role;
  insert into public.photos (id, tournament_id) select gen_random_uuid(), pg_temp.id(10) from generate_series(1, 429);
  perform pg_temp.entra(2);
  assert pg_temp.dice(format('select public.add_photo(%L, %L)', gen_random_uuid(), t)) like 'La galería está llena%', 'tope de todos';
  -- Las que quedaron a medio subir hace rato, y sin archivos, liberan su lugar.
  reset role;
  update public.photos set created_at = now() - interval '2 hours';
  perform pg_temp.entra(2);
  perform public.add_photo(gen_random_uuid(), t);
  reset role;
  assert (select count(*) from public.photos) = 1, 'se liberaron';
end $$;
