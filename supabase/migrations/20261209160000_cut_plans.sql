-- Cut plans: the cut wizard stores where the piece was damaged, where the blade went and what
-- each resulting rectangle became. One `transformation` row per cut, next to its cut movement.

-- ---------------------------------------------------------------- per-material defaults

-- Safety margin around marked damage and blade width (kerf), per material. Placeholder values
-- for the test phase; the worker can change both for one cut.
alter table public.item_category
  add column cut_margin_mm integer not null default 10 check (cut_margin_mm between 0 and 200),
  add column kerf_mm numeric(3, 1) not null default 0 check (kerf_mm between 0 and 10);
update public.item_category set cut_margin_mm = 30 where code_prefix in ('MIR', 'GLS');
update public.item_category set kerf_mm = 3 where code_prefix = 'WOD';
grant update (cut_margin_mm, kerf_mm) on public.item_category to authenticated; -- "managers update" policy applies

-- ---------------------------------------------------------------- transformation

-- plan (version 1): { v, sheet {l, w, t}, photo, corners, margin, kerf, damage [], marks [], cuts [],
-- rects [{ path, x, y, l, w, use: child | offcut | waste, damaged, item_type_id, grade, code }],
-- usable_mm2, waste_mm2 }. cut_unit fills in each new piece's code.
create table public.transformation (
  id uuid primary key, -- the cut movement's id (the phone's UUID for the action)
  parent_unit_id uuid not null unique references public.unit (id), -- a piece is cut once: it becomes "transformed"
  plan jsonb not null check (jsonb_typeof(plan) = 'object' and pg_column_size(plan) < 65536),
  photo_path text check (photo_path ~ '^[A-Za-z0-9/_.-]{1,200}$'),
  usable_mm2 bigint not null check (usable_mm2 >= 0),
  waste_mm2 bigint not null check (waste_mm2 >= 0),
  operator_id uuid references public.app_user (id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index transformation_operator_id_idx on public.transformation (operator_id);

-- A row only exists next to its cut movement: same id, same unit, written by cut_unit.
create function private.transformation_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.movement m where m.id = new.id and m.kind = 'cut' and m.unit_id = new.parent_unit_id) then
    raise exception 'a transformation needs its cut movement' using errcode = 'check_violation', hint = 'failed';
  end if;
  new.operator_id := auth.uid();
  new.created_at := now();
  return new;
end;
$$;

create trigger transformation_before_insert
  before insert on public.transformation
  for each row execute function private.transformation_before_insert();
create trigger transformation_append_only
  before update or delete on public.transformation
  for each row execute function private.reject_change();
create trigger transformation_no_truncate
  before truncate on public.transformation
  for each statement execute function private.reject_change();
create trigger audit after insert on public.transformation for each row execute function private.audit();

alter table public.transformation enable row level security;
create policy "staff read" on public.transformation for select to authenticated using ((select private.is_staff()));
create policy "workers cut" on public.transformation for insert to authenticated with check ((select private.can_write()));
grant select on public.transformation to authenticated;
grant insert (id, parent_unit_id, plan, photo_path, usable_mm2, waste_mm2) on public.transformation to authenticated;
grant all on public.transformation to service_role;

-- ---------------------------------------------------------------- piece photos

insert into storage.buckets (id, name, public) values ('cuts', 'cuts', false);
create policy "staff read cut photos" on storage.objects for select to authenticated
  using (bucket_id = 'cuts' and (select private.is_staff()));
create policy "workers add cut photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'cuts' and (select private.can_write()));

-- ---------------------------------------------------------------- cut_unit with a plan

-- Without p_plan: exactly as before (children listed in p_children).
-- With p_plan: the children are the plan's rectangles used as child or offcut, and p_children must
-- be empty. The plan is checked against the parent (same sheet, rectangles inside it and not
-- overlapping, damaged rectangles are waste) and stored with the new codes in `transformation`.
drop function public.cut_unit(uuid, uuid, jsonb);
create function public.cut_unit(p_id uuid, p_parent uuid, p_children jsonb, p_plan jsonb default null)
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
  len numeric;
  wid numeric;
  sheet_l numeric;
  sheet_w numeric;
  rects jsonb;
  out_rects jsonb := '[]'::jsonb;
  made text;
  usable numeric := 0;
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
  len := coalesce(parent.length_mm, parent_type.length_mm, 0);
  wid := coalesce(parent.width_mm, parent_type.width_mm, 0);
  select id into strict workshop from public.location where code = 'LOC-WORKSHOP';

  if p_plan is null then
    select coalesce(sum((x.length_mm::bigint) * x.width_mm * x.qty), 0) into area
      from jsonb_to_recordset(p_children) as x (length_mm integer, width_mm integer, qty integer);
    if jsonb_array_length(p_children) = 0 or area > len * wid then
      raise exception 'children do not fit in the parent' using errcode = 'check_violation', hint = 'tooBig';
    end if;
    insert into public.movement (id, unit_id, kind, note) values (p_id, p_parent, 'cut', null);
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
    return;
  end if;

  -- ---- with a plan
  rects := p_plan -> 'rects';
  if jsonb_typeof(p_plan) <> 'object' or p_plan ->> 'v' is distinct from '1'
     or jsonb_array_length(coalesce(p_children, '[]'::jsonb)) > 0
     or jsonb_typeof(rects) is distinct from 'array' or jsonb_array_length(rects) not between 1 and 200 then
    raise exception 'malformed cut plan' using errcode = 'check_violation', hint = 'badPlan';
  end if;
  sheet_l := (p_plan #>> '{sheet,l}')::numeric;
  sheet_w := (p_plan #>> '{sheet,w}')::numeric;
  if not ((sheet_l = len and sheet_w = wid) or (sheet_l = wid and sheet_w = len)) then
    raise exception 'plan is for another size' using errcode = 'check_violation', hint = 'badPlan';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(rects) as r (x numeric, y numeric, l numeric, w numeric, use text, damaged boolean, item_type_id uuid, grade public.grade)
    where r.x is null or r.y is null or r.l is null or r.w is null
       or r.x < 0 or r.y < 0 or r.l < 1 or r.w < 1 or r.x + r.l > sheet_l or r.y + r.w > sheet_w
       or r.use is null or r.use not in ('child', 'offcut', 'waste')
       or (coalesce(r.damaged, false) and r.use <> 'waste')
       or (r.use = 'child' and not exists (select 1 from public.item_type t where t.id = r.item_type_id and t.tracking_mode = 'material'))
  ) then
    raise exception 'a rectangle is outside the piece, unknown, or damaged but kept' using errcode = 'check_violation', hint = 'badPlan';
  end if;
  if exists (
    with r as (
      select (e.r ->> 'x')::numeric x, (e.r ->> 'y')::numeric y, (e.r ->> 'l')::numeric l, (e.r ->> 'w')::numeric w, e.i
      from jsonb_array_elements(rects) with ordinality as e (r, i)
    )
    select 1 from r a join r b on a.i < b.i
    where a.x < b.x + b.l and b.x < a.x + a.l and a.y < b.y + b.w and b.y < a.y + a.w
  ) then
    raise exception 'rectangles overlap' using errcode = 'check_violation', hint = 'badPlan';
  end if;
  if (select count(*) from jsonb_array_elements(rects) as e (r) where e.r ->> 'use' <> 'waste') not between 1 and 50 then
    raise exception 'a cut makes 1 to 50 pieces' using errcode = 'check_violation', hint = 'badPlan';
  end if;

  insert into public.movement (id, unit_id, kind, note) values (p_id, p_parent, 'cut', null);
  for c in
    select e.r, (e.r ->> 'l')::numeric l, (e.r ->> 'w')::numeric w, e.r ->> 'use' as use,
           (e.r ->> 'item_type_id')::uuid item_type_id, (e.r ->> 'grade')::public.grade grade
    from jsonb_array_elements(rects) with ordinality as e (r, i)
    order by e.i
  loop
    if c.use = 'waste' then
      out_rects := out_rects || jsonb_build_array(c.r);
      continue;
    end if;
    insert into public.unit (item_type_id, parent_unit_id, length_mm, width_mm, thickness_mm, grade, location_id, is_offcut)
    values (
      case when c.use = 'offcut' then parent.item_type_id else c.item_type_id end,
      p_parent, round(greatest(c.l, c.w)), round(least(c.l, c.w)),
      coalesce(parent.thickness_mm, parent_type.thickness_mm), coalesce(c.grade, 'B'), workshop, c.use = 'offcut'
    )
    returning code into made;
    usable := usable + c.l * c.w;
    out_rects := out_rects || jsonb_build_array(c.r || jsonb_build_object('code', made));
    return next made;
  end loop;

  insert into public.transformation (id, parent_unit_id, plan, photo_path, usable_mm2, waste_mm2)
  values (
    p_id, p_parent,
    p_plan || jsonb_build_object('rects', out_rects, 'usable_mm2', round(usable), 'waste_mm2', round(len * wid - usable)),
    nullif(p_plan ->> 'photo', ''), round(usable), round(len * wid - usable)
  );
end;
$$;

grant execute on function public.cut_unit(uuid, uuid, jsonb, jsonb) to authenticated;
