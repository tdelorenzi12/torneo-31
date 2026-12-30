-- Lo mínimo de Supabase que usan las migraciones, para correrlas en un Postgres común.
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated;

-- Reemplazos de pg_cron y pg_net: anotan sin hacer nada.
create schema cron;
create table cron.job (jobname text, schedule text, command text);
create function cron.schedule(text, text, text) returns bigint language sql as $$ insert into cron.job values ($1, $2, $3); select 1::bigint $$;
create schema net;
create function net.http_post(url text, body jsonb, timeout_milliseconds int) returns bigint language sql as $$ select 1::bigint $$;
