# ShramSafe · श्रमसेफ

**Hour-by-hour heat safety for outdoor workers in Nepal's Terai.**
Pick your town and your kind of work. ShramSafe says which hours of today and tomorrow are safe, how many minutes to work and rest each hour, and how much water to drink, in Nepali or English.

[**Live demo**](https://ak-gurung09.github.io/Shramsafe/) · [Notebook](model/shramsafe.ipynb) · Demo video: TODO · [Sources](docs/SOURCES.md)

<p align="center">
  <img src="docs/screenshots/hero_mobile_replay.png" alt="ShramSafe answer screen on a phone: headline, 24-hour day dial and hourly advice for a real hot day" width="300">
  &nbsp;
  <img src="docs/screenshots/w1280_en_light_replay.png" alt="ShramSafe on a laptop: day dial next to the hour details and crew poster buttons" width="520">
</p>
<sub>Real screenshots in "Replay a real hot day" mode: 30 May 2024, Nepalgunj, heavy work (ERA5 data, labelled as history in the app).</sub>

<p align="center">
  <img src="docs/screenshots/map_panel_360.png" alt="Choose on map on a phone: OpenStreetMap with the Terai outline, a pin near Butwal and a Use this place button" width="260">
  &nbsp;
  <img src="docs/screenshots/map_panel_1280.png" alt="Step 1 on a laptop: town buttons above the Terai-only map with a pin placed by GPS" width="560">
</p>
<sub>"Choose on map": only spots inside the 20 Terai districts (outlined) are accepted; the forecast is for that exact spot. Map © OpenStreetMap contributors.</sub>

## The problem

- Nepal's record high, 46.4 °C, was measured in the Terai, at Dhangadhi ([DHM](https://dpnet.org.np/public/uploads/files/Heat_Wave_DHM_DPNET_Govind%202024-05-05%2008-49-54.pdf)), and the Terai had 50 days above 40 °C in 2024 ([GHHIN/CEEW, citing DHM](https://www.ceew.in/sites/default/files/ceew-nepal-warming-world-heat-health-action.pdf)).
- 84.6 % of Nepal's workers are informal ([ILO, NLFS 2017/18](https://www.ilo.org/sites/default/files/2026-09/Brief_Employment%20_floods_Nepal%20.pdf)). About 186,000 people work in 966 brick kilns whose season runs into the pre-monsoon heat ([CBS/ILO/UNICEF](https://www.ilo.org/publications/report-employment-relationship-survey-brick-industry-nepal)).
- Official heat-wave bulletins are daily, district-level and based on air temperature alone. Workers report no trusted warning channel and no rules for working in heat ([PLOS ONE 2025](https://doi.org/10.1371/journal.pone.0329557)); no heat early warning reaches all vulnerable groups ([GHHIN/CEEW](https://www.ceew.in/sites/default/files/ceew-nepal-warming-world-heat-health-action.pdf)).
- Heat stress depends on humidity, sun, wind and **how hard you work**. A forecast of "40 °C" does not tell a brick carrier when to rest.

## What ShramSafe does

1. **Where?** Tap one of 10 Terai towns, or **choose your exact work site on a Terai-only map** (tap, or use GPS).
2. **What work?** Light, Moderate, Heavy or Very heavy, with everyday examples and pictures.
3. **Answer.** One sentence ("Today: work normally until 10 am. Extra rest from 10 am to 5 pm…"), a 24-hour **Day Dial** coloured by risk (always with an icon and a word), the advice for right now, and water in glasses.

**For the crew:** one tap prints an A4 bilingual schedule, or makes a picture to send to a WhatsApp/Viber group. One supervisor's phone can protect workers who have no smartphone.

Also:
- **7-day view** for planning shifts (days 3–7 are the raw forecast, labelled).
- **New to this heat?** marks hours above OSHA's lower limit for workers not yet used to heat, with NIOSH's build-up rule.

  <img src="docs/screenshots/new_worker_markers.png" alt="Day dial with 'New to this heat?' on: dark dots mark hours above OSHA's 23 °C WBGT limit for heavy work, explained in the legend and in the hour card" width="620">

- **Work/rest timer:** one tap starts a countdown for this hour's work and rest minutes; the phone beeps and vibrates to switch, and reminds to drink every 15 minutes (NIOSH).

  <img src="docs/screenshots/timer_360.png" alt="Work/rest timer on a phone: 44:58 left in the work phase and a reminder to drink a glass of water" width="240">

- **Works offline and installs like an app:** a service worker keeps the site and the last forecast; a saved real forecast is refreshed daily as a backup.
- **Share link** (`?city=nepalgunj&work=heavy&lang=ne`) with a preview image for WhatsApp/Viber.
- The map (OpenStreetMap) only accepts spots inside the 20 Terai districts; the forecast is for that exact spot.
- Accessible: 0 violations in an axe-core WCAG 2.1 AA audit (both languages, both themes), keyboard-usable dial, every colour paired with an icon and a word.
- **Replay a real hot day** (the hottest day in the data for each town), **How do we know?** (method, real accuracy numbers, weaknesses), read-aloud where the phone has a voice, light/dark themes.

## How it works

<p align="center"><img src="docs/how-it-works.svg" alt="How it works: Open-Meteo forecast, then heat stress (WBGT, Liljegren 2008), then AI correction trained on 2024-25, then work/rest and water from NIOSH 2016 Table 8-1, then the Day Dial, headline, poster and share image" width="900"></p>

The browser fetches the forecast and computes **WBGT** (Wet Bulb Globe Temperature), the heat measure NIOSH recommends for workers ([NIOSH 2016](https://www.cdc.gov/niosh/docs/2016-106/pdfs/2016-106.pdf)), with the Liljegren method used by OSHA's WBGT calculator ([OSHA](https://www.osha.gov/heat-exposure/wbgt-calculator)). A small model corrects the forecast's repeating errors. Each hour's WBGT is looked up in NIOSH Table 8-1 for the chosen work type, exactly as published. Everything runs in the browser: no server, no API key.

## The AI part and results

Weather forecasts make errors that repeat by place, hour and season. We trained a **Model Output Statistics** model: it predicts the gap between the forecast WBGT (forecast issued ~24 h ahead, [Open-Meteo Previous Runs API](https://open-meteo.com/en/docs/previous-runs-api)) and WBGT from ERA5 reanalysis, from forecast variables, time and town.

- Train: Apr–Sep 2024. Choose model: Apr–Sep 2025. **Test once: Apr–Sep 2026**, 10 towns, 43,920 hours.
- Chosen by validation: gradient boosting (200 trees of depth ≤ 3); validation MAE 0.871 °C vs 0.873 for the best ridge and 1.285 for the raw forecast. Runs in the browser from a 148 KB JSON file (35 KB gzipped); JS output equals Python to 1e-6 (tested).

| Method | Avg. error, WBGT °C (MAE) | Right heat row | Dangerous hours shown as no limit | Dangerous hours under-warned |
|---|---|---|---|---|
| **ShramSafe AI** | **1.01** | **64.8%** | **0.3%** | **32.2%** |
| Raw forecast (Open-Meteo, 1 day ahead) | 1.52 | 49.6% | 2.2% | 57.9% |
| Same hour yesterday (ERA5) | 1.14 | 61.3% | 0.8% | 32.3% |
| Normal for the date (ERA5 2014–23) | 1.30 | 55.4% | 0.4% | 46.9% |

"Dangerous hour" = real WBGT ≥ 82 °F (27.8 °C), where moderate work already needs rest breaks. "Shown as no limit" = predicted below the table (< 78 °F). "Same hour yesterday" needs ERA5, which arrives ~5 days late, so a live app cannot use it.

**Where it is weak:** Errors are largest in Bharatpur (1.15 °C). In Butwal the model is not better than "same hour yesterday" (1.14 vs 1.12 °C), a baseline a live app cannot use. It still shows a lower heat row than reality for 32% of dangerous hours (raw forecast: 58%). Daytime hours (7 am–3 pm), when most outdoor work happens, have the largest errors: 1.2–1.3 °C vs about 0.8–0.9 °C at night (notebook, error by hour).

## What makes it different

| | Hourly work/rest minutes | Workload-specific | Nepali-first | Offline-safe | Shareable crew poster | AI-corrected local forecast |
|---|---|---|---|---|---|---|
| Generic weather apps / [Nepal Weather Official app](https://apps.apple.com/ec/app/id6781927855) | No | No | Partly (listings disagree) | Caches last forecast | No | Not stated |
| [DHM heat-wave bulletins](https://www.dhm.gov.np/uploads/dhm/climateService/Heat_wave_bulletin_year_2023_issue2_09June2023.pdf) | No (daily, district) | No | Yes | PDF | No | Not stated |
| [SHRAM](https://shram.info) (UC Berkeley, India) | No (hourly risk zones, no minutes) | Yes | No (English, India only) | Not stated | No | No (raw Open-Meteo) |
| **ShramSafe** | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** |

Each cell for other tools comes from their own pages ([details](docs/SOURCES.md#existing-tools-readme-comparison)).

## Run it in 60 seconds

```bash
# website (uses the committed model and data)
python3 -m http.server 8000 -d web        # open http://localhost:8000

# tests
node --test web/tests/*.test.js
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m pytest model/tests

# full pipeline: download (cached), train, evaluate, export to web/data/
.venv/bin/jupyter nbconvert --to notebook --execute --inplace model/shramsafe.ipynb
```

## Data and sources

- Weather: [Open-Meteo](https://open-meteo.com/) Forecast, Previous Runs and Historical Weather APIs, **CC BY 4.0**. Reanalysis: "Generated using Copernicus Climate Change Service information" (ERA5).
- Town coordinates: GeoNames (via Open-Meteo geocoding). Nepali names: Wikipedia.
- Map: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, via [Leaflet](https://leafletjs.com). Terai outline: Survey Department of Nepal boundaries via [OCHA HDX](https://data.humdata.org/dataset/cod-ab-npl) (CC BY-IGO), districts per CBS Population Monograph 2014.
- Guidance: NIOSH 2016 criteria document (Table 8-1), OSHA workload classes.
- Every number and claim: [docs/SOURCES.md](docs/SOURCES.md). Choices: [docs/DECISIONS.md](docs/DECISIONS.md). Research notes: [docs/RESEARCH.md](docs/RESEARCH.md).

## Limitations and honest notes

- ERA5 reanalysis is a 25 km computer reconstruction, not a ground station. The model learns to match ERA5, not a thermometer at your site.
- WBGT is computed for a person in the sun. Shade lowers it; heavy clothing raises the risk.
- Table 8-1 comes from US military guidance (via NIOSH) and gives nothing below 78 °F WBGT. The app says so instead of inventing numbers.
- General guidance, not medical advice.
- The Nepali text is machine-drafted. **TODO: reviewed by a native-speaking teammate** (every string is listed in `web/i18n/ne.json` `_review_keys`).
- The model was trained and tested on April–September only. October turned out about as hot as April in the data, and the app runs year-round, so accuracy outside April–September is not validated.
- During development a debug run on four towns printed test-season numbers before the final run; nothing was changed after it ([DECISIONS D24](docs/DECISIONS.md)).

## Next steps

1. SMS or voice-call alerts for feature phones, sent the evening before a hot day.
2. Pilot with one ward office and a few brick kilns: printed posters, feedback on the wording.
3. Correct against DHM station observations where they can be obtained.
4. Bikram Sambat dates in Nepali mode, a QR code on the printed poster, and a validated "working in shade" option.

## Built with

- **AI tools:** Built during the hackathon with Claude Code (Claude Opus 5.5).
- **Libraries:** numpy, pandas, scikit-learn, matplotlib, requests, pytest, Jupyter; ECMWF thermofeel (Apache-2.0) as the WBGT reference in tests; Playwright for screenshots. No front-end framework.
- **Font:** Mukta (Ek Type, SIL OFL).
- **Data:** Open-Meteo (CC BY 4.0), ERA5 (Copernicus C3S), GeoNames.

## Team

| Role | Name |
|---|---|
| Leader | TODO |
| Researcher | TODO |
| Coder | TODO |
| Presenter | TODO |

## License

Code: [MIT](LICENSE). Data keeps its own licence (Open-Meteo CC BY 4.0; Copernicus ERA5 licence).
