"""Build the dataset, run baselines and the bias-correction model, report metrics.

Target   : WBGT computed (Liljegren) from ERA5 reanalysis hourly data ("actuals").
Forecast : WBGT computed the same way from the Open-Meteo best_match forecast issued
           about 24 h earlier (Previous Runs API, *_previous_day1).
Model    : Model Output Statistics. Predict the residual (actual - forecast WBGT)
           from forecast variables, time and city, then add it to the forecast.
Split    : by season, never random. Train 2024, validate 2025, test 2026.
           Model choice uses validation only. The chosen model is refit on 2024+2025
           and scored on 2026 once.
Margin   : a safety margin added before the work/rest lookup, also chosen on validation
           only (see SAFETY_QUANTILE), then scored on 2026 once as "model_safe".

Usage: python model/src/train.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge

sys.path.insert(0, str(Path(__file__).parent))
import heat  # noqa: E402
from fetch import ACTUAL_YEARS, FORECAST_YEARS, RAW, ROOT, load_cities  # noqa: E402

PROC = ROOT / "data" / "processed"
NPT = pd.Timedelta(hours=5, minutes=45)  # Nepal Time = UTC+05:45
SEASON_MONTHS = [4, 5, 6, 7, 8, 9]  # April-September, see docs/DECISIONS.md
TRAIN, VAL, TEST = [2024], [2025], [2026]
CLIM_YEARS = list(range(2014, 2024))  # climatology only from years before any model year
HOUR_BLOCKS = 8  # ridge: one model per 3-hour block of local time
RIDGE_ALPHAS = [0.1, 1.0, 10.0, 100.0]
DANGER_CAT = 2  # actual Table 8-1 row >= 82 degF: moderate work already needs rest
# Safety margin: plan with a WBGT the real value stays at or below in 4 of 5 working hours
# (05:00-20:00 local) of the validation season, using the chosen model trained on 2024 only.
SAFETY_QUANTILE = 0.8
WORK_HOURS = (5, 20)  # [start, end) local hours, same window as the app's headline


# ---------------------------------------------------------------------------
# Data
# ---------------------------------------------------------------------------
def _wbgt_frame(df: pd.DataFrame, city: dict) -> pd.Series:
    cz = heat.cos_zenith(city["lat"], city["lon"], df["time"])
    return pd.Series(
        heat.wbgt_liljegren(
            df["temperature_2m"],
            df["relative_humidity_2m"],
            df["surface_pressure"],
            df["wind_speed_10m"],
            df["shortwave_radiation_instant"],
            df["direct_radiation_instant"],
            cz,
        ),
        index=df.index,
    )


def build_dataset() -> tuple[pd.DataFrame, pd.DataFrame]:
    """Return (actuals for all years, joined forecast/actual table for model years)."""
    PROC.mkdir(parents=True, exist_ok=True)
    acts, joins = [], []
    for c in load_cities():
        a = pd.concat(
            [pd.read_parquet(RAW / f"era5_{c['id']}_{y}.parquet") for y in ACTUAL_YEARS]
        )
        a["time"] = pd.to_datetime(a["time"], utc=True)
        a["wbgt"] = _wbgt_frame(a, c)
        a["city"] = c["id"]
        acts.append(a)
        f = pd.concat(
            [pd.read_parquet(RAW / f"fcst_d1_{c['id']}_{y}.parquet") for y in FORECAST_YEARS]
        )
        f["time"] = pd.to_datetime(f["time"], utc=True)
        f = f.dropna(subset=["temperature_2m", "relative_humidity_2m", "wind_speed_10m",
                             "surface_pressure", "shortwave_radiation_instant", "direct_radiation_instant"])
        f["wbgt_fcst"] = _wbgt_frame(f, c)
        f = f.rename(columns={k: f"f_{k}" for k in heat_vars()})
        j = f.merge(a[["time", "wbgt", "temperature_2m"]].rename(columns={"temperature_2m": "t_actual"}),
                    on="time", how="inner")
        j["city"] = c["id"]
        joins.append(j)
    act = pd.concat(acts, ignore_index=True)
    jn = pd.concat(joins, ignore_index=True)
    for d in (act, jn):
        lt = d["time"] + NPT
        d["local_time"] = lt.dt.tz_localize(None)
        d["year"] = lt.dt.year
        d["month"] = lt.dt.month
        d["local_hour"] = lt.dt.hour
        d["doy"] = lt.dt.day_of_year
        d["week"] = lt.dt.isocalendar().week.astype(int)
    act.to_parquet(PROC / "actuals_wbgt.parquet", index=False)
    jn.to_parquet(PROC / "model_table.parquet", index=False)
    return act, jn


def heat_vars():
    return ["temperature_2m", "relative_humidity_2m", "dew_point_2m", "wind_speed_10m", "surface_pressure",
            "shortwave_radiation_instant", "direct_radiation_instant", "cloud_cover"]


# ---------------------------------------------------------------------------
# Features (mirrored exactly in web/model.js)
# ---------------------------------------------------------------------------
def feature_names(city_ids: list[str]) -> list[str]:
    return ["wbgt_fcst", "t", "rh", "wind10", "ssrd_k", "cloud_frac", "doy_sin", "doy_cos"] + [
        f"city_{c}" for c in city_ids
    ]


def features(df: pd.DataFrame, city_ids: list[str]) -> np.ndarray:
    doy_ang = 2 * np.pi * df["doy"].to_numpy() / 365.25
    cols = [
        df["wbgt_fcst"].to_numpy(),
        df["f_temperature_2m"].to_numpy(),
        df["f_relative_humidity_2m"].to_numpy(),
        df["f_wind_speed_10m"].to_numpy(),
        df["f_shortwave_radiation_instant"].to_numpy() / 1000.0,
        df["f_cloud_cover"].fillna(0).to_numpy() / 100.0,
        np.sin(doy_ang),
        np.cos(doy_ang),
    ]
    cols += [(df["city"].to_numpy() == c).astype(float) for c in city_ids]
    return np.column_stack(cols)


def hour_block(local_hour) -> np.ndarray:
    return np.asarray(local_hour) * HOUR_BLOCKS // 24


# ---------------------------------------------------------------------------
# Models
# ---------------------------------------------------------------------------
class BlockRidge:
    """One ridge regression per 3-hour block of local time, on standardised features."""

    def __init__(self, alpha: float):
        self.alpha = alpha

    def fit(self, X, y, blocks):
        self.mean_ = X.mean(axis=0)
        self.std_ = X.std(axis=0)
        self.std_[self.std_ == 0] = 1.0
        Z = (X - self.mean_) / self.std_
        self.models_ = {}
        for b in range(HOUR_BLOCKS):
            m = blocks == b
            self.models_[b] = Ridge(alpha=self.alpha).fit(Z[m], y[m])
        return self

    def predict(self, X, blocks):
        Z = (X - self.mean_) / self.std_
        out = np.empty(len(X))
        for b, mdl in self.models_.items():
            m = blocks == b
            if m.any():
                out[m] = mdl.predict(Z[m])
        return out


def gbm_features(X, local_hour):
    return np.column_stack([X, local_hour])


# ---------------------------------------------------------------------------
# Metrics
# ---------------------------------------------------------------------------
def metrics(actual, pred) -> dict:
    actual = np.asarray(actual, float)
    pred = np.asarray(pred, float)
    ok = np.isfinite(actual) & np.isfinite(pred)
    a, p = actual[ok], pred[ok]
    ca, cp = heat.heat_category(a), heat.heat_category(p)
    danger = ca >= DANGER_CAT
    return {
        "n": int(ok.sum()),
        "mae": float(np.mean(np.abs(p - a))),
        "bias": float(np.mean(p - a)),
        "cat_acc": float(np.mean(ca == cp)),
        "danger_hours": int(danger.sum()),
        # dangerous hour (Table 8-1 row >= 82 degF) shown as "below table" (no limit)
        "danger_shown_safe": float(np.mean(cp[danger] == 0)) if danger.any() else float("nan"),
        # dangerous hour shown in any lower category than the true one
        "danger_underwarned": float(np.mean(cp[danger] < ca[danger])) if danger.any() else float("nan"),
        # the cost of caution: hours with no limit in reality that are shown with a limit
        "false_alarm": float(np.mean(cp[ca == 0] > 0)) if (ca == 0).any() else float("nan"),
    }


def confusion(actual, pred) -> list[list[int]]:
    ok = np.isfinite(actual) & np.isfinite(pred)
    ca, cp = heat.heat_category(np.asarray(actual)[ok]), heat.heat_category(np.asarray(pred)[ok])
    m = np.zeros((6, 6), dtype=int)
    np.add.at(m, (ca, cp), 1)
    return m.tolist()


# ---------------------------------------------------------------------------
# Experiment
# ---------------------------------------------------------------------------
def add_baselines(jn: pd.DataFrame, act: pd.DataFrame) -> pd.DataFrame:
    # persistence: actual WBGT 24 h earlier (note: ERA5 arrives ~5 days late, so this
    # baseline is optimistic; a live app could not use it)
    prev = act[["city", "time", "wbgt"]].copy()
    prev["time"] = prev["time"] + pd.Timedelta(hours=24)
    jn = jn.merge(prev.rename(columns={"wbgt": "persist"}), on=["city", "time"], how="left")
    # climatology: mean ERA5 WBGT by city, ISO week and local hour, 2014-2023 only
    clim = (
        act[act["year"].isin(CLIM_YEARS)].groupby(["city", "week", "local_hour"])["wbgt"].mean()
        .rename("clim").reset_index()
    )
    return jn.merge(clim, on=["city", "week", "local_hour"], how="left")


def run(verbose: bool = True) -> dict:
    act, jn = build_dataset()
    cities = [c["id"] for c in load_cities()]
    jn = add_baselines(jn, act)
    # every method is scored on the same hours: drop rows where any baseline is missing
    jn = jn[jn["month"].isin(SEASON_MONTHS)].dropna(subset=["wbgt", "wbgt_fcst", "persist", "clim"])
    jn = jn.reset_index(drop=True)
    jn["resid"] = jn["wbgt"] - jn["wbgt_fcst"]

    tr, va, te = (jn[jn["year"].isin(s)] for s in (TRAIN, VAL, TEST))
    X = {k: features(d, cities) for k, d in (("tr", tr), ("va", va), ("te", te))}
    B = {k: hour_block(d["local_hour"]) for k, d in (("tr", tr), ("va", va), ("te", te))}

    # ---- model selection on validation (2025) ----
    val_scores, val_pred = {}, {}
    for a in RIDGE_ALPHAS:
        m = BlockRidge(a).fit(X["tr"], tr["resid"].to_numpy(), B["tr"])
        val_pred[f"ridge_a{a}"] = va["wbgt_fcst"].to_numpy() + m.predict(X["va"], B["va"])
        val_scores[f"ridge_a{a}"] = metrics(va["wbgt"], val_pred[f"ridge_a{a}"])
    gbm_cfgs = [dict(max_depth=3, max_iter=200, learning_rate=0.05), dict(max_depth=4, max_iter=300, learning_rate=0.05)]
    for i, cfg in enumerate(gbm_cfgs):
        g = HistGradientBoostingRegressor(random_state=0, **cfg).fit(
            gbm_features(X["tr"], tr["local_hour"]), tr["resid"])
        val_pred[f"gbm_{i}"] = va["wbgt_fcst"].to_numpy() + g.predict(gbm_features(X["va"], va["local_hour"]))
        val_scores[f"gbm_{i}"] = metrics(va["wbgt"], val_pred[f"gbm_{i}"])
    val_scores["raw_forecast"] = metrics(va["wbgt"], va["wbgt_fcst"])
    best = min((k for k in val_scores if k != "raw_forecast"), key=lambda k: val_scores[k]["mae"])

    # ---- safety margin, from validation errors of the chosen model only ----
    work = va["local_hour"].between(WORK_HOURS[0], WORK_HOURS[1] - 1).to_numpy()
    err = (va["wbgt"].to_numpy() - val_pred[best])[work]  # > 0: reality hotter than the model
    margin = max(0.0, round(float(np.quantile(err, SAFETY_QUANTILE)), 1))
    val_scores[best + "_safe"] = metrics(va["wbgt"], val_pred[best] + margin)

    # ---- refit chosen model on 2024+2025, test once on 2026 ----
    trva = pd.concat([tr, va])
    Xtv, Btv = features(trva, cities), hour_block(trva["local_hour"])
    if best.startswith("ridge"):
        alpha = float(best.split("_a")[1])
        final = BlockRidge(alpha).fit(Xtv, trva["resid"].to_numpy(), Btv)
        te_pred = te["wbgt_fcst"].to_numpy() + final.predict(X["te"], B["te"])
    else:
        cfg = gbm_cfgs[int(best.split("_")[1])]
        final = HistGradientBoostingRegressor(random_state=0, **cfg).fit(
            gbm_features(Xtv, trva["local_hour"]), trva["resid"])
        te_pred = te["wbgt_fcst"].to_numpy() + final.predict(gbm_features(X["te"], te["local_hour"]))
    te = te.assign(model=te_pred, model_safe=te_pred + margin)

    methods = {"model": "model", "model_safe": "model_safe", "raw_forecast": "wbgt_fcst",
               "persistence": "persist", "climatology": "clim"}
    test_overall = {name: metrics(te["wbgt"], te[col]) for name, col in methods.items()}
    test_city = {
        cid: {name: metrics(g["wbgt"], g[col]) for name, col in methods.items()} for cid, g in te.groupby("city")
    }
    result = {
        "split": {"train": TRAIN, "validate": VAL, "test": TEST, "months": SEASON_MONTHS,
                  "climatology_years": [CLIM_YEARS[0], CLIM_YEARS[-1]]},
        "rows": {"train": len(tr), "validate": len(va), "test": len(te)},
        "validation": val_scores,
        "chosen": best,
        "safety_margin": {"degC": margin, "quantile": SAFETY_QUANTILE, "local_hours": list(WORK_HOURS),
                          "chosen_on": VAL},
        "test_overall": test_overall,
        "test_by_city": test_city,
        "confusion_test_model": confusion(te["wbgt"].to_numpy(), te["model"].to_numpy()),
        "confusion_test_raw": confusion(te["wbgt"].to_numpy(), te["wbgt_fcst"].to_numpy()),
        "danger_definition": "actual Table 8-1 heat category >= 2 (WBGT >= 82 degF / 27.8 degC)",
    }
    PROC.mkdir(parents=True, exist_ok=True)
    (PROC / "metrics.json").write_text(json.dumps(result, indent=1))
    te[["city", "time", "local_time", "wbgt", "wbgt_fcst", "model", "model_safe", "persist", "clim"]].to_parquet(
        PROC / "test_predictions.parquet", index=False)
    if verbose:
        print("validation MAE:", {k: round(v["mae"], 3) for k, v in val_scores.items()})
        print("chosen:", best, "| safety margin:", margin, "degC")
        print(results_table(result).to_string())
    return {"result": result, "final": final, "cities": cities, "act": act, "jn": jn}


def results_table(result: dict) -> pd.DataFrame:
    rows = []
    for name, m in result["test_overall"].items():
        rows.append({"method": name, "MAE (degC)": round(m["mae"], 2), "bias": round(m["bias"], 2),
                     "category accuracy": round(m["cat_acc"], 3),
                     "dangerous shown as no-limit": round(m["danger_shown_safe"], 3),
                     "dangerous under-warned": round(m["danger_underwarned"], 3),
                     "false alarm": round(m["false_alarm"], 3), "n": m["n"]})
    return pd.DataFrame(rows)


if __name__ == "__main__":
    run()
