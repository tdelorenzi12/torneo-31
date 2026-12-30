-- Cuando un resultado queda firme les llega a todos los del torneo cómo salió.
-- Firme: lo confirmó el otro lado, lo definió un tercero o lo cargó quien organiza sin jugar. Igual que announced() en rules.ts.
-- Va en un disparador para que valga por cualquier camino, sin tocar record_result ni confirm_result.
create function public.announce_result() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_fixed boolean := old.score_a is not null and coalesce(old.review not in ('pending', 'disputed'), true);
begin
  if v_fixed and old.score_a = new.score_a and old.score_b = new.score_b then return null; end if;
  perform public.push_people(new.tournament_id,
    array(
      select user_id from public.players where tournament_id = new.tournament_id and active and user_id is not null
        -- Cuando define un tercero, record_result ya les avisa a los que jugaron.
        and not (new.review is not distinct from 'ruled' and id = any (new.side_a || new.side_b) and user_id is distinct from auth.uid())
      union select owner_id from public.tournaments t where id = new.tournament_id
        and not exists (select 1 from public.players p where p.tournament_id = t.id and p.user_id = t.owner_id)
    ),
    case when v_fixed then 'Resultado corregido: ' else 'Resultado de ' end || (select name from public.games where id = new.game_id),
    public.told_result(new, new.score_a, new.score_b) || '.', 'partido/' || new.id);
  return null;
exception when others then
  -- Un aviso que falla nunca impide guardar un resultado.
  raise warning 'No se pudo anunciar: %', sqlerrm;
  return null;
end;
$$;
revoke execute on function public.announce_result() from public, anon, authenticated;

create trigger announce_result after update of score_a, score_b, review on public.matches
  for each row when (new.score_a is not null and new.score_b is not null and coalesce(new.review not in ('pending', 'disputed'), true))
  execute function public.announce_result();
