// Every English UI string must exist in Nepali, and vice versa.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const en = read("../i18n/en.json");
const ne = read("../i18n/ne.json");
const keys = (o) => Object.keys(o).filter((k) => !k.startsWith("_"));

test("ne.json has every en.json key", () => {
  assert.deepEqual(keys(en).filter((k) => !(k in ne)), []);
});
test("en.json has every ne.json key", () => {
  assert.deepEqual(keys(ne).filter((k) => !(k in en)), []);
});
test("placeholders match between languages", () => {
  const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join(",");
  for (const k of keys(en)) assert.equal(ph(ne[k]), ph(en[k]), k);
});
test("every Nepali key is listed for native review", () => {
  assert.deepEqual(keys(ne).filter((k) => !ne._review_keys.includes(k)), []);
});
