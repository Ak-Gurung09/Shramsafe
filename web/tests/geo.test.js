// Terai outline checks in JS must agree with the Python test (model/tests/test_terai.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { insideTerai, nearestTown, haversine, round2 } from "../geo.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const terai = read("../data/terai.json");
const { cities } = read("../data/cities.json");

test("every town is inside the Terai outline", () => {
  for (const c of cities) assert.ok(insideTerai(c.lat, c.lon, terai), c.id);
});

test("hill cities and far-away points are outside", () => {
  for (const [lat, lon] of [[27.7172, 85.324], [28.2096, 83.9856], [27.4287, 85.0322], [0, 0], [28.6, 77.2]]) {
    assert.equal(insideTerai(lat, lon, terai), false, `${lat},${lon}`);
  }
  assert.equal(insideTerai(27.5, 83.45, null), false);
});

test("a village in Rupandehi is inside and nearest to Bhairahawa", () => {
  assert.ok(insideTerai(27.55, 83.65, terai));
  const { city, km } = nearestTown(27.55, 83.65, cities);
  assert.equal(city.id, "bhairahawa");
  assert.ok(km > 15 && km < 25, String(km));
});

test("haversine and rounding", () => {
  assert.ok(Math.abs(haversine(0, 0, 0, 1) - 111.19) < 0.1);
  assert.equal(round2(27.5549), 27.55);
});
