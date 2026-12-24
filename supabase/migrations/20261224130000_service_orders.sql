-- Repairs and cleaning (docs/BLUEPRINT.md: Repairs, cleaning and external locations).
-- A service order holds one or more units, in the workshop or at a provider. Sending and receiving
-- are movements; the grade after the work is an inspection, as for every other grade change.

create sequence public.provider_seq;
create table public.provider (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  service text not null default 'repair' check (service in ('repair', 'cleaning', 'both')),
  phone text check (length(phone) <= 40),
  address text check (length(address) <= 200),
  location_id uuid not null references public.location (id), -- made by the trigger below
  created_at timestamptz not null default now()
);
create index provider_location_id_idx on public.provider (location_id);

create function private.provider_location()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.location (kind, segment, name) values ('provider', 'PRV' || nextval('public.provider_seq'), new.name)
    returning id into new.location_id;
  return new;
end;
$$;
create trigger provider_location before insert on public.provider for each row execute function private.provider_location();

create table public.service_order (
  id uuid primary key, -- client UUID
  kind text not null check (kind in ('repair', 'cleaning')),
  provider_id uuid references public.provider (id), -- null: our own workshop
  reason text check (length(reason) <= 500),
  expected_return date,
  estimated_cost_tnd numeric(12, 3) check (estimated_cost_tnd >= 0),
  actual_cost_tnd numeric(12, 3) check (actual_cost_tnd >= 0),
  created_by uuid references public.app_user (id) default auth.uid(),
  created_at timestamptz not null default now(),
  closed_at timestamptz -- set when the last unit is back
);
create index service_order_open_idx on public.service_order (created_at desc) where closed_at is null;
create index service_order_provider_id_idx on public.service_order (provider_id);
create index service_order_created_by_idx on public.service_order (created_by);

create table public.service_order_unit (
  order_id uuid not null references public.service_order (id),
  unit_id uuid not null references public.unit (id),
  grade_after public.grade,
  returned_at timestamptz,
  primary key (order_id, unit_id)
);
create index service_order_unit_unit_id_idx on public.service_order_unit (unit_id);

create trigger audit after insert or update or delete on public.provider for each row execute function private.audit();
create trigger audit after insert or update or delete on public.service_order for each row execute function private.audit();

alter table public.provider enable row level security;
alter table public.service_order enable row level security;
alter table public.service_order_unit enable row level security;
create policy "staff read" on public.provider for select to authenticated using ((select private.is_staff()));
create policy "staff read" on public.service_order for select to authenticated using ((select private.is_staff()));
create policy "staff read" on public.service_order_unit for select to authenticated using ((select private.is_staff()));
create policy "leads insert" on public.provider for insert to authenticated with check ((select private.can_lead()));
create policy "leads update" on public.provider for update to authenticated
  using ((select private.can_lead())) with check ((select private.can_lead()));
create policy "leads update" on public.service_order for update to authenticated
  using ((select private.can_lead())) with check ((select private.can_lead()));
grant all on public.provider, public.service_order, public.service_order_unit to service_role;
grant select on public.provider, public.service_order, public.service_order_unit to authenticated;
grant insert (name, service, phone, address), update (name, service, phone, address) on public.provider to authenticated;
grant update (expected_return, actual_cost_tnd) on public.service_order to authenticated; -- the rest goes through the functions

create function public.open_service_order(p_id uuid, p_kind text, p_units text[], p_provider uuid, p_expected date, p_estimate numeric, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  place uuid;
  n integer;
begin
  if not private.can_lead() then
    raise exception 'forbidden' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(cardinality(p_units), 0) not between 1 and 200 then
    raise exception 'no units' using errcode = 'check_violation', hint = 'unknownUnit';
  end if;
  insert into public.service_order (id, kind, provider_id, expected_return, estimated_cost_tnd, reason)
    values (p_id, p_kind, p_provider, p_expected, p_estimate, p_reason);
  insert into public.service_order_unit (order_id, unit_id) select p_id, u.id from public.unit u where u.code = any (p_units);
  get diagnostics n = row_count;
  if n <> (select count(distinct x) from unnest(p_units) x) then
    raise exception 'unknown unit' using errcode = 'check_violation', hint = 'unknownUnit';
  end if;
  if p_provider is null then
    select l.id into strict place from public.location l where l.code = 'LOC-WORKSHOP';
  else
    select p.location_id into strict place from public.provider p where p.id = p_provider;
  end if;
  insert into public.movement (unit_id, kind, to_location_id, note)
    select s.unit_id, 'service_out', place, p_reason from public.service_order_unit s where s.order_id = p_id;
end;
$$;

-- One unit back from service, at reception with its new grade, ready to be put away.
create function public.return_service_unit(p_order uuid, p_unit uuid, p_grade public.grade)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  reception uuid;
  u public.unit;
begin
  if not private.can_lead() then
    raise exception 'forbidden' using errcode = 'insufficient_privilege';
  end if;
  update public.service_order_unit set returned_at = now(), grade_after = p_grade
   where order_id = p_order and unit_id = p_unit and returned_at is null;
  if not found then return; end if; -- sent twice
  select l.id into strict reception from public.location l where l.code = 'LOC-RECEPTION';
  insert into public.movement (unit_id, kind, to_location_id) values (p_unit, 'service_in', reception);
  select * into strict u from public.unit where id = p_unit;
  if u.grade <> p_grade or u.grade_provisional or cardinality(u.damage_tags) > 0 then
    insert into public.inspection (unit_id, grade_after) values (p_unit, p_grade); -- a lower grade needs a photo: refused with needPhoto
  end if;
  update public.service_order o set closed_at = now()
   where o.id = p_order and not exists (select 1 from public.service_order_unit s where s.order_id = p_order and s.returned_at is null);
end;
$$;
grant execute on function public.open_service_order(uuid, text, text[], uuid, date, numeric, text),
  public.return_service_unit(uuid, uuid, public.grade) to authenticated;
