// docs/POLICY-MAP.md against the policies of the old database: no rule without a replacement.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { migrate, oldDb } from "./old-db.mjs";

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");

test("every old policy has its function and its test in the map", async () => {
  const pg = await oldDb();
  await migrate(pg);
  const policies = (await pg.query("select schemaname || '.' || tablename as t, policyname as p, cmd, coalesce(qual, '') || ' ' || coalesce(with_check, '') as rule from pg_policies")).rows;
  await pg.close();
  const rows = read("docs/POLICY-MAP.md").split("## Column grants")[0].split("\n").filter((l) => /^\| (public|storage)\./.test(l)).map((l) => l.split("|").slice(1, -1).map((x) => x.trim()));
  const key = (t, p, cmd) => `${t} | ${p} | ${cmd}`;
  assert.deepEqual(rows.map((r) => key(...r)).sort(), policies.map((x) => key(x.t, x.p, x.cmd)).sort());
  assert.equal(new Set(rows.map((r) => key(...r))).size, rows.length);

  const [parity, rules, reads] = [read("scripts/migrate/parity.mjs"), read("lib/server/rules.test.mjs"), read("scripts/migrate/reads.mjs")];
  for (const [t, p, cmd, right, by, proof] of rows) {
    const what = key(t, p, cmd);
    const { rule } = policies.find((x) => key(x.t, x.p, x.cmd) === what);
    const old = { admin: /\{admin\}/, manage: /can_manage/, lead: /can_lead/, write: /can_write/, read: /is_staff/ }[right];
    assert.match(rule, old, what);
    const name = proof.match(/`(.+)`/)[1];
    if (name === "no path") continue;
    const [file, fn] = by.split(": ");
    const code = read(`lib/server/${file}`);
    const at = code.search(new RegExp(`export (async function|const) ${fn}\\b`));
    assert.ok(at >= 0, `${what}: ${by} does not exist`);
    // The right in the code is the right in the map; files take theirs from FOLDERS, unit reads from scanned().
    const check = code.slice(at).match(/allow\(c, ([^)]*)\)|scanned\(c/)[1] ?? '"read"';
    if (!check.startsWith("rule.")) assert.ok(check.includes(`"${right}"`), `${what}: ${fn} asks for ${check}`);
    if (proof.startsWith("rules")) assert.ok(rules.includes(`test("${name}`), what);
    else if (name === "every screen reads") assert.ok(parity.includes(`test("${name}`) && reads.includes(`Q.${fn}`), what);
    else assert.match(parity, new RegExp(`\\["\\w+", "${name}"`), what);
  }
});
