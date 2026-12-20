"""Build web/data/terai.json: one simplified outline of Nepal's Terai districts.

Boundaries: OCHA HDX "Nepal - Subnational Administrative Boundaries" (COD-AB),
source Survey Department of Nepal, licence CC BY-IGO,
https://data.humdata.org/dataset/cod-ab-npl  (77 districts, valid from 2024-03-14).
Terai districts: see TERAI below and docs/SOURCES.md (G2).

Usage: python scripts/build_terai.py
"""

import io
import json
import zipfile
from pathlib import Path

import requests
from shapely.geometry import mapping, shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw" / "boundaries" / "npl_admin_boundaries.geojson.zip"
OUT = ROOT / "web" / "data" / "terai.json"
HDX = "https://data.humdata.org/api/3/action/package_show?id=cod-ab-npl"

# The 20 Tarai districts of the CBS ecological-belt classification (75-district map):
# CBS, Population Monograph of Nepal 2014, Vol. I, Table 2.5 (Eastern/Central/Western/
# Mid Western/Far Western Tarai) and Table 2.12 ("Total districts 16 39 20 75").
# Nawalparasi was split in 2015 into Nawalparasi East and West; both are kept so the
# outline matches the old Nawalparasi district.
TERAI = [
    "Jhapa", "Morang", "Sunsari", "Saptari", "Siraha", "Dhanusa", "Mahottari", "Sarlahi", "Rautahat",
    "Bara", "Parsa", "Chitawan", "Nawalparasi East", "Nawalparasi West", "Rupandehi", "Kapilbastu",
    "Dang", "Banke", "Bardiya", "Kailali", "Kanchanpur",
]
TOLERANCE_DEG = 0.01  # ~1 km; outline only needs to decide "inside the Terai or not"


def load_districts():
    if not RAW.exists():
        RAW.parent.mkdir(parents=True, exist_ok=True)
        meta = requests.get(HDX, timeout=60).json()["result"]["resources"]
        url = next(r["url"] for r in meta if r["name"] == "npl_admin_boundaries.geojson.zip")
        RAW.write_bytes(requests.get(url, timeout=300).content)
    with zipfile.ZipFile(RAW) as z:
        return json.load(io.BytesIO(z.read("npl_admin2.geojson")))["features"]


def rounded(coords):
    if isinstance(coords[0], (float, int)):
        return [round(coords[0], 3), round(coords[1], 3)]
    return [rounded(c) for c in coords]


def build():
    feats = load_districts()
    names = {f["properties"]["adm2_name"] for f in feats}
    missing = [d for d in TERAI if d not in names]
    if missing:
        raise SystemExit(f"district names not found in COD-AB: {missing}")
    geoms = [shape(f["geometry"]) for f in feats if f["properties"]["adm2_name"] in TERAI]
    terai = unary_union(geoms).buffer(0.002).buffer(-0.002)  # close slivers between districts
    terai = terai.simplify(TOLERANCE_DEG, preserve_topology=True)
    gj = mapping(terai)
    polys = gj["coordinates"] if gj["type"] == "MultiPolygon" else [gj["coordinates"]]
    polys = [rounded(p) for p in polys if shape({"type": "Polygon", "coordinates": p}).area > 0.0005]
    out = {
        "type": "MultiPolygon",
        "bbox": [round(v, 3) for v in terai.bounds],
        "districts": TERAI,
        "source": "OCHA HDX COD-AB Nepal (Survey Department of Nepal), CC BY-IGO; simplified by ShramSafe",
        "coordinates": polys,
    }
    OUT.write_text(json.dumps(out, separators=(",", ":")))
    print(f"wrote {OUT.relative_to(ROOT)}: {len(polys)} polygons, {OUT.stat().st_size // 1024} KB, bbox {out['bbox']}")
    return out


if __name__ == "__main__":
    build()
