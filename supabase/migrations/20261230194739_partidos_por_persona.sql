-- Cambia cuántos partidos por persona tiene un juego y, si ya estaba sorteado, saca y suma partidos en la misma operación.
-- Cuáles, lo decide changeRounds en rules.ts. Corre con los permisos de quien llama: solo el dueño (RLS).
-- p_seen son los partidos con los que se hizo la cuenta: si cambiaron, no se toca nada.
create function public.set_rounds(p_game uuid, p_rounds int, p_seen uuid[], p_remove uuid[], p_add jsonb) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  t public.tournaments;
  n int;
begin
  -- Se frena el torneo para que no se cruce con el primer sorteo.
  select x.* into t from public.tournaments x join public.games g on g.tournament_id = x.id where g.id = p_game for update of x;
  if not found then raise exception 'Ese juego ya no está.'; end if;
  if t.closed_at is not null then raise exception 'El torneo está cerrado.'; end if;
  if (select coalesce(array_agg(id order by id), '{}') from public.matches where game_id = p_game)
     <> (select coalesce(array_agg(id order by id), '{}') from unnest(p_seen) id) then
    raise exception 'Los partidos acaban de cambiar. Fijate cómo quedaron y probá de nuevo.';
  end if;

  delete from public.matches where game_id = p_game and id = any (p_remove) and score_a is null and teams_at is null;
  get diagnostics n = row_count;
  if n <> cardinality(p_remove) then raise exception 'Justo empezó o terminó uno de esos partidos. Fijate cómo quedó y probá de nuevo.'; end if;

  update public.games set rounds = p_rounds where id = p_game;
  insert into public.matches (tournament_id, game_id, side_a, side_b, position)
  select t.id, p_game, x.side_a, x.side_b, x.position
    from jsonb_to_recordset(p_add) as x (side_a uuid[], side_b uuid[], position int);
  update public.tournaments set tiebreak_winner = null where id = t.id and tiebreak_winner is not null;
end;
$$;
revoke execute on function public.set_rounds(uuid, int, uuid[], uuid[], jsonb) from public, anon;
grant execute on function public.set_rounds(uuid, int, uuid[], uuid[], jsonb) to authenticated;
