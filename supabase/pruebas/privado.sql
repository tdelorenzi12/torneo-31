-- El torneo es privado: qué puede cada uno, con gente inventada, entrando como lo hace la app.
create function pg_temp.soy(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  execute 'set local role ' || case when p_user is null then 'anon' else 'authenticated' end;
end $$;
create function pg_temp.falla(p_sql text) returns boolean language plpgsql as $$
begin execute p_sql; return false; exception when others then return true; end $$;

do $$
declare
  duenio uuid; ana uuid; intruso uuid;
  s text := 'privado-abcdefghjkmn'; t uuid; p uuid; q uuid; code text; code2 text; viejo text;
begin
  insert into auth.users (email) values ('duenio@prueba.local') returning id into duenio;
  insert into auth.users (email) values ('ana@prueba.local') returning id into ana;
  insert into auth.users (email) values ('intruso@prueba.local') returning id into intruso;
  insert into public.admins values (duenio);

  perform pg_temp.soy(duenio);
  insert into public.tournaments (slug, name) values (s, 'Privado') returning id into t;
  insert into public.players (tournament_id, name) values (t, 'Ana') returning id into p;
  insert into public.players (tournament_id, name) values (t, 'Beto') returning id into q;
  perform public.save_expense(t, gen_random_uuid(), 'Carbón', 100, p, 'equal', jsonb_build_object(p, 1), null, false);
  assert jsonb_array_length(public.get_tournament(s) -> 'expenses') = 1, 'el dueño ve los gastos';
  select i.code into code from public.player_invites i where player_id = p;
  select i.code into code2 from public.player_invites i where player_id = q;
  assert code ~ '^[0-9a-f]{32}$' and code <> code2, 'el dueño ve un código distinto por jugador';

  perform pg_temp.soy(null);
  assert public.get_tournament(s) is null, 'sin cuenta no se ve el torneo';
  assert public.get_tournament(s, 'cualquiera') is null, 'un código inventado no abre';
  assert public.get_tournament(s, code) ->> 'invited' = p::text, 'la invitación abre y dice de quién es';
  assert public.get_tournament(s, code) -> 'expenses' = '[]', 'pero no trae los gastos';
  assert public.get_photos(s) = '{}', 'sin cuenta no se ven fotos';
  assert pg_temp.falla('select * from public.player_invites'), 'sin cuenta no se leen códigos';
  assert pg_temp.falla(format('select public.push_info(%L)', s)), 'sin cuenta no hay avisos';

  perform pg_temp.soy(intruso);
  assert public.get_tournament(s) is null, 'una cuenta cualquiera no ve el torneo';
  assert public.get_photos(s) = '{}' and public.push_info(s) is null, 'ni las fotos ni los avisos';
  assert (select count(*) from public.player_invites) = 0, 'ni los códigos';
  assert pg_temp.falla(format('select public.join_tournament(%L, %L, %L)', s, p, 'X')), 'no se suma eligiendo a alguien';
  assert pg_temp.falla(format('select public.join_tournament(%L, null, %L)', s, 'X')), 'ni como uno nuevo';
  assert pg_temp.falla(format('select public.save_push(%L, %L, %L, %L, false)', s, 'https://fcm.googleapis.com/x', repeat('a', 87), repeat('a', 22))), 'ni recibe avisos';
  assert pg_temp.falla(format('select public.is_member(%L)', t)), 'las funciones internas no se llaman desde afuera';
  assert pg_temp.falla(format('select public.invited_player(%L, %L)', t, code)), 'ninguna de las dos';

  -- La invitación manda: aunque pida ser otro, entra como quien dice el código.
  perform pg_temp.soy(ana);
  assert public.join_tournament(s, q, '', code) = p, 'Ana entra como Ana';
  assert public.get_tournament(s) ->> 'me' = p::text and public.get_tournament(s, code2) ->> 'invited' is null, 'ya adentro, no necesita código';
  assert public.join_tournament(s, null, '', code2) = p, 'y no ocupa el lugar de otro';
  assert public.push_info(s) is not null, 'y puede activar los avisos';
  assert public.get_tournament(s) -> 'expenses' = '[]' and (select count(*) from public.expenses) = 0, 'los gastos no le llegan hasta que empieza';

  perform pg_temp.soy(intruso);
  assert public.get_tournament(s, code) is null, 'una invitación usada no abre';
  assert pg_temp.falla(format('select public.join_tournament(%L, null, %L, %L)', s, 'X', code)), 'ni sirve para sumarse';

  viejo := code;
  perform pg_temp.soy(duenio);
  update public.players set user_id = null where id = p;
  select i.code into code from public.player_invites i where player_id = p;
  assert code <> viejo, 'al desvincular cambia el código';
  perform pg_temp.soy(ana);
  assert public.get_tournament(s) is null and public.get_tournament(s, viejo) is null, 'la cuenta desvinculada queda afuera';
  assert public.get_tournament(s, code) is not null, 'y vuelve con la nueva';

  perform pg_temp.soy(duenio);
  assert public.join_tournament(s, q, '') = q, 'el dueño se suma sin invitación';
  reset role;
end $$;
