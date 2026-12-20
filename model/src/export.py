"""Export the trained model and data the website needs.

Writes:
  web/data/weights.json      model for web/model.js
  web/data/test_vectors.json Python reference outputs for web/tests (parity)
  web/data/replay.json       highest-WBGT day per city from ERA5 (demo replay)
  web/data/metrics.json      test-set results shown in "How do we know?"

Usage: python model/src/export.py   (runs train.run() first)
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))
import heat  # noqa: E402
import train  # noqa: E402
from fetch import ROOT, load_cities  # noqa: E402

WEB = ROOT / "web" / "data"


def export_weights(final, cities: list[str], margin: float = 0.0) -> dict:
    names = train.feature_names(cities)
    if isinstance(final, train.BlockRidge):
        w = {
            "type": "block_ridge",
            "hour_blocks": train.HOUR_BLOCKS,
            "features": names,
            "cities": cities,
            "mean": final.mean_.tolist(),
            "std": final.std_.tolist(),
            "blocks": [
                {"intercept": float(final.models_[b].intercept_), "coef": final.models_[b].coef_.tolist()}
                for b in range(train.HOUR_BLOCKS)
            ],
        }
    else:  # HistGradientBoostingRegressor
        trees = []
        for (pred,) in final._predictors:
            n = pred.nodes
            trees.append({
                "feature": n["feature_idx"].astype(int).tolist(),
                "threshold": [float(v) for v in n["num_threshold"]],
                "left": n["left"].astype(int).tolist(),
                "right": n["right"].astype(int).tolist(),
                "leaf": n["is_leaf"].astype(bool).tolist(),
                "missing_left": n["missing_go_to_left"].astype(bool).tolist(),
                "value": [float(v) for v in n["value"]],
            })
        w = {"type": "gbm", "features": names + ["local_hour"], "cities": cities,
             "baseline": float(np.ravel(final._baseline_prediction)[0]), "trees": trees}
    w["trained_on"] = train.TRAIN + train.VAL
    # added to the corrected WBGT before the work/rest lookup (train.py, docs/DECISIONS.md D42)
    w["safety_margin_c"] = margin
    (WEB / "weights.json").write_text(json.dumps(w, separators=(",", ":")))
    return w


def predict_residual(final, X, local_hour):
    if isinstance(final, train.BlockRidge):
        return final.predict(X, train.hour_block(local_hour))
    return final.predict(train.gbm_features(X, local_hour))


def export_test_vectors(final, cities: list[str], jn: pd.DataFrame, n: int = 300) -> None:
    city_by_id = {c["id"]: c for c in load_cities()}
    s = jn.sample(n=min(n, len(jn)), random_state=1).reset_index(drop=True)
    X = train.features(s, cities)
    resid = predict_residual(final, X, s["local_hour"].to_numpy())
    vecs = []
    for i, r in s.iterrows():
        c = city_by_id[r["city"]]
        t_utc = pd.Timestamp(r["time"])
        cz = float(heat.cos_zenith(c["lat"], c["lon"], pd.DatetimeIndex([t_utc]))[0])
        wb = float(heat.wbgt_liljegren(r["f_temperature_2m"], r["f_relative_humidity_2m"], r["f_surface_pressure"],
                                       r["f_wind_speed_10m"], r["f_shortwave_radiation_instant"],
                                       r["f_direct_radiation_instant"], cz))
        corrected = wb + float(resid[i])
        vecs.append({
            "city": r["city"], "lat": c["lat"], "lon": c["lon"],
            "time_utc": t_utc.strftime("%Y-%m-%dT%H:%M:%SZ"), "doy": int(r["doy"]), "local_hour": int(r["local_hour"]),
            "in": {k: (None if pd.isna(r[f"f_{k}"]) else float(r[f"f_{k}"])) for k in train.heat_vars()},
            "cosz": cz, "wbgt_fcst": wb, "model": corrected,
            "category": int(heat.heat_category(corrected)),
            "advice": {wl: heat.advice(corrected, wl) for wl in heat.WORKLOAD_WATTS},
        })
    (WEB / "test_vectors.json").write_text(json.dumps({"vectors": vecs}, indent=0))


def export_replay(act: pd.DataFrame) -> dict:
    """Highest daily-max WBGT day per city in the ERA5 record (Apr-Sep, all years fetched)."""
    a = act[act["month"].isin(train.SEASON_MONTHS)].copy()
    a["local_date"] = a["local_time"].dt.date
    out = {}
    for cid, g in a.groupby("city"):
        daily = g.groupby("local_date")["wbgt"].max()
        day = daily.idxmax()
        d = g[g["local_date"] == day].sort_values("local_hour")
        hours = [None] * 24
        temps = [None] * 24
        for _, r in d.iterrows():
            hours[int(r["local_hour"])] = round(float(r["wbgt"]), 2)
            temps[int(r["local_hour"])] = round(float(r["temperature_2m"]), 1)
        out[cid] = {"date": str(day), "wbgt": hours, "temp": temps, "max_wbgt": round(float(daily.max()), 2)}
    payload = {"source": "ERA5 reanalysis via Open-Meteo Historical Weather API; WBGT computed by ShramSafe (Liljegren)",
               "years_searched": [int(a["year"].min()), int(a["year"].max())],
               "months_searched": train.SEASON_MONTHS, "cities": out}
    (WEB / "replay.json").write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False))
    return payload


def export_metrics(result: dict) -> None:
    keep = {k: result[k] for k in ("split", "rows", "chosen", "safety_margin", "test_overall", "danger_definition")}
    keep["test_by_city"] = {c: {m: {"mae": v["mae"], "cat_acc": v["cat_acc"]} for m, v in d.items()}
                            for c, d in result["test_by_city"].items()}
    # plain-language weakness text, generated from the numbers (no hand-written claims)
    names = {c["id"]: c for c in load_cities()}
    worst = max(result["test_by_city"], key=lambda c: result["test_by_city"][c]["model"]["mae"])
    wm = result["test_by_city"][worst]["model"]["mae"]
    under_m = result["test_overall"]["model_safe"]["danger_underwarned"] * 100
    under_r = result["test_overall"]["raw_forecast"]["danger_underwarned"] * 100
    fa = result["test_overall"]["model_safe"]["false_alarm"] * 100
    dev = str.maketrans("0123456789", "०१२३४५६७८९")
    keep["weak_en"] = (
        f"Errors are largest in {names[worst]['name_en']} (average {wm:.2f} °C). Even with the safety margin, {under_m:.0f}% of "
        f"dangerous hours get a lower heat row than really happened (raw forecast: {under_r:.0f}%). The price: {fa:.0f}% of hours "
        f"that needed no limit are shown with one. It learns to match ERA5, a 25 km computer grid, not a thermometer at your work site.")
    keep["weak_ne"] = (
        f"{names[worst]['name_ne']} मा गल्ती सबैभन्दा बढी छ (औसत {wm:.2f} °C)। सुरक्षा थप राख्दा पनि खतरनाक घण्टामध्ये {under_m:.0f}% मा "
        f"वास्तविकभन्दा कम गर्मी देखिन्छ (सच्याउनु अघिको पूर्वानुमान: {under_r:.0f}%)। यसको मूल्य: सीमा नचाहिने घण्टामध्ये {fa:.0f}% मा "
        f"सीमा देखिन्छ। यसले ERA5 (२५ कि.मि. को कम्प्युटर ग्रिड) सँग मिलाउन सिक्छ, तपाईंको काम गर्ने ठाउँको थर्मोमिटरसँग होइन।").translate(dev)
    (WEB / "metrics.json").write_text(json.dumps(keep, indent=1))


def main():
    out = train.run()
    w = export_weights(out["final"], out["cities"], out["result"]["safety_margin"]["degC"])
    export_test_vectors(out["final"], out["cities"], out["jn"])
    rp = export_replay(out["act"])
    export_metrics(out["result"])
    print("exported", w["type"], "| replay days:", {k: (v["date"], v["max_wbgt"]) for k, v in rp["cities"].items()})


if __name__ == "__main__":
    main()
