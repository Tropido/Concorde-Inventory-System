// Shared by the four migration commands (export, import, verify, sums). Supabase is a read-only
// source; the backup folder holds personal data and password hashes and stays outside Git.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const REFS = { staging: "kqafoalgsioypgkxlowo", production: "bpolgslrlfpmyjtuscay" };
export const BACKUPS = process.env.CF_BACKUPS ?? "C:/Users/Yassine/cf/backups/inventory";

export function sourceName(arg = process.argv[2]) {
  if (!Object.hasOwn(REFS, arg)) throw new Error(`usage: node scripts/migrate/<command>.mjs ${Object.keys(REFS).join("|")}`);
  return arg;
}
export const folder = (name) => join(BACKUPS, name);
export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
export const readJson = (dir, file) => JSON.parse(readFileSync(join(dir, file), "utf8"));
export function backup(name) {
  const dir = folder(name);
  if (!existsSync(join(dir, "manifest.json"))) throw new Error(`no finished export in ${dir}`);
  const manifest = readJson(dir, "manifest.json");
  if (manifest.ref !== REFS[name]) throw new Error("this export belongs to another project");
  const tables = readJson(dir, "tables.json");
  return { dir, manifest, tables, storage: readJson(dir, "storage.json"), sequences: readJson(dir, "sequences.json") };
}
