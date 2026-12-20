"""Tests for model/src/heat.py.

Reference data: thermofeel 2.3.0 test suite (Apache-2.0, ECMWF),
https://github.com/ecmwf/thermofeel/tree/main/tests
  - thermofeel_testcases.csv  (inputs)
  - wbgt_liljegren_reference.csv (= tests/wbgt_liljegren.csv, expected WBGT in K)
"""

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "src"))

import heat  # noqa: E402


def _rh_from_dewpoint(t_k, td_k):
    # Same formula thermofeel uses for its reference run (calculate_relative_humidity_percent)
    import thermofeel as tmf

    return tmf.calculate_relative_humidity_percent(t_k, td_k)


def test_liljegren_matches_thermofeel_reference_values():
    pytest.importorskip("thermofeel")
    t = pd.read_csv(HERE / "thermofeel_testcases.csv")
    expected_k = np.loadtxt(HERE / "wbgt_liljegren_reference.csv")
    rh = _rh_from_dewpoint(t.t2m.values, t.td.values)
    ssrd = t.ssrd.values / 3600.0  # J/m2 over 1 h -> W/m2, as in thermofeel's test
    direct = t.fdir.values / 3600.0
    got_c = heat.wbgt_liljegren(
        t.t2m.values - 273.15, rh, np.full(len(t), 1013.25), t.va.values, ssrd, direct, t.cossza.values
    )
    np.testing.assert_allclose(got_c + 273.15, expected_k, atol=1e-6, equal_nan=True)


def test_liljegren_matches_thermofeel_on_terai_like_grid():
    tmf = pytest.importorskip("thermofeel")
    rng = np.random.default_rng(0)
    n = 2000
    t_c = rng.uniform(15, 46, n)
    rh = rng.uniform(10, 100, n)
    p = rng.uniform(970, 1010, n)
    va = rng.uniform(0, 12, n)
    cosz = rng.uniform(-0.3, 1.0, n)
    ssrd = np.where(cosz > 0, rng.uniform(0, 1050, n) * np.clip(cosz, 0, 1), 0.0)
    direct = ssrd * rng.uniform(0, 1, n)
    ours = heat.wbgt_liljegren(t_c, rh, p, va, ssrd, direct, cosz)
    fdir = np.where(ssrd > 0, direct / np.where(ssrd > 0, ssrd, 1), 0.0)
    ref = tmf.calculate_wbgt_liljegren(t_c + 273.15, rh, p, va, ssrd, fdir, cosz) - 273.15
    np.testing.assert_allclose(ours, ref, atol=1e-9, equal_nan=True)
    assert np.isfinite(ours).mean() > 0.99


def test_wbgt_physical_sanity():
    # Night, saturated air, light wind: WBGT close to air temperature.
    w = heat.wbgt_liljegren(30.0, 100.0, 1000.0, 2.0, 0.0, 0.0, -0.5)
    assert abs(float(w) - 30.0) < 0.6
    # Sun adds heat stress compared with the same air at night.
    day = heat.wbgt_liljegren(35.0, 50.0, 1000.0, 2.0, 900.0, 700.0, 0.9)
    night = heat.wbgt_liljegren(35.0, 50.0, 1000.0, 2.0, 0.0, 0.0, -0.5)
    assert float(day) > float(night) + 1.0


def test_cos_zenith_noaa():
    # Solar noon at Nepalgunj (81.62E) near the June solstice: sun almost overhead
    # (lat 28.05N, declination ~23.4N -> zenith ~4.6 deg -> cos ~0.997).
    times = pd.date_range("2024-06-21 00:00", periods=24 * 60, freq="1min", tz="UTC")
    cz = heat.cos_zenith(28.05, 81.62, times)
    assert 0.99 < cz.max() <= 1.0
    noon = times[int(np.argmax(cz))]
    # Local solar noon in UTC = 12:00 - lon/15 h - eqtime (~ -1.7 min) -> ~06:35 UTC
    assert noon.hour == 6 and 30 <= noon.minute <= 40
    # Midnight local is dark
    assert heat.cos_zenith(28.05, 81.62, pd.DatetimeIndex(["2024-06-21 18:15"], tz="UTC"))[0] < 0


def test_heat_category_boundaries_degF():
    f_to_c = lambda f: (f - 32) * 5 / 9  # noqa: E731
    cases = {77.99: 0, 78.0: 1, 81.9: 1, 82.0: 2, 84.9: 2, 85.0: 3, 88.0: 4, 89.9: 4, 90.0: 5, 100: 5}
    for f, cat in cases.items():
        assert int(heat.heat_category(f_to_c(f) + 1e-9)) == cat, f


def test_table_8_1_lookup_as_published():
    f_to_c = lambda f: (f - 32) * 5 / 9  # noqa: E731
    # Moderate work (425 W) at 86 degF: 40/20, 0.75 qt/h
    a = heat.advice(f_to_c(86), "moderate")
    assert (a["work"], a["rest"], a["water_qt"]) == (40, 20, 0.75)
    # Hard work (600 W) at 90+ degF: 10/50, 1 qt/h
    a = heat.advice(f_to_c(95), "very_heavy")
    assert (a["work"], a["rest"], a["water_qt"]) == (10, 50, 1.0)
    # Easy work (250 W) at 79 degF: unlimited, 0.5 qt/h
    a = heat.advice(f_to_c(79), "light")
    assert (a["work"], a["rest"], a["water_qt"]) == (60, 0, 0.5)
    # Below the table: no limit given
    a = heat.advice(20.0, "very_heavy")
    assert a["category"] == 0 and a["water_qt"] is None


def test_workload_mapping_is_conservative():
    for wl, watts in heat.WORKLOAD_WATTS.items():
        assert heat.TABLE_WATTS[heat.WORKLOAD_TO_TABLE[wl]] >= watts
