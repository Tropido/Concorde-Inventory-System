import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

type Tree = { [key: string]: string | Tree };
const flat = (tree: Tree, path = ""): [string, string][] =>
  Object.entries(tree).flatMap(([k, v]) => (typeof v === "string" ? [[path + k, v] as [string, string]] : flat(v, `${path}${k}.`)));
const read = (locale: string) => new Map(flat(JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"))));
/** Argument and tag names: {n}, {n, plural, …}, <code>. A plural branch such as "=0 {Offline}" holds words, not a name. */
const names = (text: string) => [...new Set([...text.matchAll(/(?<!(?:=\d+|\bone|\bother) )\{(\w+)(?=[},])|<(\w+)>/g)].map((m) => m[1] ?? m[2]))].sort();

const fr = read("fr");

test("English translates every French key; Arabic may fall back but adds none", () => {
  assert.deepEqual([...fr.keys()].filter((k) => !read("en").has(k)), []);
  for (const locale of ["ar", "en"]) assert.deepEqual([...read(locale).keys()].filter((k) => !fr.has(k)), [], locale);
});

test("translations use the same values as the French text", () => {
  for (const locale of ["ar", "en"])
    for (const [key, text] of read(locale)) assert.deepEqual(names(text), names(fr.get(key)!), `${locale} ${key}`);
});
