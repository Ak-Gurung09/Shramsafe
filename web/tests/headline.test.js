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

import { timerPlan, phaseAt, clock, WATER_EVERY_MIN } from "../advice.js";

test("timer follows the Table 8-1 minutes", () => {
  const plan = timerPlan({ work: 20, rest: 40 });
  assert.deepEqual(plan, { work: 20, rest: 40 });
  assert.deepEqual(phaseAt(0, plan), { phase: "work", left: 1200, cycleDone: false, water: false, waterDue: 0 });
  assert.equal(phaseAt(1199, plan).phase, "work");
  assert.deepEqual(phaseAt(1200, plan), { phase: "rest", left: 2400, cycleDone: false, water: false, waterDue: 1 });
  assert.equal(phaseAt(3600, plan).cycleDone, true);
});

test("water reminder every 15 minutes of work only", () => {
  const plan = timerPlan({ work: 60, rest: 0 });
  const waters = [];
  for (let s = 0; s < 3600; s++) if (phaseAt(s, plan).water) waters.push(s / 60);
  assert.equal(WATER_EVERY_MIN, 15);
  assert.deepEqual(waters, [15, 30, 45]);
  // 20 min work: one reminder at 15 min, none during rest
  const p2 = timerPlan({ work: 20, rest: 40 });
  const w2 = [];
  for (let s = 0; s < 3600; s++) if (phaseAt(s, p2).water) w2.push(s / 60);
  assert.deepEqual(w2, [15]);
});

test("waterDue counts reminders even if ticks are skipped; none at the very end of work", () => {
  const plan = { work: 60, rest: 0 };
  assert.equal(phaseAt(899, plan).waterDue, 0);
  assert.equal(phaseAt(905, plan).waterDue, 1); // tick at 900 s skipped: still due
  assert.equal(phaseAt(3599, plan).waterDue, 3);
  assert.equal(phaseAt(3600, plan).waterDue, 3); // 60 min = end of cycle, not a 4th reminder
  assert.equal(phaseAt(1800, { work: 30, rest: 30 }).waterDue, 1);
});

test("no advice means continuous work with water reminders", () => {
  assert.deepEqual(timerPlan(null), { work: 60, rest: 0 });
  assert.equal(clock(605), "10:05");
});

import { coolWindows, restMinutes } from "../advice.js";

test("new-worker hours use the planning value (estimate + margin) when present", () => {
  const adv = Array.from({ length: 24 }, () => ({ band: 0, work: 60, rest: 0, wbgt: 22.5, plan: 23.5 }));
  assert.equal(newWorkerHours(adv, "heavy").length, 24); // 23.5 >= 23, though the estimate 22.5 is below
  assert.equal(newWorkerHours(adv.map(({ plan, ...a }) => a), "heavy").length, 0);
});

test("cool windows are the no-limit runs between 5 am and 8 pm", () => {
  assert.deepEqual(coolWindows(withRun(10, 17)), [[5, 10], [17, 20]]);
  assert.deepEqual(coolWindows(flat(3)), []);
  assert.deepEqual(coolWindows(flat(0)), [[5, 20]]);
});

test("rest minutes add up Table 8-1 rest inside the working window only", () => {
  assert.equal(restMinutes(withRun(10, 17)), 7 * 40); // band 3 -> 20 work / 40 rest
  assert.equal(restMinutes(withRun(0, 4)), 0); // night hours do not count
  assert.equal(restMinutes(flat(0)), 0);
});
