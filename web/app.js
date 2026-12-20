// ShramSafe front end. No framework, no build step.
import { wbgtLiljegren, cosZenith, advice, heatCategory, QT_TO_L } from "./heat.js";
import { correct } from "./model.js";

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
  day: 0, // 0 today, 1 tomorrow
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
const DEV = "०१२३४५६७८९";
const num = (n) => (S.lang === "ne" ? String(n).replace(/[0-9]/g, (d) => DEV[d]) : String(n));

/** Clock label for a whole local hour (0-24). Nepali uses day-part words + "बजे". */
function hourLabel(h, compact = false) {
  h = ((h % 24) + 24) % 24;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (S.lang === "ne") {
    const part = h >= 4 && h < 12 ? "daypart_morning" : h >= 12 && h < 16 ? "daypart_day"
      : h >= 16 && h < 19 ? "daypart_evening" : "daypart_night";
    return compact ? `${t(part)} ${num(h12)}` : `${t(part)} ${num(h12)} ${t("oclock")}`;
  }
  if (h === 0) return t("midnight");
  if (h === 12) return t("noon");
  return `${h12} ${h < 12 ? t("am") : t("pm")}`;
}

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
function processHourly(hourly, city) {
  const days = new Map();
  for (let i = 0; i < hourly.time.length; i++) {
    const h = {};
    let ok = true;
    for (const v of VARS) { h[v] = hourly[v]?.[i]; if (v !== "cloud_cover" && v !== "dew_point_2m" && (h[v] == null)) ok = false; }
    if (!ok) continue;
    const utc = Date.parse(hourly.time[i] + "Z");
    const lp = localParts(utc);
    const cz = cosZenith(city.lat, city.lon, new Date(utc));
    h.wbgt_fcst = wbgtLiljegren(h.temperature_2m, h.relative_humidity_2m, h.surface_pressure, h.wind_speed_10m,
      h.shortwave_radiation_instant, h.direct_radiation_instant, cz);
    const wbgt = correct(S.weights, h, city.id, lp.doy, lp.hour);
    if (!days.has(lp.date)) days.set(lp.date, new Array(24).fill(null));
    days.get(lp.date)[lp.hour] = { wbgt, raw: h.wbgt_fcst, temp: h.temperature_2m };
  }
  return days;
}

async function loadForecast() {
  const city = S.cities.find((c) => c.id === S.city);
  if (!city) return;
  const myReq = ++S.req;
  setBanner(t("loading"), "");
  const url = "https://api.open-meteo.com/v1/forecast?" + new URLSearchParams({
    latitude: city.lat, longitude: city.lon, hourly: VARS.join(","), models: "best_match",
    wind_speed_unit: "ms", timezone: "GMT", forecast_days: "3", past_days: "1",
  });
  let fc;
  try {
    const js = await getJSON(url, FETCH_TIMEOUT_MS);
    fc = { mode: "live", fetched: new Date(), days: processHourly(js.hourly, city) };
  } catch {
    try {
      const snap = await getJSON("data/snapshot.json");
      const c = snap.cities[city.id];
      fc = { mode: "snapshot", fetched: new Date(snap.fetched_utc.replace("Z", ":00Z")), days: processHourly(c.hourly, city) };
    } catch {
      if (myReq === S.req) setBanner(t("error_generic"), "offline");
      return;
    }
  }
  if (myReq !== S.req) return; // city changed while loading
  S.forecast = fc;
  if (S.mode !== "replay") S.mode = fc.mode;
  render();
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

function chooseCity(id) {
  S.city = id;
  store.set("city", id);
  S.selHour = null;
  if (S.mode === "replay") S.mode = "live";
  buildChoosers();
  showFlow();
  loadForecast();
  if (!S.work) $("stepWork").scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth" });
}
function chooseWork(w) {
  S.work = w;
  store.set("work", w);
  buildChoosers();
  showFlow();
  render();
  $("answer").scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth" });
}
function showFlow() {
  const ready = S.city && S.work;
  $("answer").hidden = !ready;
  $("stepWhere").hidden = !!ready && !S.editing;
  $("stepWork").hidden = !!ready && !S.editing;
  if (ready) S.editing = false;
}

function useLocation() {
  if (!("geolocation" in navigator)) { $("geoMsg").textContent = t("geo_unavailable"); return; }
  $("geoMsg").textContent = t("locating");
  navigator.geolocation.getCurrentPosition((pos) => {
    const { latitude: la, longitude: lo } = pos.coords;
    let best = null, bestKm = Infinity;
    for (const c of S.cities) {
      const km = haversine(la, lo, c.lat, c.lon);
      if (km < bestKm) { bestKm = km; best = c; }
    }
    $("geoMsg").textContent = t("geo_picked", { city: S.lang === "ne" ? best.name_ne : best.name_en, km: num(Math.round(bestKm)) });
    chooseCity(best.id);
  }, (err) => {
    $("geoMsg").textContent = err.code === 1 ? t("geo_denied") : t("geo_unavailable");
  }, { timeout: 10000, maximumAge: 600000 });
}
function haversine(a1, o1, a2, o2) {
  const R = 6371, r = Math.PI / 180;
  const x = Math.sin((a2 - a1) * r / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin((o2 - o1) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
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
  if (S.forecast.days.has(wanted)) return { date: wanted, hours: S.forecast.days.get(wanted), note: "" };
  // saved snapshot older than today: show its latest complete days
  const full = [...S.forecast.days.entries()].filter(([, hs]) => hs.every(Boolean));
  if (!full.length) return null;
  const [date, hours] = full[Math.min(S.day, full.length - 1)];
  return { date, hours, note: t("snapshot_old_day", { day: t(S.day ? "tomorrow" : "today"), date: fmtDate(date) }) };
}

function adviceFor(hours) {
  return hours.map((h) => (h && Number.isFinite(h.wbgt) ? { ...advice(h.wbgt, S.work), wbgt: h.wbgt } : null));
}

function runs(adv) {
  const out = [];
  let start = null;
  for (let i = 0; i <= 24; i++) {
    const risky = i < 24 && adv[i] && adv[i].band > 0;
    if (risky && start === null) start = i;
    if (!risky && start !== null) { out.push([start, i]); start = null; }
  }
  return out;
}

function headlineText(adv) {
  const dayWord = S.mode === "replay" ? t("replay_day") : t(S.day ? "tomorrow" : "today");
  const rs = runs(adv);
  const worst = adv.reduce((m, a, i) => (a && (m === null || a.work < adv[m].work || (a.work === adv[m].work && a.wbgt > adv[m].wbgt)) ? i : m), null);
  if (!rs.length) return { h1: t("headline_none", { day: dayWord, work: t("work_" + S.work) }), h2: "", warn: false };
  let main = rs[0];
  for (const r of rs) if (r[1] - r[0] > main[1] - main[0]) main = r;
  let h1;
  if (main[0] === 0 && main[1] === 24) h1 = t("headline_all", { day: dayWord });
  else if (main[0] === 0) h1 = t("headline_start", { day: dayWord, b: hourLabel(main[1]) });
  else if (main[1] === 24) h1 = t("headline_end", { day: dayWord, a: hourLabel(main[0]) });
  else h1 = t("headline_mid", { day: dayWord, a: hourLabel(main[0]), b: hourLabel(main[1]) });
  const w = adv[worst];
  let h2 = t("headline_peak", { t: hourLabel(worst), w: num(w.work), r: num(w.rest) });
  if (rs.length > 1) h2 += " " + t("headline_more");
  return { h1, h2, warn: main[0] === 0 && main[1] === 24 || w.band === 3 };
}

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
  $("chipCity").textContent = "⌖ " + (S.lang === "ne" ? city.name_ne : city.name_en);
  $("chipWork").textContent = t("work_" + S.work);
  $("tabToday").setAttribute("aria-selected", String(S.day === 0));
  $("tabTomorrow").setAttribute("aria-selected", String(S.day === 1));
  $("tabToday").parentElement.hidden = S.mode === "replay";
  $("replayTxt").textContent = t(S.mode === "replay" ? "replay_exit" : "replay_btn");
  const day = currentDay();
  if (!day) return;
  if (S.mode === "replay") setBanner(t("replay_label", { date: fmtDate(day.date), city: S.lang === "ne" ? city.name_ne : city.name_en }), "replay");
  else if (S.mode === "snapshot") setBanner(t("snapshot_label", { time: fmtDateTime(S.forecast.fetched) }) + (day.note ? " " + day.note : ""), "offline");
  else setBanner(t("live_label") + " · " + fmtDate(day.date), "");

  const adv = adviceFor(day.hours);
  const hl = headlineText(adv);
  $("headline").textContent = hl.h1;
  $("headline").classList.toggle("warn", hl.warn);
  $("headline2").textContent = hl.h2;
  S.speech = hl.h1 + " " + hl.h2;

  const isToday = S.mode !== "replay" && S.day === 0 && day.date === nowLocal().date;
  if (S.selHour === null) S.selHour = isToday ? nowLocal().hour : adv.reduce((m, a, i) => (a && (m === null || a.wbgt > adv[m].wbgt) ? i : m), null);
  drawDial(adv, isToday);
  drawLegend();
  drawHourCard(adv);
  drawNowCard(adv, isToday);
  drawMetrics();
  const src = S.mode === "replay" ? S.replay.source : S.forecast?.mode === "snapshot" ? "Open-Meteo (saved)" : "Open-Meteo best_match";
  $("footTime").textContent = t("footer_forecast", { time: S.forecast ? fmtDateTime(S.forecast.fetched) : "—" }) + " · " + src;
  buildPoster(day, adv, city);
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

function drawDial(adv, isToday) {
  const svg = $("dial");
  svg.setAttribute("aria-label", t("dial_label"));
  let html = `<circle cx="${CX}" cy="${CY}" r="${R_IN - 6}" fill="var(--bg2)"/>`;
  for (let h = 0; h < 24; h++) {
    const a = adv[h];
    const b = a ? a.band : null;
    const fill = b === null ? "var(--line)" : `var(--b${b})`;
    const [ix, iy] = pt(angleOf(h + 0.5), (R_IN + R_OUT) / 2);
    const label = t("dial_segment", { from: hourLabel(h), to: hourLabel(h + 1), band: b === null ? "—" : t("band" + b) });
    const delay = reduceMotion() ? 0 : h * 30;
    html += `<g class="seg-g${h === S.selHour ? " sel" : ""}" data-h="${h}" role="button" tabindex="${h === S.selHour ? 0 : -1}" aria-label="${label}" aria-pressed="${h === S.selHour}">` +
      `<path class="seg fill-in" style="animation-delay:${delay}ms" d="${arcPath(h)}" fill="${fill}"/>` +
      (b === null ? "" : `<g transform="translate(${(ix - 9).toFixed(1)},${(iy - 9).toFixed(1)}) scale(.75)" style="color:var(--b${b}-ink);pointer-events:none" class="fill-in" >${ICON_PATHS[b]}</g>`) +
      `</g>`;
  }
  for (const [h, anchor] of [[0, "middle"], [6, "end"], [12, "middle"], [18, "start"]]) {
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
      `<circle r="11" fill="var(--mustard)" stroke="var(--ink)" stroke-width="2.5"/><circle r="4" fill="var(--ink)"/></g>`;
  }
  svg.innerHTML = html;
  const sun = svg.querySelector(".sun");
  if (sun) requestAnimationFrame(() => requestAnimationFrame(() => { sun.style.transform = sun.dataset.to; }));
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

function drawLegend() {
  $("legend").innerHTML = [0, 1, 2, 3].map((b) => `<li>${swatch(b)}${t("band" + b)}</li>`).join("");
}

function hourDetailHTML(a, h) {
  if (!a) return `<p>${t("tap_hint")}</p>`;
  const wr = a.rest > 0 ? t("now_work_rest", { w: num(a.work), r: num(a.rest) }) : t("now_normal");
  const cat = a.category === 0 ? t("category_below") : t("category_row", { range: num(CATEGORY_RANGES_F[a.category]) });
  return `<div class="big">${swatch(a.band)}<span>${t("band" + a.band)}</span></div>` +
    `<p><b>${wr}</b></p><p>💧 ${waterText(a)}</p>` +
    `<p class="small">${t("wbgt_value", { v: num(a.wbgt.toFixed(1)) })} · ${cat}</p>`;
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
  card.innerHTML = `<h3>${t("now_title")} · ${hourLabel(h)}</h3>` + hourDetailHTML(adv[h], h);
}

// ---------------------------------------------------------------- how do we know
function drawMetrics() {
  const m = S.metrics;
  if (!m) return;
  const pct = (x, d = 0) => num((x * 100).toFixed(d)) + "%";
  const rows = ["model", "raw_forecast", "persistence", "climatology"].map((k) => {
    const v = m.test_overall[k];
    return `<tr class="${k === "model" ? "ours" : ""}"><td>${t("m_" + k)}</td><td>${num(v.mae.toFixed(2))}</td><td>${pct(v.cat_acc)}</td><td>${pct(v.danger_shown_safe, 1)}</td></tr>`;
  }).join("");
  $("metricsTable").innerHTML = `<thead><tr><th>${t("how_table_method")}</th><th>${t("how_table_mae")}</th><th>${t("how_table_acc")}</th><th>${t("how_table_miss")}</th></tr></thead><tbody>${rows}</tbody>`;
  const r = m.rows;
  $("metricsNote").textContent = S.lang === "ne"
    ? `परीक्षण: ${num(m.split.test[0])} अप्रिल–सेप्टेम्बर, १० सहर, ${num(r.test)} घण्टा। "हिजोको सोही घण्टा" ले ERA5 चाहिन्छ, जुन ५ दिन ढिला आउँछ, त्यसैले वास्तविक एपमा प्रयोग गर्न मिल्दैन।`
    : `Test: April–September ${m.split.test[0]}, 10 towns, ${r.test.toLocaleString()} hours. "Same hour yesterday" needs ERA5, which arrives about 5 days late, so a live app cannot use it.`;
  $("weakText").textContent = S.lang === "ne" ? (m.weak_ne || "") : (m.weak_en || "");
}

// ---------------------------------------------------------------- poster + share
function buildPoster(day, adv, city) {
  const both = (k, vars) => { const keep = S.lang; S.lang = "en"; const e = t(k, vars); S.lang = "ne"; const n = t(k, vars); S.lang = keep; return `${e}<br><span lang="ne">${n}</span>`; };
  const bothHour = (h) => { const keep = S.lang; S.lang = "en"; const e = hourLabel(h); S.lang = "ne"; const n = hourLabel(h); S.lang = keep; return `${e} – ${n}`; };
  let rows = "";
  for (let h = 0; h < 24; h++) {
    const a = adv[h];
    if (!a) continue;
    const ml = a.water_qt == null ? null : a.water_qt * QT_TO_L * 1000;
    rows += `<tr><td>${bothHour(h)}</td><td class="adv">${swatch(a.band)}<span>${both("band" + a.band)}</span></td>` +
      `<td>${a.work} / ${a.rest}</td><td>${ml == null ? "—" : `${both("glasses_short", { g: Math.round(ml / CUP_ML) })} (≈${Math.round(ml / 10) * 10} ml)`}</td></tr>`;
  }
  $("poster").innerHTML = `<h1>ShramSafe · श्रमसेफ — ${both("poster_title")}</h1>` +
    `<div class="meta"><div><b>${both("poster_city")}:</b> ${city.name_en} / ${city.name_ne}</div>` +
    `<div><b>${both("poster_date")}:</b> ${day.date}${S.mode === "replay" ? " (history / इतिहास)" : ""}</div>` +
    `<div><b>${both("poster_work")}:</b> ${both("work_" + S.work)}</div></div>` +
    `<table><thead><tr><th>${both("poster_time")}</th><th>${both("poster_advice")}</th><th>${both("poster_minutes")}</th><th>${both("poster_water")}</th></tr></thead><tbody>${rows}</tbody></table>` +
    `<p class="foot-note">${both("poster_footer")}</p>`;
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

async function init() {
  setTheme(S.theme);
  const [en, ne, cities, weights, metrics] = await Promise.all([
    getJSON("i18n/en.json"), getJSON("i18n/ne.json"), getJSON("data/cities.json"),
    getJSON("data/weights.json").catch(() => null), getJSON("data/metrics.json").catch(() => null),
  ]);
  S.strings = { en, ne };
  S.cities = cities.cities;
  S.weights = weights;
  S.metrics = metrics;
  if (S.city && !S.cities.some((c) => c.id === S.city)) S.city = null;
  if (S.work && !WORKLOADS.includes(S.work)) S.work = null;

  $("langBtn").onclick = () => { S.lang = S.lang === "en" ? "ne" : "en"; store.set("lang", S.lang); buildChoosers(); render(); updateSpeakBtn(); };
  $("themeBtn").onclick = () => { setTheme(S.theme === "dark" ? "light" : "dark"); render(); };
  $("geoBtn").onclick = useLocation;
  $("tabToday").onclick = () => { S.day = 0; S.selHour = null; render(); };
  $("tabTomorrow").onclick = () => { S.day = 1; S.selHour = null; render(); };
  $("chipCity").onclick = () => { S.editing = true; $("stepWhere").hidden = false; $("stepWork").hidden = false; $("stepWhere").scrollIntoView(); };
  $("chipWork").onclick = () => { S.editing = true; $("stepWhere").hidden = false; $("stepWork").hidden = false; $("stepWork").scrollIntoView(); };
  $("posterBtn").onclick = () => window.print();
  $("shareBtn").onclick = shareImage;
  $("speakBtn").onclick = speak;
  $("replayBtn").onclick = async () => {
    if (S.mode === "replay") { S.mode = S.forecast?.mode || "live"; S.selHour = null; render(); return; }
    if (!S.replay) S.replay = await getJSON("data/replay.json");
    S.mode = "replay";
    S.selHour = null;
    render();
    $("answer").scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth" });
  };
  if (window.speechSynthesis) { window.speechSynthesis.onvoiceschanged = updateSpeakBtn; updateSpeakBtn(); }

  applyStatic();
  buildChoosers();
  showFlow();
  if (S.city) loadForecast();
  // keep the "now" marker fresh
  setInterval(() => { if (S.mode !== "replay" && S.day === 0) render(); }, 5 * 60000);
}

init();
