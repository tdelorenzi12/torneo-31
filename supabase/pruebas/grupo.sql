-- El link del grupo: abre a quien lo tiene, deja elegir solo un nombre libre y se puede apagar. Gente inventada.
create function pg_temp.es(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(('00000000-0000-4000-d000-00000000000' || n), ''), true);
  execute 'set local role ' || case when n is null then 'anon' else 'authenticated' end;
end $$;
create function pg_temp.dice(q text) returns text language plpgsql as $$
begin execute q; return 'anduvo'; exception when others then return sqlerrm; end $$;

do $$
declare
  s text := 'grupo-abcdefghjkmn'; o text := 'otro-grupo-abcdefgh'; t uuid; t2 uuid; ajeno uuid; g uuid; code text; nuevo text; propia text; r jsonb;
  ana uuid; beto uuid; caro uuid; dani uuid;
begin
  -- 0 organiza, 1 a 3 son del grupo, 4 no.
  insert into auth.users (id, email) values ('00000000-0000-4000-d000-000000000000', 'duenio@grupo'), ('00000000-0000-4000-d000-000000000001', 'anita.perez@grupo'),
    ('00000000-0000-4000-d000-000000000002', 'xx@grupo'), ('00000000-0000-4000-d000-000000000003', 'yy@grupo'), ('00000000-0000-4000-d000-000000000004', 'zz@grupo');
  insert into public.admins values ('00000000-0000-4000-d000-000000000000');
  perform pg_temp.es(0);
  insert into public.tournaments (slug, name, survey_size) values (s, 'Grupo', 4) returning id into t;
  insert into public.tournaments (slug, name) values (o, 'Otro') returning id into t2;
  insert into public.players (tournament_id, name) values (t2, 'Ajeno') returning id into ajeno;
  insert into public.games (tournament_id, name) values (t, 'Dardos') returning id into g;
  insert into public.players (tournament_id, name) values (t, 'Anita') returning id into ana;
  insert into public.players (tournament_id, name) values (t, 'Beto') returning id into beto;
  insert into public.players (tournament_id, name) values (t, 'Caro') returning id into caro;
  insert into public.players (tournament_id, name) values (t, 'Dani') returning id into dani;
  insert into public.matches (tournament_id, game_id, side_a, side_b) values (t, g, array[ana], array[beto]);
  assert pg_temp.dice(format('insert into public.group_invites (tournament_id, code) values (%L, %L)', t, 'facil')) <> 'anduvo', 'el código no lo elige nadie';
  insert into public.group_invites (tournament_id) values (t) returning group_invites.code into code;
  assert code ~ '^[0-9a-f]{32}$', 'lo pone la base';
  update public.tournaments set opened_at = now(), started_at = now() where id = t;

  perform pg_temp.es(null);
  assert public.get_tournament(s) is null and public.get_tournament(s, repeat('0', 32)) is null, 'sin el código no se ve nada';
  assert public.get_tournament(o, code) is null, 'ni sirve para otro torneo';
  r := public.get_tournament(s, code);
  assert jsonb_array_length(r -> 'players') = 4 and r ->> 'invited' is null and r -> 'group' = '{"guess": null}', 'con el código se elige de la lista';
  assert r -> 'matches' = '[]' and r -> 'news' = '[]' and r -> 'expenses' = '[]' and r ->> 'album' is null, 'pero no se ve el juego, aunque haya empezado';
  assert pg_temp.dice('select * from public.group_invites') <> 'anduvo', 'sin cuenta no se lee el código';

  perform pg_temp.es(1);
  assert (select count(*) from public.group_invites) = 0, 'ni con una cuenta cualquiera';
  assert pg_temp.dice(format('insert into public.group_invites (tournament_id) values (%L)', t2)) <> 'anduvo', 'ni se crea uno';
  assert pg_temp.dice(format('select public.group_open(%L, %L)', t, code)) <> 'anduvo' and pg_temp.dice(format('select public.guess_player(%L)', t)) <> 'anduvo', 'las internas no se llaman desde afuera';
  assert public.get_tournament(s, code) -> 'group' ->> 'guess' = ana::text, 'el mail sugiere quién es';
  assert pg_temp.dice(format('select public.join_tournament(%L, %L, %L)', s, ana, '')) <> 'anduvo', 'sin el código no se suma';
  assert pg_temp.dice(format('select public.join_tournament(%L, null, %L, %L)', s, 'Nuevo', code)) like 'Ese nombre%', 'no se agrega gente';
  assert pg_temp.dice(format('select public.join_tournament(%L, %L, %L, %L)', s, ajeno, '', code)) like 'Ese nombre%', 'ni se elige a alguien de otro torneo';
  assert public.join_tournament(s, ana, 'Ani', code) = ana, 'elige y entra';
  r := public.get_tournament(s, code);
  assert r ->> 'me' = ana::text and r ->> 'group' is null and jsonb_array_length(r -> 'matches') = 1, 'ya adentro ve el torneo';
  assert public.join_tournament(s, beto, '', code) = ana, 'y no ocupa otro lugar';

  perform pg_temp.es(2);
  assert pg_temp.dice(format('select public.join_tournament(%L, %L, %L, %L)', s, ana, '', code)) like 'Ese nombre%', 'un nombre tomado no se elige de nuevo';
  assert (select user_id from public.players where id = ana) is null, 'ni lee las cuentas';

  -- La invitación propia sigue sirviendo y manda sobre lo que se elija.
  perform pg_temp.es(0);
  select i.code into propia from public.player_invites i where player_id = beto;
  update public.players set active = false where id = caro;
  perform pg_temp.es(2);
  assert public.join_tournament(s, dani, '', propia) = beto, 'con la propia entra como dice';
  perform pg_temp.es(3);
  assert pg_temp.dice(format('select public.join_tournament(%L, %L, %L, %L)', s, caro, '', code)) like 'Ese nombre%', 'quien no viene no se elige';

  -- Cambiarlo deja sin efecto el anterior.
  perform pg_temp.es(0);
  delete from public.group_invites where tournament_id = t;
  perform pg_temp.es(3);
  assert public.get_tournament(s, code) is null and pg_temp.dice(format('select public.join_tournament(%L, %L, %L, %L)', s, dani, '', code)) like 'Esa invitación%', 'apagado no abre';
  perform pg_temp.es(0);
  insert into public.group_invites (tournament_id) values (t) returning group_invites.code into nuevo;
  assert nuevo <> code, 'el nuevo es distinto';
  perform pg_temp.es(3);
  assert public.join_tournament(s, dani, '', nuevo) = dani, 'y el nuevo anda';

  -- Entraron todos: ya no abre. Al desvincular a alguien, vuelve a servir para ese lugar.
  perform pg_temp.es(4);
  assert public.get_tournament(s, nuevo) is null, 'con todos adentro el link no muestra nada';
  perform pg_temp.es(0);
  update public.players set user_id = null where id = dani;
  perform pg_temp.es(4);
  assert public.get_tournament(s, nuevo) is not null, 'si se libera un lugar, vuelve a abrir';
  perform pg_temp.es(0);
  update public.tournaments set closed_at = now() where id = t;
  perform pg_temp.es(4);
  assert public.get_tournament(s, nuevo) is null, 'cerrado el torneo, tampoco';
  reset role;
end $$;
