-- Avisos al celular. La base sabe qué hay que mandar y a quién; la función `avisos` solo vacía esa cola.
-- Un reloj (pg_cron) revisa cada minuto de la noche del 31 y la despierta. Las horas van en UTC: medianoche acá son las 03:00.
-- En un Postgres común, como el de las pruebas, esas extensiones no existen y base.sql pone reemplazos.
do $$ begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then create extension if not exists pg_cron; end if;
  if exists (select from pg_available_extensions where name = 'pg_net') then create extension if not exists pg_net; end if;
end $$;

-- Un celular que aceptó recibir avisos. No hace falta tener cuenta: alcanza con el link del torneo.
create table public.push_phones (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,40}$'),
  created_at timestamptz not null default now()
);
create index on public.push_phones (tournament_id);

-- Qué se manda y cuándo. Pasado `until` ya no se manda: "faltan 5 minutos" no puede llegar a las 12.
-- Sin `at` no tiene hora: es el saludo que recibe cada uno al activar los avisos.
create table public.push_notices (
  id text primary key, at timestamptz, until timestamptz, title text not null, body text not null
);
insert into public.push_notices (id, at, until, title, body) values
  ('hola', null, null, '¡Listo, Apóstol! 🎉', 'Así te van a llegar los avisos. El 31 a las 23:30 arranca la cuenta para el 2027.'),
  ('media-hora', '2027-01-01 02:30Z', '2027-01-01 02:35Z', 'Ya se viene, Apóstoles 🎆', 'Media hora para el 2027. Vayan enfriando el brindis, que este año lo cierran los Apóstoles del Chichi.'),
  ('quince', '2027-01-01 02:45Z', '2027-01-01 02:50Z', 'Faltan 15 minutos ✨', 'Prepárense, Apóstoles del Chichi: larguen el partido, busquen una copa y vayan juntando a todos.'),
  ('cinco', '2027-01-01 02:55Z', '2027-01-01 02:59Z', '¡5 minutos, Apóstoles! 🥂', 'Copas llenas y todos juntos. Abran la app, que la cuenta regresiva la hacemos entre todos.'),
  ('feliz', '2027-01-01 03:00Z', '2027-01-01 09:00Z', '¡Feliz año, Apóstoles del Chichi! 🎆', 'Les deseo un 2027 próspero, con salud, amigos y mucha magia. ¡Salud, pibes, y a abrazarse fuerte! 🥂✨');

create table public.push_sends (
  phone_id uuid not null references public.push_phones (id) on delete cascade,
  notice_id text not null references public.push_notices (id) on delete cascade,
  queued_at timestamptz not null default now(), claimed_at timestamptz, done_at timestamptz,
  tries int not null default 0, status int,
  primary key (phone_id, notice_id)
);
create index on public.push_sends (notice_id);

-- Las claves con que se firman los avisos. Las crea la función la primera vez; la privada no sale de acá.
create table public.push_key (id boolean primary key default true check (id), public text not null, private text not null);

-- Sin políticas a propósito: se entra solo por las funciones de abajo.
alter table public.push_phones enable row level security;
alter table public.push_notices enable row level security;
alter table public.push_sends enable row level security;
alter table public.push_key enable row level security;
revoke all on public.push_phones, public.push_notices, public.push_sends, public.push_key from anon, authenticated;

-- Despierta a la función. No lleva clave ni datos: llamarla de más solo repasa una cola vacía.
create function public.push_wake() returns void
language sql security definer set search_path = ''
as $$ select net.http_post(url := 'https://qykepftvznrzrbtskgqt.supabase.co/functions/v1/avisos', body := '{}'::jsonb, timeout_milliseconds := 20000); $$;

-- Un minuto del reloj: anota lo que toca ahora y despierta a la función si queda algo por mandar.
-- Quien activó los avisos después de la hora de uno no lo recibe atrasado.
create function public.push_tick() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.push_sends (phone_id, notice_id)
  select p.id, n.id from public.push_notices n join public.push_phones p on p.created_at <= n.at
   where now() >= n.at and now() < n.until
  on conflict do nothing;
  if exists (select 1 from public.push_sends s join public.push_notices n on n.id = s.notice_id
              where s.done_at is null and s.tries < 6 and now() < coalesce(n.until, s.queued_at + interval '10 minutes')) then
    perform public.push_wake();
  end if;
end;
$$;

-- Lo que hay para mandar. Al entregarlo queda tomado, así dos llamadas juntas no lo mandan dos veces;
-- si quien lo tomó no avisa cómo le fue, a los 50 segundos se puede volver a tomar.
create function public.push_claim() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_items jsonb;
begin
  with due as (
    select s.phone_id, s.notice_id, coalesce(n.until, s.queued_at + interval '10 minutes') as until
      from public.push_sends s join public.push_notices n on n.id = s.notice_id
     where s.done_at is null and s.tries < 6 and (s.claimed_at is null or s.claimed_at < now() - interval '50 seconds')
       and now() < coalesce(n.until, s.queued_at + interval '10 minutes')
     for update of s skip locked
  ), taken as (
    update public.push_sends s set claimed_at = now(), tries = s.tries + 1
      from due where s.phone_id = due.phone_id and s.notice_id = due.notice_id
    returning s.phone_id, s.notice_id, due.until
  )
  select coalesce(jsonb_agg(jsonb_build_object('phone', p.id, 'notice', n.id, 'endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth,
           'title', n.title, 'body', n.body, 'ttl', greatest(1, extract(epoch from taken.until - now())::int),
           'url', '/t/' || t.slug || case n.id when 'feliz' then '#feliz' else '' end)), '[]')
    into v_items
    from taken join public.push_phones p on p.id = taken.phone_id join public.push_notices n on n.id = taken.notice_id
    join public.tournaments t on t.id = p.tournament_id;
  return jsonb_build_object('key', (select jsonb_build_object('public', k.public, 'private', k.private) from public.push_key k), 'items', v_items);
end;
$$;

-- Cómo salió cada envío. 404 y 410 quieren decir que ese celular ya no quiere avisos.
create function public.push_report(p_results jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.push_sends s set status = r.status, claimed_at = null, done_at = case when r.status between 200 and 299 then now() end
    from jsonb_to_recordset(p_results) as r (phone uuid, notice text, status int)
   where s.phone_id = r.phone and s.notice_id = r.notice;
  delete from public.push_phones p using jsonb_to_recordset(p_results) as r (phone uuid, status int) where p.id = r.phone and r.status in (404, 410);
end;
$$;

-- Guarda las claves si todavía no hay. Cambiarlas dejaría sin avisos a quienes ya los activaron.
create function public.push_set_key(p_public text, p_private text) returns void
language sql security definer set search_path = ''
as $$ insert into public.push_key (public, private) values (p_public, p_private) on conflict do nothing; $$;

-- Lo que necesita el celular para activarlos, y cuántos ya lo hicieron.
create function public.push_info(p_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('key', (select k.public from public.push_key k),
    'phones', (select count(*) from public.push_phones p where p.tournament_id = t.id))
    from public.tournaments t where t.slug = p_slug;
$$;

-- Anota este celular. Con p_hello manda enseguida un aviso de prueba, como mucho cada 15 segundos.
create function public.save_push(p_slug text, p_endpoint text, p_p256dh text, p_auth text, p_hello boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_tournament uuid;
  v_phone uuid;
begin
  -- El bloqueo hace que el límite de abajo valga también si entran muchos juntos.
  select id into v_tournament from public.tournaments where slug = p_slug for update;
  if not found then raise exception 'No encontramos este torneo.'; end if;
  -- Solo los servicios de avisos de los navegadores: si no, se podría hacer que la función llame a cualquier lado.
  if p_endpoint !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/' then
    raise exception 'Este navegador no puede recibir avisos.';
  end if;
  select id into v_phone from public.push_phones where endpoint = p_endpoint;
  if v_phone is null and (select count(*) from public.push_phones where tournament_id = v_tournament) >= 100 then
    raise exception 'Ya hay demasiados celulares con avisos.';
  end if;
  insert into public.push_phones (tournament_id, endpoint, p256dh, auth) values (v_tournament, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set tournament_id = excluded.tournament_id, p256dh = excluded.p256dh, auth = excluded.auth
  returning id into v_phone;
  if p_hello then
    insert into public.push_sends (phone_id, notice_id) values (v_phone, 'hola')
    on conflict (phone_id, notice_id) do update set queued_at = now(), claimed_at = null, done_at = null, tries = 0, status = null
      where public.push_sends.queued_at < now() - interval '15 seconds';
    if found then perform public.push_wake(); end if;
  end if;
end;
$$;

revoke execute on function public.push_wake(), public.push_tick(), public.push_claim(), public.push_report(jsonb), public.push_set_key(text, text),
  public.push_info(text), public.save_push(text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.push_info(text), public.save_push(text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.push_claim(), public.push_report(jsonb), public.push_set_key(text, text) to service_role;

-- De 23:00 a 00:59 de esa noche, cada minuto. Los avisos ya mandados no se repiten.
select cron.schedule('avisos-ano-nuevo', '* 2-3 1 1 *', 'select public.push_tick()');
