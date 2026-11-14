-- Phase 1 core: staff, catalogue, location tree, units, movements, inspections, labels, audit.
-- Rules (docs/BLUEPRINT.md): stock never changes by editing a number; every change is a movement.
-- Unit location, grade and status are written only by the triggers below. Codes come from the
-- database and are never reused. Nothing is deleted.

create schema if not exists private;

-- Fail closed: no function is callable by anon/authenticated unless granted below.
alter default privileges revoke execute on functions from public;

create type public.app_role as enum ('admin', 'manager', 'team_lead', 'worker', 'viewer');
create type public.tracking_mode as enum ('unit', 'material', 'roll', 'crate');
create type public.grade as enum ('A', 'B', 'C', 'D', 'E', 'F'); -- declaration order = A best … F worst
create type public.unit_status as enum (
  'available', 'reserved', 'picked', 'on_event', 'in_inspection', 'in_service', 'transformed', 'missing', 'written_off'
);
create type public.location_kind as enum ('zone', 'rack', 'level', 'slot', 'floor', 'virtual', 'provider', 'event');
create type public.movement_kind as enum (
  'receive', 'put_away', 'move', 'pick', 'dispatch', 'return', 'consume', 'cut',
  'service_out', 'service_in', 'write_off', 'relabel', 'count_adjust'
);
create type public.review_status as enum ('provisional', 'approved', 'adjusted', 'rejected');
create type public.damage_tag as enum (
  'burnt', 'scratched', 'chipped', 'cracked', 'shattered', 'stained', 'torn', 'wobbly', 'dented',
  'missing_part', 'water_damage', 'needs_cleaning'
);

-- ---------------------------------------------------------------- staff

create table public.app_user (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (length(full_name) between 1 and 120),
  role public.app_role not null default 'viewer',
  language text not null default 'fr' check (language in ('fr', 'en', 'ar')),
  phone text check (length(phone) <= 40),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Every new auth user gets a viewer profile. Signup metadata is user-controlled, so it may only
-- name the person; roles are set by an admin (or scripts/create-user.mjs with the secret key).
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.app_user (id, full_name)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1), 'user'), 120));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Live role check, read with definer rights so policies don't recurse into app_user's own RLS.
-- Deactivating a user takes effect on their next query.
create function private.has_role(roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_user u
    where u.id = (select auth.uid()) and u.active and u.role = any (roles)
  );
$$;

create function private.is_staff()
returns boolean language sql stable security definer set search_path = ''
as $$ select private.has_role('{admin,manager,team_lead,worker,viewer}'); $$;

-- Scan, move, inspect, print.
create function private.can_write()
returns boolean language sql stable security definer set search_path = ''
as $$ select private.has_role('{admin,manager,team_lead,worker}'); $$;

-- Approve inspections, write-offs, transformations.
create function private.can_lead()
returns boolean language sql stable security definer set search_path = ''
as $$ select private.has_role('{admin,manager,team_lead}'); $$;

-- Catalogue, locations, values.
create function private.can_manage()
returns boolean language sql stable security definer set search_path = ''
as $$ select private.has_role('{admin,manager}'); $$;

-- ---------------------------------------------------------------- catalogue

create table public.item_category (
  id uuid primary key default gen_random_uuid(),
  code_prefix text not null unique check (code_prefix ~ '^[A-Z]{3}$'),
  name_fr text not null check (length(name_fr) between 1 and 120),
  name_en text check (length(name_en) <= 120),
  name_ar text check (length(name_ar) <= 120),
  last_number integer not null default 0 check (last_number >= 0), -- code counter, only ever increases
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- locations

-- Warehouse → zone → rack → level → slot, plus floor areas and virtual places.
-- Units sit only in slot, floor, virtual, provider or event locations.
create table public.location (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.location (id),
  kind public.location_kind not null,
  segment text not null check (segment ~ '^[A-Z0-9]{1,16}$'),
  code text not null unique, -- LOC-A-R03-L2-S4, built from the parent chain
  name text check (length(name) <= 120),
  capacity integer check (capacity > 0),
  sort smallint not null default 0,
  created_at timestamptz not null default now()
);
create index location_parent_id_idx on public.location (parent_id);

create function private.location_code()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_id is null then
    new.code := 'LOC-' || new.segment;
  else
    select p.code || '-' || new.segment into strict new.code from public.location p where p.id = new.parent_id;
  end if;
  return new;
end;
$$;

create trigger location_code
  before insert on public.location
  for each row execute function private.location_code();

create table public.item_type (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.item_category (id),
  name_fr text not null check (length(name_fr) between 1 and 160),
  name_en text check (length(name_en) <= 160),
  name_ar text check (length(name_ar) <= 160),
  tracking_mode public.tracking_mode not null default 'unit',
  consumable boolean not null default false,
  length_mm integer check (length_mm > 0),
  width_mm integer check (width_mm > 0),
  thickness_mm integer check (thickness_mm > 0),
  uom text not null default 'pc' check (uom in ('pc', 'm2', 'm')),
  replacement_value_tnd numeric(12, 3) not null default 0 check (replacement_value_tnd >= 0),
  repair_cost_tnd numeric(12, 3) not null default 0 check (repair_cost_tnd >= 0),
  home_location_id uuid references public.location (id),
  buffer_days_before smallint not null default 0 check (buffer_days_before between 0 and 30),
  buffer_days_after smallint not null default 0 check (buffer_days_after between 0 and 30),
  low_stock_threshold numeric(12, 3) check (low_stock_threshold >= 0),
  public_ref text unique, -- Rent for Events product, for the later API sync
  created_at timestamptz not null default now()
);
create index item_type_category_id_idx on public.item_type (category_id);
create index item_type_home_location_id_idx on public.item_type (home_location_id);

-- ---------------------------------------------------------------- units

create table public.unit (
  id uuid primary key default gen_random_uuid(),
  code text not null unique, -- CE-CHR-000412, generated
  item_type_id uuid not null references public.item_type (id),
  parent_unit_id uuid references public.unit (id), -- family tree after a cut
  length_mm integer check (length_mm > 0),
  width_mm integer check (width_mm > 0),
  thickness_mm integer check (thickness_mm > 0),
  remaining_length_m numeric(10, 2) check (remaining_length_m >= 0), -- rolls
  contents_count integer check (contents_count >= 0), -- crates
  grade public.grade not null default 'A',
  grade_provisional boolean not null default false,
  damage_tags public.damage_tag[] not null default '{}',
  status public.unit_status not null default 'available',
  location_id uuid not null references public.location (id),
  owner text not null default 'Concorde Events' check (length(owner) between 1 and 120),
  acquired_at date,
  cost_tnd numeric(12, 3) check (cost_tnd >= 0),
  created_at timestamptz not null default now()
);
create index unit_item_type_id_idx on public.unit (item_type_id);
create index unit_parent_unit_id_idx on public.unit (parent_unit_id);
create index unit_location_id_idx on public.unit (location_id);

-- Units may only be placed where things physically sit, never on a zone/rack/level container.
create function private.check_unit_place(target uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.location l
    where l.id = target and l.kind in ('slot', 'floor', 'virtual', 'provider', 'event')
  ) then
    raise exception 'location % cannot hold units', target using errcode = 'check_violation';
  end if;
end;
$$;

-- Generates CE-<PREFIX>-<NUMBER>. The category row lock serialises concurrent inserts.
create function private.unit_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prefix text;
  n integer;
begin
  perform private.check_unit_place(new.location_id);
  update public.item_category c
     set last_number = c.last_number + 1
    from public.item_type t
   where t.id = new.item_type_id and c.id = t.category_id
  returning c.code_prefix, c.last_number into strict prefix, n;
  new.code := format('CE-%s-%s', prefix, lpad(n::text, 6, '0'));
  return new;
end;
$$;

create trigger unit_before_insert
  before insert on public.unit
  for each row execute function private.unit_before_insert();

-- ---------------------------------------------------------------- movements (append-only)

create table public.movement (
  id uuid primary key default gen_random_uuid(), -- phones send their own UUID: a replay is a duplicate key, not a second move
  unit_id uuid not null references public.unit (id),
  kind public.movement_kind not null,
  from_location_id uuid references public.location (id), -- set by the server from the unit's current place
  to_location_id uuid references public.location (id),
  quantity numeric(12, 3) check (quantity > 0), -- metres for consume
  user_id uuid references public.app_user (id) default auth.uid(),
  device_id text check (length(device_id) <= 80),
  client_time timestamptz,
  server_time timestamptz not null default now(),
  offline_batch_id uuid,
  note text check (length(note) <= 500),
  check (kind in ('consume', 'cut', 'relabel', 'dispatch') or to_location_id is not null),
  check (kind <> 'consume' or quantity is not null)
);
create index movement_unit_id_time_idx on public.movement (unit_id, server_time desc);
create index movement_to_location_id_idx on public.movement (to_location_id);
create index movement_from_location_id_idx on public.movement (from_location_id);
create index movement_user_id_idx on public.movement (user_id);

-- A received unit's first history line is written for it.
create function private.unit_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.movement (unit_id, kind, to_location_id, user_id)
  values (new.id, 'receive', new.location_id, (select auth.uid()));
  return new;
end;
$$;

create trigger unit_after_insert
  after insert on public.unit
  for each row execute function private.unit_after_insert();

create function private.movement_before_insert()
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
  new.from_location_id := case when new.kind = 'receive' then null else u.location_id end;
  new.server_time := now();
  if new.to_location_id is not null then
    perform private.check_unit_place(new.to_location_id);
    if new.kind in ('put_away', 'move') and new.to_location_id <> u.location_id then
      select l.capacity into cap from public.location l where l.id = new.to_location_id;
      select count(*) into used from public.unit x
       where x.location_id = new.to_location_id and x.status not in ('transformed', 'written_off');
      if cap is not null and used >= cap then
        raise exception 'location is full (%/%)', used, cap using errcode = 'check_violation';
      end if;
    end if;
  end if;
  if new.kind = 'consume' and coalesce(u.remaining_length_m, 0) < new.quantity then
    raise exception 'only % m left on %', coalesce(u.remaining_length_m, 0), u.code using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger movement_before_insert
  before insert on public.movement
  for each row execute function private.movement_before_insert();

-- The only writer of unit.location_id and unit.status.
create function private.movement_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.unit u set
    location_id = coalesce(new.to_location_id, u.location_id),
    remaining_length_m = case when new.kind = 'consume' then u.remaining_length_m - new.quantity else u.remaining_length_m end,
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
  return new;
end;
$$;

create trigger movement_after_insert
  after insert on public.movement
  for each row execute function private.movement_after_insert();

create function private.reject_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'insufficient_privilege';
end;
$$;

create trigger movement_append_only
  before update or delete on public.movement
  for each row execute function private.reject_change();
create trigger movement_no_truncate
  before truncate on public.movement
  for each statement execute function private.reject_change();

-- ---------------------------------------------------------------- inspections

create table public.inspection (
  id uuid primary key default gen_random_uuid(), -- client UUID, as for movements
  unit_id uuid not null references public.unit (id),
  grade_before public.grade not null, -- set by the server
  grade_after public.grade not null,
  damage_tags public.damage_tag[] not null default '{}',
  photos text[] not null default '{}', -- storage paths
  inspector_id uuid references public.app_user (id) default auth.uid(),
  review_status public.review_status not null default 'provisional',
  grade_reviewed public.grade, -- the team lead's grade when adjusted
  reviewer_id uuid references public.app_user (id),
  reviewed_at timestamptz,
  note text check (length(note) <= 1000),
  client_time timestamptz,
  created_at timestamptz not null default now(),
  check (review_status <> 'adjusted' or grade_reviewed is not null)
);
create index inspection_unit_id_created_at_idx on public.inspection (unit_id, created_at desc);
create index inspection_provisional_idx on public.inspection (created_at) where review_status = 'provisional';
create index inspection_inspector_id_idx on public.inspection (inspector_id);
create index inspection_reviewer_id_idx on public.inspection (reviewer_id);

create function private.inspection_before_insert()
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
  dropped := new.grade_after > new.grade_before;
  if (dropped or cardinality(new.damage_tags) > 0) and cardinality(new.photos) = 0 then
    raise exception 'a photo is required when the grade drops or damage is tagged' using errcode = 'check_violation';
  end if;
  -- Unchanged units are available at once; a team lead's own inspections approve themselves (still logged).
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

create trigger inspection_before_insert
  before insert on public.inspection
  for each row execute function private.inspection_before_insert();

-- A provisional grade blocks reservation until the evening review.
create function private.inspection_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.unit
     set grade = new.grade_after, damage_tags = new.damage_tags, grade_provisional = new.review_status = 'provisional'
   where id = new.unit_id;
  return new;
end;
$$;

create trigger inspection_after_insert
  after insert on public.inspection
  for each row execute function private.inspection_after_insert();

-- Review: provisional → approved | adjusted | rejected, once.
create function private.inspection_before_review()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.review_status <> 'provisional' then
    raise exception 'inspection already reviewed' using errcode = 'check_violation';
  end if;
  if new.review_status = 'provisional' then
    raise exception 'a review must approve, adjust or reject' using errcode = 'check_violation';
  end if;
  if new.review_status <> 'adjusted' then
    new.grade_reviewed := null;
  end if;
  new.reviewer_id := (select auth.uid());
  new.reviewed_at := now();
  return new;
end;
$$;

create trigger inspection_before_review
  before update on public.inspection
  for each row execute function private.inspection_before_review();

create function private.inspection_after_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Only the latest inspection of a unit decides its grade.
  if exists (select 1 from public.inspection i where i.unit_id = new.unit_id and i.created_at > new.created_at) then
    return new;
  end if;
  update public.unit set
    grade = case new.review_status when 'rejected' then new.grade_before when 'adjusted' then new.grade_reviewed else new.grade_after end,
    -- ponytail: a rejected inspection clears the tags; keep tags_before on inspection if the previous tags must come back.
    damage_tags = case when new.review_status = 'rejected' then '{}' else new.damage_tags end,
    grade_provisional = false
  where id = new.unit_id;
  return new;
end;
$$;

create trigger inspection_after_review
  after update on public.inspection
  for each row execute function private.inspection_after_review();

create trigger inspection_no_delete
  before delete on public.inspection
  for each row execute function private.reject_change();

-- ---------------------------------------------------------------- labels

create table public.label_print_job (
  id uuid primary key default gen_random_uuid(),
  unit_ids uuid[] not null default '{}',
  location_ids uuid[] not null default '{}',
  template text not null default '50x25' check (template in ('50x25', '25x15')),
  created_by uuid references public.app_user (id) default auth.uid(),
  created_at timestamptz not null default now(),
  printed_at timestamptz,
  check (cardinality(unit_ids) + cardinality(location_ids) > 0)
);
create index label_print_job_created_by_idx on public.label_print_job (created_by);

-- ---------------------------------------------------------------- audit

create table public.audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id uuid not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  before jsonb,
  after jsonb,
  user_id uuid default auth.uid(),
  at timestamptz not null default now()
);
create index audit_log_row_idx on public.audit_log (table_name, row_id);

create function private.audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (table_name, row_id, action, before, after, user_id)
  values (
    tg_table_name,
    case when tg_op = 'DELETE' then old.id else new.id end,
    lower(tg_op),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end,
    (select auth.uid())
  );
  return null;
end;
$$;

create trigger audit after insert or update or delete on public.app_user for each row execute function private.audit();
-- Not on last_number: the code counter moves with every new unit.
create trigger audit after insert or delete or update of code_prefix, name_fr, name_en, name_ar on public.item_category
  for each row execute function private.audit();
create trigger audit after insert or update or delete on public.item_type for each row execute function private.audit();
create trigger audit after insert or update or delete on public.location for each row execute function private.audit();
create trigger audit after insert or update or delete on public.unit for each row execute function private.audit();
create trigger audit after insert or update or delete on public.inspection for each row execute function private.audit();
create trigger audit after insert or update or delete on public.label_print_job for each row execute function private.audit();

-- ---------------------------------------------------------------- read helpers

-- Units physically present per location, for occupancy (rack view, floor map).
create view public.location_fill
with (security_invoker = true) as
select location_id, count(*)::integer as units
from public.unit
where status not in ('transformed', 'written_off')
group by location_id;

-- ---------------------------------------------------------------- row-level security

alter table public.app_user enable row level security;
alter table public.item_category enable row level security;
alter table public.location enable row level security;
alter table public.item_type enable row level security;
alter table public.unit enable row level security;
alter table public.movement enable row level security;
alter table public.inspection enable row level security;
alter table public.label_print_job enable row level security;
alter table public.audit_log enable row level security;

-- Every active staff member can read the warehouse (viewers included); names show in timelines.
create policy "staff read" on public.app_user for select to authenticated using ((select private.is_staff()));
create policy "staff read" on public.item_category for select to authenticated using ((select private.is_staff()));
create policy "staff read" on public.location for select to authenticated using ((select private.is_staff()));
create policy "staff read" on public.item_type for select to authenticated using ((select private.is_staff()));
create policy "staff read" on public.unit for select to authenticated using ((select private.is_staff()));
create policy "staff read" on public.movement for select to authenticated using ((select private.is_staff()));
create policy "staff read" on public.inspection for select to authenticated using ((select private.is_staff()));
create policy "staff read" on public.label_print_job for select to authenticated using ((select private.is_staff()));
create policy "admin read" on public.audit_log for select to authenticated using ((select private.has_role('{admin}')));

create policy "admin manages users" on public.app_user for update to authenticated
  using ((select private.has_role('{admin}'))) with check ((select private.has_role('{admin}')));

create policy "managers insert" on public.item_category for insert to authenticated with check ((select private.can_manage()));
create policy "managers update" on public.item_category for update to authenticated
  using ((select private.can_manage())) with check ((select private.can_manage()));
create policy "managers insert" on public.item_type for insert to authenticated with check ((select private.can_manage()));
create policy "managers update" on public.item_type for update to authenticated
  using ((select private.can_manage())) with check ((select private.can_manage()));
create policy "managers insert" on public.location for insert to authenticated with check ((select private.can_manage()));
create policy "managers update" on public.location for update to authenticated
  using ((select private.can_manage())) with check ((select private.can_manage()));

create policy "workers receive" on public.unit for insert to authenticated with check ((select private.can_write()));
create policy "managers edit" on public.unit for update to authenticated
  using ((select private.can_manage())) with check ((select private.can_manage()));

-- Write-offs always need a team lead or above.
create policy "workers move" on public.movement for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select private.can_write())
    and (kind <> 'write_off' or (select private.can_lead()))
  );

create policy "workers inspect" on public.inspection for insert to authenticated
  with check (inspector_id = (select auth.uid()) and (select private.can_write()));
create policy "leads review" on public.inspection for update to authenticated
  using ((select private.can_lead())) with check ((select private.can_lead()));

create policy "workers print" on public.label_print_job for insert to authenticated
  with check (created_by = (select auth.uid()) and (select private.can_write()));
create policy "workers mark printed" on public.label_print_job for update to authenticated
  using ((select private.can_write())) with check ((select private.can_write()));

-- ---------------------------------------------------------------- grants
-- New tables are not exposed to the Data API by default: grant exactly what the app uses.
-- Column lists keep server-owned fields (codes, unit state, review outcome, authors) out of reach.

revoke all on all tables in schema public from anon, authenticated;
-- The secret key (scripts/create-user.mjs) acts as service_role, which bypasses RLS but still needs grants.
grant all on all tables in schema public to service_role;
grant usage on schema private to authenticated;
grant execute on function private.has_role(public.app_role[]), private.is_staff(), private.can_write(),
  private.can_lead(), private.can_manage() to authenticated;

grant select on public.app_user, public.item_category, public.location, public.item_type, public.unit,
  public.movement, public.inspection, public.label_print_job, public.audit_log, public.location_fill to authenticated;

grant update (full_name, role, language, phone, active) on public.app_user to authenticated;
grant insert (code_prefix, name_fr, name_en, name_ar), update (name_fr, name_en, name_ar) on public.item_category to authenticated;
grant insert (parent_id, kind, segment, name, capacity, sort), update (name, capacity, sort) on public.location to authenticated;
grant insert (category_id, name_fr, name_en, name_ar, tracking_mode, consumable, length_mm, width_mm, thickness_mm, uom,
              replacement_value_tnd, repair_cost_tnd, home_location_id, buffer_days_before, buffer_days_after,
              low_stock_threshold, public_ref),
      update (name_fr, name_en, name_ar, tracking_mode, consumable, length_mm, width_mm, thickness_mm, uom,
              replacement_value_tnd, repair_cost_tnd, home_location_id, buffer_days_before, buffer_days_after,
              low_stock_threshold, public_ref)
  on public.item_type to authenticated;
grant insert (item_type_id, parent_unit_id, length_mm, width_mm, thickness_mm, remaining_length_m, contents_count,
              grade, location_id, owner, acquired_at, cost_tnd),
      update (length_mm, width_mm, thickness_mm, owner, acquired_at, cost_tnd)
  on public.unit to authenticated;
grant insert (id, unit_id, kind, to_location_id, quantity, device_id, client_time, offline_batch_id, note)
  on public.movement to authenticated;
grant insert (id, unit_id, grade_after, damage_tags, photos, note, client_time), update (review_status, grade_reviewed, note)
  on public.inspection to authenticated;
grant insert (unit_ids, location_ids, template), update (printed_at) on public.label_print_job to authenticated;
