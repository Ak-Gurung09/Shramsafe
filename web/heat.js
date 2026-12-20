// Heat-stress metric and guidance. Mirrors model/src/heat.py exactly;
// web/tests/parity.test.js checks both give the same numbers.
//
// WBGT: Liljegren et al. (2008) J Occup Environ Hyg 5(10):645-655,
// ported from ECMWF thermofeel 2.3.0 (Apache-2.0).
// Solar position: NOAA GML "General Solar Position Calculations".
// Guidance: NIOSH (2016) Pub. 2016-106, Table 8-1 (adapted from DOD 2007).

const STEFANB = 5.6696e-8, CP = 1003.5, M_AIR = 28.97, M_H2O = 18.015, R_GAS = 8314.34;
const R_AIR = R_GAS / M_AIR, PR = CP / (CP + 1.25 * R_AIR), RATIO = CP * M_AIR / M_H2O;
const EMIS_WICK = 0.95, ALB_WICK = 0.4, D_WICK = 0.007, L_WICK = 0.0254;
const EMIS_GLOBE = 0.95, ALB_GLOBE = 0.05, D_GLOBE = 0.0508, EMIS_SFC = 0.999, ALB_SFC = 0.45;
const CZA_MIN = 0.00873, MIN_SPEED = 0.13, CONVERGENCE = 0.02, MAX_ITER = 500, MIN_WIND_10M = 0.62;
const LSRDT = [
  [1, 1, 2, 4, 0, 5, 6, 0],
  [1, 2, 3, 4, 0, 5, 6, 0],
  [2, 2, 3, 4, 0, 4, 4, 0],
  [3, 3, 4, 4, 0, 0, 0, 0],
  [3, 4, 4, 4, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
];
const URBAN_EXP = [0.15, 0.15, 0.2, 0.25, 0.3, 0.3];

const esat = (tk) => 1.004 * 6.1121 * Math.exp(17.502 * ((tk - 273.15) / (tk - 32.18)));
const dewPoint = (e) => { const z = Math.log(e / (6.1121 * 1.004)); return 273.15 + 240.97 * z / (17.502 - z); };
function viscosity(tk) {
  const sigma = 3.617, omega = ((tk / 97.0) - 2.9) / 0.4 * (-0.034) + 1.048;
  return 2.6693e-6 * Math.sqrt(M_AIR * tk) / (sigma * sigma * omega);
}
const thermalCond = (tk) => (CP + 1.25 * R_AIR) * viscosity(tk);
function diffusivity(tk, pair) {
  const pcrit13 = Math.pow(36.4 * 218.0, 1 / 3), tcrit512 = Math.pow(132.0 * 647.3, 5 / 12);
  const tcrit12 = Math.sqrt(132.0 * 647.3), mmix = Math.sqrt(1 / M_AIR + 1 / M_H2O);
  return 3.64e-4 * Math.pow(tk / tcrit12, 2.334) * pcrit13 * tcrit512 * mmix / (pair / 1013.25) * 1e-4;
}
const evap = (tk) => (313.15 - tk) / 30.0 * (-71100.0) + 2.4073e6;
const emisAtm = (tk, rh) => 0.575 * Math.pow(rh * esat(tk), 0.143);
function hSphere(tk, pair, speed) {
  const density = pair * 100 / (R_AIR * tk);
  const re = Math.max(speed, MIN_SPEED) * density * D_GLOBE / viscosity(tk);
  return (2.0 + 0.6 * Math.sqrt(re) * Math.pow(PR, 0.3333)) * thermalCond(tk) / D_GLOBE;
}
function hCylinder(tk, pair, speed) {
  const density = pair * 100 / (R_AIR * tk);
  const re = Math.max(speed, MIN_SPEED) * density * D_WICK / viscosity(tk);
  return 0.281 * Math.pow(re, 0.6) * Math.pow(PR, 0.44) * thermalCond(tk) / D_WICK;
}

function solveGlobe(ta, rh, pair, speed, solar, fdir, cza) {
  const tsfc = ta, emis = emisAtm(ta, rh);
  const czaSafe = cza > CZA_MIN ? cza : 1.0;
  const beam = fdir > 0 ? fdir * (1 / (2 * czaSafe) - 1) : 0;
  let prev = ta;
  for (let i = 0; i < MAX_ITER; i++) {
    const h = hSphere(0.5 * (prev + ta), pair, speed);
    const next = Math.pow(
      0.5 * (emis * ta ** 4 + EMIS_SFC * tsfc ** 4) - h / (STEFANB * EMIS_GLOBE) * (prev - ta) +
      solar / (2 * STEFANB * EMIS_GLOBE) * (1 - ALB_GLOBE) * (beam + 1 + ALB_SFC), 0.25);
    if (Math.abs(next - prev) < CONVERGENCE) return next - 273.15;
    prev = 0.9 * prev + 0.1 * next;
  }
  return NaN;
}

function solveNaturalWetBulb(ta, rh, pair, speed, solar, fdir, cza) {
  const tsfc = ta, czaSafe = cza > CZA_MIN ? cza : 1.0;
  const sza = Math.acos(Math.min(1, Math.max(-1, czaSafe)));
  const emis = emisAtm(ta, rh), eair = rh * esat(ta);
  let prev = dewPoint(eair);
  for (let i = 0; i < MAX_ITER; i++) {
    const tref = 0.5 * (prev + ta);
    const h = hCylinder(tref, pair, speed);
    const fatm = STEFANB * EMIS_WICK * (0.5 * (emis * ta ** 4 + EMIS_SFC * tsfc ** 4) - prev ** 4) +
      (1 - ALB_WICK) * solar * ((1 - fdir) * (1 + 0.25 * D_WICK / L_WICK) +
        fdir * ((Math.tan(sza) / Math.PI) + 0.25 * D_WICK / L_WICK) + ALB_SFC);
    const ewick = esat(prev);
    const density = pair * 100 / (R_AIR * tref);
    const sc = viscosity(tref) / (density * diffusivity(tref, pair));
    const next = ta - evap(tref) / RATIO * (ewick - eair) / (pair - ewick) * Math.pow(PR / sc, 0.56) + fatm / h;
    if (Math.abs(next - prev) < CONVERGENCE) return next - 273.15;
    prev = 0.9 * prev + 0.1 * next;
  }
  return NaN;
}

export function windSpeed2m(va10, cosz, ssrd) {
  const day = cosz > 0;
  let col = ssrd >= 925 ? 0 : ssrd >= 675 ? 1 : ssrd >= 175 ? 2 : 3;
  if (!day) col = 5;
  const row = day
    ? (va10 >= 6 ? 4 : va10 >= 5 ? 3 : va10 >= 3 ? 2 : va10 >= 2 ? 1 : 0)
    : (va10 >= 2.5 ? 2 : va10 >= 2 ? 1 : 0);
  return Math.max(va10 * Math.pow(0.2, URBAN_EXP[LSRDT[row][col] - 1]), MIN_SPEED);
}

/** Outdoor (sun) WBGT in degC. Inputs as in heat.py wbgt_liljegren. */
export function wbgtLiljegren(tC, rhPct, pHpa, wind10, ssrd, direct, cosz) {
  ssrd = Math.max(ssrd, 0);
  let fdir = ssrd > 0 ? Math.max(direct, 0) / ssrd : 0;
  fdir = Math.min(0.9, Math.max(0, fdir));
  if (cosz < CZA_MIN) fdir = 0;
  const speed = windSpeed2m(Math.max(wind10, MIN_WIND_10M), cosz, ssrd);
  const tk = tC + 273.15, rh = rhPct / 100;
  const tg = solveGlobe(tk, rh, pHpa, speed, ssrd, fdir, cosz);
  const tnw = solveNaturalWetBulb(tk, rh, pHpa, speed, ssrd, fdir, cosz);
  return 0.1 * tC + 0.2 * tg + 0.7 * tnw;
}

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Cosine of the solar zenith angle at a UTC Date (NOAA GML equations). */
export function cosZenith(latDeg, lonDeg, date) {
  const y = date.getUTCFullYear();
  const doy = Math.floor((Date.UTC(y, date.getUTCMonth(), date.getUTCDate()) - Date.UTC(y, 0, 1)) / 864e5) + 1;
  const hour = date.getUTCHours() + date.getUTCMinutes() / 60;
  const g = 2 * Math.PI / (isLeap(y) ? 366 : 365) * (doy - 1 + (hour - 12) / 24);
  const eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) -
    0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = ((hour * 60 + eqtime + 4 * lonDeg) / 4 - 180) * Math.PI / 180;
  const lat = latDeg * Math.PI / 180;
  return Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha);
}

// ---- NIOSH 2016 Table 8-1 (adapted from DOD 2007), used as published ----
export const CATEGORY_LOWER_F = [78, 82, 85, 88, 90];
export const TABLE_8_1 = {
  easy: [[60, 0, 0.5], [60, 0, 0.5], [60, 0, 0.75], [60, 0, 0.75], [50, 10, 1.0]],
  moderate: [[60, 0, 0.75], [50, 10, 0.75], [40, 20, 0.75], [30, 30, 0.75], [20, 40, 1.0]],
  hard: [[40, 20, 0.75], [30, 30, 1.0], [30, 30, 1.0], [20, 40, 1.0], [10, 50, 1.0]],
};
export const TABLE_WATTS = { easy: 250, moderate: 425, hard: 600 };
export const WORKLOAD_WATTS = { light: 180, moderate: 300, heavy: 415, very_heavy: 520 };
export const WORKLOAD_TO_TABLE = { light: "easy", moderate: "moderate", heavy: "moderate", very_heavy: "hard" };
export const QT_TO_L = 0.946352946;

export const cToF = (c) => c * 9 / 5 + 32;

export function heatCategory(wbgtC) {
  const f = cToF(wbgtC);
  let cat = 0;
  for (const lo of CATEGORY_LOWER_F) if (f >= lo) cat++;
  return cat;
}

export function bandFromWork(work) {
  if (work >= 60) return 0;
  if (work >= 40) return 1;
  if (work >= 30) return 2;
  return 3;
}

export function advice(wbgtC, workload) {
  const cat = heatCategory(wbgtC);
  if (cat === 0) return { category: 0, work: 60, rest: 0, water_qt: null, band: 0 };
  const [work, rest, water] = TABLE_8_1[WORKLOAD_TO_TABLE[workload]][cat - 1];
  return { category: cat, work, rest, water_qt: water, band: bandFromWork(work) };
}
