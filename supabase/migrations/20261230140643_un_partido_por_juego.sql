-- Cada juego se juega una sola vez por persona. Los juegos ya sorteados quedan como están.
alter table public.games alter column rounds set default 1;
update public.games g set rounds = 1
 where rounds <> 1 and not exists (select 1 from public.matches m where m.game_id = g.id);
