-- Offline sync, exceptions and cycle counts (docs/BLUEPRINT.md: Offline, Exceptions, Cycle count).
-- Phones replay scans with the same UUID and the time they were made. A refused replay becomes a
-- scan_exception for the team lead instead of disappearing.

-- Same function as 20261224100000 plus: replays, late scans, missing units, service orders, counts.
create or replace function private.movement_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.unit;
  e public.event;
  rule public.rank_rule;
  cap integer;
  used integer;
  want integer;
  have integer;
  to_missing boolean := exists (select 1 from public.location l where l.id = new.to_location_id and l.code = 'LOC-MISSING');
begin
  select * into strict u from public.unit where id = new.unit_id for update;
  -- A resent scan is a duplicate, whatever the unit's status is by now. Checked under the unit's lock.
  if exists (select 1 from public.movement m where m.id = new.id) then
    raise exception 'movement % already recorded', new.id using errcode = 'unique_violation';
  end if;
  -- A scan synced late must not undo what someone else did to the unit in the meantime.
  if new.client_time < now() - interval '1 minute' and exists (
    select 1 from public.movement m where m.unit_id = u.id and coalesce(m.client_time, m.server_time) > new.client_time
  ) then
    raise exception 'unit % moved after this scan', u.code using errcode = 'check_violation', hint = 'stale';
  end if;
  if u.status in ('transformed', 'written_off') and new.kind <> 'relabel' then
    raise exception 'unit % is %', u.code, u.status using errcode = 'check_violation', hint = 'gone';
  end if;
  new.grade := u.grade;
  new.from_location_id := case when new.kind = 'receive' then null else u.location_id end;
  new.server_time := now();

  if u.status = 'in_service' and new.kind not in ('service_in', 'write_off', 'relabel') and not to_missing then
    raise exception 'unit % is on a service order', u.code using errcode = 'check_violation', hint = 'inService';
  end if;
  if to_missing and not (new.kind = 'count_adjust' and private.can_lead()) then
    raise exception 'only a team lead declares a unit missing' using errcode = 'insufficient_privilege';
  end if;

  if new.kind = 'put_away' and (u.grade_provisional or u.grade > 'C') then
    raise exception 'unit % is not rentable', u.code using errcode = 'check_violation', hint = 'notRentable';
  elsif new.kind = 'pick' then
    if u.status <> 'available' then
      raise exception 'unit % is %', u.code, u.status using errcode = 'check_violation', hint = 'notAvailable';
    end if;
    -- The event row lock makes two phones count the same line one after the other.
    select * into e from public.event where id = new.event_id for update;
    if not found or e.status not in ('reservation', 'picking') then
      raise exception 'event is not open for picking' using errcode = 'check_violation', hint = 'eventClosed';
    end if;
    select r.* into strict rule from public.client c join public.rank_rule r on r.rank = c.rank where c.id = e.client_id;
    if u.grade_provisional then
      raise exception 'grade of % is still provisional', u.code using errcode = 'check_violation', hint = 'provisional';
    end if;
    if u.grade > rule.max_grade then
      raise exception 'unit % is not rentable for this client', u.code using errcode = 'check_violation', hint = 'rankGrade';
    end if;
    if not rule.premium and (select t.premium from public.item_type t where t.id = u.item_type_id) then
      raise exception 'premium item for rank %', rule.rank using errcode = 'check_violation', hint = 'rankPremium';
    end if;
    select l.quantity into want from public.reservation_line l where l.event_id = e.id and l.item_type_id = u.item_type_id;
    if want is null then
      raise exception 'unit % is not on this event', u.code using errcode = 'check_violation', hint = 'wrongType';
    end if;
    select count(*) into have from public.unit x where x.event_id = e.id and x.item_type_id = u.item_type_id;
    if have >= want then
      raise exception 'line already complete (%/%)', have, want using errcode = 'check_violation', hint = 'lineComplete';
    end if;
  elsif new.kind = 'dispatch' then
    if u.status <> 'picked' then
      raise exception 'unit % was not picked', u.code using errcode = 'check_violation', hint = 'notPicked';
    end if;
    new.event_id := u.event_id;
  elsif new.kind = 'return' then
    if u.status <> 'on_event' and not (u.status = 'missing' and u.event_id is not null) then -- a missing unit can still come back
      raise exception 'unit % is not on an event', u.code using errcode = 'check_violation', hint = 'notOnEvent';
    end if;
    new.event_id := u.event_id;
  elsif new.kind = 'service_out' then
    if u.status not in ('available', 'in_inspection') then
      raise exception 'unit % is %', u.code, u.status using errcode = 'check_violation', hint = 'notAvailable';
    end if;
    new.event_id := null;
  elsif new.kind = 'count_adjust' then
    if u.status in ('picked', 'on_event') and not to_missing then
      raise exception 'unit % is %', u.code, u.status using errcode = 'check_violation', hint = 'notAvailable';
    end if;
    new.event_id := case when to_missing then u.event_id end;
  elsif new.kind <> 'consume' then
    new.event_id := null;
  end if;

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
    raise exception 'only % m left on %', coalesce(u.remaining_length_m, 0), u.code using errcode = 'check_violation', hint = 'tooLong';
  end if;
  return new;
end;
$$;

create or replace function private.movement_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  to_missing boolean := exists (select 1 from public.location l where l.id = new.to_location_id and l.code = 'LOC-MISSING');
begin
  update public.unit u set
    location_id = coalesce(new.to_location_id, u.location_id),
    remaining_length_m = case when new.kind = 'consume' then u.remaining_length_m - new.quantity else u.remaining_length_m end,
    -- A unit lost on an event stays linked to it, so the event report keeps charging it.
    event_id = case
      when new.kind in ('pick', 'dispatch') then new.event_id
      when new.kind in ('consume', 'relabel', 'write_off') or to_missing then u.event_id
    end,
    status = case new.kind
      when 'pick' then 'picked'
      when 'dispatch' then 'on_event'
      when 'return' then 'in_inspection'
      when 'service_out' then 'in_service'
      when 'write_off' then 'written_off'
      when 'cut' then 'transformed'
      when 'consume' then u.status
      when 'relabel' then u.status
      -- A count corrects the place, not the state; only a missing unit is found again.
      when 'count_adjust' then case when to_missing then 'missing' when u.status = 'missing' then 'available' else u.status end
      else 'available'
    end::public.unit_status
  where u.id = new.unit_id;

  if new.kind = 'pick' then
    update public.event set status = 'picking' where id = new.event_id and status = 'reservation';
  elsif new.kind = 'dispatch' then
    update public.event set status = 'dispatched' where id = new.event_id and status in ('reservation', 'picking');
  elsif new.kind = 'return' then
    update public.event set status = 'returned' where id = new.event_id and status = 'dispatched';
  end if;
  return new;
end;
$$;

drop policy "workers move" on public.movement;
create policy "workers move" on public.movement for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select private.can_write())
    and (kind not in ('write_off', 'service_out', 'service_in') or (select private.can_lead()))
  );

-- An inspection synced late must not replace a newer one.
create function private.inspection_late()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.unit u where u.id = new.unit_id for update;
  if exists (select 1 from public.inspection i where i.id = new.id) then
    raise exception 'inspection % already recorded', new.id using errcode = 'unique_violation';
  end if;
  if new.client_time < now() - interval '1 minute' and exists (
    select 1 from public.inspection i where i.unit_id = new.unit_id and coalesce(i.client_time, i.created_at) > new.client_time
  ) then
    raise exception 'unit inspected after this one' using errcode = 'check_violation', hint = 'stale';
  end if;
  return new;
end;
$$;
create trigger inspection_a_late before insert on public.inspection -- "a": fires before inspection_before_insert
  for each row execute function private.inspection_late();

-- ---------------------------------------------------------------- exceptions

create table public.scan_exception (
  id uuid primary key default gen_random_uuid(), -- the refused action's own UUID
  kind text not null check (kind in ('sync', 'count')),
  unit_code text not null check (length(unit_code) between 1 and 40),
  detail jsonb not null default '{}' check (jsonb_typeof(detail) = 'object' and pg_column_size(detail) < 4096),
  reason text not null check (length(reason) between 1 and 40), -- key in messages -> errors
  happened_at timestamptz not null default now(),
  reported_by uuid references public.app_user (id) default auth.uid(),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.app_user (id)
);
create index scan_exception_open_idx on public.scan_exception (created_at desc) where resolved_at is null;
create index scan_exception_reported_by_idx on public.scan_exception (reported_by);
create index scan_exception_resolved_by_idx on public.scan_exception (resolved_by);
create trigger audit after insert or update or delete on public.scan_exception for each row execute function private.audit();

alter table public.scan_exception enable row level security;
create policy "staff read" on public.scan_exception for select to authenticated using ((select private.is_staff()));
create policy "workers report" on public.scan_exception for insert to authenticated
  with check (reported_by = (select auth.uid()) and (select private.can_write()));
create policy "leads resolve" on public.scan_exception for update to authenticated
  using ((select private.can_lead())) with check ((select private.can_lead()) and resolved_by = (select auth.uid()));
grant all on public.scan_exception to service_role;
grant select, insert (id, kind, unit_code, detail, reason, happened_at), update (resolved_at, resolved_by) on public.scan_exception to authenticated;

-- ---------------------------------------------------------------- cycle counts

create table public.slot_count (
  id uuid primary key, -- client UUID
  location_id uuid not null references public.location (id),
  result jsonb not null, -- {"expected": n, "missing": [code], "moved": [code], "refused": [{"code", "reason"}]}
  counted_by uuid references public.app_user (id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index slot_count_location_idx on public.slot_count (location_id, created_at desc);
create index slot_count_counted_by_idx on public.slot_count (counted_by);
alter table public.slot_count enable row level security;
create policy "staff read" on public.slot_count for select to authenticated using ((select private.is_staff()));
grant all on public.slot_count to service_role;
grant select on public.slot_count to authenticated; -- written by count_slot only

-- Compares what was scanned in a slot with what the app expects there. Units found here are moved
-- here; units not found, and units that cannot be here, go to the exceptions list.
create function public.count_slot(p_id uuid, p_slot text, p_codes text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  slot uuid;
  expected text[];
  missing text[];
  moved text[] := '{}';
  refused jsonb := '[]';
  c text;
  why text;
  res jsonb;
begin
  if not private.can_write() then
    raise exception 'forbidden' using errcode = 'insufficient_privilege';
  end if;
  select x.result into res from public.slot_count x where x.id = p_id;
  if found then return res; end if;
  select l.id into slot from public.location l where l.code = p_slot and l.kind in ('slot', 'floor') for update;
  if not found or cardinality(p_codes) > 500 then
    raise exception 'unknown slot' using errcode = 'check_violation', hint = 'unknownSlot';
  end if;
  select coalesce(array_agg(u.code order by u.code), '{}') into expected
    from public.unit u where u.location_id = slot and u.status not in ('transformed', 'written_off');
  select coalesce(array_agg(x order by x), '{}') into missing from unnest(expected) x where x <> all (p_codes);

  for c in select distinct x from unnest(p_codes) x where x <> all (expected) order by x loop
    begin
      insert into public.movement (unit_id, kind, to_location_id)
        select u.id, 'count_adjust', slot from public.unit u where u.code = c;
      if not found then
        raise exception 'unknown unit' using errcode = 'check_violation', hint = 'unknownUnit';
      end if;
      moved := moved || c;
    exception when check_violation then
      get stacked diagnostics why = pg_exception_hint;
      why := coalesce(nullif(why, ''), 'failed');
      refused := refused || jsonb_build_object('code', c, 'reason', why);
      insert into public.scan_exception (kind, unit_code, detail, reason) values ('count', left(c, 40), jsonb_build_object('slot', p_slot), why);
    end;
  end loop;
  insert into public.scan_exception (kind, unit_code, detail, reason)
    select 'count', x, jsonb_build_object('slot', p_slot), 'countMissing' from unnest(missing) x
     where not exists (select 1 from public.scan_exception e where e.unit_code = x and e.reason = 'countMissing' and e.resolved_at is null);
  -- Seen again: an earlier "not found" about these units is settled.
  update public.scan_exception e set resolved_at = now(), resolved_by = (select auth.uid())
   where e.unit_code = any (p_codes) and e.reason = 'countMissing' and e.resolved_at is null;

  res := jsonb_build_object('expected', cardinality(expected), 'missing', missing, 'moved', moved, 'refused', refused);
  insert into public.slot_count (id, location_id, result) values (p_id, slot, res);
  return res;
end;
$$;
grant execute on function public.count_slot(uuid, text, text[]) to authenticated;
