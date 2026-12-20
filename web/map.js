// "Choose on map" panel. Loaded only when the user opens it, so the first screen stays small.
// Map: Leaflet 1.9.4 (BSD-2, vendored) + OpenStreetMap tiles (© OpenStreetMap contributors).
// Tiles are not cached by our service worker: the OSM tile policy forbids offline prefetching.
import { insideTerai, nearestTown, round2 } from "./geo.js";

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

let leafletP = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (!leafletP) {
    leafletP = new Promise((resolve, reject) => {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "vendor/leaflet/leaflet.css";
      document.head.appendChild(css);
      const js = document.createElement("script");
      js.src = "vendor/leaflet/leaflet.js";
      js.onload = () => resolve(window.L);
      js.onerror = () => { leafletP = null; reject(new Error("leaflet")); };
      document.head.appendChild(js);
    });
  }
  return leafletP;
}

let map = null, pin = null, picked = null, ui = null;

/**
 * o: {panel, mapEl, status, useBtn, gpsBtn, centerBtn, closeBtn, terai, cities, t, cityName, num, reduceMotion, onPick, start}
 */
export async function openMap(o) {
  ui = o;
  o.panel.hidden = false;
  o.status.textContent = o.t("map_loading");
  o.useBtn.disabled = true;
  let L;
  try { L = await loadLeaflet(); } catch { o.status.textContent = o.t("map_offline"); return; }
  if (!map) {
    const [w, s, e, n] = o.terai.bbox;
    const bounds = L.latLngBounds([s - 0.6, w - 0.6], [n + 0.6, e + 0.6]);
    map = L.map(o.mapEl, { maxBounds: bounds, maxBoundsViscosity: 0.8, minZoom: 6, maxZoom: 15, zoomSnap: 0.5 });
    map.fitBounds([[s, w], [n, e]]); // a view must exist before layers with tooltips are added
    map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    let tileErrors = 0;
    L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 19 })
      .on("tileerror", () => { if (++tileErrors === 3) ui.status.textContent = ui.t("map_offline"); })
      .addTo(map);
    // Terai outline: everything outside it is greyed out
    L.geoJSON({ type: "MultiPolygon", coordinates: o.terai.coordinates }, {
      interactive: false,
      style: { color: "#a63a24", weight: 2, fillColor: "#e3a72f", fillOpacity: 0.12 },
    }).addTo(map);
    for (const c of o.cities) {
      L.circleMarker([c.lat, c.lon], { radius: 5, color: "#2a1d12", weight: 2, fillColor: "#fffaf0", fillOpacity: 1, interactive: false })
        .bindTooltip(o.cityName(c), { permanent: true, direction: "right", offset: [6, 0], className: "town-tip" })
        .addTo(map);
    }
    map.on("click", (ev) => place(ev.latlng.lat, ev.latlng.lng));
    if (!navigator.onLine) o.status.textContent = o.t("map_offline");
  } else {
    map.invalidateSize();
  }
  if (o.start) place(o.start.lat, o.start.lon, true);
  else if (navigator.onLine) o.status.textContent = o.t("map_hint");
  setTimeout(() => map.invalidateSize(), 50);
}

function place(lat, lon, recenter = false) {
  const L = window.L;
  const o = ui;
  if (!insideTerai(lat, lon, o.terai)) {
    o.status.textContent = o.t("outside_terai");
    return false;
  }
  lat = round2(lat); lon = round2(lon);
  const { city, km } = nearestTown(lat, lon, o.cities);
  picked = { lat, lon, km: Math.round(km), cityId: city.id };
  if (!pin) {
    pin = L.circleMarker([lat, lon], { radius: 11, color: "#2a1d12", weight: 3, fillColor: "#a63a24", fillOpacity: 0.9 }).addTo(map);
  } else pin.setLatLng([lat, lon]);
  if (recenter) map.setView([lat, lon], Math.max(map.getZoom(), 11), { animate: !o.reduceMotion() });
  o.status.textContent = o.t("map_picked", { city: o.cityName(city), km: o.num(Math.round(km)) });
  o.useBtn.disabled = false;
  return true;
}

export function pinCentre() {
  if (!map) return;
  const c = map.getCenter();
  place(c.lat, c.lng);
}

export function useGps() {
  const o = ui;
  if (!("geolocation" in navigator)) { o.status.textContent = o.t("geo_unavailable"); return; }
  o.status.textContent = o.t("locating");
  navigator.geolocation.getCurrentPosition(
    (pos) => { place(pos.coords.latitude, pos.coords.longitude, true); },
    (err) => { o.status.textContent = err.code === 1 ? o.t("geo_denied") : o.t("geo_unavailable"); },
    { timeout: 10000, maximumAge: 600000 },
  );
}

export function confirmPick() {
  if (!picked) return;
  ui.panel.hidden = true;
  ui.onPick(picked);
}

export function closeMap() {
  if (ui) ui.panel.hidden = true;
}
