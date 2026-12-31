---
name: migrar
description: Cambiar la base de datos de Boni Day (tablas, permisos, funciones de Supabase). Usar antes de escribir o aplicar cualquier migración.
---
# Cambiar la base

La base real tiene el torneo real. Todo cambio va en un archivo nuevo de `supabase/migrations/`, y aplicarlo necesita el OK del dueño.

## Escribirla
1. Archivo nuevo `AAAAMMDDHHMMSS_nombre.sql`. Nunca editar una migración ya aplicada.
2. Tabla nueva: activar RLS y dar permisos con `grant` solo a quien corresponda. Función `security definer`: `set search_path = ''`, comprobar `auth.uid()` y `revoke execute ... from public`.
3. Que el sitio publicado siga andando con la base nueva: entre una cosa y la otra pasan minutos.
4. Probar lo que no se puede hacer: un archivo en `supabase/pruebas/`, sumado a la lista de `correr.sh`. `controles.sql` ya falla si una tabla queda sin RLS o si una función nueva se puede llamar sin cuenta.
5. Pedirle una revisión al agente `revisor-base` y resolver lo que encuentre.
6. `npm run test:migraciones` corre todas, en orden, en un Postgres local vacío. No prueba con datos ya cargados: si la migración transforma datos, probar eso aparte.

## Aplicarla
1. Con el OK del dueño, anotar cuántas filas hay en cada tabla.
2. Aplicarla y revisar los avisos de seguridad de Supabase. Los de las funciones públicas a propósito están en `CLAUDE.md`.
3. Comparar las filas con las de antes.
4. Ver con qué número quedó registrada (`list_migrations`): la herramienta de Supabase pone la hora en que se aplicó. Renombrar el archivo del repo a ese número.
5. Recién ahí publicar el sitio (`/publicar`).

## La función `avisos`
Se publica aparte con `deploy_edge_function` y el OK del dueño, siempre con `verify_jwt` en false. Antes, comparar lo publicado (`get_edge_function`) con el repo: tienen que ser iguales salvo el cambio.
