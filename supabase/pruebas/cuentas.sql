-- Las cuentas compartidas: quién carga, cambia y borra, y qué no se puede guardar. Gente inventada.
create function pg_temp.c(n int) returns uuid language sql as $$ select ('00000000-0000-4000-a000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.soy_c(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(pg_temp.c(n)::text, ''), true);
  execute 'set local role ' || case when n is null then 'anon' else 'authenticated' end;
end $$;
-- Intenta guardar: devuelve el error, 'parecido' o 'guardado'.
create function pg_temp.guarda(p_id int, p_concept text, p_amount numeric, p_paid int, p_kind text, p_shares jsonb, p_seen timestamptz default null, p_again boolean default false) returns text language plpgsql as $$
begin return case when public.save_expense(pg_temp.c(9), pg_temp.c(p_id), p_concept, p_amount, pg_temp.c(p_paid), p_kind, p_shares, p_seen, p_again) is null then 'guardado' else 'parecido' end;
exception when others then return sqlerrm; end $$;
create function pg_temp.entre(variadic p int[]) returns jsonb language sql as $$ select jsonb_object_agg(pg_temp.c(x), 1) from unnest(p) x $$;
create function pg_temp.da(q text) returns text language plpgsql as $$
begin execute q; set constraints all immediate; return 'anduvo'; exception when others then return sqlerrm; end $$;

do $$
declare t uuid := pg_temp.c(9); s text := 'cuentas-abcdefghjkmn'; visto timestamptz; x jsonb;
begin
  -- 0 organiza y juega; 1 a 3 juegan; 5 es de afuera.
  insert into auth.users (id, email) select pg_temp.c(i), i || '@cuentas' from generate_series(0, 5) i;
  insert into public.tournaments (id, owner_id, slug, name) values (t, pg_temp.c(0), s, 'Cuentas');
  insert into public.players (id, tournament_id, name, user_id) select pg_temp.c(i), t, 'C' || i, pg_temp.c(i) from generate_series(0, 3) i;
  for i in 0..3 loop perform pg_temp.soy_c(i); perform public.save_push(s, 'https://fcm.googleapis.com/cuentas' || i, repeat('a', 87), repeat('b', 22), false); end loop;

  perform pg_temp.soy_c(1);
  assert pg_temp.guarda(20, 'Hielo', 100, 1, 'equal', pg_temp.entre(1, 2)) = 'El torneo todavía no empezó.', 'antes de empezar, no';
  perform pg_temp.soy_c(0);
  update public.tournaments set opened_at = now(), started_at = now() where id = t;

  perform pg_temp.soy_c(5);
  assert pg_temp.guarda(20, 'Hielo', 100, 1, 'equal', pg_temp.entre(1, 2)) like 'No sos parte%', 'uno de afuera, no';
  perform pg_temp.soy_c(null);
  assert pg_temp.guarda(20, 'Hielo', 100, 1, 'equal', pg_temp.entre(1, 2)) like 'permission denied%', 'sin cuenta, no';

  -- Cargar por otro, reintentar y no repetir.
  perform pg_temp.soy_c(1);
  assert pg_temp.guarda(20, ' Pizza ', 10000, 2, 'equal', pg_temp.entre(1, 2, 3)) = 'guardado', 'carga un gasto que pagó otro';
  assert pg_temp.guarda(20, 'Pizza', 10000, 2, 'equal', pg_temp.entre(1, 2, 3)) = 'guardado', 'reintentar no falla';
  x := public.get_tournament(s) -> 'expenses';
  assert jsonb_array_length(x) = 1 and x -> 0 ->> 'concept' = 'Pizza' and x -> 0 -> 'shares' = pg_temp.entre(1, 2, 3) and x -> 0 ->> 'created_by' = pg_temp.c(1)::text, 'queda uno solo y lo ve un jugador';
  perform pg_temp.soy_c(3);
  assert pg_temp.guarda(21, 'pizza', 10000, 3, 'equal', pg_temp.entre(1, 2, 3)) = 'parecido', 'el mismo nombre y monto pregunta';
  assert pg_temp.guarda(21, 'Muzza', 10000, 2, 'equal', pg_temp.entre(1, 2, 3)) = 'parecido', 'la misma persona y monto, también';
  assert pg_temp.guarda(21, 'pizza', 10000, 3, 'equal', pg_temp.entre(1, 2, 3), null, true) = 'guardado', 'y si es otro, se carga';
  assert pg_temp.guarda(22, 'Taxi', 9000, 3, 'parts', jsonb_build_object(pg_temp.c(1), 2, pg_temp.c(3), 1)) = 'guardado', 'por partes';
  assert pg_temp.guarda(23, 'Super', 9000, 1, 'exact', jsonb_build_object(pg_temp.c(1), 4000, pg_temp.c(3), 5000)) = 'guardado', 'por montos';

  -- Lo que no cierra no entra.
  assert pg_temp.guarda(30, 'Super', 9001, 3, 'exact', jsonb_build_object(pg_temp.c(1), 4000, pg_temp.c(3), 5000)) = 'Los montos no suman el total.', 'montos que no suman';
  assert pg_temp.guarda(30, 'X', 10.5, 3, 'equal', pg_temp.entre(1)) like 'Ese monto%' and pg_temp.guarda(30, 'X', -5, 3, 'equal', pg_temp.entre(1)) like 'Ese monto%', 'centavos ni negativos';
  assert pg_temp.guarda(30, 'X', 10, 3, 'equal', '{}') like 'Elegí entre%' and pg_temp.guarda(30, 'X', 10, 3, 'equal', pg_temp.entre(1, 5)) like 'Elegí entre%', 'sin nadie o con alguien de afuera';
  assert pg_temp.guarda(30, 'X', 10, 5, 'equal', pg_temp.entre(1)) = 'Elegí quién pagó.', 'pagó alguien de afuera';
  assert pg_temp.guarda(30, 'X', 10, 3, 'equal', jsonb_build_object(pg_temp.c(1), 2)) like 'Revisá%' and pg_temp.guarda(30, 'X', 10, 3, 'parts', jsonb_build_object(pg_temp.c(1), 0)) like 'Revisá%', 'partes raras';
  assert pg_temp.guarda(30, ' ', 10, 3, 'equal', pg_temp.entre(1)) like 'Poné%', 'sin nombre';

  -- Cambiar y borrar: solo quien lo cargó o quien organiza, y sin pisar a otro.
  assert pg_temp.guarda(20, 'Pizza', 1, 3, 'equal', pg_temp.entre(1), now()) like 'Lo puede cambiar%', 'un tercero, no';
  assert pg_temp.da(format('select public.delete_expense(%L)', pg_temp.c(20))) like 'Lo puede borrar%', 'ni lo borra';
  perform pg_temp.soy_c(2);
  visto := (public.get_tournament(s) -> 'expenses' -> 0 ->> 'updated_at')::timestamptz;
  assert pg_temp.guarda(20, 'Pizza', 1, 2, 'equal', pg_temp.entre(1), visto) like 'Lo puede cambiar%', 'haberlo pagado no alcanza para cambiarlo';
  assert pg_temp.da(format('select public.delete_expense(%L)', pg_temp.c(20))) like 'Lo puede borrar%', 'ni para borrarlo';
  perform pg_temp.soy_c(1);
  assert pg_temp.guarda(20, 'Pizzas', 11000, 2, 'equal', pg_temp.entre(1, 2, 3), visto) = 'guardado', 'quien lo cargó lo cambia';
  perform pg_temp.soy_c(0);
  visto := (public.get_tournament(s) -> 'expenses' -> 0 ->> 'updated_at')::timestamptz;
  assert pg_temp.guarda(20, 'Pizzas', 12000, 2, 'equal', pg_temp.entre(1, 2), visto) = 'guardado', 'quien organiza cambia cualquiera';
  x := public.get_tournament(s) -> 'expenses' -> 0;
  assert (x ->> 'amount')::numeric = 12000 and x -> 'shares' = pg_temp.entre(1, 2) and x ->> 'updated_by' = pg_temp.c(0)::text and x ->> 'created_by' = pg_temp.c(1)::text, 'queda lo nuevo, y sigue siendo de quien lo cargó';
  perform pg_temp.soy_c(1);
  assert pg_temp.guarda(20, 'Pizza', 1, 2, 'equal', pg_temp.entre(1), visto) like 'Alguien cambió%', 'con una versión vieja, no pisa';
  assert pg_temp.guarda(31, 'Pizza', 1, 2, 'equal', pg_temp.entre(1), visto) = 'Ese gasto ya se borró.', 'ni revive uno borrado';

  -- Pagos: los anota una de las dos partes, una sola vez, y avisan a la otra.
  assert pg_temp.guarda(40, null, 500, 2, 'payment', jsonb_build_object(pg_temp.c(3), 500)) like 'Un pago lo anota%', 'un tercero no anota pagos';
  assert pg_temp.guarda(40, null, 500, 1, 'payment', jsonb_build_object(pg_temp.c(1), 500)) like 'Un pago es de%', 'ni a uno mismo';
  assert pg_temp.guarda(40, null, 6000, 1, 'payment', jsonb_build_object(pg_temp.c(2), 6000)) = 'guardado', 'quien paga lo anota';
  perform pg_temp.soy_c(2);
  assert pg_temp.guarda(41, null, 6000, 1, 'payment', jsonb_build_object(pg_temp.c(2), 6000)) = 'parecido', 'si quien cobra lo anota también, pregunta';
  reset role;
  assert (select array_agg(p.user_id) from public.push_sends d join public.push_notices a on a.id = d.notice_id join public.push_phones p on p.id = d.phone_id where p.tournament_id = t and a.hash = 'cuentas') = array[pg_temp.c(2)], 'un solo aviso, a quien cobró';
  assert (select title from public.push_notices where hash = 'cuentas') = 'Te pagaron $6.000', 'con el monto';
  perform pg_temp.soy_c(2);
  assert pg_temp.da(format('select public.delete_expense(%L)', pg_temp.c(40))) like 'Lo puede borrar%', 'quien cobró no borra lo que anotó el otro';
  perform pg_temp.soy_c(1);
  perform public.delete_expense(pg_temp.c(40));
  perform public.delete_expense(pg_temp.c(40));
  assert pg_temp.guarda(24, 'Vasos', 700, 1, 'equal', pg_temp.entre(1, 2)) = 'guardado', 'carga otro';
  perform public.delete_expense(pg_temp.c(24));

  -- Nadie escribe por afuera de las funciones, ni se borra a quien está en una cuenta.
  assert pg_temp.da(format('insert into public.expense_shares values (%L, %L, %L, 1)', pg_temp.c(20), t, pg_temp.c(3))) like 'permission denied%', 'las partes no se tocan';
  perform pg_temp.soy_c(0);
  assert pg_temp.da(format('update public.expenses set amount = 1 where id = %L', pg_temp.c(20))) like 'permission denied%', 'ni el dueño por afuera';
  assert pg_temp.da(format('delete from public.players where id = %L', pg_temp.c(3))) like '%violates foreign key%', 'no se borra a quien debe';
  perform public.delete_expense(pg_temp.c(22));
  assert jsonb_array_length(public.get_tournament(s) -> 'expenses') = 3, 'quien organiza borra cualquiera';
  set constraints all deferred;
  delete from public.tournaments where id = t;
  set constraints all immediate;
  reset role;
  assert not exists (select 1 from public.expense_shares where tournament_id = t), 'y borrar el torneo borra todo';
end $$;
