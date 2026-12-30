-- El dibujo de cada juego, si el organizador eligió uno. Vacío: la app lo adivina por el nombre.
alter table public.games add column icon text check (icon ~ '^[a-z]{1,20}$');
