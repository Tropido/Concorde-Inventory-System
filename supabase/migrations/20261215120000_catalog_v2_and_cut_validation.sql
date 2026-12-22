-- Catalogue V2 metadata/imagery, dual-format label templates, and server-side cut damage validation.
-- STAGED MIGRATION: Apply on an isolated Staging Supabase project first, verify with write-path E2E
-- tests and regenerate `lib/supabase/database.types.ts` via `npm run db:types` before production.
-- Additive and non-destructive: preserves all existing rows, codes, movements, triggers and RLS.
--
-- Rollback (only if needed before any V2 image/description/dual-label data is written):
--   drop index if exists public.item_type_active_idx;
--   alter table public.item_type drop column if exists images, drop column if exists archived, drop column if exists description;
--   drop policy if exists "managers delete product images" on storage.objects;
--   drop policy if exists "managers update product images" on storage.objects;
--   drop policy if exists "managers write product images" on storage.objects;
--   drop policy if exists "staff read product images" on storage.objects;
--   delete from storage.buckets where id = 'product-images'; -- only when bucket is empty
--   alter table public.label_print_job drop constraint if exists label_print_job_template_check;
--   alter table public.label_print_job add constraint label_print_job_template_check check (template in ('50x25', '25x15'));
--   -- Re-apply `public.cut_unit` from `20261209160000_cut_plans.sql`, then drop private geometry helpers.

-- ---------------------------------------------------------------- 1. Catalogue V2 extensions

alter table public.item_type
  add column if not exists description text check (length(description) <= 2000),
  add column if not exists archived boolean not null default false,
  add column if not exists images jsonb not null default '[]'::jsonb
    check (jsonb_typeof(images) = 'array' and pg_column_size(images) < 32768);

create index if not exists item_type_active_idx on public.item_type (category_id) where not archived;

grant insert (description, archived, images),
      update (description, archived, images)
  on public.item_type to authenticated; -- existing "managers insert" / "managers update" RLS applies

-- ---------------------------------------------------------------- 2. Product image storage bucket

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'staff read product images'
  ) then
    create policy "staff read product images" on storage.objects for select to authenticated
      using (bucket_id = 'product-images' and (select private.is_staff()));
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'managers write product images'
  ) then
    create policy "managers write product images" on storage.objects for insert to authenticated
      with check (bucket_id = 'product-images' and (select private.can_manage()));
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'managers update product images'
  ) then
    create policy "managers update product images" on storage.objects for update to authenticated
      using (bucket_id = 'product-images' and (select private.can_manage()))
      with check (bucket_id = 'product-images' and (select private.can_manage()));
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'managers delete product images'
  ) then
    create policy "managers delete product images" on storage.objects for delete to authenticated
      using (bucket_id = 'product-images' and (select private.can_manage()));
  end if;
end $$;

-- ---------------------------------------------------------------- 3. Dual-format label templates

alter table public.label_print_job
  drop constraint if exists label_print_job_template_check;

alter table public.label_print_job
  add constraint label_print_job_template_check
  check (template in ('50x25', '25x15', 'qr-50x25', 'dual-50x25', 'dual-70x35'));

-- ---------------------------------------------------------------- 4. Server-side cut damage intersection check
-- Closes Roadmap V2 Phase 6 security requirement: matches `lib/cut.ts` (`touches()`):
-- handles line (`free`/`crack`), polygon (`corner`/`edge`, including interior), and circle (`hole`)
-- damages with safety margin, and enforces rejection inside `public.cut_unit()`.

create or replace function private.point_rect_dist_sq(px numeric, py numeric, rx numeric, ry numeric, rl numeric, rw numeric)
returns numeric
language sql
immutable
strict
set search_path = ''
as $$
  select
    power(greatest(rx - px, 0, px - (rx + rl)), 2) +
    power(greatest(ry - py, 0, py - (ry + rw)), 2);
$$;

create or replace function private.point_segment_dist_sq(px numeric, py numeric, p1x numeric, p1y numeric, p2x numeric, p2y numeric)
returns numeric
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  vx numeric := p2x - p1x;
  vy numeric := p2y - p1y;
  len_sq numeric := vx * vx + vy * vy;
  t numeric;
begin
  if len_sq <= 0.000001 then
    return power(px - p1x, 2) + power(py - p1y, 2);
  end if;
  t := greatest(0, least(1, ((px - p1x) * vx + (py - p1y) * vy) / len_sq));
  return power(px - (p1x + t * vx), 2) + power(py - (p1y + t * vy), 2);
end;
$$;

-- Liang-Barsky segment-box intersection (exact parity with `segHitsBox` in lib/cut.ts).
create or replace function private.segment_hits_rect(p1x numeric, p1y numeric, p2x numeric, p2y numeric, rx numeric, ry numeric, rl numeric, rw numeric)
returns boolean
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  t0 numeric := 0;
  t1 numeric := 1;
  dx numeric := p2x - p1x;
  dy numeric := p2y - p1y;
  p numeric;
  q numeric;
  t numeric;
  i integer;
begin
  for i in 1 .. 4 loop
    if i = 1 then p := -dx; q := p1x - rx;
    elsif i = 2 then p := dx; q := rx + rl - p1x;
    elsif i = 3 then p := -dy; q := p1y - ry;
    else p := dy; q := ry + rw - p1y;
    end if;
    if p = 0 then
      if q < 0 then return false; end if;
    else
      t := q / p;
      if p < 0 then t0 := greatest(t0, t);
      else t1 := least(t1, t);
      end if;
      if t0 > t1 then return false; end if;
    end if;
  end loop;
  return true;
end;
$$;

-- Ray-casting point-in-polygon check (exact parity with `insidePolygon` in lib/cut.ts).
create or replace function private.point_in_polygon(px numeric, py numeric, pts jsonb)
returns boolean
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  n integer := jsonb_array_length(pts);
  i integer;
  j integer := n - 1;
  xi numeric;
  yi numeric;
  xj numeric;
  yj numeric;
  dy numeric;
  inside boolean := false;
begin
  if n < 3 then return false; end if;
  for i in 0 .. n - 1 loop
    if jsonb_typeof(pts -> i) <> 'array' or jsonb_typeof(pts -> j) <> 'array' then
      return false;
    end if;
    xi := (pts -> i ->> 0)::numeric;
    yi := (pts -> i ->> 1)::numeric;
    xj := (pts -> j ->> 0)::numeric;
    yj := (pts -> j ->> 1)::numeric;
    if xi is null or yi is null or xj is null or yj is null then
      return false;
    end if;
    dy := nullif(yj - yi, 0);
    if dy is not null and ((yi > py) <> (yj > py)) and (px < ((xj - xi) * (py - yi)) / dy + xi) then
      inside := not inside;
    end if;
    j := i;
  end loop;
  return inside;
end;
$$;

create or replace function private.rect_touches_damage(p_damage jsonb, p_margin numeric, rx numeric, ry numeric, rl numeric, rw numeric)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  d jsonb;
  dtype text;
  pts jsonb;
  n integer;
  seg_count integer;
  i integer;
  j integer;
  p1x numeric;
  p1y numeric;
  p2x numeric;
  p2y numeric;
  cx numeric;
  cy numeric;
  rad numeric;
  m numeric := greatest(coalesce(p_margin, 0), 0);
  m2 numeric := power(m, 2);
begin
  if p_damage is null or jsonb_typeof(p_damage) <> 'array' then
    return false;
  end if;
  if rx is null or ry is null or rl is null or rw is null then
    return true;
  end if;
  for d in select * from jsonb_array_elements(p_damage)
  loop
    if jsonb_typeof(d) <> 'object' then
      raise exception 'malformed damage entry' using errcode = 'check_violation', hint = 'badPlan';
    end if;
    dtype := coalesce(d ->> 'type', 'line');
    if dtype = 'circle' then
      if jsonb_typeof(d -> 'c') <> 'array' then
        raise exception 'malformed circle damage' using errcode = 'check_violation', hint = 'badPlan';
      end if;
      cx := (d -> 'c' ->> 0)::numeric;
      cy := (d -> 'c' ->> 1)::numeric;
      rad := greatest(coalesce((d ->> 'r')::numeric, 0), 0);
      if cx is null or cy is null then
        raise exception 'malformed circle coordinates' using errcode = 'check_violation', hint = 'badPlan';
      end if;
      if private.point_rect_dist_sq(cx, cy, rx, ry, rl, rw) <= power(rad + m, 2) then
        return true;
      end if;
      continue;
    end if;

    pts := coalesce(d -> 'points', d -> 'pts');
    if pts is null or jsonb_typeof(pts) <> 'array' then
      continue;
    end if;
    n := jsonb_array_length(pts);
    if n = 0 then
      continue;
    end if;
    if n = 1 then
      if jsonb_typeof(pts -> 0) <> 'array' then
        raise exception 'malformed damage point' using errcode = 'check_violation', hint = 'badPlan';
      end if;
      p1x := (pts -> 0 ->> 0)::numeric;
      p1y := (pts -> 0 ->> 1)::numeric;
      if p1x is null or p1y is null then
        raise exception 'malformed damage coordinates' using errcode = 'check_violation', hint = 'badPlan';
      end if;
      if private.point_rect_dist_sq(p1x, p1y, rx, ry, rl, rw) <= m2 then
        return true;
      end if;
      continue;
    end if;

    seg_count := case when dtype = 'polygon' then n else n - 1 end;
    for i in 0 .. seg_count - 1 loop
      j := (i + 1) % n;
      if jsonb_typeof(pts -> i) <> 'array' or jsonb_typeof(pts -> j) <> 'array' then
        raise exception 'malformed damage segment' using errcode = 'check_violation', hint = 'badPlan';
      end if;
      p1x := (pts -> i ->> 0)::numeric;
      p1y := (pts -> i ->> 1)::numeric;
      p2x := (pts -> j ->> 0)::numeric;
      p2y := (pts -> j ->> 1)::numeric;
      if p1x is null or p1y is null or p2x is null or p2y is null then
        raise exception 'malformed damage coordinates' using errcode = 'check_violation', hint = 'badPlan';
      end if;
      if private.segment_hits_rect(p1x, p1y, p2x, p2y, rx, ry, rl, rw)
         or private.point_rect_dist_sq(p1x, p1y, rx, ry, rl, rw) <= m2
         or private.point_rect_dist_sq(p2x, p2y, rx, ry, rl, rw) <= m2
         or private.point_segment_dist_sq(rx, ry, p1x, p1y, p2x, p2y) <= m2
         or private.point_segment_dist_sq(rx + rl, ry, p1x, p1y, p2x, p2y) <= m2
         or private.point_segment_dist_sq(rx + rl, ry + rw, p1x, p1y, p2x, p2y) <= m2
         or private.point_segment_dist_sq(rx, ry + rw, p1x, p1y, p2x, p2y) <= m2 then
        return true;
      end if;
    end loop;

    if dtype = 'polygon' and private.point_in_polygon(rx + rl / 2, ry + rw / 2, pts) then
      return true;
    end if;
  end loop;
  return false;
exception
  when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'malformed damage numbers' using errcode = 'check_violation', hint = 'badPlan';
end;
$$;

grant execute on function
  private.point_rect_dist_sq(numeric, numeric, numeric, numeric, numeric, numeric),
  private.point_segment_dist_sq(numeric, numeric, numeric, numeric, numeric, numeric),
  private.segment_hits_rect(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric),
  private.point_in_polygon(numeric, numeric, jsonb),
  private.rect_touches_damage(jsonb, numeric, numeric, numeric, numeric, numeric)
  to authenticated;

-- Upgrade `public.cut_unit` in place: adds NULL-safe sheet checks and independent server-side
-- `private.rect_touches_damage` enforcement (exact same signature, grants, security invoker).
create or replace function public.cut_unit(p_id uuid, p_parent uuid, p_children jsonb, p_plan jsonb default null)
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
  plan_margin numeric;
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
  begin
    sheet_l := (p_plan #>> '{sheet,l}')::numeric;
    sheet_w := (p_plan #>> '{sheet,w}')::numeric;
    plan_margin := greatest(coalesce((p_plan ->> 'margin')::numeric, 0), 0);
  exception
    when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'malformed plan dimensions' using errcode = 'check_violation', hint = 'badPlan';
  end;
  if sheet_l is null or sheet_w is null or not ((sheet_l = len and sheet_w = wid) or (sheet_l = wid and sheet_w = len)) then
    raise exception 'plan is for another size' using errcode = 'check_violation', hint = 'badPlan';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(rects) as r (x numeric, y numeric, l numeric, w numeric, use text, damaged boolean, item_type_id uuid, grade public.grade)
    where r.x is null or r.y is null or r.l is null or r.w is null
       or r.x < 0 or r.y < 0 or r.l < 1 or r.w < 1 or r.x + r.l > sheet_l or r.y + r.w > sheet_w
       or r.use is null or r.use not in ('child', 'offcut', 'waste')
       or (coalesce(r.damaged, false) and r.use <> 'waste')
       or (r.use <> 'waste' and private.rect_touches_damage(p_plan -> 'damage', plan_margin, r.x, r.y, r.l, r.w))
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
