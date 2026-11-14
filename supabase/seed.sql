-- Sample warehouse from docs/DESIGN.md (invented, consistent with the screens).
-- Movements are append-only: load this only into a project you will reset before the real labeling days.

-- ---------------------------------------------------------------- catalogue

insert into public.item_category (code_prefix, name_fr, name_en, name_ar) values
  ('CHR', 'Chaises', 'Chairs', 'كراسي'),
  ('TBL', 'Tables', 'Tables', 'طاولات'),
  ('MIR', 'Miroirs', 'Mirrors', 'مرايا'),
  ('GLS', 'Verrerie', 'Glassware', 'زجاجيات'),
  ('WOD', 'Bois', 'Wood', 'خشب'),
  ('TXT', 'Textiles', 'Textiles', 'أقمشة'),
  ('PAP', 'Papier', 'Paper', 'ورق'),
  ('DEC', 'Décor', 'Decor', 'ديكور'),
  ('SOF', 'Canapés', 'Sofas', 'أرائك');

-- ---------------------------------------------------------------- locations

insert into public.location (kind, segment, name, sort) values
  ('zone', 'A', 'Chaises', 1), ('zone', 'B', 'Tables', 2), ('zone', 'C', 'Verre et miroirs', 3),
  ('zone', 'D', 'Bois', 4), ('zone', 'E', 'Textiles et papier', 5), ('zone', 'F', 'Décor', 6),
  ('zone', 'SOL', 'Sol — grands meubles', 7),
  ('virtual', 'RECEPTION', 'Réception', 10), ('virtual', 'INSPECTION', 'Inspection', 11),
  ('virtual', 'QUARANTINE', 'Quarantaine', 12), ('virtual', 'WORKSHOP', 'Atelier', 13),
  ('virtual', 'DISPATCH', 'Quai d’expédition', 14), ('virtual', 'EVENTS', 'Sur événements', 15),
  ('virtual', 'MISSING', 'Manquant', 16), ('virtual', 'WRITTENOFF', 'Réformé', 17);

-- Racks: 3 levels × 4 slots of 24 pieces. Zone A has 6 racks, F 5, the others 4.
do $$
declare
  z record;
  rack uuid;
  lvl uuid;
begin
  for z in select id, segment from public.location where kind = 'zone' and segment ~ '^[A-F]$' loop
    for r in 1 .. case z.segment when 'A' then 6 when 'F' then 5 else 4 end loop
      insert into public.location (parent_id, kind, segment, sort) values (z.id, 'rack', 'R' || lpad(r::text, 2, '0'), r) returning id into rack;
      for lv in 1 .. 3 loop
        insert into public.location (parent_id, kind, segment, sort) values (rack, 'level', 'L' || lv, lv) returning id into lvl;
        insert into public.location (parent_id, kind, segment, capacity, sort) select lvl, 'slot', 'S' || s, 24, s from generate_series(1, 4) s;
      end loop;
    end loop;
  end loop;
end $$;

insert into public.location (parent_id, kind, segment, capacity, sort)
select id, 'floor', 'S' || n, 10, n from public.location, generate_series(1, 4) n where code = 'LOC-SOL';

-- Rack A-R03 as drawn in the rack view.
update public.location l set capacity = v.cap
from (values ('LOC-A-R03-L3-S4', 32), ('LOC-A-R03-L2-S1', 32), ('LOC-A-R03-L2-S3', 60), ('LOC-A-R03-L1-S1', 20),
             ('LOC-A-R03-L1-S2', 20), ('LOC-A-R03-L1-S3', 8), ('LOC-A-R03-L1-S4', 16)) v (code, cap)
where l.code = v.code;

-- ---------------------------------------------------------------- item types

insert into public.item_type (category_id, name_fr, name_ar, tracking_mode, consumable, length_mm, width_mm, thickness_mm, uom,
                              replacement_value_tnd, repair_cost_tnd, home_location_id, buffer_days_before, buffer_days_after, low_stock_threshold)
select c.id, v.name_fr, v.name_ar, v.mode::public.tracking_mode, v.consumable, v.l, v.w, v.t, v.uom, v.value, v.repair,
       (select id from public.location where code = v.home), v.before, v.after, v.low
from (values
  ('CHR', 'Chaise Napoléon dorée', 'كرسي نابليون ذهبي', 'unit', false, null, null, null, 'pc', 180, 45, 'LOC-A-R03-L2-S4', 1, 1, null),
  ('CHR', 'Chaise Chiavari blanche', 'كرسي شيافاري أبيض', 'unit', false, null, null, null, 'pc', 150, 35, 'LOC-A-R03-L2-S1', 1, 1, null),
  ('CHR', 'Chaise Chiavari transparente', 'كرسي شيافاري شفاف', 'unit', false, null, null, null, 'pc', 170, 40, 'LOC-A-R03-L2-S2', 1, 1, null),
  ('CHR', 'Chaise pliante bois', 'كرسي خشبي قابل للطي', 'unit', false, null, null, null, 'pc', 60, 15, 'LOC-A-R03-L1-S1', 1, 1, null),
  ('CHR', 'Banc bois', 'مقعد خشبي', 'unit', false, null, null, null, 'pc', 220, 50, 'LOC-A-R03-L1-S3', 1, 1, null),
  ('CHR', 'Tabouret haut noir', 'كرسي عالٍ أسود', 'unit', false, null, null, null, 'pc', 120, 30, 'LOC-A-R03-L1-S4', 1, 1, null),
  ('TXT', 'Housse de chaise lin', 'غطاء كرسي كتان', 'unit', false, null, null, null, 'pc', 25, 8, 'LOC-A-R03-L2-S3', 0, 2, null),
  ('TBL', 'Table ronde 180 cm', 'طاولة دائرية 180 سم', 'unit', false, 1800, 1800, null, 'pc', 650, 60, null, 1, 1, null),
  ('TBL', 'Table cocktail haute', 'طاولة كوكتيل عالية', 'unit', false, null, null, null, 'pc', 350, 40, null, 1, 1, null),
  ('MIR', 'Miroir biseauté 120×80', 'مرآة مشطوفة 120×80', 'material', false, 1200, 800, 5, 'pc', 480, 0, 'LOC-C-R02-L1-S2', 1, 1, null),
  ('MIR', 'Miroir 60×40', 'مرآة 60×40', 'material', false, 600, 400, 5, 'pc', 140, 0, null, 1, 1, null),
  ('MIR', 'Miroir brut 240×160', 'مرآة خام 240×160', 'material', false, 2400, 1600, 5, 'pc', 1600, 0, null, 0, 0, null),
  ('MIR', 'Centre de table miroir', 'مرآة وسط الطاولة', 'material', false, 300, 300, 4, 'pc', 45, 0, null, 1, 1, null),
  ('GLS', 'Caisse verres à vin (24)', 'صندوق كؤوس نبيذ (24)', 'crate', false, null, null, null, 'pc', 96, 4, null, 1, 1, null),
  ('WOD', 'Plaque bois chêne 60×40', 'لوح خشب بلوط 60×40', 'material', false, 600, 400, 18, 'pc', 70, 15, null, 1, 1, null),
  ('TXT', 'Nappe satin ivoire', 'مفرش ساتان عاجي', 'unit', false, null, null, null, 'pc', 85, 20, null, 0, 2, null),
  ('TXT', 'Organza blanc (rouleau)', 'أورغانزا بيضاء (لفّة)', 'roll', true, null, null, null, 'm', 4.5, 0, null, 0, 0, 30),
  ('TXT', 'Tulle ivoire (rouleau)', 'تول عاجي (لفّة)', 'roll', true, null, null, null, 'm', 3.8, 0, null, 0, 0, 25),
  ('PAP', 'Papier kraft (rouleau)', 'ورق كرافت (لفّة)', 'roll', true, null, null, null, 'm', 1.2, 0, null, 0, 0, 20),
  ('DEC', 'Chandelier cristal 5 branches', 'شمعدان كريستال 5 فروع', 'unit', false, null, null, null, 'pc', 260, 60, null, 1, 1, null),
  ('DEC', 'Arche florale bois', 'قوس زهور خشبي', 'unit', false, null, null, null, 'pc', 900, 120, null, 1, 2, null),
  ('SOF', 'Canapé Chesterfield velours vert', 'أريكة تشسترفيلد مخمل أخضر', 'unit', false, null, null, null, 'pc', 2800, 300, null, 1, 2, null)
) v (cat, name_fr, name_ar, mode, consumable, l, w, t, uom, value, repair, home, before, after, low)
join public.item_category c on c.code_prefix = v.cat;

-- ---------------------------------------------------------------- dated history (triggers paused)
-- The mirror CE-MIR-000198 runs from the review queue to the report and the cut wizard; CE-CHR-000377
-- is the provisional chair the scanner refuses. Their rows carry past timestamps, so the triggers
-- that stamp now() are paused while they are written, and the end state is written explicitly.

alter table public.unit disable trigger user;
alter table public.movement disable trigger user;
alter table public.inspection disable trigger user;

create temporary table seed_ids as
select (select id from public.item_type where name_fr = 'Miroir biseauté 120×80') as mirror,
       (select id from public.item_type where name_fr = 'Miroir brut 240×160') as raw,
       (select id from public.item_type where name_fr = 'Chaise Napoléon dorée') as napoleon,
       (select id from public.location where code = 'LOC-C-R02-L1-S2') as c_slot,
       (select id from public.location where code = 'LOC-A-R03-L2-S4') as a_slot,
       (select id from public.location where code = 'LOC-WORKSHOP') as workshop,
       (select id from public.location where code = 'LOC-DISPATCH') as dock,
       (select id from public.location where code = 'LOC-EVENTS') as events,
       (select id from public.location where code = 'LOC-INSPECTION') as inspection;

insert into public.unit (code, item_type_id, parent_unit_id, length_mm, width_mm, thickness_mm, grade, grade_provisional, damage_tags, status, location_id, acquired_at, cost_tnd, created_at)
select 'CE-MIR-000041', raw, null, 2400, 1600, 5, 'B', false, '{}', 'transformed', workshop, '2024-03-01', 1450, '2024-03-01 10:00+01' from seed_ids;

insert into public.unit (code, item_type_id, parent_unit_id, length_mm, width_mm, thickness_mm, grade, grade_provisional, damage_tags, status, location_id, acquired_at, created_at)
select v.code, s.mirror, (select id from public.unit where code = 'CE-MIR-000041'), 1200, 800, 5, v.grade::public.grade, v.prov,
       v.tags::public.damage_tag[], v.status::public.unit_status,
       case v.at when 'slot' then s.c_slot when 'events' then s.events else s.inspection end,
       '2024-03-12', '2024-03-12 09:00+01'
from seed_ids s, (values
  ('CE-MIR-000197', 'B', false, '{}', 'available', 'slot'),
  ('CE-MIR-000198', 'E', true, '{cracked,chipped}', 'in_inspection', 'inspection'),
  ('CE-MIR-000199', 'A', false, '{}', 'on_event', 'events'),
  ('CE-MIR-000200', 'B', false, '{}', 'available', 'slot')
) v (code, grade, prov, tags, status, at);

insert into public.unit (code, item_type_id, grade, grade_provisional, damage_tags, status, location_id, acquired_at, created_at)
select 'CE-CHR-000377', napoleon, 'D', true, '{wobbly}', 'in_inspection', inspection, '2025-02-03', '2025-02-03 09:00+01' from seed_ids;

insert into public.movement (unit_id, kind, from_location_id, to_location_id, server_time, note)
select (select id from public.unit where code = v.code), v.kind::public.movement_kind,
       (select id from public.location where code = v.from_code), (select id from public.location where code = v.to_code),
       v.at::timestamptz, v.note
from (values
  ('CE-MIR-000041', 'receive', null, 'LOC-WORKSHOP', '2024-03-01 10:00+01', null),
  ('CE-MIR-000041', 'cut', 'LOC-WORKSHOP', null, '2024-03-12 09:00+01', 'Découpe en 4 × 1200 × 800'),
  ('CE-MIR-000197', 'receive', null, 'LOC-WORKSHOP', '2024-03-12 09:00+01', 'Découpé de CE-MIR-000041'),
  ('CE-MIR-000197', 'put_away', 'LOC-WORKSHOP', 'LOC-C-R02-L1-S2', '2024-03-12 10:00+01', null),
  ('CE-MIR-000198', 'receive', null, 'LOC-WORKSHOP', '2024-03-12 09:00+01', 'Découpé de CE-MIR-000041'),
  ('CE-MIR-000198', 'put_away', 'LOC-WORKSHOP', 'LOC-C-R02-L1-S2', '2024-03-12 10:00+01', null),
  ('CE-MIR-000198', 'pick', 'LOC-C-R02-L1-S2', 'LOC-DISPATCH', '2026-11-06 11:12+01', 'Mariage Trabelsi'),
  ('CE-MIR-000198', 'dispatch', 'LOC-DISPATCH', 'LOC-EVENTS', '2026-11-07 14:30+01', 'Mariage Trabelsi · Sousse'),
  ('CE-MIR-000198', 'return', 'LOC-EVENTS', 'LOC-INSPECTION', '2026-11-10 18:05+01', 'Mariage Trabelsi · Sousse'),
  ('CE-MIR-000199', 'receive', null, 'LOC-WORKSHOP', '2024-03-12 09:00+01', 'Découpé de CE-MIR-000041'),
  ('CE-MIR-000199', 'put_away', 'LOC-WORKSHOP', 'LOC-C-R02-L1-S2', '2024-03-12 10:00+01', null),
  ('CE-MIR-000199', 'pick', 'LOC-C-R02-L1-S2', 'LOC-DISPATCH', '2026-11-12 09:40+01', 'Gala Fondation Carthage'),
  ('CE-MIR-000199', 'dispatch', 'LOC-DISPATCH', 'LOC-EVENTS', '2026-11-13 08:15+01', 'Gala Fondation Carthage · Tunis'),
  ('CE-MIR-000200', 'receive', null, 'LOC-WORKSHOP', '2024-03-12 09:00+01', 'Découpé de CE-MIR-000041'),
  ('CE-MIR-000200', 'put_away', 'LOC-WORKSHOP', 'LOC-C-R02-L1-S2', '2024-03-12 10:00+01', null),
  ('CE-CHR-000377', 'receive', null, 'LOC-RECEPTION', '2025-02-03 09:00+01', null),
  ('CE-CHR-000377', 'put_away', 'LOC-RECEPTION', 'LOC-A-R03-L2-S4', '2025-02-03 11:00+01', null),
  ('CE-CHR-000377', 'pick', 'LOC-A-R03-L2-S4', 'LOC-DISPATCH', '2026-11-06 10:30+01', 'Mariage Trabelsi'),
  ('CE-CHR-000377', 'dispatch', 'LOC-DISPATCH', 'LOC-EVENTS', '2026-11-07 14:30+01', 'Mariage Trabelsi · Sousse'),
  ('CE-CHR-000377', 'return', 'LOC-EVENTS', 'LOC-INSPECTION', '2026-11-10 18:05+01', 'Mariage Trabelsi · Sousse')
) v (code, kind, from_code, to_code, at, note);

insert into public.inspection (unit_id, grade_before, grade_after, damage_tags, photos, review_status, reviewed_at, note, created_at)
select (select id from public.unit where code = v.code), v.b::public.grade, v.a::public.grade, v.tags::public.damage_tag[], v.photos::text[],
       v.status::public.review_status, v.reviewed::timestamptz, v.note, v.at::timestamptz
from (values
  ('CE-MIR-000198', 'B', 'B', '{}', '{}', 'approved', '2026-09-21 16:40+01', null, '2026-09-21 16:40+01'),
  ('CE-MIR-000198', 'B', 'E', '{cracked,chipped}', '{inspections/CE-MIR-000198/1.jpg,inspections/CE-MIR-000198/2.jpg}', 'provisional', null,
   'Fissure diagonale d’environ 35 cm dans le coin supérieur droit, coin bas ébréché. La moitié gauche est intacte.', '2026-11-11 09:20+01'),
  ('CE-CHR-000377', 'B', 'D', '{wobbly}', '{inspections/CE-CHR-000377/1.jpg}', 'provisional', null, null, '2026-11-11 09:35+01')
) v (code, b, a, tags, photos, status, reviewed, note, at);

alter table public.unit enable trigger user;
alter table public.movement enable trigger user;
alter table public.inspection enable trigger user;

-- Generated codes continue after the hand-written ones.
update public.item_category set last_number = 200 where code_prefix = 'MIR';
update public.item_category set last_number = 400 where code_prefix = 'CHR';

-- ---------------------------------------------------------------- stock (through the real triggers)

-- Rack A-R03 exactly as drawn: slot, item, count, grade.
insert into public.unit (item_type_id, location_id, grade)
select t.id, l.id, v.grade::public.grade
from (values
  ('LOC-A-R03-L3-S1', 'Chaise Napoléon dorée', 24, 'A'), ('LOC-A-R03-L3-S2', 'Chaise Napoléon dorée', 20, 'B'),
  ('LOC-A-R03-L3-S4', 'Chaise Chiavari blanche', 30, 'A'), ('LOC-A-R03-L2-S1', 'Chaise Chiavari blanche', 32, 'A'),
  ('LOC-A-R03-L2-S2', 'Chaise Chiavari transparente', 18, 'B'), ('LOC-A-R03-L2-S3', 'Housse de chaise lin', 40, 'B'),
  ('LOC-A-R03-L2-S4', 'Chaise Napoléon dorée', 9, 'A'), ('LOC-A-R03-L2-S4', 'Chaise Napoléon dorée', 7, 'B'),
  ('LOC-A-R03-L2-S4', 'Chaise Napoléon dorée', 2, 'C'), ('LOC-A-R03-L1-S1', 'Chaise pliante bois', 16, 'C'),
  ('LOC-A-R03-L1-S3', 'Banc bois', 6, 'B'), ('LOC-A-R03-L1-S4', 'Tabouret haut noir', 12, 'A'),
  -- Waiting for put-away.
  ('LOC-RECEPTION', 'Chaise Napoléon dorée', 6, 'B'), ('LOC-RECEPTION', 'Chaise Chiavari blanche', 8, 'A'),
  ('LOC-RECEPTION', 'Tabouret haut noir', 4, 'A'),
  ('LOC-SOL-S1', 'Canapé Chesterfield velours vert', 3, 'A'), ('LOC-SOL-S2', 'Arche florale bois', 2, 'B')
) v (loc, item, n, grade)
join public.location l on l.code = v.loc
join public.item_type t on t.name_fr = v.item
cross join lateral generate_series(1, v.n);

-- Every other rack filled to the occupancy shown on the floor map, one item type per slot.
insert into public.unit (item_type_id, location_id, grade, contents_count, length_mm, width_mm, thickness_mm)
select t.id, s.id, (array['A', 'A', 'A', 'B', 'B', 'C'])[1 + (g % 6)]::public.grade,
       case when t.tracking_mode = 'crate' then 24 end, t.length_mm, t.width_mm, t.thickness_mm
from (values
  ('A', 1, 86), ('A', 2, 92), ('A', 4, 96), ('A', 5, 90), ('A', 6, 86),
  ('B', 1, 70), ('B', 2, 58), ('B', 3, 66), ('B', 4, 62),
  ('C', 1, 74), ('C', 2, 79), ('C', 3, 62), ('C', 4, 69),
  ('D', 1, 55), ('D', 2, 63), ('D', 3, 49), ('D', 4, 65),
  ('E', 1, 81), ('E', 2, 72), ('E', 3, 84), ('E', 4, 71),
  ('F', 1, 44), ('F', 2, 52), ('F', 3, 39), ('F', 4, 58), ('F', 5, 52)
) r (zone, rack, pct)
join public.location s on s.kind = 'slot' and s.code like format('LOC-%s-R%s-%%', r.zone, lpad(r.rack::text, 2, '0'))
-- C-R02-L1-S2 already holds two mirrors from the history above.
cross join lateral generate_series(1, round(s.capacity * r.pct / 100.0)::integer - case when s.code = 'LOC-C-R02-L1-S2' then 2 else 0 end) g
join public.item_type t on t.name_fr = (
  case r.zone
    when 'A' then (array['Chaise Napoléon dorée', 'Chaise Chiavari blanche', 'Chaise Chiavari transparente', 'Chaise pliante bois'])
    when 'B' then (array['Table ronde 180 cm', 'Table cocktail haute', 'Table ronde 180 cm', 'Table cocktail haute'])
    when 'C' then (array['Miroir biseauté 120×80', 'Caisse verres à vin (24)', 'Centre de table miroir', 'Miroir 60×40'])
    when 'D' then (array['Plaque bois chêne 60×40', 'Plaque bois chêne 60×40', 'Plaque bois chêne 60×40', 'Plaque bois chêne 60×40'])
    when 'E' then (array['Nappe satin ivoire', 'Housse de chaise lin', 'Nappe satin ivoire', 'Housse de chaise lin'])
    else (array['Chandelier cristal 5 branches', 'Centre de table miroir', 'Chandelier cristal 5 branches', 'Centre de table miroir'])
  end
)[1 + (right(s.code, 1)::integer - 1) % 4];

-- Consumable rolls (remaining metres).
insert into public.unit (item_type_id, location_id, remaining_length_m)
select t.id, (select id from public.location where code = 'LOC-E-R04-L3-S4'), v.m
from (values ('Organza blanc (rouleau)', 12), ('Tulle ivoire (rouleau)', 18), ('Papier kraft (rouleau)', 8)) v (item, m)
join public.item_type t on t.name_fr = v.item;
