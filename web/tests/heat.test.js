// Unit checks of heat.js that do not need generated files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { advice, heatCategory, cosZenith, WORKLOAD_WATTS, TABLE_WATTS, WORKLOAD_TO_TABLE } from "../heat.js";

const fToC = (f) => (f - 32) * 5 / 9;

test("Table 8-1 rows by degF", () => {
  const cases = [[77.9, 0], [78, 1], [81.9, 1], [82, 2], [85, 3], [88, 4], [90, 5], [100, 5]];
  for (const [f, c] of cases) assert.equal(heatCategory(fToC(f) + 1e-9), c, String(f));
});

test("Table 8-1 values as published", () => {
  assert.deepEqual(pick(advice(fToC(86), "moderate")), [40, 20, 0.75]);
  assert.deepEqual(pick(advice(fToC(95), "very_heavy")), [10, 50, 1.0]);
  assert.deepEqual(pick(advice(fToC(79), "light")), [60, 0, 0.5]);
  assert.equal(advice(20, "very_heavy").water_qt, null);
});

test("workload mapping is never below the worker's metabolic rate", () => {
  for (const [wl, w] of Object.entries(WORKLOAD_WATTS)) assert.ok(TABLE_WATTS[WORKLOAD_TO_TABLE[wl]] >= w);
});

test("sun nearly overhead at Nepalgunj solar noon in June", () => {
  let best = -2;
  for (let m = 0; m < 24 * 60; m++) best = Math.max(best, cosZenith(28.05, 81.62, new Date(Date.UTC(2024, 5, 21, 0, m))));
  assert.ok(best > 0.99 && best <= 1);
});

const pick = (a) => [a.work, a.rest, a.water_qt];
