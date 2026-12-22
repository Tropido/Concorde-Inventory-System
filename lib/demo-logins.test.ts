import { test } from "node:test";
import assert from "node:assert/strict";
import { demoLogins } from "./demo-logins.ts";

test("demo logins parse pairs and never show on Production", () => {
  const raw = " admin@x.test:p:w1 , junk, ouvrier@x.test:pw2,";
  assert.deepEqual(demoLogins(raw, "preview"), [
    { email: "admin@x.test", password: "p:w1" },
    { email: "ouvrier@x.test", password: "pw2" },
  ]);
  assert.deepEqual(demoLogins(raw, undefined).length, 2);
  assert.deepEqual(demoLogins(raw, "production"), []);
  assert.deepEqual(demoLogins(undefined, "preview"), []);
});
