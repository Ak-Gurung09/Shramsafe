# Decisions

One line of reasoning each. IDs are referenced from code and docs.

- **D1 Metric: outdoor WBGT (Liljegren), person in the sun.** WBGT is the NIOSH/ISO occupational metric and every Liljegren input is available from Open-Meteo; sun-exposed is the conservative case for outdoor workers.
- **D2 Port, not import, thermofeel.** The browser needs the same formula in JS; a line-by-line numpy port is easy to mirror and is tested against thermofeel's own reference vectors.
- **D3 Instantaneous radiation (`*_instant`).** Liljegren needs radiation at the same moment as the sun angle; Open-Meteo's default radiation is a preceding-hour mean.
- **D4 Day-ahead forecasts from the Previous Runs API, not the Historical Forecast API.** The Historical Forecast API stitches the first hours of each run (near-analysis), so training on it would overstate forecast skill; `*_previous_day1` is the forecast issued ~24 h earlier, which matches "tomorrow" in the app.
- **D5 Seasons: train 2024, validate 2025, test 2026.** Previous Runs data starts in 2024, giving exactly three hot seasons; split by time, test touched once.
- **D6 Hot season = April–September.** Pre-monsoon dry heat (Apr–Jun) and humid monsoon heat (Jul–Sep) both raise WBGT; brick-kiln season overlaps April–May. Chosen before looking at model results; the notebook shows monthly WBGT to justify it.
- **D7 Target = ERA5 reanalysis, not stations.** It is the only free, no-key, hourly, gap-free "truth" for all ten towns; limitation stated in README.
- **D8 No "recent observed bias" feature.** ERA5 arrives ~5 days late, so the live app could not compute it; using it in training would leak information the deployed model never has.
- **D9 Guidance table: NIOSH 2016 Table 8-1, as published.** It is public, gives minutes of work and rest per hour plus water, and is printed in the NIOSH criteria document; the ACGIH table is copyrighted (S8).
- **D10 Four work cards mapped conservatively.** OSHA's four workload classes (180/300/415/520 W) map to the lowest Table 8-1 class whose metabolic rate is at least as high: Light→Easy 250 W, Moderate→Moderate 425 W, Heavy→Moderate 425 W, Very heavy→Hard 600 W. No thresholds are interpolated.
- **D11 Four user bands from work minutes.** 60 min work = "Work normally"; 40–50 = "Short breaks"; 30 = "Half work, half rest"; ≤ 20 = "Mostly rest". This only groups the table's own values for display; every hour also shows the exact minutes.
- **D12 Below 78 °F WBGT the table gives no limit.** The app says "no work/rest limit in the guideline" and shows NIOSH's general "drink water often" advice instead of inventing numbers.
- **D13 Water shown as glasses.** Table 8-1 quarts converted with 1 US qt = 946 ml and NIOSH's 1 cup = 8 oz (≈ 237 ml): 0.5 qt = 2 glasses, 0.75 qt = 3, 1 qt = 4.
- **D14 Model risk categories = Table 8-1 rows (6 classes, workload-independent).** "Dangerous hour" = actual row ≥ 82 °F (27.8 °C), where moderate work already needs rest; "shown as safe" = predicted below 78 °F. Fixed before training.
- **D15 Model choice by validation MAE only.** Candidates: per-3-hour-block ridge (4 alphas) and two small gradient-boosting configs; chosen model is refit on 2024+2025 and scored on 2026 once.
- **D16 All methods scored on the same hours.** Rows where persistence or climatology is missing are dropped for every method.
- **D17 Climatology baseline from ERA5 2014–2023 only.** Years before any model year, so it never sees validation or test data.
- **D18 Times: request UTC, convert to Nepal Time (UTC+05:45).** Open-Meteo values are on UTC hours, so local values fall at hh:45; dial segment "h to h+1" shows the value valid at h:45 (no interpolation).
- **D19 Nepali time words.** बिहान 04–12, दिउँसो 12–16, बेलुका 16–19, राति 19–04, Devanagari digits, "बजे" after the hour, following DHM bulletin usage ("दिउँसो ०३:०० बजे") and CLDR day-period ranges; to be checked by the team's Nepali speaker.
- **D20 Static site, ES modules, no build.** Fast on 3G, deployable on GitHub Pages, testable with `node --test`.
- **D21 Offline fallback = real saved forecast.** `snapshot.json` is a real Open-Meteo forecast saved at build time; the banner says when it was fetched. If it no longer covers today, the app says which date it is showing.
- **D22 Working folder inside `~/Downloads/garmi`.** The team created this folder; the parent `CLAUDE.md` (about Rust game tools) is unrelated and was ignored.
- **D23 Read-aloud only with a matching voice.** Hidden if the device has no voice for the chosen language, so Nepali text is never read by an English voice.
- **D24 One early look at test numbers (disclosed).** While the download was still running, a debug run of `train.py` on the first four towns printed test-season numbers. Nothing in the model, features or candidates was changed after that run; the final run on all ten towns is the one reported.
- **D25 Gradient boosting chosen by 0.002 °C.** On 2025 validation, gbm_0 (MAE 0.871) edged the best ridge (0.873); the rule was "lowest validation MAE", so we kept it even though the ridge file would be smaller (152 KB vs ~8 KB JSON).
- **D26 October is as hot as April (found after the split was fixed).** The monthly plot shows mean daily-max WBGT of 31.4 °C in October vs 30.8 °C in April. The model was trained and tested on April–September only, so its accuracy in October (and in winter) is not validated; the app still applies it year-round. Stated in the README limitations.
- **D27 Replay = hottest day by peak hourly WBGT in ERA5, April–September 2014–2026.** Chosen by the notebook, not by hand.
- **D28 First screen before the model.** Town and work buttons need only the strings and town list (~45 KB); `weights.json` (148 KB) and `metrics.json` download after the first screen is drawn. Measured on a 400 kbps / 400 ms link: town buttons at 2.8 s instead of 9.4 s.
- **D29 Service worker.** Site files: served from cache, refreshed in the background. Forecasts: network first; after 4.5 s or on failure the last saved copy for that place is returned with an `x-shramsafe-cached` header, so the page says "saved forecast from <time>" instead of pretending it is live.
- **D30 Daily snapshot.** A scheduled workflow refreshes `web/data/snapshot.json` at 00:15 UTC (06:00 NPT), about 10 API calls a day; the Pages deploy is chained on it with `workflow_run` because pushes made with `GITHUB_TOKEN` do not trigger other workflows.
- **D31 Headline looks at 05:00–20:00.** Night hours still show on the dial and add "Other hours also need rest", but they no longer decide the main sentence.
- **D32 "New to this heat?" uses OSHA Table 2 action limits as a marker only.** Hours at or above the unacclimatized limit for the chosen work get a dot on the dial and a line with NIOSH's 20 %-per-day build-up rule. Table 8-1 minutes are not changed and no new work/rest numbers are made up.
- **D33 GPS gives a forecast for the exact spot.** The point is rounded to 0.01° and kept only in the browser; it is never put in the share link. The bias correction uses the nearest town's settings, which were trained on town grid points only.
- **D34 Week view shows days 3–7 as raw forecast.** The model was trained and tested on ~1-day-ahead forecasts, so later days are not AI-corrected and the banner says so.
