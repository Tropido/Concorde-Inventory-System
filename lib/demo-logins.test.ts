import { test } from "node:test";
import assert from "node:assert/strict";
import { demoLogins } from "./demo-logins.ts";

test("demo logins parse pairs and show only in a known test environment", () => {
  const raw = " admin@x.test:p:w1 , junk, ouvrier@x.test:pw2,";
  assert.deepEqual(demoLogins(raw, "preview"), [
    { email: "admin@x.test", password: "p:w1" },
    { email: "ouvrier@x.test", password: "pw2" },
  ]);
  for (const env of ["staging", "development"]) assert.equal(demoLogins(raw, env).length, 2);
  for (const env of [undefined, "", "prod", "Production"]) assert.deepEqual(demoLogins(raw, env), []);
  assert.deepEqual(demoLogins(raw, "production"), []);
  assert.deepEqual(demoLogins(undefined, "preview"), []);
});
