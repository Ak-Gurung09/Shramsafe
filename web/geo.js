// Pure geometry helpers (no DOM). Tested in web/tests/geo.test.js.

/** Great-circle distance in km. */
export function haversine(a1, o1, a2, o2) {
  const R = 6371, r = Math.PI / 180;
  const x = Math.sin((a2 - a1) * r / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin((o2 - o1) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** Nearest town in `cities` ([{id, lat, lon, ...}]) -> {city, km}. */
export function nearestTown(lat, lon, cities) {
  let city = null, km = Infinity;
  for (const c of cities) {
    const d = haversine(lat, lon, c.lat, c.lon);
    if (d < km) { km = d; city = c; }
  }
  return { city, km };
}

// Ray casting on one ring of [lon, lat] points.
function inRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** True if (lat, lon) is inside the GeoJSON MultiPolygon `terai` (holes respected). */
export function insideTerai(lat, lon, terai) {
  if (!terai) return false;
  const [w, s, e, n] = terai.bbox;
  if (lon < w || lon > e || lat < s || lat > n) return false;
  for (const poly of terai.coordinates) {
    if (inRing(lon, lat, poly[0]) && !poly.slice(1).some((hole) => inRing(lon, lat, hole))) return true;
  }
  return false;
}

/** Round to 2 decimals (~1 km), the precision we store and share. */
export const round2 = (x) => Math.round(x * 100) / 100;
