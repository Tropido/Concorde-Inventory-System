// The structure of a Postgres database as plain rows, read from the catalogs. `q(sql)` returns rows.
// Used on the live projects (export) and on the migration files replayed in PGlite, so both compare.
const APP = "('public', 'private')";
export const SCHEMA_QUERIES = {
  columns: `select n.nspname || '.' || c.relname as "table", a.attname as name, format_type(a.atttypid, a.atttypmod) as type, a.attnotnull as not_null,
      pg_get_expr(d.adbin, d.adrelid) as "default", a.attidentity::text as identity
    from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
    left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
    where n.nspname in ${APP} and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped order by 1, a.attname`,
  enums: `select t.typname as name, array_to_json(array_agg(e.enumlabel::text order by e.enumsortorder))::text as "values"
    from pg_enum e join pg_type t on t.oid = e.enumtypid join pg_namespace n on n.oid = t.typnamespace where n.nspname in ${APP} group by 1 order by 1`,
  constraints: `select conrelid::regclass::text as "table", conname as name, pg_get_constraintdef(oid) as def
    from pg_constraint where connamespace::regnamespace::text in ${APP} and contype <> 'n' order by 1, 2`,
  indexes: `select tablename as "table", indexname as name, indexdef as def from pg_indexes where schemaname in ${APP} order by 1, 2`,
  views: `select n.nspname || '.' || c.relname as name, array_to_json(c.reloptions)::text as options, pg_get_viewdef(c.oid) as def
    from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ${APP} and c.relkind in ('v', 'm') order by 1`,
  functions: `select p.oid::regprocedure::text as name, p.prosecdef as definer, pg_get_functiondef(p.oid) as def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ${APP} and p.prokind = 'f' order by 1`,
  triggers: `select tgrelid::regclass::text as "table", tgname as name, tgenabled::text as enabled, pg_get_triggerdef(t.oid) as def
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
    where not tgisinternal and (n.nspname in ${APP} or n.nspname = 'auth' and c.relname = 'users') order by 1, 2`,
  policies: `select schemaname || '.' || tablename as "table", policyname as name, permissive, array_to_json(roles::text[])::text as roles, cmd, qual, with_check
    from pg_policies where schemaname in ('public', 'private', 'storage') order by 1, 2, 5`,
  rls: `select n.nspname || '.' || c.relname as "table", c.relrowsecurity as enabled
    from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ${APP} and c.relkind = 'r' order by 1`,
  table_grants: `select table_schema || '.' || table_name as "table", grantee, privilege_type as privilege
    from information_schema.role_table_grants where table_schema in ${APP} and grantee in ('anon', 'authenticated', 'PUBLIC') order by 1, 2, 3`,
  column_grants: `select g.table_schema || '.' || g.table_name as "table", g.column_name as "column", g.grantee, g.privilege_type as privilege
    from information_schema.role_column_grants g where g.table_schema in ${APP} and g.grantee in ('anon', 'authenticated', 'PUBLIC') and g.privilege_type <> 'SELECT'
    order by 1, 2, 3, 4`,
  function_grants: `select p.oid::regprocedure::text as function, r.rolname as grantee
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace cross join (values ('anon'), ('authenticated')) r (rolname)
    where n.nspname in ${APP} and p.prokind = 'f' and has_function_privilege(r.rolname::name, p.oid, 'execute') order by 1, 2`,
  sequences: `select schemaname || '.' || sequencename as name, data_type::text as type, start_value::text as start, increment_by::text as step
    from pg_sequences where schemaname in ${APP} order by 1`,
};

export async function readSchema(q) {
  const out = {};
  for (const [part, sql] of Object.entries(SCHEMA_QUERIES)) out[part] = await q(sql);
  return out;
}
