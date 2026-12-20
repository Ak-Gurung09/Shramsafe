// Forecast bias correction (Model Output Statistics), trained in model/src/train.py
// and exported to web/data/weights.json by model/src/export.py.
// features() mirrors train.py features() exactly; web/tests/parity.test.js checks it.

/** Feature vector for one hour. `h` holds forecast variables, `doy` is the Nepal-time day of year. */
export function features(weights, h, cityId, doy) {
  const ang = 2 * Math.PI * doy / 365.25;
  const x = [
    h.wbgt_fcst,
    h.temperature_2m,
    h.relative_humidity_2m,
    h.wind_speed_10m,
    h.shortwave_radiation_instant / 1000,
    (h.cloud_cover ?? 0) / 100,
    Math.sin(ang),
    Math.cos(ang),
  ];
  for (const c of weights.cities) x.push(c === cityId ? 1 : 0);
  return x;
}

function predictRidge(w, x, localHour) {
  const b = w.blocks[Math.floor(localHour * w.hour_blocks / 24)];
  let y = b.intercept;
  for (let i = 0; i < x.length; i++) y += b.coef[i] * (x[i] - w.mean[i]) / w.std[i];
  return y;
}

function predictGbm(w, x, localHour) {
  const v = x.concat([localHour]);
  let y = w.baseline;
  for (const t of w.trees) {
    let n = 0;
    while (!t.leaf[n]) {
      const xv = v[t.feature[n]];
      const goLeft = Number.isNaN(xv) ? t.missing_left[n] : xv <= t.threshold[n];
      n = goLeft ? t.left[n] : t.right[n];
    }
    y += t.value[n];
  }
  return y;
}

/** Predicted residual (actual WBGT - forecast WBGT) in degC. */
export function residual(weights, x, localHour) {
  return weights.type === "gbm" ? predictGbm(weights, x, localHour) : predictRidge(weights, x, localHour);
}

/** Corrected WBGT for one hour. */
export function correct(weights, h, cityId, doy, localHour) {
  if (!weights || !Number.isFinite(h.wbgt_fcst)) return h.wbgt_fcst;
  return h.wbgt_fcst + residual(weights, features(weights, h, cityId, doy), localHour);
}
