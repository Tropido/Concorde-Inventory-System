-- Client ranks (decided 2026-12-24): each client has a rank, each rank says which condition grades it may
-- receive and whether it may book item types marked premium. The three client types stay for website prices.
-- Additive: professionals keep their A-B rule as silver, everyone else keeps A-C as iron.

create type public.client_rank as enum ('iron', 'bronze', 'silver', 'gold', 'platinum', 'diamond'); -- lowest first

create table public.rank_rule (
  rank public.client_rank primary key,
  max_grade public.grade not null check (max_grade <= 'C'), -- D-F never leave the warehouse
  premium boolean not null
);
insert into public.rank_rule (rank, max_grade, premium) values
  ('iron', 'C', false), ('bronze', 'C', false), ('silver', 'B', false),
  ('gold', 'B', true), ('platinum', 'A', true), ('diamond', 'A', true);

alter table public.rank_rule enable row level security;
create policy "staff read" on public.rank_rule for select to authenticated using ((select private.is_staff()));
create policy "admin updates" on public.rank_rule for update to authenticated
  using ((select private.has_role('{admin}'))) with check ((select private.has_role('{admin}')));
grant all on public.rank_rule to service_role;
grant select, update (max_grade, premium) on public.rank_rule to authenticated;

alter table public.client add column rank public.client_rank not null default 'iron' references public.rank_rule (rank);
update public.client set rank = 'silver' where type = 'professionnel';
grant insert (rank), update (rank) on public.client to authenticated;

alter table public.item_type add column premium boolean not null default false;
grant insert (premium), update (premium) on public.item_type to authenticated;

-- Refused when the line is added, not on picking day.
create function private.reservation_line_rank()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select t.premium from public.item_type t where t.id = new.item_type_id) and not (
    select r.premium from public.event e
      join public.client c on c.id = e.client_id
      join public.rank_rule r on r.rank = c.rank
     where e.id = new.event_id
  ) then
    raise exception 'premium item for this client rank' using errcode = 'check_violation', hint = 'rankPremium';
  end if;
  return new;
end;
$$;
create trigger reservation_line_rank before insert on public.reservation_line
  for each row execute function private.reservation_line_rank();

-- Same function as 20261116130448, with the client's rank rule in place of the client type.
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

-- Rentable units split by the best grades, for ranks that only take A or A-B (new columns last).
create or replace view public.item_stock with (security_invoker = true) as
select t.id as item_type_id,
  (count(u.id) filter (where u.status not in ('transformed', 'written_off')))::integer as total,
  (count(u.id) filter (where s.ok and u.grade <= 'C'))::integer as rentable,
  (count(u.id) filter (where u.status in ('picked', 'on_event')))::integer as out_now,
  (count(u.id) filter (where s.ok and u.grade = 'A'))::integer as rentable_a,
  (count(u.id) filter (where s.ok and u.grade <= 'B'))::integer as rentable_ab
from public.item_type t
left join public.unit u on u.item_type_id = t.id
left join lateral (
  select u.status not in ('transformed', 'written_off', 'missing', 'in_service') and not u.grade_provisional as ok
) s on true
group by t.id;
