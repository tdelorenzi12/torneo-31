#!/usr/bin/env bash
# Corre todas las migraciones, en orden, en una base local vacía que se borra al terminar.
set -euo pipefail
cd "$(dirname "$0")/../.."
unset DATABASE_URL PGHOSTADDR PGSERVICE PGDATABASE
export PGHOST="${PGHOST:-localhost}" PGUSER="${PGUSER:-postgres}" PGOPTIONS="--client-min-messages=warning"
case "$PGHOST" in localhost|127.0.0.1|/*) ;; *) echo "Solo corre contra un Postgres local, no $PGHOST" >&2; exit 1 ;; esac

db="migraciones_$$"
createdb "$db"
trap 'dropdb --if-exists "$db"' EXIT
for f in supabase/pruebas/base.sql supabase/migrations/*.sql supabase/pruebas/controles.sql supabase/pruebas/privado.sql supabase/pruebas/grupo.sql supabase/pruebas/resultados.sql supabase/pruebas/fotos.sql supabase/pruebas/abrir.sql supabase/pruebas/cuentas.sql supabase/pruebas/partidos.sql supabase/pruebas/votos.sql supabase/pruebas/novedades.sql supabase/pruebas/comentarios.sql; do
  echo "$f"
  psql -d "$db" -qXv ON_ERROR_STOP=1 --single-transaction -f "$f" >/dev/null
done
echo "Migraciones bien"
