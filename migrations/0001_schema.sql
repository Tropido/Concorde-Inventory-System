-- Concorde Stock on Cloudflare D1 (SQLite), structure of V1.3. Hand-written: this file is the truth and
-- lib/server/schema.ts is generated from it (npm run db:types), so keep one column per line.
--
-- Conventions
--   uuid, enum, date, timestamptz  TEXT. Ids are lower case. Timestamps are UTC with six decimals
--                                  (2026-12-29T10:00:00.000000Z) so that text order is time order.
--   boolean                        INTEGER 0/1.       arrays, jsonb   TEXT holding valid JSON.
--   numeric                        INTEGER in the smallest unit, named in the column:
--                                  _millimes = TND / 1000, _milli = 1/1000 of the unit, _cm, _tenth_mm.
--   grades sort correctly as text (A best … F worst); ranks and roles do not: sort them in code.
-- D1 has no row-level security: who may do what is decided in lib/server (docs/POLICY-MAP.md).
-- Triggers here only refuse; everything the old triggers wrote is written by lib/server.

-- ---------------------------------------------------------------- login (Better Auth, its column names)

create table user (
  id text primary key check (length(id) = 36 and id = lower(id)),
  name text not null,
  email text not null unique check (email = lower(email)),
  emailVerified integer not null default 0 check (emailVerified in (0, 1)),
  image text,
  createdAt text not null,
  updatedAt text not null,
  banned_until text -- carried over from the old login: no sign-in before this time
) strict;

create table session (
  id text primary key,
  expiresAt text not null,
  token text not null unique,
  createdAt text not null,
  updatedAt text not null,
  ipAddress text,
  userAgent text,
  userId text not null references user (id) on delete cascade
) strict;
create index session_userId_idx on session (userId);

create table account (
  id text primary key,
  accountId text not null,
  providerId text not null,
  userId text not null references user (id) on delete cascade,
  accessToken text,
  refreshToken text,
  idToken text,
  accessTokenExpiresAt text,
  refreshTokenExpiresAt text,
  scope text,
  password text, -- bcrypt
  createdAt text not null,
  updatedAt text not null,
  unique (providerId, accountId)
) strict;
create index account_userId_idx on account (userId);

create table verification (
  id text primary key,
  identifier text not null,
  value text not null,
  expiresAt text not null,
  createdAt text not null,
  updatedAt text not null
) strict;
create index verification_identifier_idx on verification (identifier);

-- Failed and successful sign-ins per visitor address and five-minute window.
create table login_limit (
  key text not null,
  window integer not null,
  attempts integer not null,
  primary key (key, window)
) strict;

-- ---------------------------------------------------------------- guards and counters

-- A batch inserts a condition here: false breaks the CHECK and rolls the whole batch back.
create table _assert (
  ok integer not null,
  message text,
  constraint assert_failed check (ok = 1)
) strict;

-- Numbers that are never given twice (the old sequences). Increased in the batch that uses them.
create table counter (
  name text primary key check (name in ('event_code', 'provider')),
  value integer not null check (value >= 0)
) strict;

-- ---------------------------------------------------------------- staff

create table app_user (
  id text primary key references user (id) on delete cascade,
  full_name text not null check (length(full_name) between 1 and 120),
  role text not null default 'viewer' check (role in ('admin', 'manager', 'team_lead', 'worker', 'viewer')),
  language text not null default 'fr' check (language in ('fr', 'en', 'ar')),
  phone text check (length(phone) <= 40),
  active integer not null default 1 check (active in (0, 1)),
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z')
) strict;

-- ---------------------------------------------------------------- catalogue and locations

create table item_category (
  id text primary key check (length(id) = 36 and id = lower(id)),
  code_prefix text not null unique check (code_prefix glob '[A-Z][A-Z][A-Z]'),
  name_fr text not null check (length(name_fr) between 1 and 120),
  name_en text check (length(name_en) <= 120),
  name_ar text check (length(name_ar) <= 120),
  last_number integer not null default 0 check (last_number >= 0), -- code counter, only ever increases
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z'),
  cut_margin_mm integer not null default 10 check (cut_margin_mm between 0 and 200),
  kerf_tenth_mm integer not null default 0 check (kerf_tenth_mm between 0 and 100)
) strict;

create table location (
  id text primary key check (length(id) = 36 and id = lower(id)),
  parent_id text references location (id),
  kind text not null check (kind in ('zone', 'rack', 'level', 'slot', 'floor', 'virtual', 'provider', 'event')),
  segment text not null check (length(segment) between 1 and 16 and segment not glob '*[^A-Z0-9]*'),
  code text not null unique, -- LOC-A-R03-L2-S4, built from the parent chain
  name text check (length(name) <= 120),
  capacity integer check (capacity > 0),
  sort integer not null default 0 check (sort between -32768 and 32767),
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z')
) strict;
create index location_parent_id_idx on location (parent_id);

create table item_type (
  id text primary key check (length(id) = 36 and id = lower(id)),
  category_id text not null references item_category (id),
  name_fr text not null check (length(name_fr) between 1 and 160),
  name_en text check (length(name_en) <= 160),
  name_ar text check (length(name_ar) <= 160),
  tracking_mode text not null default 'unit' check (tracking_mode in ('unit', 'material', 'roll', 'crate')),
  consumable integer not null default 0 check (consumable in (0, 1)),
  length_mm integer check (length_mm > 0),
  width_mm integer check (width_mm > 0),
  thickness_mm integer check (thickness_mm > 0),
  uom text not null default 'pc' check (uom in ('pc', 'm2', 'm')),
  replacement_value_millimes integer not null default 0 check (replacement_value_millimes >= 0 and replacement_value_millimes < 1000000000000),
  repair_cost_millimes integer not null default 0 check (repair_cost_millimes >= 0 and repair_cost_millimes < 1000000000000),
  home_location_id text references location (id),
  buffer_days_before integer not null default 0 check (buffer_days_before between 0 and 30),
  buffer_days_after integer not null default 0 check (buffer_days_after between 0 and 30),
  low_stock_threshold_milli integer check (low_stock_threshold_milli >= 0 and low_stock_threshold_milli < 1000000000000),
  public_ref text unique, -- Rent for Events product, for the later API sync
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z'),
  description text check (length(description) <= 2000),
  archived integer not null default 0 check (archived in (0, 1)),
  images text not null default '[]' check (json_valid(images) and json_type(images) = 'array' and length(images) < 32768),
  premium integer not null default 0 check (premium in (0, 1))
) strict;
create index item_type_category_id_idx on item_type (category_id);
create index item_type_home_location_id_idx on item_type (home_location_id);
create index item_type_active_idx on item_type (category_id) where not archived;

-- ---------------------------------------------------------------- clients and events

create table rank_rule (
  rank text primary key check (rank in ('iron', 'bronze', 'silver', 'gold', 'platinum', 'diamond')), -- lowest first
  max_grade text not null check (max_grade in ('A', 'B', 'C')), -- D-F never leave the warehouse
  premium integer not null check (premium in (0, 1))
) strict;

create table client (
  id text primary key check (length(id) = 36 and id = lower(id)),
  name text not null check (length(name) between 1 and 160),
  type text not null default 'particulier' check (type in ('particulier', 'particulier_plus', 'professionnel')),
  phone text check (length(phone) <= 40),
  external_id text unique, -- Rent for Events client, for the later sync
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z'),
  rank text not null default 'iron' references rank_rule (rank)
) strict;

create table event (
  id text primary key check (length(id) = 36 and id = lower(id)),
  code text not null unique, -- EVT-2026-001, generated
  client_id text not null references client (id),
  name text not null check (length(name) between 1 and 160),
  kind text not null default 'wedding' check (kind in ('wedding', 'concert', 'sport', 'corporate', 'other')),
  venue text check (length(venue) <= 160),
  city text check (length(city) <= 80),
  out_date text not null check (out_date is date(out_date)),
  event_date text not null check (event_date is date(event_date)),
  return_date text not null check (return_date is date(return_date)),
  status text not null default 'reservation' check (status in ('reservation', 'picking', 'dispatched', 'returned', 'closed', 'cancelled')),
  deposit_millimes integer not null default 0 check (deposit_millimes >= 0 and deposit_millimes < 1000000000000),
  deposit_received_at text check (deposit_received_at is date(deposit_received_at)),
  deposit_deducted_millimes integer check (deposit_deducted_millimes >= 0 and deposit_deducted_millimes < 1000000000000), -- set when the manager closes the event
  created_by text references app_user (id),
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z'),
  check (out_date <= event_date and event_date <= return_date)
) strict;
create index event_client_id_idx on event (client_id);
create index event_created_by_idx on event (created_by);
create index event_dates_idx on event (out_date, return_date);

create table reservation_line (
  id text primary key check (length(id) = 36 and id = lower(id)),
  event_id text not null references event (id),
  item_type_id text not null references item_type (id),
  quantity integer not null check (quantity > 0),
  unique (event_id, item_type_id)
) strict;
create index reservation_line_item_type_id_idx on reservation_line (item_type_id);

-- ---------------------------------------------------------------- units

create table unit (
  id text primary key check (length(id) = 36 and id = lower(id)),
  code text not null unique, -- CE-CHR-000412, generated
  item_type_id text not null references item_type (id),
  parent_unit_id text references unit (id), -- family tree after a cut
  length_mm integer check (length_mm > 0),
  width_mm integer check (width_mm > 0),
  thickness_mm integer check (thickness_mm > 0),
  remaining_length_cm integer check (remaining_length_cm >= 0 and remaining_length_cm < 10000000000), -- rolls
  contents_count integer check (contents_count >= 0), -- crates
  grade text not null default 'A' check (grade in ('A', 'B', 'C', 'D', 'E', 'F')),
  grade_provisional integer not null default 0 check (grade_provisional in (0, 1)),
  damage_tags text not null default '[]' check (json_valid(damage_tags) and json_type(damage_tags) = 'array'),
  status text not null default 'available' check (status in ('available', 'reserved', 'picked', 'on_event', 'in_inspection', 'in_service', 'transformed', 'missing', 'written_off')),
  location_id text not null references location (id),
  owner text not null default 'Concorde Events' check (length(owner) between 1 and 120),
  acquired_at text check (acquired_at is date(acquired_at)),
  cost_millimes integer check (cost_millimes >= 0 and cost_millimes < 1000000000000),
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z'),
  event_id text references event (id), -- while picked or on the event
  is_offcut integer not null default 0 check (is_offcut in (0, 1))
) strict;
create index unit_item_type_id_idx on unit (item_type_id);
create index unit_parent_unit_id_idx on unit (parent_unit_id);
create index unit_location_id_idx on unit (location_id);
create index unit_event_id_idx on unit (event_id) where event_id is not null;

create table movement (
  id text primary key check (length(id) = 36 and id = lower(id)), -- phones send their own UUID: a replay is a duplicate key, not a second move
  unit_id text not null references unit (id),
  kind text not null check (kind in ('receive', 'put_away', 'move', 'pick', 'dispatch', 'return', 'consume', 'cut', 'service_out', 'service_in', 'write_off', 'relabel', 'count_adjust')),
  from_location_id text references location (id), -- set by the server from the unit's current place
  to_location_id text references location (id),
  quantity_milli integer check (quantity_milli > 0 and quantity_milli < 1000000000000), -- millimetres for consume
  user_id text references app_user (id),
  device_id text check (length(device_id) <= 80),
  client_time text check (client_time like '____-__-__T__:__:__.______Z'),
  server_time text not null check (server_time like '____-__-__T__:__:__.______Z'),
  offline_batch_id text,
  note text check (length(note) <= 500),
  event_id text references event (id),
  grade text check (grade in ('A', 'B', 'C', 'D', 'E', 'F')), -- the unit's grade at that moment (dispatch snapshot)
  check (kind in ('consume', 'cut', 'relabel', 'dispatch') or to_location_id is not null),
  check (kind <> 'consume' or quantity_milli is not null)
) strict;
create index movement_unit_id_time_idx on movement (unit_id, server_time desc);
create index movement_to_location_id_idx on movement (to_location_id);
create index movement_from_location_id_idx on movement (from_location_id);
create index movement_user_id_idx on movement (user_id);
create index movement_event_id_idx on movement (event_id) where event_id is not null;

create table inspection (
  id text primary key check (length(id) = 36 and id = lower(id)), -- client UUID, as for movements
  unit_id text not null references unit (id),
  grade_before text not null check (grade_before in ('A', 'B', 'C', 'D', 'E', 'F')), -- set by the server
  grade_after text not null check (grade_after in ('A', 'B', 'C', 'D', 'E', 'F')),
  damage_tags text not null default '[]' check (json_valid(damage_tags) and json_type(damage_tags) = 'array'),
  photos text not null default '[]' check (json_valid(photos) and json_type(photos) = 'array'), -- file paths in the inspections folder
  inspector_id text references app_user (id),
  review_status text not null default 'provisional' check (review_status in ('provisional', 'approved', 'adjusted', 'rejected')),
  grade_reviewed text check (grade_reviewed in ('A', 'B', 'C', 'D', 'E', 'F')), -- the team lead's grade when adjusted
  reviewer_id text references app_user (id),
  reviewed_at text check (reviewed_at like '____-__-__T__:__:__.______Z'),
  note text check (length(note) <= 1000),
  client_time text check (client_time like '____-__-__T__:__:__.______Z'),
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z'),
  event_id text references event (id),
  check (review_status <> 'adjusted' or grade_reviewed is not null)
) strict;
create index inspection_unit_id_created_at_idx on inspection (unit_id, created_at desc);
create index inspection_provisional_idx on inspection (created_at) where review_status = 'provisional';
create index inspection_inspector_id_idx on inspection (inspector_id);
create index inspection_reviewer_id_idx on inspection (reviewer_id);
create index inspection_event_id_idx on inspection (event_id) where event_id is not null;

create table damage_record (
  id text primary key check (length(id) = 36 and id = lower(id)),
  event_id text not null references event (id),
  unit_id text not null references unit (id),
  charged_millimes integer check (charged_millimes >= 0 and charged_millimes < 1000000000000),
  waived integer not null default 0 check (waived in (0, 1)),
  decided_by text references app_user (id),
  decided_at text not null check (decided_at like '____-__-__T__:__:__.______Z'),
  unique (event_id, unit_id)
) strict;
create index damage_record_unit_id_idx on damage_record (unit_id);
create index damage_record_decided_by_idx on damage_record (decided_by);

-- One row per cut, next to its cut movement. plan: see lib/cut.ts; the server fills in the new codes.
create table transformation (
  id text primary key references movement (id), -- the cut movement's id (the phone's UUID for the action)
  parent_unit_id text not null unique references unit (id), -- a piece is cut once: it becomes "transformed"
  plan text not null check (json_valid(plan) and json_type(plan) = 'object' and length(plan) < 65536),
  photo_path text check (length(photo_path) between 1 and 200 and photo_path not glob '*[^A-Za-z0-9/_.-]*'),
  usable_mm2 integer not null check (usable_mm2 >= 0),
  waste_mm2 integer not null check (waste_mm2 >= 0),
  operator_id text references app_user (id),
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z')
) strict;
create index transformation_operator_id_idx on transformation (operator_id);

create table label_print_job (
  id text primary key check (length(id) = 36 and id = lower(id)),
  unit_ids text not null default '[]' check (json_valid(unit_ids) and json_type(unit_ids) = 'array'),
  location_ids text not null default '[]' check (json_valid(location_ids) and json_type(location_ids) = 'array'),
  template text not null default '50x25' check (template in ('50x25', '25x15', 'qr-50x25', 'dual-50x25', 'dual-70x35')),
  created_by text references app_user (id),
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z'),
  printed_at text check (printed_at like '____-__-__T__:__:__.______Z'),
  check (json_array_length(unit_ids) + json_array_length(location_ids) > 0)
) strict;
create index label_print_job_created_by_idx on label_print_job (created_by);

-- ---------------------------------------------------------------- exceptions and counts

create table scan_exception (
  id text primary key check (length(id) = 36 and id = lower(id)), -- the refused action's own UUID
  kind text not null check (kind in ('sync', 'count')),
  unit_code text not null check (length(unit_code) between 1 and 40),
  detail text not null default '{}' check (json_valid(detail) and json_type(detail) = 'object' and length(detail) < 4096),
  reason text not null check (length(reason) between 1 and 40), -- key in messages -> errors
  happened_at text not null check (happened_at like '____-__-__T__:__:__.______Z'),
  reported_by text references app_user (id),
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z'),
  resolved_at text check (resolved_at like '____-__-__T__:__:__.______Z'),
  resolved_by text references app_user (id)
) strict;
create index scan_exception_open_idx on scan_exception (created_at desc) where resolved_at is null;
create index scan_exception_reported_by_idx on scan_exception (reported_by);
create index scan_exception_resolved_by_idx on scan_exception (resolved_by);

create table slot_count (
  id text primary key check (length(id) = 36 and id = lower(id)), -- client UUID
  location_id text not null references location (id),
  result text not null check (json_valid(result)), -- {"expected": n, "missing": [code], "moved": [code], "refused": [{"code", "reason"}]}
  counted_by text references app_user (id),
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z')
) strict;
create index slot_count_location_idx on slot_count (location_id, created_at desc);
create index slot_count_counted_by_idx on slot_count (counted_by);

-- ---------------------------------------------------------------- repairs and cleaning

create table provider (
  id text primary key check (length(id) = 36 and id = lower(id)),
  name text not null check (length(name) between 1 and 120),
  service text not null default 'repair' check (service in ('repair', 'cleaning', 'both')),
  phone text check (length(phone) <= 40),
  address text check (length(address) <= 200),
  location_id text not null references location (id), -- its own place, made with it
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z')
) strict;
create index provider_location_id_idx on provider (location_id);

create table service_order (
  id text primary key check (length(id) = 36 and id = lower(id)), -- client UUID
  kind text not null check (kind in ('repair', 'cleaning')),
  provider_id text references provider (id), -- null: our own workshop
  reason text check (length(reason) <= 500),
  expected_return text check (expected_return is date(expected_return)),
  estimated_cost_millimes integer check (estimated_cost_millimes >= 0 and estimated_cost_millimes < 1000000000000),
  actual_cost_millimes integer check (actual_cost_millimes >= 0 and actual_cost_millimes < 1000000000000),
  created_by text references app_user (id),
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z'),
  closed_at text check (closed_at like '____-__-__T__:__:__.______Z') -- set when the last unit is back
) strict;
create index service_order_open_idx on service_order (created_at desc) where closed_at is null;
create index service_order_provider_id_idx on service_order (provider_id);
create index service_order_created_by_idx on service_order (created_by);

create table service_order_unit (
  order_id text not null references service_order (id),
  unit_id text not null references unit (id),
  grade_after text check (grade_after in ('A', 'B', 'C', 'D', 'E', 'F')),
  returned_at text check (returned_at like '____-__-__T__:__:__.______Z'),
  primary key (order_id, unit_id)
) strict;
create index service_order_unit_unit_id_idx on service_order_unit (unit_id);

-- ---------------------------------------------------------------- kits

create table kit (
  id text primary key check (length(id) = 36 and id = lower(id)),
  name_fr text not null check (length(name_fr) between 1 and 160),
  name_ar text check (length(name_ar) <= 160),
  name_en text check (length(name_en) <= 160),
  archived integer not null default 0 check (archived in (0, 1)),
  created_at text not null check (created_at like '____-__-__T__:__:__.______Z')
) strict;

create table kit_line (
  id text primary key check (length(id) = 36 and id = lower(id)),
  kit_id text not null references kit (id),
  item_type_id text not null references item_type (id),
  quantity integer not null check (quantity between 1 and 5000),
  unique (kit_id, item_type_id)
) strict;
create index kit_line_item_type_id_idx on kit_line (item_type_id);

-- ---------------------------------------------------------------- audit

-- before / after keep the column names and decimal values of the old database, so one format covers all years.
create table audit_log (
  id integer primary key autoincrement,
  table_name text not null,
  row_id text not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  before text check (json_valid(before)),
  after text check (json_valid(after)),
  user_id text,
  at text not null check (at like '____-__-__T__:__:__.______Z')
) strict;
create index audit_log_row_idx on audit_log (table_name, row_id);

-- ---------------------------------------------------------------- refusals

create trigger movement_no_update before update on movement begin select raise(abort, 'movement is append-only'); end;
create trigger movement_no_delete before delete on movement begin select raise(abort, 'movement is append-only'); end;
create trigger transformation_no_update before update on transformation begin select raise(abort, 'transformation is append-only'); end;
create trigger transformation_no_delete before delete on transformation begin select raise(abort, 'transformation is append-only'); end;
create trigger audit_log_no_update before update on audit_log begin select raise(abort, 'audit_log is append-only'); end;
create trigger audit_log_no_delete before delete on audit_log begin select raise(abort, 'audit_log is append-only'); end;
create trigger inspection_no_delete before delete on inspection begin select raise(abort, 'inspection is append-only'); end;
create trigger inspection_reviewed_once before update on inspection when old.review_status <> 'provisional' begin select raise(abort, 'inspection already reviewed'); end;
-- "insert or replace" deletes without firing delete triggers, so it is refused as well.
create trigger movement_no_replace before insert on movement when exists (select 1 from movement where id = new.id) begin select raise(abort, 'UNIQUE constraint failed: movement.id'); end;
create trigger inspection_no_replace before insert on inspection when exists (select 1 from inspection where id = new.id) begin select raise(abort, 'UNIQUE constraint failed: inspection.id'); end;
create trigger transformation_needs_cut before insert on transformation
  when not exists (select 1 from movement m where m.id = new.id and m.kind = 'cut' and m.unit_id = new.parent_unit_id)
  begin select raise(abort, 'a transformation needs its cut movement'); end;
-- Nothing is deleted, and a code belongs to one thing for ever.
create trigger unit_no_delete before delete on unit begin select raise(abort, 'units are never deleted'); end;
create trigger unit_code_fixed before update of id, code, item_type_id on unit begin select raise(abort, 'a unit keeps its code'); end;
create trigger location_no_delete before delete on location begin select raise(abort, 'locations are never deleted'); end;
create trigger location_code_fixed before update of id, code, parent_id, segment on location begin select raise(abort, 'a location keeps its code'); end;
create trigger event_no_delete before delete on event begin select raise(abort, 'events are never deleted'); end;
create trigger event_code_fixed before update of id, code on event begin select raise(abort, 'an event keeps its code'); end;
create trigger category_counter before update on item_category when new.last_number < old.last_number or new.code_prefix <> old.code_prefix
  begin select raise(abort, 'unit numbers only go up'); end;
create trigger counter_only_up before update on counter when new.value < old.value begin select raise(abort, 'numbers only go up'); end;
create trigger counter_no_delete before delete on counter begin select raise(abort, 'counters are never deleted'); end;

-- ---------------------------------------------------------------- views

create view location_fill as
select location_id, count(*) as units from unit where status not in ('transformed', 'written_off') group by location_id;

-- Returned units that nobody has inspected since they came back.
create view inspection_queue as
select r.unit_id, r.returned_at, r.event_id from (
  select u.id as unit_id,
    (select m.server_time from movement m where m.unit_id = u.id and m.kind = 'return' order by m.server_time desc limit 1) as returned_at,
    (select m.event_id from movement m where m.unit_id = u.id and m.kind = 'return' order by m.server_time desc limit 1) as event_id
  from unit u where u.status = 'in_inspection'
) r
where r.returned_at is not null
  and not exists (select 1 from inspection i where i.unit_id = r.unit_id and i.created_at >= r.returned_at);

-- Stock per item type. "rentable" is every unit that could go out on some date (grade A-C, confirmed),
-- wherever it is now; reservations on overlapping dates are subtracted by lib/availability.ts.
create view item_stock as
select t.id as item_type_id,
  count(u.id) filter (where u.status not in ('transformed', 'written_off')) as total,
  count(u.id) filter (where u.status not in ('transformed', 'written_off', 'missing', 'in_service') and not u.grade_provisional and u.grade <= 'C') as rentable,
  count(u.id) filter (where u.status in ('picked', 'on_event')) as out_now,
  count(u.id) filter (where u.status not in ('transformed', 'written_off', 'missing', 'in_service') and not u.grade_provisional and u.grade = 'A') as rentable_a,
  count(u.id) filter (where u.status not in ('transformed', 'written_off', 'missing', 'in_service') and not u.grade_provisional and u.grade <= 'B') as rentable_ab
from item_type t
left join unit u on u.item_type_id = t.id
group by t.id;

create view event_progress as
select e.id as event_id,
  (select coalesce(sum(l.quantity), 0) from reservation_line l where l.event_id = e.id) as reserved,
  (select count(*) from unit u where u.event_id = e.id)
    + (select count(distinct m.unit_id) from movement m where m.event_id = e.id and m.kind = 'return') as picked,
  (select count(distinct m.unit_id) from movement m where m.event_id = e.id and m.kind = 'dispatch') as dispatched,
  (select count(distinct m.unit_id) from movement m where m.event_id = e.id and m.kind = 'return') as returned
from event e;
