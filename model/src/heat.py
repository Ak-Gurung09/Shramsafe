"""Heat-stress metric and work/rest guidance for ShramSafe.

Metric: outdoor Wet Bulb Globe Temperature (WBGT) after Liljegren et al. (2008),
J Occup Environ Hyg 5(10):645-655, https://doi.org/10.1080/15459620802310770.

The energy-balance solver below is a line-by-line port of the Liljegren module in
ECMWF thermofeel 2.3.0 (Apache-2.0, https://github.com/ecmwf/thermofeel), which
states it was transcribed from Liljegren's reference C code and validated against
it. tests/test_heat.py checks this port against thermofeel itself.

Solar position: NOAA Global Monitoring Division, "General Solar Position
Calculations", https://gml.noaa.gov/grad/solcalc/solareqns.PDF

Work/rest and water guidance: NIOSH (2016) Criteria for a Recommended Standard:
Occupational Exposure to Heat and Hot Environments, DHHS (NIOSH) Pub. 2016-106,
Table 8-1 "Recommendations for fluid replacement during warm weather conditions"
(adapted there from DOD 2007). Values are used exactly as published.

Workload classes (Light 180 W, Moderate 300 W, Heavy 415 W, Very heavy 520 W):
OSHA, Heat - Hazard Recognition, https://www.osha.gov/heat-exposure/hazards
"""

from __future__ import annotations

import numpy as np

# ---------------------------------------------------------------------------
# Liljegren constants (thermofeel.liljegren, from Liljegren's C code)
# ---------------------------------------------------------------------------
STEFANB = 5.6696e-8
CP = 1003.5
M_AIR = 28.97
M_H2O = 18.015
R_GAS = 8314.34
R_AIR = R_GAS / M_AIR
PR = CP / (CP + 1.25 * R_AIR)
RATIO = CP * M_AIR / M_H2O
EMIS_WICK = 0.95
ALB_WICK = 0.4
D_WICK = 0.007
L_WICK = 0.0254
EMIS_GLOBE = 0.95
ALB_GLOBE = 0.05
D_GLOBE = 0.0508
EMIS_SFC = 0.999
ALB_SFC = 0.45
CZA_MIN = 0.00873
MIN_SPEED = 0.13
CONVERGENCE = 0.02
MAX_ITER = 500
MIN_WIND_10M = 0.62

LSRDT = np.array(
    [
        [1, 1, 2, 4, 0, 5, 6, 0],
        [1, 2, 3, 4, 0, 5, 6, 0],
        [2, 2, 3, 4, 0, 4, 4, 0],
        [3, 3, 4, 4, 0, 0, 0, 0],
        [3, 4, 4, 4, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0],
    ]
)
URBAN_EXP = np.array([0.15, 0.15, 0.20, 0.25, 0.30, 0.30])


def _esat(tk):
    y = (tk - 273.15) / (tk - 32.18)
    return 1.004 * 6.1121 * np.exp(17.502 * y)


def _dew_point(e):
    z = np.log(e / (6.1121 * 1.004))
    return 273.15 + 240.97 * z / (17.502 - z)


def _viscosity(tk):
    sigma = 3.617
    eps_kappa = 97.0
    tr = tk / eps_kappa
    omega = (tr - 2.9) / 0.4 * (-0.034) + 1.048
    return 2.6693e-6 * np.sqrt(M_AIR * tk) / (sigma * sigma * omega)


def _thermal_cond(tk):
    return (CP + 1.25 * R_AIR) * _viscosity(tk)


def _diffusivity(tk, pair):
    pcrit13 = (36.4 * 218.0) ** (1.0 / 3.0)
    tcrit512 = (132.0 * 647.3) ** (5.0 / 12.0)
    tcrit12 = np.sqrt(132.0 * 647.3)
    mmix = np.sqrt(1.0 / M_AIR + 1.0 / M_H2O)
    patm = pair / 1013.25
    return 3.640e-4 * (tk / tcrit12) ** 2.334 * pcrit13 * tcrit512 * mmix / patm * 1e-4


def _evap(tk):
    return (313.15 - tk) / 30.0 * (-71100.0) + 2.4073e6


def _emis_atm(tk, rh_frac):
    return 0.575 * (rh_frac * _esat(tk)) ** 0.143


def _h_sphere(tk, pair, speed):
    density = pair * 100.0 / (R_AIR * tk)
    re = np.maximum(speed, MIN_SPEED) * density * D_GLOBE / _viscosity(tk)
    nu = 2.0 + 0.6 * np.sqrt(re) * PR**0.3333
    return nu * _thermal_cond(tk) / D_GLOBE


def _h_cylinder(tk, pair, speed):
    density = pair * 100.0 / (R_AIR * tk)
    re = np.maximum(speed, MIN_SPEED) * density * D_WICK / _viscosity(tk)
    nu = 0.281 * re ** (1.0 - 0.4) * PR ** (1.0 - 0.56)
    return nu * _thermal_cond(tk) / D_WICK


def _solve_globe(ta, rh, pair, speed, solar, fdir, cza):
    tsfc = ta
    emis = _emis_atm(ta, rh)
    cza_safe = np.where(cza > CZA_MIN, cza, 1.0)
    beam = np.where(fdir > 0.0, fdir * (1.0 / (2.0 * cza_safe) - 1.0), 0.0)
    tg_prev = np.array(ta, dtype=float, copy=True)
    result = np.full(np.shape(ta), np.nan)
    done = np.zeros(np.shape(ta), dtype=bool)
    for _ in range(MAX_ITER):
        tref = 0.5 * (tg_prev + ta)
        h = _h_sphere(tref, pair, speed)
        tg_new = (
            0.5 * (emis * ta**4 + EMIS_SFC * tsfc**4)
            - h / (STEFANB * EMIS_GLOBE) * (tg_prev - ta)
            + solar / (2.0 * STEFANB * EMIS_GLOBE) * (1.0 - ALB_GLOBE) * (beam + 1.0 + ALB_SFC)
        ) ** 0.25
        now = (~done) & (np.abs(tg_new - tg_prev) < CONVERGENCE)
        result = np.where(now, tg_new - 273.15, result)
        done = done | now
        tg_prev = np.where(done, tg_prev, 0.9 * tg_prev + 0.1 * tg_new)
        if done.all():
            break
    return result


def _solve_natural_wetbulb(ta, rh, pair, speed, solar, fdir, cza):
    tsfc = ta
    cza_safe = np.where(cza > CZA_MIN, cza, 1.0)
    sza = np.arccos(np.clip(cza_safe, -1.0, 1.0))
    emis = _emis_atm(ta, rh)
    eair = rh * _esat(ta)
    tw_prev = _dew_point(eair)
    result = np.full(np.shape(ta), np.nan)
    done = np.zeros(np.shape(ta), dtype=bool)
    for _ in range(MAX_ITER):
        tref = 0.5 * (tw_prev + ta)
        h = _h_cylinder(tref, pair, speed)
        fatm = STEFANB * EMIS_WICK * (0.5 * (emis * ta**4 + EMIS_SFC * tsfc**4) - tw_prev**4) + (
            1.0 - ALB_WICK
        ) * solar * (
            (1.0 - fdir) * (1.0 + 0.25 * D_WICK / L_WICK)
            + fdir * ((np.tan(sza) / np.pi) + 0.25 * D_WICK / L_WICK)
            + ALB_SFC
        )
        ewick = _esat(tw_prev)
        density = pair * 100.0 / (R_AIR * tref)
        sc = _viscosity(tref) / (density * _diffusivity(tref, pair))
        tw_new = ta - _evap(tref) / RATIO * (ewick - eair) / (pair - ewick) * (PR / sc) ** 0.56 + (fatm / h)
        now = (~done) & (np.abs(tw_new - tw_prev) < CONVERGENCE)
        result = np.where(now, tw_new - 273.15, result)
        done = done | now
        tw_prev = np.where(done, tw_prev, 0.9 * tw_prev + 0.1 * tw_new)
        if done.all():
            break
    return result


def wind_speed_2m(va10, cosz, ssrd):
    """10 m to 2 m wind with Liljegren's stability-dependent power law."""
    va10 = np.asarray(va10, dtype=float)
    cosz = np.asarray(cosz, dtype=float)
    ssrd = np.asarray(ssrd, dtype=float)
    day = cosz > 0.0
    col = np.where(ssrd >= 925.0, 0, np.where(ssrd >= 675.0, 1, np.where(ssrd >= 175.0, 2, 3)))
    col = np.where(day, col, 5)
    row_day = np.where(
        va10 >= 6.0, 4, np.where(va10 >= 5.0, 3, np.where(va10 >= 3.0, 2, np.where(va10 >= 2.0, 1, 0)))
    )
    row_night = np.where(va10 >= 2.5, 2, np.where(va10 >= 2.0, 1, 0))
    row = np.where(day, row_day, row_night)
    exponent = URBAN_EXP[LSRDT[row, col] - 1]
    return np.maximum(va10 * (2.0 / 10.0) ** exponent, MIN_SPEED)


def wbgt_liljegren(t_c, rh_pct, p_hpa, wind10, ssrd, direct, cosz):
    """Outdoor WBGT in degC (sun-exposed), Liljegren et al. 2008.

    t_c: 2 m air temperature [degC]; rh_pct: relative humidity [%];
    p_hpa: surface pressure [hPa]; wind10: 10 m wind speed [m/s];
    ssrd: instantaneous global horizontal irradiance [W/m2];
    direct: instantaneous direct horizontal irradiance [W/m2];
    cosz: cosine of the solar zenith angle.
    """
    t_c, rh_pct, p_hpa, wind10, ssrd, direct, cosz = (
        np.asarray(x, dtype=float) for x in (t_c, rh_pct, p_hpa, wind10, ssrd, direct, cosz)
    )
    ssrd = np.maximum(ssrd, 0.0)
    fdir = np.where(ssrd > 0.0, np.maximum(direct, 0.0) / np.where(ssrd > 0, ssrd, 1.0), 0.0)
    fdir = np.clip(fdir, 0.0, 0.9)
    fdir = np.where(cosz < CZA_MIN, 0.0, fdir)
    va = np.maximum(wind10, MIN_WIND_10M)
    speed = wind_speed_2m(va, cosz, ssrd)
    tk = t_c + 273.15
    rh = rh_pct / 100.0
    tg = _solve_globe(tk, rh, p_hpa, speed, ssrd, fdir, cosz)
    tnw = _solve_natural_wetbulb(tk, rh, p_hpa, speed, ssrd, fdir, cosz)
    return 0.1 * t_c + 0.2 * tg + 0.7 * tnw


# ---------------------------------------------------------------------------
# Solar geometry (NOAA General Solar Position Calculations)
# ---------------------------------------------------------------------------
def cos_zenith(lat_deg, lon_deg, utc_times):
    """Cosine of solar zenith angle for UTC timestamps (pandas DatetimeIndex-like)."""
    import pandas as pd

    t = pd.DatetimeIndex(utc_times)
    doy = t.day_of_year.values.astype(float)
    hour = t.hour.values + t.minute.values / 60.0
    ndays = np.where(t.is_leap_year, 366.0, 365.0)
    return _cos_zenith_core(lat_deg, lon_deg, doy, hour, ndays)


def _cos_zenith_core(lat_deg, lon_deg, doy, hour_utc, ndays):
    g = 2.0 * np.pi / ndays * (doy - 1.0 + (hour_utc - 12.0) / 24.0)
    eqtime = 229.18 * (
        0.000075 + 0.001868 * np.cos(g) - 0.032077 * np.sin(g) - 0.014615 * np.cos(2 * g) - 0.040849 * np.sin(2 * g)
    )
    decl = (
        0.006918
        - 0.399912 * np.cos(g)
        + 0.070257 * np.sin(g)
        - 0.006758 * np.cos(2 * g)
        + 0.000907 * np.sin(2 * g)
        - 0.002697 * np.cos(3 * g)
        + 0.00148 * np.sin(3 * g)
    )
    tst = hour_utc * 60.0 + eqtime + 4.0 * lon_deg  # timezone = 0 (UTC)
    ha = np.radians(tst / 4.0 - 180.0)
    lat = np.radians(lat_deg)
    return np.sin(lat) * np.sin(decl) + np.cos(lat) * np.cos(decl) * np.cos(ha)


# ---------------------------------------------------------------------------
# Guidance: NIOSH 2016 Table 8-1 (adapted from DOD 2007), used as published
# ---------------------------------------------------------------------------
# Heat categories = table rows, WBGT in degF: <78 (below table), 78-81.9,
# 82-84.9, 85-87.9, 88-89.9, 90+
CATEGORY_LOWER_F = [78.0, 82.0, 85.0, 88.0, 90.0]

# (work_min, rest_min, water_qt_per_h); index = category 1..5
TABLE_8_1 = {
    "easy": [(60, 0, 0.5), (60, 0, 0.5), (60, 0, 0.75), (60, 0, 0.75), (50, 10, 1.0)],  # 250 W
    "moderate": [(60, 0, 0.75), (50, 10, 0.75), (40, 20, 0.75), (30, 30, 0.75), (20, 40, 1.0)],  # 425 W
    "hard": [(40, 20, 0.75), (30, 30, 1.0), (30, 30, 1.0), (20, 40, 1.0), (10, 50, 1.0)],  # 600 W
}
TABLE_WATTS = {"easy": 250, "moderate": 425, "hard": 600}

# OSHA workload classes -> lowest Table 8-1 class whose metabolic rate is >= it
WORKLOAD_WATTS = {"light": 180, "moderate": 300, "heavy": 415, "very_heavy": 520}
WORKLOAD_TO_TABLE = {"light": "easy", "moderate": "moderate", "heavy": "moderate", "very_heavy": "hard"}

QT_TO_L = 0.946352946  # US liquid quart


def c_to_f(c):
    return np.asarray(c, dtype=float) * 9.0 / 5.0 + 32.0


def heat_category(wbgt_c):
    """0 = below table (<78 degF), 1..5 = Table 8-1 rows."""
    f = c_to_f(wbgt_c)
    cat = np.zeros(np.shape(f), dtype=int)
    for lo in CATEGORY_LOWER_F:
        cat = cat + (f >= lo)
    return cat


def advice(wbgt_c, workload):
    """Per-hour advice dict for one WBGT value and one OSHA workload class."""
    cat = int(heat_category(wbgt_c))
    if cat == 0:
        return {"category": 0, "work": 60, "rest": 0, "water_qt": None, "band": 0}
    work, rest, water = TABLE_8_1[WORKLOAD_TO_TABLE[workload]][cat - 1]
    return {"category": cat, "work": work, "rest": rest, "water_qt": water, "band": band_from_work(work)}


def band_from_work(work_min):
    """User-facing band from minutes of work per hour.

    0 work normally (60), 1 short breaks (40-50), 2 half-half (30), 3 mostly rest (<=20)
    """
    if work_min >= 60:
        return 0
    if work_min >= 40:
        return 1
    if work_min >= 30:
        return 2
    return 3
