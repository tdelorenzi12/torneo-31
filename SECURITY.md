# Seguridad

Si encontraste una falla, no abras un issue: el repositorio es público. Reportala en privado desde [Security, Report a vulnerability](https://github.com/tdelorenzi12/torneo-31/security/advisories/new). Se revisa solo la versión publicada, que es la de `main`.

No pruebes contra el sitio real, porque ahí hay gente jugando. La app corre completa en una computadora: ver el [README](README.md).

## Cómo está protegida
- El navegador lleva solo la clave pública de Supabase. Quién lee y escribe lo decide la base, con permisos por fila y funciones que comprueban la cuenta.
- El torneo es privado: sin cuenta vinculada o invitación, la base responde lo mismo que si no existiera.
- Las fotos están en un depósito privado y los mails no se muestran a nadie.
- Las pruebas de `supabase/pruebas/` comprueban en cada cambio lo que no se puede hacer.
