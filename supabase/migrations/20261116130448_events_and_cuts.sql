-- Phases 2–3: clients, events, reservation lines, pick / dispatch / return tied to an event,
-- damage decisions, inspection photos, and cutting a material piece into children.
-- Refusals carry a hint that is the app's error-message key (messages/*.json → errors).

create type public.client_type as enum ('particulier', 'particulier_plus', 'professionnel');
create type public.event_status as enum ('reservation', 'picking', 'dispatched', 'returned', 'closed', 'cancelled');

create table public.client (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 160),
  type public.client_type not null default 'particulier',
  phone text check (length(phone) <= 40),
  external_id text unique, -- Rent for Events client, for the later sync
  created_at timestamptz not null default now()
);

create sequence public.event_code_seq;

-- shortcut: one reservation per event, so its deposit lives on the event; split when the website sends several.
create table public.event (
  id uuid primary key default gen_random_uuid(),
  code text not null unique, -- EVT-2026-001, generated
  client_id uuid not null references public.client (id),
  name text not null check (length(name) between 1 and 160),
  kind text not null default 'wedding' check (kind in ('wedding', 'concert', 'sport', 'corporate', 'other')),
  venue text check (length(venue) <= 160),
  city text check (length(city) <= 80),
  out_date date not null,
  event_date date not null,
  return_date date not null,
  status public.event_status not null default 'reservation',
  deposit_tnd numeric(12, 3) not null default 0 check (deposit_tnd >= 0),
  deposit_received_at date,
  deposit_deducted_tnd numeric(12, 3) check (deposit_deducted_tnd >= 0), -- set when the manager closes the event
  created_by uuid references public.app_user (id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (out_date <= event_date and event_date <= return_date)
);
create index event_client_id_idx on public.event (client_id);
create index event_created_by_idx on public.event (created_by);
create index event_dates_idx on public.event (out_date, return_date);

create function private.event_code()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  new.code := format('EVT-%s-%s', to_char(now(), 'YYYY'), lpad(nextval('public.event_code_seq')::text, 3, '0'));
  return new;
end;
$$;
create trigger event_code before insert on public.event for each row execute function private.event_code();

-- shortcut: lines are item types with a quantity; kits and reserved-by-unit lines come later.
create table public.reservation_line (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.event (id),
  item_type_id uuid not null references public.item_type (id),
  quantity integer not null check (quantity > 0),
  unique (event_id, item_type_id)
);
create index reservation_line_item_type_id_idx on public.reservation_line (item_type_id);

-- The manager's decision on one damaged or missing unit of an event. The estimate itself is
-- computed from the dispatch snapshot and the inspection, so it is never stale.
create table public.damage_record (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.event (id),
  unit_id uuid not null references public.unit (id),
  charged_tnd numeric(12, 3) check (charged_tnd >= 0),
  waived boolean not null default false,
  decided_by uuid references public.app_user (id) default auth.uid(),
  decided_at timestamptz not null default now(),
  unique (event_id, unit_id)
);
create index damage_record_unit_id_idx on public.damage_record (unit_id);
create index damage_record_decided_by_idx on public.damage_record (decided_by);

alter table public.unit add column event_id uuid references public.event (id); -- while picked or on the event
alter table public.unit add column is_offcut boolean not null default false;
create index unit_event_id_idx on public.unit (event_id) where event_id is not null;

alter table public.movement add column event_id uuid references public.event (id);
alter table public.movement add column grade public.grade; -- the unit's grade at that moment (dispatch snapshot)
create index movement_event_id_idx on public.movement (event_id) where event_id is not null;

alter table public.inspection add column event_id uuid references public.event (id);
create index inspection_event_id_idx on public.inspection (event_id) where event_id is not null;

-- ---------------------------------------------------------------- movements

create or replace function private.movement_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.unit;
  e public.event;
  ctype public.client_type;
  cap integer;
  used integer;
  want integer;
  have integer;
begin
  select * into strict u from public.unit where id = new.unit_id for update;
  if u.status in ('transformed', 'written_off') and new.kind <> 'relabel' then
    raise exception 'unit % is %', u.code, u.status using errcode = 'check_violation', hint = 'gone';
  end if;
  new.grade := u.grade;
  new.from_location_id := case when new.kind = 'receive' then null else u.location_id end;
  new.server_time := now();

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
    select c.type into ctype from public.client c where c.id = e.client_id;
    -- Rentable grades per client type (open question in the blueprint): professionals A–B, others A–C.
    if u.grade_provisional or u.grade > (case when ctype = 'professionnel' then 'B' else 'C' end)::public.grade then
      raise exception 'unit % is not rentable for this client', u.code using errcode = 'check_violation', hint = 'notRentable';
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
    if u.status <> 'on_event' then
      raise exception 'unit % is not on an event', u.code using errcode = 'check_violation', hint = 'notOnEvent';
    end if;
    new.event_id := u.event_id;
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
begin
  update public.unit u set
    location_id = coalesce(new.to_location_id, u.location_id),
    remaining_length_m = case when new.kind = 'consume' then u.remaining_length_m - new.quantity else u.remaining_length_m end,
    event_id = case
      when new.kind in ('pick', 'dispatch') then new.event_id
      when new.kind in ('consume', 'relabel') then u.event_id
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

-- ---------------------------------------------------------------- inspections

create or replace function private.inspection_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  u public.unit;
  dropped boolean;
begin
  select * into strict u from public.unit where id = new.unit_id for update;
  new.grade_before := u.grade;
  new.created_at := now();
  -- A return inspection belongs to the event the unit just came back from.
  new.event_id := case when u.status = 'in_inspection' then (
    select m.event_id from public.movement m where m.unit_id = u.id and m.kind = 'return' order by m.server_time desc limit 1
  ) end;
  dropped := new.grade_after > new.grade_before;
  if (dropped or cardinality(new.damage_tags) > 0) and cardinality(new.photos) = 0 then
    raise exception 'a photo is required when the grade drops or damage is tagged' using errcode = 'check_violation', hint = 'needPhoto';
  end if;
  if (new.grade_after = new.grade_before and cardinality(new.damage_tags) = 0) or private.can_lead() then
    new.review_status := 'approved';
    new.reviewer_id := case when private.can_lead() then (select auth.uid()) end;
    new.reviewed_at := now();
  else
    new.review_status := 'provisional';
  end if;
  return new;
end;
$$;

-- Returned units that nobody has inspected since they came back.
create view public.inspection_queue with (security_invoker = true) as
select u.id as unit_id, r.server_time as returned_at, r.event_id
from public.unit u
cross join lateral (
  select m.server_time, m.event_id from public.movement m
  where m.unit_id = u.id and m.kind = 'return' order by m.server_time desc limit 1
) r
where u.status = 'in_inspection'
  and not exists (select 1 from public.inspection i where i.unit_id = u.id and i.created_at >= r.server_time);

-- Stock per item type. "rentable" is every unit that could go out on some date (grade A–C, confirmed),
-- wherever it is now; reservations on overlapping dates are subtracted by lib/availability.ts.
create view public.item_stock with (security_invoker = true) as
select t.id as item_type_id,
  (count(u.id) filter (where u.status not in ('transformed', 'written_off')))::integer as total,
  (count(u.id) filter (where u.status not in ('transformed', 'written_off', 'missing', 'in_service')
                         and not u.grade_provisional and u.grade <= 'C'))::integer as rentable,
  (count(u.id) filter (where u.status in ('picked', 'on_event')))::integer as out_now
from public.item_type t
left join public.unit u on u.item_type_id = t.id
group by t.id;

create view public.event_progress with (security_invoker = true) as
select e.id as event_id,
  (select coalesce(sum(l.quantity), 0) from public.reservation_line l where l.event_id = e.id)::integer as reserved,
  ((select count(*) from public.unit u where u.event_id = e.id)
   + (select count(distinct m.unit_id) from public.movement m where m.event_id = e.id and m.kind = 'return'))::integer as picked,
  (select count(distinct m.unit_id) from public.movement m where m.event_id = e.id and m.kind = 'dispatch')::integer as dispatched,
  (select count(distinct m.unit_id) from public.movement m where m.event_id = e.id and m.kind = 'return')::integer as returned
from public.event e;

-- ---------------------------------------------------------------- cutting

-- Turns one material piece into smaller pieces in a single transaction: the parent becomes
-- "transformed", each child points to it. p_id is the phone's UUID for the action (a replay fails
-- on the duplicate movement id and changes nothing). Runs as the caller: RLS and grants apply.
-- p_children: [{"item_type_id": uuid, "length_mm": int, "width_mm": int, "grade": "A", "qty": int, "offcut": bool}]
create function public.cut_unit(p_id uuid, p_parent uuid, p_children jsonb)
returns setof text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  parent public.unit;
  parent_type public.item_type;
  workshop uuid;
  c record;
  area bigint := 0;
begin
  select * into parent from public.unit where id = p_parent;
  if not found then
    raise exception 'unknown unit' using errcode = 'check_violation', hint = 'unknownUnit';
  end if;
  select * into parent_type from public.item_type where id = parent.item_type_id;
  if parent_type.tracking_mode <> 'material' then
    raise exception 'only material pieces can be cut' using errcode = 'check_violation', hint = 'notMaterial';
  end if;
  if parent.grade_provisional then
    raise exception 'grade is still provisional' using errcode = 'check_violation', hint = 'provisional';
  end if;
  if parent.status not in ('available', 'in_inspection') then
    raise exception 'unit is %', parent.status using errcode = 'check_violation', hint = 'notAvailable';
  end if;
  select coalesce(sum((x.length_mm::bigint) * x.width_mm * x.qty), 0) into area
    from jsonb_to_recordset(p_children) as x (length_mm integer, width_mm integer, qty integer);
  if jsonb_array_length(p_children) = 0
     or area > coalesce(parent.length_mm, parent_type.length_mm, 0)::bigint * coalesce(parent.width_mm, parent_type.width_mm, 0) then
    raise exception 'children do not fit in the parent' using errcode = 'check_violation', hint = 'tooBig';
  end if;

  insert into public.movement (id, unit_id, kind, note) values (p_id, p_parent, 'cut', null);
  select id into strict workshop from public.location where code = 'LOC-WORKSHOP';
  for c in
    select * from jsonb_to_recordset(p_children)
      as x (item_type_id uuid, length_mm integer, width_mm integer, grade public.grade, qty integer, offcut boolean)
  loop
    if c.qty not between 1 and 50 or not exists (
      select 1 from public.item_type t where t.id = c.item_type_id and t.tracking_mode = 'material'
    ) then
      raise exception 'invalid child piece' using errcode = 'check_violation', hint = 'failed';
    end if;
    return query
      insert into public.unit (item_type_id, parent_unit_id, length_mm, width_mm, thickness_mm, grade, location_id, is_offcut)
      select c.item_type_id, p_parent, c.length_mm, c.width_mm, coalesce(parent.thickness_mm, parent_type.thickness_mm),
             coalesce(c.grade, 'B'), workshop, coalesce(c.offcut, false)
      from generate_series(1, c.qty)
      returning code;
  end loop;
end;
$$;

-- ---------------------------------------------------------------- inspection photos

insert into storage.buckets (id, name, public) values ('inspections', 'inspections', false);
create policy "staff read inspection photos" on storage.objects for select to authenticated
  using (bucket_id = 'inspections' and (select private.is_staff()));
create policy "workers add inspection photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'inspections' and (select private.can_write()));

-- ---------------------------------------------------------------- audit, RLS, grants

create trigger audit after insert or update or delete on public.client for each row execute function private.audit();
create trigger audit after insert or update or delete on public.event for each row execute function private.audit();
create trigger audit after insert or update or delete on public.reservation_line for each row execute function private.audit();
create trigger audit after insert or update or delete on public.damage_record for each row execute function private.audit();

alter table public.client enable row level security;
alter table public.event enable row level security;
alter table public.reservation_line enable row level security;
alter table public.damage_record enable row level security;

create policy "staff read" on public.client for select to authenticated using ((select private.is_staff()));
create policy "staff read" on public.event for select to authenticated using ((select private.is_staff()));
create policy "staff read" on public.reservation_line for select to authenticated using ((select private.is_staff()));
create policy "staff read" on public.damage_record for select to authenticated using ((select private.is_staff()));

create policy "managers insert" on public.client for insert to authenticated with check ((select private.can_manage()));
create policy "managers update" on public.client for update to authenticated
  using ((select private.can_manage())) with check ((select private.can_manage()));
create policy "managers insert" on public.event for insert to authenticated with check ((select private.can_manage()));
create policy "managers update" on public.event for update to authenticated
  using ((select private.can_manage())) with check ((select private.can_manage()));
create policy "managers insert" on public.damage_record for insert to authenticated with check ((select private.can_manage()));
create policy "managers update" on public.damage_record for update to authenticated
  using ((select private.can_manage())) with check ((select private.can_manage()));

-- Lines can change only while nothing has left the warehouse.
create function private.event_open(p_event uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.event e where e.id = p_event and e.status in ('reservation', 'picking')); $$;

create policy "managers insert" on public.reservation_line for insert to authenticated
  with check ((select private.can_manage()) and private.event_open(event_id));
create policy "managers update" on public.reservation_line for update to authenticated
  using ((select private.can_manage()) and private.event_open(event_id))
  with check ((select private.can_manage()) and private.event_open(event_id));
create policy "managers delete" on public.reservation_line for delete to authenticated
  using ((select private.can_manage()) and private.event_open(event_id));

grant all on public.client, public.event, public.reservation_line, public.damage_record to service_role;
grant execute on function private.event_open(uuid) to authenticated;
grant execute on function public.cut_unit(uuid, uuid, jsonb) to authenticated;

grant select on public.client, public.event, public.reservation_line, public.damage_record,
  public.inspection_queue, public.item_stock, public.event_progress to authenticated;
grant insert (name, type, phone), update (name, type, phone) on public.client to authenticated;
grant insert (client_id, name, kind, venue, city, out_date, event_date, return_date, deposit_tnd, deposit_received_at),
      update (name, kind, venue, city, out_date, event_date, return_date, status, deposit_tnd, deposit_received_at, deposit_deducted_tnd)
  on public.event to authenticated;
grant insert (event_id, item_type_id, quantity), update (quantity), delete on public.reservation_line to authenticated;
grant insert (event_id, unit_id, charged_tnd, waived), update (charged_tnd, waived, decided_by, decided_at)
  on public.damage_record to authenticated;
grant insert (is_offcut) on public.unit to authenticated;
grant insert (event_id) on public.movement to authenticated;
