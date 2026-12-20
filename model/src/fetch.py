"""Download and cache hourly weather for the ShramSafe cities.

Sources (all Open-Meteo, CC BY 4.0, no API key):
  * actuals   - Historical Weather API, ERA5 reanalysis (models=era5)
                https://open-meteo.com/en/docs/historical-weather-api
  * forecasts - Previous Runs API, the forecast issued ~24 h before each hour
                (variables *_previous_day1, models=best_match)
                https://open-meteo.com/en/docs/previous-runs-api
  * snapshot  - Forecast API, today + tomorrow, for the offline fallback in web/

All times are requested in UTC (timezone=GMT) and converted to Nepal time
(UTC+05:45) downstream. Files already on disk are not downloaded again.

Usage:  python model/src/fetch.py            # history (actuals + forecasts)
        python model/src/fetch.py snapshot   # web/data/snapshot.json
"""

from __future__ import annotations

import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw"
CITIES_FILE = ROOT / "web" / "data" / "cities.json"

VARS = [
    "temperature_2m",
    "relative_humidity_2m",
    "dew_point_2m",
    "wind_speed_10m",
    "surface_pressure",
    "shortwave_radiation_instant",
    "direct_radiation_instant",
    "cloud_cover",
]

ACTUAL_YEARS = range(2014, 2027)  # ERA5 seasons used for climatology, replay and targets
FORECAST_YEARS = range(2024, 2027)  # Previous Runs API archive starts Jan 2024 for most models
SEASON_START = "03-01"  # fetch Mar-Oct; the hot season used for modelling is Apr-Sep (see DECISIONS.md)
SEASON_END = "10-31"

UA = {"User-Agent": "ShramSafe-hackathon-research/1.0"}


def load_cities() -> list[dict]:
    return json.loads(CITIES_FILE.read_text(encoding="utf-8"))["cities"]


def _get(url: str, params: dict, tries: int = 5) -> dict:
    for i in range(tries):
        try:
            r = requests.get(url, params=params, headers=UA, timeout=120)
        except requests.RequestException as e:
            print(f"  network error, retry in {20 * (i + 1)}s: {e}")
            time.sleep(20 * (i + 1))
            continue
        if r.status_code == 200:
            return r.json()
        if r.status_code == 429 or r.status_code >= 500:
            wait = 20 * (i + 1)
            print(f"  HTTP {r.status_code}, retry in {wait}s: {r.text[:120]}")
            time.sleep(wait)
            continue
        raise RuntimeError(f"HTTP {r.status_code}: {r.text[:300]}")
    raise RuntimeError(f"giving up on {url}")


def _to_frame(js: dict, rename: dict | None = None) -> pd.DataFrame:
    df = pd.DataFrame(js["hourly"])
    df["time"] = pd.to_datetime(df["time"], utc=True)
    if rename:
        df = df.rename(columns=rename)
    return df


def fetch_actuals(city: dict, year: int) -> Path:
    out = RAW / f"era5_{city['id']}_{year}.parquet"
    if out.exists():
        return out
    js = _get(
        "https://archive-api.open-meteo.com/v1/archive",
        {
            "latitude": city["lat"],
            "longitude": city["lon"],
            "start_date": f"{year}-{SEASON_START}",
            "end_date": f"{year}-{SEASON_END}",
            "hourly": ",".join(VARS),
            "models": "era5",
            "wind_speed_unit": "ms",
            "timezone": "GMT",
        },
    )
    df = _to_frame(js)
    df.to_parquet(out, index=False)
    print(f"  saved {out.name} ({len(df)} rows, grid {js['latitude']},{js['longitude']})")
    return out


def fetch_forecasts(city: dict, year: int) -> Path:
    out = RAW / f"fcst_d1_{city['id']}_{year}.parquet"
    if out.exists():
        return out
    names = [f"{v}_previous_day1" for v in VARS]
    js = _get(
        "https://previous-runs-api.open-meteo.com/v1/forecast",
        {
            "latitude": city["lat"],
            "longitude": city["lon"],
            "start_date": f"{year}-{SEASON_START}",
            "end_date": f"{year}-{SEASON_END}",
            "hourly": ",".join(names),
            "models": "best_match",
            "wind_speed_unit": "ms",
            "timezone": "GMT",
        },
    )
    df = _to_frame(js, {n: v for n, v in zip(names, VARS)})
    df.to_parquet(out, index=False)
    print(f"  saved {out.name} ({len(df)} rows, {df.temperature_2m.notna().mean():.0%} non-null)")
    return out


def fetch_history() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    for c in load_cities():
        print(c["name_en"])
        for y in ACTUAL_YEARS:
            fetch_actuals(c, y)
            time.sleep(0.5)
        for y in FORECAST_YEARS:
            fetch_forecasts(c, y)
            time.sleep(0.5)


def fetch_snapshot() -> Path:
    """Save a real forecast for every city for the offline fallback."""
    cities = load_cities()
    js = _get(
        "https://api.open-meteo.com/v1/forecast",
        {
            "latitude": ",".join(str(c["lat"]) for c in cities),
            "longitude": ",".join(str(c["lon"]) for c in cities),
            "hourly": ",".join(VARS),
            "models": "best_match",
            "wind_speed_unit": "ms",
            "timezone": "GMT",
            "forecast_days": 3,
            "past_days": 1,
        },
    )
    js = js if isinstance(js, list) else [js]
    snap = {
        "fetched_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
        "source": "Open-Meteo Forecast API (best_match), CC BY 4.0",
        "cities": {c["id"]: {"hourly": j["hourly"]} for c, j in zip(cities, js)},
    }
    out = ROOT / "web" / "data" / "snapshot.json"
    out.write_text(json.dumps(snap, separators=(",", ":")), encoding="utf-8")
    print(f"saved {out} ({out.stat().st_size // 1024} KB)")
    return out


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "snapshot":
        fetch_snapshot()
    else:
        fetch_history()
