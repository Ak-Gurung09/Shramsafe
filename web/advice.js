// Pure text helpers for the answer screen (no DOM), tested in web/tests/headline.test.js.

export const WORK_START = 5; // headline focuses on 05:00-20:00, when most outdoor work happens
export const WORK_END = 20;

// OSHA "Heat - Hazard Recognition", Table 2 (adapted from NIOSH 2016):
// effective WBGT limit for UNacclimatized workers (action limit), degC.
export const UNACCLIMATIZED_LIMIT_C = { light: 28, moderate: 25, heavy: 23, very_heavy: 21 };

const DEV = "०१२३४५६७८९";
export const numFor = (lang) => (n) => (lang === "ne" ? String(n).replace(/[0-9]/g, (d) => DEV[d]) : String(n));

/** Clock label for a whole local hour (0-24). Nepali uses day-part words + "बजे". */
export function hourLabel(h, lang, t, compact = false) {
  h = ((h % 24) + 24) % 24;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (lang === "ne") {
    const part = h >= 4 && h < 12 ? "daypart_morning" : h >= 12 && h < 16 ? "daypart_day"
      : h >= 16 && h < 19 ? "daypart_evening" : "daypart_night";
    const n = numFor(lang)(h12);
    return compact ? `${t(part)} ${n}` : `${t(part)} ${n} ${t("oclock")}`;
  }
  if (h === 0) return t("midnight");
  if (h === 12) return t("noon");
  return `${h12} ${h < 12 ? t("am") : t("pm")}`;
}

/** Contiguous [start, end) runs of hours whose band > 0. */
export function runs(adv) {
  const out = [];
  let start = null;
  for (let i = 0; i <= 24; i++) {
    const risky = i < 24 && adv[i] && adv[i].band > 0;
    if (risky && start === null) start = i;
    if (!risky && start !== null) { out.push([start, i]); start = null; }
  }
  return out;
}

const overlap = ([a, b]) => Math.max(0, Math.min(b, WORK_END) - Math.max(a, WORK_START));

/**
 * Headline for one day of advice.
 * adv: 24 entries of {band, work, rest, wbgt} or null.
 * o: {t, lang, dayWord, workName}
 */
export function headlineText(adv, o) {
  const { t, lang, dayWord, workName } = o;
  const num = numFor(lang);
  const hl = (h) => hourLabel(h, lang, t);
  const rs = runs(adv);
  const dayRuns = rs.filter((r) => overlap(r) > 0);
  if (!rs.length) return { h1: t("headline_none", { day: dayWord, work: workName }), h2: "", warn: false };
  if (!dayRuns.length) return { h1: t("headline_night_only", { day: dayWord }), h2: "", warn: false };
  let main = dayRuns[0];
  for (const r of dayRuns) if (overlap(r) > overlap(main)) main = r;
  let h1;
  if (main[0] === 0 && main[1] === 24) h1 = t("headline_all", { day: dayWord });
  else if (main[0] === 0) h1 = t("headline_start", { day: dayWord, b: hl(main[1]) });
  else if (main[1] === 24) h1 = t("headline_end", { day: dayWord, a: hl(main[0]) });
  else h1 = t("headline_mid", { day: dayWord, a: hl(main[0]), b: hl(main[1]) });
  // worst working-window hour: fewest work minutes, then highest WBGT
  let worst = null;
  for (let i = WORK_START; i < WORK_END; i++) {
    const a = adv[i];
    if (a && (worst === null || a.work < adv[worst].work || (a.work === adv[worst].work && a.wbgt > adv[worst].wbgt))) worst = i;
  }
  const w = adv[worst];
  let h2 = t("headline_peak", { t: hl(worst), w: num(w.work), r: num(w.rest) });
  if (rs.length > 1) h2 += " " + t("headline_more");
  return { h1, h2, warn: (main[0] === 0 && main[1] === 24) || w.band === 3 };
}

/** Hours (0-23) where WBGT is at or above OSHA's unacclimatized action limit for this workload. */
export function newWorkerHours(adv, workload) {
  const lim = UNACCLIMATIZED_LIMIT_C[workload];
  const out = [];
  adv.forEach((a, h) => { if (a && a.wbgt >= lim) out.push(h); });
  return out;
}
