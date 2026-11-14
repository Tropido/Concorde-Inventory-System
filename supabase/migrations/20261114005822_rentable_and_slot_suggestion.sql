-- Picking and put-away pass the same check (docs/BLUEPRINT.md, worker flow): a unit whose grade is
-- provisional or not rentable (D, E, F) is refused. Enforced here so offline replays hit it too.
-- ponytail: the per-client-type rule (Professionnel A–B…) arrives with reservations in Phase 2.

create or replace function private.movement_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.unit;
  cap integer;
  used integer;
begin
  select * into strict u from public.unit where id = new.unit_id for update;
  if u.status in ('transformed', 'written_off') and new.kind <> 'relabel' then
    raise exception 'unit % is %', u.code, u.status using errcode = 'check_violation';
  end if;
  if new.kind in ('put_away', 'pick') and (u.grade_provisional or u.grade > 'C') then
    raise exception 'unit % is not rentable (grade %)', u.code, u.grade::text || case when u.grade_provisional then ', provisional' else '' end
      using errcode = 'check_violation', hint = 'not_rentable';
  end if;
  new.from_location_id := case when new.kind = 'receive' then null else u.location_id end;
  new.server_time := now();
  if new.to_location_id is not null then
    perform private.check_unit_place(new.to_location_id);
    if new.kind in ('put_away', 'move') and new.to_location_id <> u.location_id then
      select l.capacity into cap from public.location l where l.id = new.to_location_id;
      select count(*) into used from public.unit x
       where x.location_id = new.to_location_id and x.status not in ('transformed', 'written_off');
      if cap is not null and used >= cap then
        raise exception 'location is full (%/%)', used, cap using errcode = 'check_violation', hint = 'full';
      end if;
    end if;
  end if;
  if new.kind = 'consume' and coalesce(u.remaining_length_m, 0) < new.quantity then
    raise exception 'only % m left on %', coalesce(u.remaining_length_m, 0), u.code using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- Where to put a unit away: its item type's home slot when there is room, otherwise the fullest slot
-- that already holds only this item type and still has room. Null when nothing fits.
create function public.suggest_slot(p_unit uuid)
returns table (id uuid, code text, free integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with u as (
    select x.item_type_id, x.location_id, t.home_location_id
    from public.unit x join public.item_type t on t.id = x.item_type_id
    where x.id = p_unit
  ),
  fill as (
    select x.location_id, count(*)::integer as n, bool_and(x.item_type_id = (select item_type_id from u)) as same_type
    from public.unit x
    where x.status not in ('transformed', 'written_off')
    group by x.location_id
  )
  select l.id, l.code, l.capacity - coalesce(f.n, 0) as free
  from public.location l
  left join fill f on f.location_id = l.id
  where l.kind = 'slot'
    and l.id <> (select location_id from u)
    and l.capacity - coalesce(f.n, 0) > 0
    and (l.id = (select home_location_id from u) and coalesce(f.same_type, true) or f.same_type)
  order by l.id = (select home_location_id from u) desc, l.capacity - coalesce(f.n, 0) asc, l.code
  limit 1;
$$;

grant execute on function public.suggest_slot(uuid) to authenticated;
