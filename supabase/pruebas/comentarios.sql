-- Comentarios en las fotos: quién los lee, escribe y borra. Gente inventada.
create function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-4000-8c0e-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.entra(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(pg_temp.id(n)::text, ''), true);
  execute 'set local role ' || case when n is null then 'anon' else 'authenticated' end;
end $$;
create function pg_temp.dice(q text) returns text language plpgsql as $$
begin execute q; return ''; exception when others then return sqlerrm; end $$;
create function pg_temp.comenta(n int, foto int, x text) returns text language sql as $$
  select pg_temp.dice(format('select public.add_comment(%L, %L, %L)', pg_temp.id(n), pg_temp.id(foto), x)) $$;

-- 0 organiza sin jugar; 1 y 2 juegan; 3 organiza y juega otro. La foto 20 es de 1; la 21 está a medio subir.
insert into auth.users (id, email) select pg_temp.id(n), n || '@comentarios' from generate_series(0, 3) n;
insert into public.tournaments (id, owner_id, slug, name) values (pg_temp.id(9), pg_temp.id(0), 'comentarios-abcdefghjkmn', 'Comentarios'), (pg_temp.id(10), pg_temp.id(3), 'otroc-abcdefghjkmn', 'Otro');
insert into public.players (id, tournament_id, name, user_id) select pg_temp.id(n), pg_temp.id(case n when 3 then 10 else 9 end), 'C' || n, pg_temp.id(n) from generate_series(1, 3) n;
insert into public.photos (id, tournament_id, player_id, ready_at) values (pg_temp.id(20), pg_temp.id(9), pg_temp.id(1), now()), (pg_temp.id(21), pg_temp.id(9), pg_temp.id(1), null);

do $$
declare s text := 'comentarios-abcdefghjkmn'; antes text; x jsonb;
begin
  perform pg_temp.entra(1);
  assert pg_temp.comenta(30, 20, 'hola') = 'Esa foto ya no está.', 'antes de abrir no se comenta';
  reset role; update public.tournaments set opened_at = now() where id in (pg_temp.id(9), pg_temp.id(10));

  perform pg_temp.entra(2);
  antes := public.get_tournament(s) ->> 'album';
  assert antes is not null and public.get_album(s) #> '{photos,0,comments}' = '[]', 'sin comentarios';
  assert pg_temp.comenta(30, 20, E'  ¡Qué \n\n foto!  ') = '' and pg_temp.comenta(30, 20, 'reintento') = '', 'comenta en la de otro';
  assert public.get_tournament(s) ->> 'album' <> antes, 'los demás se enteran';
  assert pg_temp.comenta(31, 20, '  ') like 'Escribí%' and pg_temp.comenta(31, 20, repeat('a', 201)) like 'Escribí%' and pg_temp.dice(format('select public.add_comment(%L, %L, null)', pg_temp.id(31), pg_temp.id(20))) like 'Escribí%', 'ni vacío ni larguísimo';
  assert pg_temp.comenta(31, 21, 'hola') = 'Esa foto ya no está.', 'a medio subir no se comenta';
  assert pg_temp.dice('select * from public.photo_comments') like 'permission denied%', 'la tabla no se lee directo';
  assert pg_temp.dice('delete from public.photo_comments') like 'permission denied%', 'ni se escribe';

  -- Quien subió la foto lee y contesta, pero no borra el de otro.
  perform pg_temp.entra(1);
  assert pg_temp.comenta(31, 20, repeat('ñ', 200)) = '', 'comenta en la propia';
  perform public.delete_comment(pg_temp.id(30));
  x := public.get_album(s) #> '{photos,0,comments}';
  assert jsonb_array_length(x) = 2 and x -> 0 @> jsonb_build_object('id', pg_temp.id(30), 'by', pg_temp.id(2), 'text', '¡Qué foto!'), 'en orden, limpio y sin repetir: ' || x;

  -- De afuera: con cuenta, organizando otro torneo, o sin cuenta.
  perform pg_temp.entra(3);
  assert public.get_album(s) is null and pg_temp.comenta(32, 20, 'hola') = 'Esa foto ya no está.', 'de afuera no';
  perform public.delete_comment(pg_temp.id(30));
  perform pg_temp.entra(null);
  assert pg_temp.comenta(32, 20, 'hola') like 'permission denied%' and pg_temp.dice(format('select public.delete_comment(%L)', pg_temp.id(30))) like 'permission denied%', 'sin cuenta tampoco';
  reset role;
  assert (select count(*) from public.photo_comments) = 2, 'nadie de más escribió ni borró';

  -- Borra quien lo escribió, o quien organiza.
  perform pg_temp.entra(2); perform public.delete_comment(pg_temp.id(30));
  reset role; assert (select count(*) from public.photo_comments) = 1, 'borra el suyo';
  perform pg_temp.entra(0); perform public.delete_comment(pg_temp.id(31));
  reset role; assert (select count(*) from public.photo_comments) = 0, 'quien organiza borra cualquiera';

  -- El tope, sin afectar a los demás.
  insert into public.photo_comments (id, photo_id, player_id, body) select gen_random_uuid(), pg_temp.id(20), pg_temp.id(1), 'x' from generate_series(1, 500);
  perform pg_temp.entra(1); assert pg_temp.comenta(34, 20, 'uno más') like 'No entran más%', 'tope por persona';
  reset role; delete from public.photo_comments;

  -- Si se va el jugador queda lo que dijo; si se borra la foto, no.
  perform pg_temp.entra(2); perform pg_temp.comenta(33, 20, 'chau'); reset role;
  delete from public.players where id = pg_temp.id(2);
  assert (select player_id is null from public.photo_comments where id = pg_temp.id(33)), 'queda sin nombre';
  delete from public.photos where id = pg_temp.id(20);
  assert not exists (select 1 from public.photo_comments), 'se van con la foto';
end $$;
