import { test } from "node:test";
import assert from "node:assert/strict";
import { drain, filesOf } from "./drain.ts";

const run = async (answers: Record<string, "saved" | "refused" | "unreachable">) => {
  const sent: string[] = [];
  const left = new Set(Object.keys(answers));
  const refused = await drain(Object.keys(answers), async (x) => (sent.push(x), answers[x]), async (x) => void left.delete(x));
  return { sent, left: [...left], refused };
};

test("scans go out in order and leave the queue once the server has them", async () => {
  assert.deepEqual(await run({ pick: "saved", load: "saved" }), { sent: ["pick", "load"], left: [], refused: 0 });
});

test("a lost connection keeps that scan and everything after it", async () => {
  assert.deepEqual(await run({ a: "saved", b: "unreachable", c: "saved" }), { sent: ["a", "b"], left: ["b", "c"], refused: 0 });
});

test("a refused scan does not block the ones behind it", async () => {
  assert.deepEqual(await run({ a: "refused", b: "saved" }), { sent: ["a", "b"], left: [], refused: 1 });
});

test("a scan stays queued when it cannot be removed after sending: the resend is a duplicate for the server", async () => {
  await assert.rejects(drain(["a"], async () => "saved", async () => Promise.reject(new Error("storage full"))), /storage full/);
});

test("the files of a page are found whole, also when the stream cuts a name in two", () => {
  const html = String.raw`<script src="/_next/static/chunks/main-1.js"></script><script>self.__next_f.push([1,"[\"static/css/a.css\",\"static/chunks/app/%5Blocale%5D/w/page-1c3f"])</script><script>self.__next_f.push([1,"73459e9a49.js\"]"])</script>`;
  assert.deepEqual(filesOf(html), ["static/chunks/main-1.js", "static/css/a.css", "static/chunks/app/%5Blocale%5D/w/page-1c3f73459e9a49.js"]);
});
