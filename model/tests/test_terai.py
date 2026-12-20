"""web/data/terai.json (built by scripts/build_terai.py) must contain every ShramSafe town and exclude hill cities."""

import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
shapely = pytest.importorskip("shapely")
from shapely.geometry import Point, shape  # noqa: E402

T = json.loads((ROOT / "web" / "data" / "terai.json").read_text())
G = shape({"type": "MultiPolygon", "coordinates": T["coordinates"]})


def test_all_towns_inside():
    for c in json.loads((ROOT / "web" / "data" / "cities.json").read_text())["cities"]:
        assert G.contains(Point(c["lon"], c["lat"])), c["id"]


@pytest.mark.parametrize("name,lat,lon", [("Kathmandu", 27.7172, 85.3240), ("Pokhara", 28.2096, 83.9856),
                                          ("Hetauda", 27.4287, 85.0322)])
def test_hill_cities_outside(name, lat, lon):
    assert not G.contains(Point(lon, lat)), name


def test_small_enough_for_phones():
    assert (ROOT / "web" / "data" / "terai.json").stat().st_size < 60_000
