-- These columns are always overwritten by a before-insert trigger (generated codes, the unit's
-- current grade). A default lets the generated client types treat them as optional on insert;
-- clients have no insert grant on them, so the default itself is never kept.
alter table public.unit alter column code set default '';
alter table public.location alter column code set default '';
alter table public.event alter column code set default '';
alter table public.inspection alter column grade_before set default 'A';
