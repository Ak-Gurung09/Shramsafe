"""Writes model/shramsafe.ipynb (run once; the notebook is the artefact)."""

import nbformat as nbf

nb = nbf.v4.new_notebook()
md, code = nbf.v4.new_markdown_cell, nbf.v4.new_code_cell
cells = [
    md("""# ShramSafe — data, heat metric, AI model, results

"Run all" reproduces Phases 2–3: download (cached in `data/raw/`), compute WBGT, sanity checks,
train the forecast bias-correction model, score it against baselines, and export files for the website.

* Metric: outdoor WBGT, Liljegren et al. (2008), port of ECMWF thermofeel (`src/heat.py`).
* Actuals: ERA5 reanalysis (Open-Meteo Historical Weather API).
* Forecast: Open-Meteo best_match forecast issued ~24 h earlier (Previous Runs API, `*_previous_day1`).
* Split by season: train 2024, validate 2025, test 2026 (touched once).
* Sources: `docs/SOURCES.md`. Decisions: `docs/DECISIONS.md`."""),
    code("""import sys, json
from pathlib import Path
ROOT = Path.cwd().parent if Path.cwd().name == "model" else Path.cwd()
sys.path.insert(0, str(ROOT / "model" / "src"))
import numpy as np, pandas as pd, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import fetch, heat, train, export
pd.set_option("display.width", 160)
print(ROOT)"""),
    md("## 1. Download (skips files already cached)"),
    code("""fetch.fetch_history()
print(len(list((ROOT / 'data' / 'raw').glob('*.parquet'))), 'cached files')"""),
    md("## 2. Heat metric tests (formula vs thermofeel reference values)"),
    code("""import subprocess
r = subprocess.run([sys.executable, "-m", "pytest", "-q", str(ROOT / "model" / "tests")], capture_output=True, text=True)
print(r.stdout[-600:])"""),
    md("## 3. Build dataset and sanity checks"),
    code("""act, jn = train.build_dataset()
print('actuals rows:', len(act), '| forecast-actual rows:', len(jn))
cols = ['temperature_2m', 'relative_humidity_2m', 'wind_speed_10m', 'surface_pressure', 'shortwave_radiation_instant', 'wbgt']
act[cols].describe().T.round(2)"""),
    code("""# Missing hours per city and year (ERA5 and day-1 forecast)
exp_hours = (pd.Timestamp('2001-10-31') - pd.Timestamp('2001-03-01')).days * 24 + 24
miss = act.groupby(['city', 'year'])['wbgt'].apply(lambda s: exp_hours - s.notna().sum()).unstack()
print('ERA5 missing WBGT hours (expected', exp_hours, 'per season):'); print(miss.max(axis=1).to_string())
print()
fm = jn.groupby(['city', 'year'])['wbgt_fcst'].apply(lambda s: s.notna().sum()).unstack()
print('Day-1 forecast hours with WBGT, per season:'); print(fm.to_string())"""),
    code("""# Timezone check: requested UTC; Nepal = UTC+05:45. Radiation should peak near local solar noon (~12:00-12:30 NPT).
peak = act[act.shortwave_radiation_instant > 0].groupby('local_hour').shortwave_radiation_instant.mean()
print('mean instantaneous radiation by Nepal-time hour (value valid at hh:45):'); print(peak.round(0).to_string())
print('first UTC timestamp -> local:', act.time.iloc[0], '->', act.local_time.iloc[0])"""),
    code("""# Why April-September (DECISIONS D6): daily-max WBGT by month, all cities, ERA5 2014-2026
dm = act.assign(d=act.local_time.dt.date).groupby(['city', 'd', 'month']).wbgt.max().reset_index()
monthly = dm.groupby('month').wbgt.describe()[['mean', '50%', 'max']].round(1)
print(monthly)
fig, ax = plt.subplots(figsize=(7, 3.2))
dm.boxplot(column='wbgt', by='month', ax=ax, grid=False)
ax.axhline((78 - 32) * 5 / 9,color='k', lw=.8, ls='--', label='78 °F (Table 8-1 starts)')
ax.set_title('Daily max WBGT by month, 10 Terai towns, ERA5 2014-2026'); plt.suptitle(''); ax.set_ylabel('°C'); ax.legend()
fig.tight_layout(); fig.savefig(ROOT / 'docs' / 'screenshots' / 'wbgt_by_month.png', dpi=110)"""),
    code("""# Hottest week per city (highest 7-day mean of daily-max WBGT), plotted hourly
season = act[act.month.isin(train.SEASON_MONTHS)]
fig, axes = plt.subplots(5, 2, figsize=(11, 12), sharey=True)
hot_weeks = {}
for ax, (cid, g) in zip(axes.ravel(), season.groupby('city')):
    g = g.sort_values('time').set_index('local_time')
    dmax = g.wbgt.resample('D').max()
    end = dmax.rolling(7).mean().idxmax()
    wk = g.loc[end - pd.Timedelta(days=6, hours=-0): end + pd.Timedelta(hours=23)]
    hot_weeks[cid] = (str((end - pd.Timedelta(days=6)).date()), str(end.date()))
    ax.plot(wk.index, wk.wbgt, color='#a63a24', lw=1.2, label='WBGT')
    ax.plot(wk.index, wk.temperature_2m, color='#35597e', lw=.8, alpha=.7, label='air temp')
    ax.axhline((82 - 32) * 5 / 9, color='k', ls=':', lw=.8)
    ax.set_title(f"{cid}: {hot_weeks[cid][0]} to {hot_weeks[cid][1]}", fontsize=9); ax.tick_params(labelsize=7)
axes[0, 0].legend(fontsize=7)
fig.suptitle('Hottest week per city (ERA5). Dotted line: 82 °F WBGT, moderate work needs rest', fontsize=10)
fig.tight_layout(); fig.savefig(ROOT / 'docs' / 'screenshots' / 'hottest_week_per_city.png', dpi=100)
hot_weeks"""),
    code("""# Single highest-stress day per city (max hourly WBGT) -> the demo replay
d = season.assign(day=season.local_time.dt.date).groupby(['city', 'day']).wbgt.max()
replay_days = d.groupby('city').idxmax().map(lambda x: x[1])
pd.DataFrame({'day': replay_days, 'max_wbgt_C': d.groupby('city').max().round(2)})"""),
    md("## 4. Model: baselines, validation, single test run\n\nThe chosen model is picked on 2025 (validation) only, then refit on 2024+2025 and scored once on 2026. "
       "The safety margin (docs/DECISIONS.md D42) is the 80th percentile of the chosen model's 2025 working-hour errors; "
       "the app adds it before the work/rest lookup, and it is scored once on 2026 as `model_safe`."),
    code("""out = train.run(verbose=False)
res = out['result']
print('validation (2025) MAE by candidate:')
print(pd.Series({k: round(v['mae'], 3) for k, v in res['validation'].items()}).sort_values().to_string())
print('\\nchosen:', res['chosen'])
print('safety margin:', res['safety_margin'])"""),
    code("""# Test set (2026, April-September, all 10 cities), every method on the same hours
print('Danger definition:', res['danger_definition'])
train.results_table(res)"""),
    code("""# Per city, test MAE and category accuracy
rows = []
for cid, d in res['test_by_city'].items():
    rows.append({'city': cid, **{f'MAE {k}': round(v['mae'], 2) for k, v in d.items()},
                 **{f'acc {k}': round(v['cat_acc'], 3) for k, v in d.items() if k in ('model', 'raw_forecast')},
                 'danger shown safe (model)': round(d['model']['danger_shown_safe'], 3),
                 'danger shown safe (raw)': round(d['raw_forecast']['danger_shown_safe'], 3)})
pd.DataFrame(rows).set_index('city')"""),
    code("""# Confusion matrices on the test set: rows = actual Table 8-1 row (0 = below 78 °F), columns = predicted
labels = ['<78', '78-82', '82-85', '85-88', '88-90', '90+']
for name in ('confusion_test_raw', 'confusion_test_model'):
    print(name); print(pd.DataFrame(res[name], index=[f'act {l}' for l in labels], columns=[f'pred {l}' for l in labels]).to_string()); print()"""),
    code("""# Error by local hour (test), model vs raw forecast
tp = pd.read_parquet(ROOT / 'data' / 'processed' / 'test_predictions.parquet')
tp['h'] = tp.local_time.dt.hour
by_h = tp.groupby('h').apply(lambda g: pd.Series({'raw': (g.wbgt_fcst - g.wbgt).abs().mean(), 'model': (g.model - g.wbgt).abs().mean()}))
fig, ax = plt.subplots(figsize=(7, 3))
by_h.plot(ax=ax, marker='o', ms=3); ax.set_xlabel('Nepal-time hour'); ax.set_ylabel('MAE WBGT (°C)'); ax.set_title('Test 2026: error by hour')
fig.tight_layout(); fig.savefig(ROOT / 'docs' / 'screenshots' / 'error_by_hour.png', dpi=110)
by_h.round(2).T"""),
    md("## 5. Export for the website"),
    code("""w = export.export_weights(out['final'], out['cities'], res['safety_margin']['degC'])
export.export_test_vectors(out['final'], out['cities'], out['jn'])
rp = export.export_replay(out['act'])
export.export_metrics(res)
print(w['type'], {k: (v['date'], v['max_wbgt']) for k, v in rp['cities'].items()})"""),
    md("## 6. Results table (final)"),
    code("""train.results_table(res)"""),
]
nb["cells"] = cells
nb["metadata"]["kernelspec"] = {"name": "python3", "display_name": "Python 3", "language": "python"}
nbf.write(nb, "model/shramsafe.ipynb")
print("wrote model/shramsafe.ipynb")
