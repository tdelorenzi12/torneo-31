-- Después de todas las migraciones: nada queda abierto por olvido.
do $$
declare bad text;
begin
  select string_agg(relname, ', ') into bad from pg_class
   where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity;
  if bad is not null then raise exception 'Tablas sin RLS: %', bad; end if;

  select string_agg(relname, ', ') into bad from pg_class
   where relnamespace = 'public'::regnamespace and relkind in ('r', 'v', 'm')
     and has_table_privilege('anon', oid, 'select, insert, update, delete');
  if bad is not null then raise exception 'Tablas que se leen o escriben sin cuenta: %', bad; end if;

  select string_agg(proname, ', ') into bad from pg_proc
   where pronamespace = 'public'::regnamespace and prosecdef
     and not coalesce(proconfig::text like '%search_path=%', false);
  if bad is not null then raise exception 'Funciones security definer sin search_path fijo: %', bad; end if;
end $$;
