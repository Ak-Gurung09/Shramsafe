// ShramSafe front end. No framework, no build step.
import { wbgtLiljegren, cosZenith, advice, heatCategory, QT_TO_L } from "./heat.js";
import { correct } from "./model.js";
import { insideTerai, nearestTown, round2 } from "./geo.js";
import { hourLabel as hourLabelFor, headlineText as headlineFor, newWorkerHours, numFor, UNACCLIMATIZED_LIMIT_C, WORK_START, WORK_END,
  timerPlan, phaseAt, clock, coolWindows, restMinutes } from "./advice.js";

const NPT_MIN = 345; // Nepal Time = UTC+05:45
const VARS = ["temperature_2m", "relative_humidity_2m", "dew_point_2m", "wind_speed_10m", "surface_pressure",
  "shortwave_radiation_instant", "direct_radiation_instant", "cloud_cover"];
const WORKLOADS = ["light", "moderate", "heavy", "very_heavy"];
const CATEGORY_RANGES_F = ["", "78–81.9 °F (25.6–27.7 °C)", "82–84.9 °F (27.8–29.4 °C)", "85–87.9 °F (29.4–31.1 °C)",
  "88–89.9 °F (31.1–32.2 °C)", "90 °F+ (32.2 °C+)"];
const CUP_ML = 236.6; // 1 US cup (8 fl oz), the unit NIOSH uses
const FETCH_TIMEOUT_MS = 5000;

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem("shramsafe." + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem("shramsafe." + k, v); } catch { /* private mode */ } },
};
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const S = {
  lang: store.get("lang") || "en",
  theme: store.get("theme") || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"),
  city: store.get("city"),
  work: store.get("work"),
  day: 0, // 0 today, 1 tomorrow, ... up to 6
  newWorker: store.get("newWorker") === "1",
  custom: null, // {lat, lon, km} when the user shared GPS; city = nearest town
  mode: "live", // live | snapshot | replay
  selHour: null,
  req: 0,
  strings: {},
  cities: [],
  weights: null,
  metrics: null,
  forecast: null, // {fetched, days: Map(date -> hours[24])}
  replay: null,
};

// ---------------------------------------------------------------- i18n / format
const t = (key, vars = {}) => {
  let s = S.strings[S.lang]?.[key] ?? S.strings.en?.[key] ?? key;
  for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(v);
  return s;
};
const num = (n) => numFor(S.lang)(n);
const hourLabel = (h, compact = false) => hourLabelFor(h, S.lang, t, compact);

function fmtDateTime(d) {
  const lp = new Date(d.getTime() + NPT_MIN * 60000);
  const iso = lp.toISOString();
  const h = lp.getUTCHours(), mm = String(lp.getUTCMinutes()).padStart(2, "0");
  if (S.lang === "ne") {
    const part = h >= 4 && h < 12 ? "daypart_morning" : h >= 12 && h < 16 ? "daypart_day" : h >= 16 && h < 19 ? "daypart_evening" : "daypart_night";
    return `${fmtDate(iso.slice(0, 10))}, ${t(part)} ${num((h % 12 || 12) + ":" + mm)} ${t("oclock")}`;
  }
  return `${fmtDate(iso.slice(0, 10))}, ${h % 12 || 12}:${mm} ${h < 12 ? t("am") : t("pm")} NPT`;
}
function fmtDate(iso) {
  const [y, m, dd] = iso.split("-").map(Number);
  return `${num(dd)} ${t("months").split(",")[m - 1]} ${num(y)}`;
}

function applyStatic() {
  document.documentElement.lang = S.lang === "ne" ? "ne" : "en";
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => el.setAttribute("aria-label", t(el.dataset.i18nAria)));
  document.querySelectorAll("[data-i18n-title]").forEach((el) => el.setAttribute("title", t(el.dataset.i18nTitle)));
  $("langBtn").setAttribute("lang", S.lang === "en" ? "ne" : "en"); // the button names the other language
  $("themeTxt").textContent = S.theme === "dark" ? t("theme_light") : t("theme_dark");
}

// ---------------------------------------------------------------- pictograms
const ICON_PATHS = [
  // band 0: check
  '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  // band 1: pause (short breaks)
  '<rect x="6" y="5" width="4" height="14" rx="1.5" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.5" fill="currentColor"/>',
  // band 2: half-filled circle (half work, half rest)
  '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  // band 3: shade umbrella (mostly rest)
  '<path d="M3 12a9 9 0 0 1 18 0z" fill="currentColor"/><path d="M12 12v7a2 2 0 0 1-4 0" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>',
];
// Dial markers, shared with the legend so what you see on the dial is explained under it.
const SUN_GLYPH = (r = 9) => {
  let rays = "";
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, x1 = Math.cos(a) * (r + 2), y1 = Math.sin(a) * (r + 2), x2 = Math.cos(a) * (r + 6), y2 = Math.sin(a) * (r + 6);
    rays += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--ink)" stroke-width="2.5" stroke-linecap="round"/>`;
  }
  return rays + `<circle r="${r}" fill="var(--mustard)" stroke="var(--ink)" stroke-width="2.5"/>`;
};
// dark dot + white ring: stands out on every band colour in both themes
const NW_DOT = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="5.5" fill="#2a1d12" stroke="#fff" stroke-width="2.5"/>`;
const legendSvg = (inner) => `<span class="sw mark"><svg viewBox="-17 -17 34 34" aria-hidden="true">${inner}</svg></span>`;

const bandIcon = (b) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON_PATHS[b]}</svg>`;
const swatch = (b) => `<span class="sw" style="background:var(--b${b});color:var(--b${b}-ink)">${bandIcon(b)}</span>`;

const WORK_ART = {
  light: '<svg viewBox="0 0 72 72" aria-hidden="true"><rect x="6" y="44" width="60" height="22" rx="3" fill="var(--mustard)"/><circle cx="36" cy="16" r="8" fill="var(--ink)"/><path d="M36 25v19M26 34h20" stroke="var(--ink)" stroke-width="5" stroke-linecap="round"/><rect x="44" y="36" width="12" height="8" rx="1" fill="var(--cloud)"/></svg>',
  moderate: '<svg viewBox="0 0 72 72" aria-hidden="true"><path d="M4 64h64" stroke="var(--paddy)" stroke-width="5"/><path d="M50 64l4-12M58 64l2-10M12 64l3-11" stroke="var(--paddy)" stroke-width="3" stroke-linecap="round"/><circle cx="24" cy="18" r="7" fill="var(--ink)"/><path d="M28 25l14 16M42 41l-6 22M42 41l10 20M33 30l-4 20" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" fill="none"/></svg>',
  heavy: '<svg viewBox="0 0 72 72" aria-hidden="true"><rect x="22" y="4" width="28" height="9" rx="1" fill="var(--brick)"/><rect x="25" y="13" width="22" height="7" rx="1" fill="var(--brick)" opacity=".8"/><circle cx="36" cy="28" r="7" fill="var(--ink)"/><path d="M24 14l4 10M48 14l-4 10M36 36v16M36 52l-8 14M36 52l8 14" stroke="var(--ink)" stroke-width="5" stroke-linecap="round"/></svg>',
  very_heavy: '<svg viewBox="0 0 72 72" aria-hidden="true"><path d="M4 66h64" stroke="var(--brick)" stroke-width="5"/><circle cx="26" cy="14" r="7" fill="var(--ink)"/><path d="M28 22l6 18M34 40l-10 24M34 40l12 22M30 28l16 4" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M46 32l12 26" stroke="var(--mustard)" stroke-width="4" stroke-linecap="round"/><path d="M54 56l10 4-4 6-10-4z" fill="var(--cloud)"/></svg>',
};

// ---------------------------------------------------------------- data
async function getJSON(url, timeoutMs) {
  const ctl = new AbortController();
  const timer = timeoutMs ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally { if (timer) clearTimeout(timer); }
}

const localParts = (utcMs) => {
  const d = new Date(utcMs + NPT_MIN * 60000);
  const iso = d.toISOString();
  const y = d.getUTCFullYear();
  const doy = Math.floor((Date.UTC(y, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(y, 0, 1)) / 864e5) + 1;
  return { date: iso.slice(0, 10), hour: d.getUTCHours(), doy };
};
const nowLocal = () => localParts(Date.now());

/** Turn Open-Meteo hourly arrays (UTC) into days of 24 local hours. Local hour h is valid at h:45 NPT. */
function processHourly(hourly, city, point = city) {
  const days = new Map();
  for (let i = 0; i < hourly.time.length; i++) {
    const h = {};
    let ok = true;
    for (const v of VARS) { h[v] = hourly[v]?.[i]; if (v !== "cloud_cover" && v !== "dew_point_2m" && (h[v] == null)) ok = false; }
    if (!ok) continue;
    const utc = Date.parse(hourly.time[i] + "Z");
    const lp = localParts(utc);
    const cz = cosZenith(point.lat, point.lon, new Date(utc));
    h.wbgt_fcst = wbgtLiljegren(h.temperature_2m, h.relative_humidity_2m, h.surface_pressure, h.wind_speed_10m,
      h.shortwave_radiation_instant, h.direct_radiation_instant, cz);
    const wbgt = correct(S.weights, h, city.id, lp.doy, lp.hour);
    // advice is looked up with a safety margin on top of the AI estimate (docs/DECISIONS.md D42)
    const plan = S.weights && Number.isFinite(wbgt) ? wbgt + (S.weights.safety_margin_c || 0) : wbgt;
    if (!days.has(lp.date)) days.set(lp.date, new Array(24).fill(null));
    days.get(lp.date)[lp.hour] = { wbgt, plan, raw: h.wbgt_fcst, temp: h.temperature_2m };
  }
  return days;
}

async function loadForecast() {
  const city = S.cities.find((c) => c.id === S.city);
  if (!city) return;
  const myReq = ++S.req;
  setBanner(t("loading"), "");
  S.weights = await S.weightsP; // fetched in parallel at start-up; not needed to draw the choosers
  const point = S.custom || city;
  const url = "https://api.open-meteo.com/v1/forecast?" + new URLSearchParams({
    latitude: point.lat, longitude: point.lon, hourly: VARS.join(","), models: "best_match",
    wind_speed_unit: "ms", timezone: "GMT", forecast_days: "7", past_days: "1",
  });
  let fc;
  try {
    const r = await fetchWithTimeout(url, FETCH_TIMEOUT_MS);
    const js = await r.json();
    // the service worker marks answers it served from its cache because the network failed
    const cachedAt = r.headers.get("x-shramsafe-cached");
    fc = { mode: cachedAt ? "snapshot" : "live", fetched: cachedAt ? new Date(cachedAt) : new Date(), days: processHourly(js.hourly, city, point) };
  } catch {
    try {
      const snap = await getJSON("data/snapshot.json");
      const c = snap.cities[city.id];
      fc = { mode: "snapshot", townOnly: true, fetched: new Date(snap.fetched_utc.replace("Z", ":00Z")), days: processHourly(c.hourly, city) };
    } catch {
      if (myReq === S.req) showFetchError();
      return;
    }
  }
  if (myReq !== S.req) return; // city changed while loading
  S.forecast = fc;
  if (S.mode !== "replay") S.mode = fc.mode;
  render();
}

async function fetchWithTimeout(url, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r;
  } finally { clearTimeout(timer); }
}

function showFetchError() {
  const b = $("modeBanner");
  b.className = "banner offline";
  b.innerHTML = "";
  b.append(t("error_generic") + " ");
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "pill inline";
  btn.textContent = t("retry");
  btn.onclick = loadForecast;
  b.append(btn);
}

// ---------------------------------------------------------------- choose
function buildChoosers() {
  const cg = $("cityGrid");
  cg.innerHTML = "";
  for (const c of S.cities) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "city-btn";
    b.setAttribute("aria-pressed", String(c.id === S.city));
    b.innerHTML = `${S.lang === "ne" ? c.name_ne : c.name_en}<small>${S.lang === "ne" ? c.name_en : c.name_ne}</small>`;
    b.onclick = () => chooseCity(c.id);
    cg.appendChild(b);
  }
  const wg = $("workGrid");
  wg.innerHTML = "";
  for (const w of WORKLOADS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "work-card";
    b.setAttribute("aria-pressed", String(w === S.work));
    b.innerHTML = `${WORK_ART[w]}<b>${t("work_" + w)}</b><span>${t("work_" + w + "_ex")}</span>`;
    b.onclick = () => chooseWork(w);
    wg.appendChild(b);
  }
}

function chooseCity(id, custom = null) {
  S.city = id;
  S.custom = custom;
  store.set("city", id);
  store.set("custom", custom ? JSON.stringify(custom) : "");
  S.day = 0;
  S.selHour = null;
  if (S.mode === "replay") S.mode = "live";
  buildChoosers();
  showFlow();
  syncURL();
  loadForecast();
  if (S.work) focusAnswer();
  if (!S.work) $("stepWork").scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth" });
}
function chooseWork(w) {
  S.work = w;
  store.set("work", w);
  syncURL();
  buildChoosers();
  showFlow();
  render();
  $("answer").scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth" });
  focusAnswer();
}

// The buttons the user just pressed are hidden once the answer shows, so move focus to the headline
// (otherwise keyboard and screen-reader users are dropped at the top of the page).
function focusAnswer() {
  const h = $("headline");
  h.setAttribute("tabindex", "-1");
  h.focus({ preventScroll: true });
}
function showFlow() {
  const ready = S.city && S.work;
  $("answer").hidden = !ready;
  $("stepWhere").hidden = !!ready && !S.editing;
  $("stepWork").hidden = !!ready && !S.editing;
  if (ready) S.editing = false;
}

const cityName = (c) => (S.lang === "ne" ? c.name_ne : c.name_en);
const loadTerai = () => (S.teraiP ||= getJSON("data/terai.json").catch(() => { S.teraiP = null; return null; }));

/** A point chosen on the map (or from a link): forecast for that spot, AI correction from the nearest town. */
function pickPoint(lat, lon) {
  lat = round2(lat); lon = round2(lon);
  const { city, km } = nearestTown(lat, lon, S.cities);
  chooseCity(city.id, { lat, lon, km: Math.round(km) });
}

async function openMapPanel() {
  const terai = await loadTerai();
  if (!terai) { $("mapStatus").textContent = t("map_offline"); $("mapPanel").hidden = false; return; }
  const m = await import("./map.js");
  S.mapMod = m;
  await m.openMap({
    panel: $("mapPanel"), mapEl: $("map"), status: $("mapStatus"), useBtn: $("mapUse"),
    terai, cities: S.cities, t, num, cityName, reduceMotion, start: S.custom,
    onPick: (p) => { pickPoint(p.lat, p.lon); },
  });
  $("mapPanel").scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "nearest" });
}

// ---------------------------------------------------------------- answer
function currentDay() {
  if (S.mode === "replay") {
    const r = S.replay.cities[S.city];
    return { date: r.date, hours: r.wbgt.map((w, i) => (w == null ? null : { wbgt: w, temp: r.temp[i] })), note: "" };
  }
  if (!S.forecast) return null;
  const today = nowLocal().date;
  const wanted = new Date(Date.parse(today + "T00:00:00Z") + S.day * 864e5).toISOString().slice(0, 10);
  if (S.forecast.days.has(wanted)) {
    const hs = S.forecast.days.get(wanted);
    // the model was trained and tested on ~1-day-ahead forecasts only: from day 3 on show the raw forecast
    return { date: wanted, hours: S.day >= 2 ? hs.map((h) => (h ? { ...h, wbgt: h.raw, plan: h.raw } : null)) : hs, note: "", raw: S.day >= 2 };
  }
  // saved snapshot older than today: show its latest complete days
  const full = [...S.forecast.days.entries()].filter(([, hs]) => hs.every(Boolean));
  if (!full.length) return null;
  const [date, hours] = full[Math.min(S.day, full.length - 1)];
  return { date, hours, note: t("snapshot_old_day", { day: t(S.day ? "tomorrow" : "today"), date: fmtDate(date) }) };
}

function adviceFor(hours) {
  return hours.map((h) => (h && Number.isFinite(h.wbgt)
    ? { ...advice(h.plan ?? h.wbgt, S.work), wbgt: h.wbgt, plan: h.plan ?? h.wbgt, temp: h.temp } : null));
}

function headlineText(adv) {
  const dayWord = S.mode === "replay" ? t("replay_day") : dayName(S.day);
  return headlineFor(adv, { t, lang: S.lang, dayWord, workName: t("work_" + S.work) });
}

function dayName(i, iso) {
  if (i === 0) return t("today");
  if (i === 1) return t("tomorrow");
  const d = new Date((iso || isoDayFromToday(i)) + "T00:00:00Z");
  return t("weekdays_short").split(",")[d.getUTCDay()];
}
const isoDayFromToday = (i) => new Date(Date.parse(nowLocal().date + "T00:00:00Z") + i * 864e5).toISOString().slice(0, 10);

function waterText(a) {
  if (!a || a.water_qt == null) return t("water_regular");
  const ml = a.water_qt * QT_TO_L * 1000;
  return t("water_glasses", { g: num(Math.round(ml / CUP_ML)), ml: num(Math.round(ml / 10) * 10) });
}

function setBanner(text, cls) {
  const b = $("modeBanner");
  b.textContent = text;
  b.className = "banner " + (cls || "");
}

function render() {
  applyStatic();
  if (!S.city || !S.work) return;
  const city = S.cities.find((c) => c.id === S.city);
  const cname = S.lang === "ne" ? city.name_ne : city.name_en;
  $("chipCity").textContent = "⌖ " + (S.custom ? t("near_town", { city: cname, km: num(S.custom.km) }) : cname);
  $("chipWork").textContent = t("work_" + S.work);
  $("dayStrip").hidden = S.mode === "replay";
  $("replayTxt").textContent = t(S.mode === "replay" ? "replay_exit" : "replay_btn");
  const day = currentDay();
  if (!day) return;
  if (S.mode === "replay") setBanner(t("replay_label", { date: fmtDate(day.date), city: S.lang === "ne" ? city.name_ne : city.name_en }), "replay");
  else if (S.mode === "snapshot") setBanner(t("snapshot_label", { time: fmtDateTime(S.forecast.fetched) }) + (day.note ? " " + day.note : "") +
    (S.custom && S.forecast.townOnly ? " " + t("snapshot_town_note", { city: cname }) : ""), "offline");
  else setBanner((day.raw ? t("raw_days_note") : t("live_label")) + " · " + fmtDate(day.date), day.raw ? "offline" : "");
  if (S.mode !== "replay") drawDayStrip();

  const adv = adviceFor(day.hours);
  S.adv = adv;
  const hl = headlineText(adv);
  $("headline").textContent = hl.h1;
  $("headline").classList.toggle("warn", hl.warn);
  S.nw = S.newWorker ? newWorkerHours(adv, S.work) : [];
  const nwText = S.newWorker && S.nw.length
    ? " " + (() => {
      const n = S.nw.filter((h) => h >= WORK_START && h < WORK_END).length;
      return t(n === 1 ? "newworker_count_one" : "newworker_count", { n: num(n), limit: num(UNACCLIMATIZED_LIMIT_C[S.work]) });
    })()
    : "";
  $("headline2").textContent = hl.h2 + nwText;
  S.speech = hl.h1 + " " + hl.h2 + nwText;

  const isToday = S.mode !== "replay" && S.day === 0 && day.date === nowLocal().date;
  if (S.selHour === null) S.selHour = isToday ? nowLocal().hour : adv.reduce((m, a, i) => (a && (m === null || a.wbgt > adv[m].wbgt) ? i : m), null);
  drawDial(adv, isToday);
  drawLegend(isToday);
  drawHourCard(adv);
  drawNowCard(adv, isToday);
  drawBossCard(adv);
  drawMetrics();
  $("nwToggle").checked = S.newWorker;
  $("footTime").textContent = S.mode === "replay"
    ? t("footer_replay", { date: fmtDate(day.date) })
    : t("footer_forecast", { time: S.forecast ? fmtDateTime(S.forecast.fetched) : "—" }) + " · Open-Meteo best_match" + (S.forecast?.mode === "snapshot" ? " (saved)" : "");
  buildPoster(day, adv, city);
  S.posterArgs = [day, adv, city];
  if (S.qrFor !== posterURL()) (window.requestIdleCallback || setTimeout)(() => ensureQR().then(rebuildPoster));
}

// ---------------------------------------------------------------- QR code on the poster
/** The page for this town and work type, in Nepali, so anyone can scan the printed poster. */
function posterURL() {
  const u = new URL(location.origin + location.pathname);
  if (S.city) u.searchParams.set("city", S.city);
  if (S.work) u.searchParams.set("work", S.work);
  if (S.custom) { u.searchParams.set("lat", S.custom.lat); u.searchParams.set("lon", S.custom.lon); }
  u.searchParams.set("lang", "ne");
  return u.toString();
}

/** Make the QR code (vendored qrcode-generator, loaded only when needed). No QR if it can't load. */
async function ensureQR() {
  const url = posterURL();
  if (S.qrFor === url) return;
  try {
    const { default: qrcode } = await import("./vendor/qrcode-generator/qrcode.mjs");
    const q = qrcode(0, "M");
    q.addData(url);
    q.make();
    S.qr = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true, alt: url });
    S.qrFor = url;
  } catch { S.qr = null; }
}

function rebuildPoster() { if (S.posterArgs) buildPoster(...S.posterArgs); }

function drawDayStrip() {
  const strip = $("dayStrip");
  if (!S.forecast) { strip.innerHTML = ""; return; }
  let html = "";
  for (let i = 0; i < 7; i++) {
    const iso = isoDayFromToday(i);
    const hs = S.forecast.days.get(iso);
    if (!hs || hs.filter(Boolean).length < 20) continue; // skip incomplete days
    const adv = hs.map((h) => (h ? advice(i >= 2 ? h.raw : (h.plan ?? h.wbgt), S.work) : null));
    const worst = Math.max(...adv.filter(Boolean).map((a) => a.band));
    const restHours = adv.slice(WORK_START, WORK_END).filter((a) => a && a.band > 0).length;
    const label = `${dayName(i, iso)} ${num(Number(iso.slice(8)))}`;
    html += `<button type="button" role="tab" class="day-chip" data-day="${i}" aria-selected="${i === S.day}">` +
      `<span class="dname">${label}</span>${swatch(worst)}<span class="dsub">${restHours ? t("rest_hours", { n: num(restHours) }) : t("band0_short")}</span>` +
      `<span class="sr-only">, ${t("band" + worst)}</span></button>`;
  }
  strip.innerHTML = html;
  strip.querySelectorAll(".day-chip").forEach((b) => {
    b.onclick = () => { S.day = +b.dataset.day; S.selHour = null; render(); };
  });
}

// ---------------------------------------------------------------- dial
const CX = 170, CY = 170, R_OUT = 150, R_IN = 100;
const angleOf = (h) => ((h - 12) / 24) * 2 * Math.PI; // noon at top, clockwise
const pt = (a, r) => [CX + r * Math.sin(a), CY - r * Math.cos(a)];
function arcPath(h) {
  const a0 = angleOf(h), a1 = angleOf(h + 1);
  const [x0, y0] = pt(a0, R_OUT), [x1, y1] = pt(a1, R_OUT), [x2, y2] = pt(a1, R_IN), [x3, y3] = pt(a0, R_IN);
  return `M${x0.toFixed(2)},${y0.toFixed(2)}A${R_OUT},${R_OUT} 0 0 1 ${x1.toFixed(2)},${y1.toFixed(2)}L${x2.toFixed(2)},${y2.toFixed(2)}A${R_IN},${R_IN} 0 0 0 ${x3.toFixed(2)},${y3.toFixed(2)}Z`;
}

const isNarrow = () => window.matchMedia("(max-width: 520px)").matches;

function drawDial(adv, isToday) {
  const svg = $("dial");
  const narrow = isNarrow();
  // phones: drop the 6 am / 6 pm side labels so the ring can fill the width (bigger tap targets)
  svg.setAttribute("viewBox", narrow ? "4 -6 332 358" : "-58 -4 456 352");
  svg.setAttribute("aria-label", t("dial_label"));
  // fill hour by hour only when a new day is shown, not on every tap or language switch
  const key = [S.city, S.work, S.mode, S.day, currentDay()?.date].join("|");
  const animate = !reduceMotion() && key !== S.dialKey;
  S.dialKey = key;
  let html = `<circle cx="${CX}" cy="${CY}" r="${R_IN - 6}" fill="var(--bg2)"/>`;
  for (let h = 0; h < 24; h++) {
    const a = adv[h];
    const b = a ? a.band : null;
    const fill = b === null ? "var(--line)" : `var(--b${b})`;
    const [ix, iy] = pt(angleOf(h + 0.5), (R_IN + R_OUT) / 2);
    const isNw = (S.nw || []).includes(h);
    const label = t("dial_segment", { from: hourLabel(h), to: hourLabel(h + 1), band: b === null ? "—" : t("band" + b) }) +
      (isNw ? ". " + t("legend_newworker") : "");
    const delay = h * 30;
    html += `<g class="seg-g${h === S.selHour ? " sel" : ""}" data-h="${h}" role="button" tabindex="${h === S.selHour ? 0 : -1}" aria-label="${label}" aria-pressed="${h === S.selHour}">` +
      `<path class="seg${animate ? " fill-in" : ""}" style="animation-delay:${delay}ms" d="${arcPath(h)}" fill="${fill}"/>` +
      (b === null ? "" : `<g transform="translate(${(ix - 9).toFixed(1)},${(iy - 9).toFixed(1)}) scale(.75)" style="color:var(--b${b}-ink);pointer-events:none${animate ? `;animation-delay:${delay}ms` : ""}" class="${animate ? "fill-in" : ""}">${ICON_PATHS[b]}</g>`) +
      `</g>`;
  }
  for (const h of S.nw || []) {
    const [dx, dy] = pt(angleOf(h + 0.5), R_IN + 9); // inner edge, away from the sun on the outer edge
    html += `<g aria-hidden="true" pointer-events="none">${NW_DOT(dx.toFixed(1), dy.toFixed(1))}</g>`;
  }
  const labels = narrow ? [[0, "middle"], [12, "middle"]] : [[0, "middle"], [6, "end"], [12, "middle"], [18, "start"]];
  for (const [h, anchor] of labels) {
    const [x, y] = pt(angleOf(h), R_OUT + 12);
    const dy = h === 12 ? -2 : h === 0 ? 12 : 4;
    html += `<text class="dial-label" x="${x.toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${anchor}">${hourLabel(h, true)}</text>`;
  }
  const sel = S.selHour !== null ? adv[S.selHour] : null;
  if (sel) {
    html += `<text class="dial-center-small" x="${CX}" y="${CY - 30}" text-anchor="middle">${hourLabel(S.selHour)}</text>`;
    html += `<g transform="translate(${CX - 16},${CY - 20}) scale(1.35)" style="color:var(--b${sel.band})">${ICON_PATHS[sel.band]}</g>`;
    html += `<text class="dial-center-big" x="${CX}" y="${CY + 38}" text-anchor="middle">${num(sel.wbgt.toFixed(1))}°</text>`;
    html += `<text class="dial-center-small" x="${CX}" y="${CY + 56}" text-anchor="middle">WBGT</text>`;
  }
  if (isToday) {
    const now = new Date(Date.now() + NPT_MIN * 60000);
    const frac = now.getUTCHours() + now.getUTCMinutes() / 60;
    const [sx, sy] = pt(angleOf(frac), R_OUT + 2);
    html += `<g class="sun" style="transform:translate(${CX}px,${CY}px)" data-to="translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)" aria-hidden="true">` +
      `${SUN_GLYPH(8)}</g>`;
  }
  svg.innerHTML = html;
  const sun = svg.querySelector(".sun");
  if (sun) {
    if (animate) requestAnimationFrame(() => requestAnimationFrame(() => { sun.style.transform = sun.dataset.to; }));
    else sun.style.transform = sun.dataset.to;
  }
  svg.querySelectorAll(".seg-g").forEach((g) => {
    g.addEventListener("click", () => selectHour(+g.dataset.h, adv));
    g.addEventListener("keydown", (e) => {
      const h = +g.dataset.h;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectHour(h, adv); }
      if (["ArrowRight", "ArrowDown"].includes(e.key)) { e.preventDefault(); selectHour((h + 1) % 24, adv, true); }
      if (["ArrowLeft", "ArrowUp"].includes(e.key)) { e.preventDefault(); selectHour((h + 23) % 24, adv, true); }
    });
  });
}

function selectHour(h, adv, focus) {
  S.selHour = h;
  const isToday = S.mode !== "replay" && S.day === 0;
  drawDial(adv, isToday && currentDay()?.date === nowLocal().date);
  drawHourCard(adv);
  if (focus) $("dial").querySelector(`[data-h="${h}"]`)?.focus();
}

function drawLegend(isToday) {
  let html = [0, 1, 2, 3].map((b) => `<li>${swatch(b)}${t("band" + b)}</li>`).join("");
  if (isToday) html += `<li>${legendSvg(SUN_GLYPH(8))}${t("legend_now")}</li>`;
  if (S.newWorker && S.nw?.length) html += `<li>${legendSvg(NW_DOT(0, 0).replace('r="5.5"', 'r="8"'))}${t("legend_newworker")}</li>`;
  $("legend").innerHTML = html;
}

function hourDetailHTML(a, h, withTimer = false) {
  if (!a) return `<p>${t("tap_hint")}</p>`;
  const wr = a.rest > 0 ? t("now_work_rest", { w: num(a.work), r: num(a.rest) }) : t("now_normal");
  const cat = a.category === 0 ? t("category_below") : t("category_row", { range: num(CATEGORY_RANGES_F[a.category]) });
  return `<div class="big">${swatch(a.band)}<span>${t("band" + a.band)}</span></div>` +
    `<p><b>${wr}</b></p><p>💧 ${waterText(a)}</p>` +
    (S.newWorker && S.nw?.includes(h)
      ? `<p class="nw"><b>${t("newworker_badge", { limit: num(UNACCLIMATIZED_LIMIT_C[S.work]) })}</b> ${t("newworker_rule")}</p>` : "") +
    `<p class="small">${Number.isFinite(a.temp) ? t("air_temp", { v: num(Math.round(a.temp)) }) + " · " : ""}${t("wbgt_value", { v: num(a.wbgt.toFixed(1)) })}${a.plan > a.wbgt + 0.05 ? " " + t("wbgt_margin", { m: num((a.plan - a.wbgt).toFixed(1)) }) : ""} · ${cat}</p>` +
    (withTimer ? `<button type="button" class="wide timer-start" data-timer><span aria-hidden="true">⏱</span> ${t("timer_start")}</button>` : "");
}

function drawHourCard(adv) {
  const h = S.selHour;
  $("hourCard").innerHTML = h === null ? `<p>${t("tap_hint")}</p>` :
    `<h3>${t("hour_title", { from: hourLabel(h), to: hourLabel(h + 1) })}</h3>` + hourDetailHTML(adv[h], h);
}

function drawNowCard(adv, isToday) {
  const card = $("nowCard");
  card.hidden = !isToday;
  if (!isToday) return;
  const h = nowLocal().hour;
  card.style.borderColor = adv[h] ? `var(--b${adv[h].band})` : "";
  card.innerHTML = `<h3>${t("now_title")} · ${hourLabel(h)}</h3>` + hourDetailHTML(adv[h], h, !T.on);
  card.querySelector("[data-timer]")?.addEventListener("click", startTimer);
}

// ---------------------------------------------------------------- shift plan for supervisors
/** Lines for supervisors in the current language, or null when no working hour needs extra rest. */
function bossLines(adv) {
  const rest = restMinutes(adv);
  if (!rest) return null;
  const work = t("work_" + S.work).toLowerCase();
  const wins = coolWindows(adv).map(([a, b]) => `${hourLabel(a)} – ${hourLabel(b)}`);
  const hours = Math.round(rest / 30) / 2; // nearest half hour
  return [
    wins.length ? t("boss_cool", { work, windows: wins.join(t("list_and")) }) : t("boss_no_cool", { work }),
    t("boss_rest", { h: num(hours) }),
    t("boss_shifts"),
    t("boss_pay"),
  ];
}

function drawBossCard(adv) {
  const lines = bossLines(adv);
  const card = $("bossCard");
  card.hidden = !lines;
  if (lines) card.innerHTML = `<h3>${t("boss_title")}</h3>` + lines.map((l, i) => `<p${i === 3 ? ' class="pay"' : ""}>${l}</p>`).join("");
}

// ---------------------------------------------------------------- how do we know
function drawMetrics() {
  const m = S.metrics;
  if (!m) { S.metricsP?.then((v) => { if (v && !S.metrics) { S.metrics = v; drawMetrics(); } }); return; }
  const pct = (x, d = 0) => num((x * 100).toFixed(d)) + "%";
  const rows = ["model_safe", "model", "raw_forecast", "persistence", "climatology"].filter((k) => m.test_overall[k]).map((k) => {
    const v = m.test_overall[k];
    return `<tr class="${k === "model_safe" ? "ours" : ""}"><td>${t("m_" + k)}</td><td>${num(v.mae.toFixed(2))}</td><td>${pct(v.cat_acc)}</td>` +
      `<td>${pct(v.danger_underwarned)}</td><td>${v.false_alarm == null ? "—" : pct(v.false_alarm)}</td></tr>`;
  }).join("");
  $("metricsTable").innerHTML = `<thead><tr><th>${t("how_table_method")}</th><th>${t("how_table_mae")}</th><th>${t("how_table_acc")}</th>` +
    `<th>${t("how_table_under")}</th><th>${t("how_table_fa")}</th></tr></thead><tbody>${rows}</tbody>`;
  const r = m.rows;
  $("metricsNote").textContent = S.lang === "ne"
    ? `परीक्षण: ${num(m.split.test[0])} अप्रिल–सेप्टेम्बर, १० सहर, ${num(r.test)} घण्टा। "हिजोको सोही घण्टा" ले ERA5 चाहिन्छ, जुन ५ दिन ढिला आउँछ, त्यसैले वास्तविक एपमा प्रयोग गर्न मिल्दैन।` +
      (m.safety_margin ? ` एपले AI को अनुमानमा ${num(m.safety_margin.degC.toFixed(1))} °C थपेर काम/आरामको तालिका हेर्छ: ${num(m.safety_margin.chosen_on[0])} को जाँचमा कामका ५ मध्ये ४ घण्टा वास्तविक गर्मी यसभन्दा कम वा बराबर थियो।` : "")
    : `Test: April–September ${m.split.test[0]}, 10 towns, ${r.test.toLocaleString()} hours. "Same hour yesterday" needs ERA5, which arrives about 5 days late, so a live app cannot use it.` +
      (m.safety_margin ? ` The app looks up work and rest with the AI estimate + ${m.safety_margin.degC.toFixed(1)} °C: in the ${m.safety_margin.chosen_on[0]} check, real heat stress was at or below that in 4 of 5 working hours.` : "");
  $("weakText").textContent = S.lang === "ne" ? (m.weak_ne || "") : (m.weak_en || "");
}

// ---------------------------------------------------------------- poster + share
function buildPoster(day, adv, city) {
  const both = (k, vars) => { const keep = S.lang; S.lang = "en"; const e = t(k, vars); S.lang = "ne"; const n = t(k, vars); S.lang = keep; return `${e}<br><span lang="ne">${n}</span>`; };
  const bothHour = (h) => { const keep = S.lang; S.lang = "en"; const e = hourLabel(h); S.lang = "ne"; const n = hourLabel(h); S.lang = keep; return `${e} – ${n}`; };
  // table rows keep both languages on one line so all 24 hours, the supervisor note and the QR fit one A4 page
  const both1 = (k, vars) => both(k, vars).replace("<br>", " · ");
  let rows = "";
  for (let h = 0; h < 24; h++) {
    const a = adv[h];
    if (!a) continue;
    const ml = a.water_qt == null ? null : a.water_qt * QT_TO_L * 1000;
    rows += `<tr><td>${bothHour(h)}</td><td class="adv">${swatch(a.band)}<span>${both1("band" + a.band)}</span></td>` +
      `<td>${a.work} / ${a.rest}</td><td>${ml == null ? "—" : `${both1("glasses_short", { g: Math.round(ml / CUP_ML) })} (≈${Math.round(ml / 10) * 10} ml)`}</td></tr>`;
  }
  $("poster").innerHTML = `<h1>ShramSafe · श्रमसेफ — ${both("poster_title")}</h1>` +
    `<div class="meta"><div><b>${both("poster_city")}:</b> ${city.name_en} / ${city.name_ne}</div>` +
    `<div><b>${both("poster_date")}:</b> ${day.date}${S.mode === "replay" ? " (history / इतिहास)" : ""}</div>` +
    `<div><b>${both("poster_work")}:</b> ${both("work_" + S.work)}</div></div>` +
    `<table><thead><tr><th>${both("poster_time")}</th><th>${both("poster_advice")}</th><th>${both("poster_minutes")}</th><th>${both("poster_water")}</th></tr></thead><tbody>${rows}</tbody></table>` +
    posterBottom(adv) +
    `<p class="foot-note">${both("poster_footer")}</p>`;
}

/** Bottom of the crew poster: supervisor note in both languages and a QR code to the same page. */
function posterBottom(adv) {
  const keep = S.lang;
  S.lang = "en"; const en = bossLines(adv); const titleEn = t("boss_title"), qrEn = t("poster_qr");
  S.lang = "ne"; const ne = bossLines(adv); const titleNe = t("boss_title"), qrNe = t("poster_qr");
  S.lang = keep;
  const boss = en ? `<div class="boss"><b>${titleEn} · <span lang="ne">${titleNe}</span></b>` +
    `<p>${en.join(" ")}</p><p lang="ne">${ne.join(" ")}</p></div>` : "";
  const qr = S.qr ? `<figure class="qr">${S.qr}<figcaption>${qrEn}<br><span lang="ne">${qrNe}</span></figcaption></figure>` : "";
  return boss || qr ? `<div class="poster-bottom">${boss}${qr}</div>` : "";
}

async function shareImage() {
  const day = currentDay();
  if (!day) return;
  const adv = adviceFor(day.hours);
  const city = S.cities.find((c) => c.id === S.city);
  await document.fonts?.ready;
  const W = 1080, rowH = 64, top = 330, H = top + 16 * rowH + 200;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  const css = getComputedStyle(document.documentElement);
  const col = (v) => css.getPropertyValue(v).trim();
  const font = (px, w = 600) => `${w} ${px}px Mukta, "Noto Sans Devanagari", sans-serif`;
  g.fillStyle = "#fbf5e9"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#2f6b3a"; g.fillRect(0, 0, W, 150);
  g.fillStyle = "#fff"; g.font = font(64, 800); g.fillText("ShramSafe · श्रमसेफ", 50, 95);
  g.font = font(30, 400); g.fillText(`${t("poster_title")}`, 52, 135);
  g.fillStyle = "#2a1d12"; g.font = font(44, 800);
  g.fillText(`${S.lang === "ne" ? city.name_ne : city.name_en} · ${fmtDate(day.date)}`, 50, 220);
  g.font = font(34, 600); g.fillText(`${t("poster_work")}: ${t("work_" + S.work)}`, 50, 275);
  const bandCol = ["#2c6d9e", "#f0c24b", "#d9682b", "#8a1f1f"], bandInk = ["#fff", "#2a1d12", "#1f130a", "#fff"];
  let y = top;
  for (let h = 5; h < 21; h++) { // daylight working hours 5 am - 9 pm
    const a = adv[h];
    g.fillStyle = h % 2 ? "#f3e8d2" : "#fffaf0"; g.fillRect(40, y, W - 80, rowH);
    g.fillStyle = "#2a1d12"; g.font = font(32, 600); g.fillText(hourLabel(h), 60, y + 43);
    if (a) {
      g.fillStyle = bandCol[a.band]; g.fillRect(330, y + 8, W - 370, rowH - 16);
      g.fillStyle = bandInk[a.band]; g.font = font(30, 800);
      g.fillText(t("band" + a.band), 350, y + 43);
      g.font = font(28, 600);
      const wr = a.rest > 0 ? `${num(a.work)}/${num(a.rest)} ${t("min_short")}` : "";
      const water = a.water_qt == null ? "" : `💧${num(Math.round(a.water_qt * QT_TO_L * 1000 / CUP_ML))}`;
      g.textAlign = "right"; g.fillText(`${wr}  ${water}`, W - 60, y + 43); g.textAlign = "left";
    }
    y += rowH;
  }
  g.fillStyle = "#5b4a3a"; g.font = font(24, 400);
  wrap(g, t("poster_footer"), 50, y + 50, W - 100, 32);
  g.fillText("Open-Meteo.com (CC BY 4.0) · NIOSH 2016 Table 8-1", 50, H - 30);
  void col;
  const blob = await new Promise((res) => cv.toBlob(res, "image/png"));
  const file = new File([blob], `shramsafe-${city.id}-${day.date}.png`, { type: "image/png" });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: "ShramSafe" }); return; }
  } catch { /* cancelled */ }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  $("shareMsg").textContent = t("share_saved");
}
function wrap(g, text, x, y, maxW, lh) {
  let line = "";
  for (const w of text.split(" ")) {
    const test = line ? line + " " + w : w;
    if (g.measureText(test).width > maxW && line) { g.fillText(line, x, y); line = w; y += lh; } else line = test;
  }
  if (line) g.fillText(line, x, y);
}

// ---------------------------------------------------------------- speech
function voiceFor(lang) {
  const vs = window.speechSynthesis?.getVoices?.() || [];
  return vs.find((v) => v.lang?.toLowerCase().startsWith(lang === "ne" ? "ne" : "en")) || null;
}
function updateSpeakBtn() {
  $("speakBtn").hidden = !voiceFor(S.lang);
}
function speak() {
  const syn = window.speechSynthesis;
  if (syn.speaking) { syn.cancel(); $("speakTxt").textContent = t("read_aloud"); return; }
  const u = new SpeechSynthesisUtterance(S.speech);
  u.voice = voiceFor(S.lang);
  u.lang = u.voice.lang;
  u.rate = 0.9;
  u.onend = () => { $("speakTxt").textContent = t("read_aloud"); };
  $("speakTxt").textContent = t("stop_reading");
  syn.speak(u);
}

// ---------------------------------------------------------------- init
function setTheme(th) {
  S.theme = th;
  document.documentElement.dataset.theme = th;
  store.set("theme", th);
}

// ---------------------------------------------------------------- work/rest timer
// Uses this hour's Table 8-1 minutes for today's forecast; re-reads them at every new cycle.
const T = { on: false, start: 0, plan: null, phase: null, waterDue: 0, iv: null, wake: null, audio: null };

function todayAdviceNow() {
  if (!S.forecast || S.mode === "replay") return null;
  const now = nowLocal();
  const hs = S.forecast.days.get(now.date);
  if (!hs || !hs[now.hour]) return null;
  const h = hs[now.hour];
  return { ...advice(h.plan ?? h.wbgt, S.work), wbgt: h.wbgt, plan: h.plan ?? h.wbgt };
}

function beep(times = 2) {
  try {
    T.audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const ctx = T.audio;
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.35);
      g.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + i * 0.35 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.35 + 0.25);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.35);
      o.stop(ctx.currentTime + i * 0.35 + 0.3);
    }
  } catch { /* no audio */ }
  navigator.vibrate?.(times > 1 ? [300, 150, 300] : [300]);
}

function startTimer() {
  T.on = true;
  T.start = Date.now();
  T.plan = timerPlan(todayAdviceNow());
  T.phase = "work";
  T.waterDue = 0;
  $("timer").hidden = false;
  beep(1); // also unlocks audio on phones: it must start from a tap
  clearInterval(T.iv);
  T.iv = setInterval(tickTimer, 1000);
  tickTimer();
  // keep the screen on while the timer runs (not awaited: the timer must not wait for it)
  navigator.wakeLock?.request("screen").then((w) => { T.wake = w; }).catch(() => { T.wake = null; });
  drawNowCard(S.adv || [], S.mode !== "replay" && S.day === 0);
  $("timerStop").focus();
}

function stopTimer() {
  T.on = false;
  clearInterval(T.iv);
  T.wake?.release?.().catch(() => {});
  T.wake = null;
  $("timer").hidden = true;
  document.title = "ShramSafe";
  render();
}

function tickTimer() {
  let sec = (Date.now() - T.start) / 1000;
  let p = phaseAt(sec, T.plan);
  if (p.cycleDone) { // new hour of work: pick up this hour's minutes (they change through the day)
    T.start = Date.now();
    T.plan = timerPlan(todayAdviceNow());
    T.waterDue = 0;
    sec = 0;
    p = phaseAt(0, T.plan);
  }
  if (p.phase !== T.phase) { T.phase = p.phase; beep(2); }
  if (p.waterDue > T.waterDue) { T.waterDue = p.waterDue; beep(1); $("timerMsg").textContent = t("timer_water"); }
  else if (p.phase === "rest") $("timerMsg").textContent = t("timer_rest_hint");
  else if (Math.floor(sec) % 60 === 0) $("timerMsg").textContent = T.plan.rest ? "" : t("timer_no_rest");
  const label = t(p.phase === "work" ? "timer_work" : "timer_rest");
  $("timerPhase").textContent = label;
  $("timerClock").textContent = num(clock(p.left));
  $("timerPlan").textContent = t("timer_plan", { w: num(T.plan.work), r: num(T.plan.rest) });
  $("timer").dataset.phase = p.phase;
  document.title = `${clock(p.left)} ${label} · ShramSafe`;
}

// ---------------------------------------------------------------- install
let installEvt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvt = e;
  $("installBtn").hidden = false;
});
window.addEventListener("appinstalled", () => { $("installBtn").hidden = true; });
async function installApp() {
  if (!installEvt) return;
  installEvt.prompt();
  await installEvt.userChoice.catch(() => null);
  installEvt = null;
  $("installBtn").hidden = true;
}

function syncURL() {
  try {
    const u = new URL(location.href);
    if (S.city) u.searchParams.set("city", S.city); else u.searchParams.delete("city");
    if (S.work) u.searchParams.set("work", S.work); else u.searchParams.delete("work");
    // a place picked on the map travels with the link (rounded to ~1 km) so the crew sees the same site
    if (S.custom) { u.searchParams.set("lat", S.custom.lat); u.searchParams.set("lon", S.custom.lon); }
    else { u.searchParams.delete("lat"); u.searchParams.delete("lon"); }
    u.searchParams.set("lang", S.lang);
    history.replaceState(null, "", u);
  } catch { /* file:// or old browser */ }
}

async function shareLink() {
  syncURL();
  const url = location.href;
  try {
    if (navigator.share) { await navigator.share({ title: "ShramSafe", text: $("headline").textContent, url }); return; }
  } catch { return; /* cancelled */ }
  const note = S.custom ? " " + t("link_has_place") : "";
  try { await navigator.clipboard.writeText(url); $("shareMsg").textContent = t("link_copied") + note; }
  catch { $("shareMsg").textContent = url; }
}

async function init() {
  setTheme(S.theme);
  // deep link (?city=&work=&lang=) wins over the saved choice
  const q = new URLSearchParams(location.search);
  if (q.get("lang") === "en" || q.get("lang") === "ne") { S.lang = q.get("lang"); store.set("lang", S.lang); }
  if (q.get("city")) S.city = q.get("city");
  if (q.get("work")) S.work = q.get("work");
  try { S.custom = q.get("city") ? null : JSON.parse(store.get("custom") || "null"); } catch { S.custom = null; }
  const qLat = parseFloat(q.get("lat")), qLon = parseFloat(q.get("lon"));

  // only strings and towns are needed to draw the first screen; the model loads after it
  const [en, ne, cities] = await Promise.all([getJSON("i18n/en.json"), getJSON("i18n/ne.json"), getJSON("data/cities.json")]);
  S.strings = { en, ne };
  S.cities = cities.cities;
  if (S.city && !S.cities.some((c) => c.id === S.city)) { S.city = null; S.custom = null; }
  if (S.work && !WORKLOADS.includes(S.work)) S.work = null;
  // ?lat=&lon= is used only if it lies inside the Terai outline
  if (Number.isFinite(qLat) && Number.isFinite(qLon) && insideTerai(qLat, qLon, await loadTerai())) {
    const lat = round2(qLat), lon = round2(qLon);
    const { city, km } = nearestTown(lat, lon, S.cities);
    S.city = city.id;
    S.custom = { lat, lon, km: Math.round(km) };
    store.set("custom", JSON.stringify(S.custom));
  } else if (q.has("lat") || q.has("lon")) {
    S.custom = null;
  }
  if (S.city) store.set("city", S.city);
  if (S.work) store.set("work", S.work);

  $("langBtn").onclick = () => { S.lang = S.lang === "en" ? "ne" : "en"; store.set("lang", S.lang); syncURL(); buildChoosers(); render(); updateSpeakBtn(); };
  $("themeBtn").onclick = () => { setTheme(S.theme === "dark" ? "light" : "dark"); render(); };
  $("mapBtn").onclick = openMapPanel;
  $("mapUse").onclick = () => S.mapMod?.confirmPick();
  $("mapGps").onclick = () => S.mapMod?.useGps();
  $("mapCentre").onclick = () => S.mapMod?.pinCentre();
  $("mapClose").onclick = () => { S.mapMod?.closeMap(); $("mapPanel").hidden = true; $("mapBtn").focus(); };
  $("chipCity").onclick = () => { S.editing = true; $("stepWhere").hidden = false; $("stepWork").hidden = false; $("stepWhere").scrollIntoView(); };
  $("chipWork").onclick = () => { S.editing = true; $("stepWhere").hidden = false; $("stepWork").hidden = false; $("stepWork").scrollIntoView(); };
  $("posterBtn").onclick = async () => { await ensureQR(); rebuildPoster(); window.print(); };
  $("shareBtn").onclick = shareImage;
  $("linkBtn").onclick = shareLink;
  $("speakBtn").onclick = speak;
  $("timerStop").onclick = stopTimer;
  $("installBtn").onclick = installApp;
  $("prevHour").onclick = () => { if (S.adv) selectHour(((S.selHour ?? 0) + 23) % 24, S.adv); };
  $("nextHour").onclick = () => { if (S.adv) selectHour(((S.selHour ?? -1) + 1) % 24, S.adv); };
  $("nwToggle").onchange = (e) => { S.newWorker = e.target.checked; store.set("newWorker", S.newWorker ? "1" : "0"); render(); };
  $("replayBtn").onclick = async () => {
    if (S.mode === "replay") { S.mode = S.forecast?.mode || "live"; S.selHour = null; render(); return; }
    if (!S.replay) S.replay = await getJSON("data/replay.json");
    S.mode = "replay";
    S.selHour = null;
    render();
    $("answer").scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth" });
  };
  if (window.speechSynthesis) { window.speechSynthesis.onvoiceschanged = updateSpeakBtn; updateSpeakBtn(); }
  window.matchMedia("(max-width: 520px)").addEventListener?.("change", () => render());

  applyStatic();
  buildChoosers();
  showFlow();
  // start the big downloads only after the first screen is drawn, so they do not compete for bandwidth
  S.weightsP = getJSON("data/weights.json").catch(() => null);
  S.metricsP = getJSON("data/metrics.json").catch(() => null);
  if (S.city) { syncURL(); loadForecast(); }
  // keep the "now" marker fresh
  setInterval(() => { if (S.mode !== "replay" && S.day === 0) render(); }, 5 * 60000);
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
}

init();
