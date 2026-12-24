-- Kits (named sets of item types) and rack creation (docs/BLUEPRINT.md: Kits, Warehouse map).

create table public.kit (
  id uuid primary key default gen_random_uuid(),
  name_fr text not null check (length(name_fr) between 1 and 160),
  name_ar text check (length(name_ar) <= 160),
  name_en text check (length(name_en) <= 160),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.kit_line (
  id uuid primary key default gen_random_uuid(),
  kit_id uuid not null references public.kit (id),
  item_type_id uuid not null references public.item_type (id),
  quantity integer not null check (quantity between 1 and 5000),
  unique (kit_id, item_type_id)
);
create index kit_line_item_type_id_idx on public.kit_line (item_type_id);
create trigger audit after insert or update or delete on public.kit for each row execute function private.audit();
create trigger audit after insert or update or delete on public.kit_line for each row execute function private.audit();

alter table public.kit enable row level security;
alter table public.kit_line enable row level security;
create policy "staff read" on public.kit for select to authenticated using ((select private.is_staff()));
create policy "staff read" on public.kit_line for select to authenticated using ((select private.is_staff()));
create policy "managers insert" on public.kit for insert to authenticated with check ((select private.can_manage()));
create policy "managers update" on public.kit for update to authenticated
  using ((select private.can_manage())) with check ((select private.can_manage()));
create policy "managers insert" on public.kit_line for insert to authenticated with check ((select private.can_manage()));
create policy "managers update" on public.kit_line for update to authenticated
  using ((select private.can_manage())) with check ((select private.can_manage()));
create policy "managers delete" on public.kit_line for delete to authenticated using ((select private.can_manage()));
grant all on public.kit, public.kit_line to service_role;
grant select, insert (name_fr, name_ar, name_en), update (name_fr, name_ar, name_en, archived) on public.kit to authenticated;
grant select, insert (kit_id, item_type_id, quantity), update (quantity), delete on public.kit_line to authenticated;

-- Reserving a kit reserves its components, on top of what the event already has. Runs as the caller:
-- the event-open and premium rules of reservation_line apply, all or nothing.
create function public.reserve_kit(p_event uuid, p_kit uuid, p_times integer)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_times not between 1 and 1000 or not exists (select 1 from public.kit_line k where k.kit_id = p_kit) then
    raise exception 'empty kit' using errcode = 'check_violation', hint = 'emptyKit';
  end if;
  insert into public.reservation_line as l (event_id, item_type_id, quantity)
    select p_event, k.item_type_id, k.quantity * p_times from public.kit_line k where k.kit_id = p_kit
  on conflict (event_id, item_type_id) do update set quantity = l.quantity + excluded.quantity;
end;
$$;

-- Adds the zone's next rack with all its levels and slots; codes come from location_code().
create function public.add_rack(p_zone uuid, p_levels integer, p_slots integer, p_capacity integer)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n integer;
  rack public.location;
  lvl uuid;
begin
  if p_levels not between 1 and 10 or p_slots not between 1 and 20 or p_capacity not between 1 and 10000 then
    raise exception 'invalid rack size' using errcode = 'check_violation', hint = 'invalidFields';
  end if;
  if not exists (select 1 from public.location z where z.id = p_zone and z.kind = 'zone') then
    raise exception 'not a zone' using errcode = 'check_violation', hint = 'unknownSlot';
  end if;
  select coalesce(max(substr(l.segment, 2)::integer), 0) + 1 into n
    from public.location l where l.parent_id = p_zone and l.kind = 'rack' and l.segment ~ '^R[0-9]+$';
  insert into public.location (parent_id, kind, segment, sort) values (p_zone, 'rack', 'R' || lpad(n::text, 2, '0'), n) returning * into rack;
  for i in 1 .. p_levels loop
    insert into public.location (parent_id, kind, segment, sort) values (rack.id, 'level', 'L' || i, i) returning id into lvl;
    insert into public.location (parent_id, kind, segment, sort, capacity)
      select lvl, 'slot', 'S' || s, s, p_capacity from generate_series(1, p_slots) s;
  end loop;
  return rack.code;
end;
$$;
grant execute on function public.reserve_kit(uuid, uuid, integer), public.add_rack(uuid, integer, integer, integer) to authenticated;
