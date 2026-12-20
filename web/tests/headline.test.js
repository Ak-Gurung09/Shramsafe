// Headline and new-worker logic (web/advice.js) with the real English strings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { headlineText, runs, hourLabel, newWorkerHours, UNACCLIMATIZED_LIMIT_C } from "../advice.js";

const en = JSON.parse(readFileSync(new URL("../i18n/en.json", import.meta.url), "utf8"));
const ne = JSON.parse(readFileSync(new URL("../i18n/ne.json", import.meta.url), "utf8"));
const tr = (dict) => (k, vars = {}) => Object.entries(vars).reduce((s, [a, b]) => s.split(`{${a}}`).join(b), dict[k]);
const t = tr(en);
const o = { t, lang: "en", dayWord: "Today", workName: "Heavy" };

// band per hour -> advice-like objects; work minutes chosen to match the band
const WORK = [60, 50, 30, 20];
const day = (bands, wbgt = 30) => bands.map((b) => ({ band: b, work: WORK[b], rest: 60 - WORK[b], wbgt }));
const flat = (b) => day(Array(24).fill(b));
const withRun = (from, to, b = 3) => day(Array.from({ length: 24 }, (_, h) => (h >= from && h < to ? b : 0)));

test("runs finds contiguous risky hours", () => {
  assert.deepEqual(runs(withRun(9, 17)), [[9, 17]]);
  assert.deepEqual(runs(flat(0)), []);
});

test("no risky hours: positive message", () => {
  const h = headlineText(flat(0), o);
  assert.equal(h.h1, "Today: no heat limits for Heavy work. Keep drinking water.");
  assert.equal(h.warn, false);
});

test("all hours risky: strong warning", () => {
  const h = headlineText(flat(3), o);
  assert.match(h.h1, /extra rest the whole day/);
  assert.equal(h.warn, true);
});

test("mid-day run", () => {
  const h = headlineText(withRun(10, 17), o);
  assert.equal(h.h1, "Today: work normally until 10 am. Extra rest from 10 am to 5 pm. Work normally again from 5 pm.");
  assert.match(h.h2, /^Hottest hour 10 am: work 20 min, rest 40 min\.$/);
});

test("run from midnight", () => {
  assert.match(headlineText(withRun(0, 9), o).h1, /take extra rest until 9 am/);
});

test("run to midnight", () => {
  assert.match(headlineText(withRun(14, 24), o).h1, /work normally until 2 pm\. Extra rest from 2 pm until midnight/);
});

test("night-only run does not drive the daytime headline", () => {
  const h = headlineText(withRun(0, 4, 1), o);
  assert.match(h.h1, /work normally in the daytime/);
});

test("two runs: daytime run wins and 'other hours' is added", () => {
  const bands = Array(24).fill(0);
  for (let i = 1; i < 4; i++) bands[i] = 1;
  for (let i = 11; i < 16; i++) bands[i] = 2;
  const h = headlineText(day(bands), o);
  assert.match(h.h1, /from 11 am to 4 pm/);
  assert.match(h.h2, /Other hours also need rest/);
});

test("Nepali hour labels use day parts and Devanagari digits", () => {
  const tn = tr(ne);
  assert.equal(hourLabel(9, "ne", tn), "बिहान ९ बजे");
  assert.equal(hourLabel(14, "ne", tn), "दिउँसो २ बजे");
  assert.equal(hourLabel(17, "ne", tn), "बेलुका ५ बजे");
  assert.equal(hourLabel(21, "ne", tn), "राति ९ बजे");
  assert.equal(hourLabel(0, "en", t), "midnight");
  assert.equal(hourLabel(15, "en", t), "3 pm");
});

test("new-worker hours use OSHA Table 2 action limits", () => {
  assert.deepEqual(UNACCLIMATIZED_LIMIT_C, { light: 28, moderate: 25, heavy: 23, very_heavy: 21 });
  const adv = Array.from({ length: 24 }, (_, h) => ({ band: 0, work: 60, rest: 0, wbgt: 20 + h / 2 }));
  // wbgt >= 23 from h = 6
  assert.deepEqual(newWorkerHours(adv, "heavy"), Array.from({ length: 18 }, (_, i) => i + 6));
  assert.deepEqual(newWorkerHours(adv, "light"), Array.from({ length: 8 }, (_, i) => i + 16));
});
