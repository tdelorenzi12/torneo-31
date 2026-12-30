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
4. `npm run test:migraciones` corre todas, en orden, en un Postgres local vacío. No prueba con datos ya cargados: si la migración transforma datos, probar eso aparte.

## Aplicarla
1. Con el OK del dueño, anotar cuántas filas hay en cada tabla.
2. Aplicarla y revisar los avisos de seguridad de Supabase. Los de las funciones públicas a propósito están en `CLAUDE.md`.
3. Comparar las filas con las de antes.
4. Ver con qué número quedó registrada (`list_migrations`): la herramienta de Supabase pone la hora en que se aplicó. Renombrar el archivo del repo a ese número.
5. Recién ahí publicar el sitio (`/publicar`).

## Pendiente conocido
La inicial figura en la base como `20261229213615` y en el repo como `20261229214000`. Hasta igualarlas, no usar `supabase db push`: intentaría aplicarla otra vez.
