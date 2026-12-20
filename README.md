<div align="center">

<img src="web/icons/icon.svg" alt="" width="88">

# ShramSafe · श्रमसेफ

**Hour-by-hour heat safety for outdoor workers in Nepal's Terai.**

Pick your town and your kind of work. ShramSafe says which hours of today and tomorrow are safe,<br>
how many minutes to work and rest each hour, and how much water to drink, in Nepali or English.

[![Live demo](https://img.shields.io/badge/live_demo-open_ShramSafe-2f6b3a?style=for-the-badge)](https://ak-gurung09.github.io/Shramsafe/)

[![Deploy](https://github.com/Ak-Gurung09/Shramsafe/actions/workflows/pages.yml/badge.svg)](https://github.com/Ak-Gurung09/Shramsafe/actions/workflows/pages.yml)
![No API key](https://img.shields.io/badge/API_key-none-35597e)
![Works offline](https://img.shields.io/badge/works-offline-e3a72f)
![WCAG 2.1 AA](https://img.shields.io/badge/axe_WCAG_2.1_AA-0_violations-2f6b3a)
[![License: MIT](https://img.shields.io/badge/license-MIT-a63a24)](LICENSE)
[![Built with Claude Code](https://img.shields.io/badge/built_with-Claude_Code_(Opus_5.5)-D97757)](https://claude.com/claude-code)

<sub>Built by our team with <a href="https://claude.com/claude-code">Claude Code</a> (Claude Opus 5.5).</sub>

[Notebook](model/shramsafe.ipynb) · [Sources](docs/SOURCES.md) · [Decisions](docs/DECISIONS.md)

<br>

<img src="docs/screenshots/hero_mobile.png" alt="ShramSafe on a phone: today's live forecast for Nepalgunj, heavy work, with the headline and the 24-hour day dial" width="190">
&nbsp;
<img src="docs/screenshots/hero_desktop.png" alt="ShramSafe on a laptop: 7-day strip, headline, day dial and the advice for right now" width="610">

<sub>Real screenshots of the live, AI-corrected forecast on 20 December 2026: Nepalgunj, heavy work. A cool winter day, so every hour is "Work normally"; see the feature gallery for a real hot day.</sub>

</div>

<br>

## At a glance

<table>
<tr><td><b>Who it is for</b></td><td>Workers at brick-making factories, farm workers and other outdoor workers in the 20 Terai districts, and the supervisors who plan their shifts</td></tr>
<tr><td><b>What it gives</b></td><td>Safe and risky hours, work/rest minutes per hour (NIOSH Table 8-1), water in glasses, in Nepali or English</td></tr>
<tr><td><b>The AI part</b></td><td>A model that corrects the forecast's repeating errors: average error <b>1.01 °C</b> WBGT vs <b>1.52 °C</b> for the raw forecast</td></tr>
<tr><td><b>Safety gain</b></td><td>With a 1 °C safety margin on top of the AI estimate, dangerous hours under-warned: <b>10 %</b> vs <b>58 %</b> with the raw forecast (test season Apr–Sep 2026). The price: 25 % of safe hours get a limit they didn't need</td></tr>
<tr><td><b>How it runs</b></td><td>A static website: everything runs in the browser, works offline, no server, no API key</td></tr>
</table>

## Contents

1. [The problem](#the-problem)
2. [How to use it](#how-to-use-it)
3. [Features](#features)
4. [How it works](#how-it-works)
5. [The AI model and results](#the-ai-model-and-results)
6. [What makes it different](#what-makes-it-different)
7. [Run it in 60 seconds](#run-it-in-60-seconds)
8. [Project layout](#project-layout)
9. [Data and sources](#data-and-sources)
10. [Limitations and honest notes](#limitations-and-honest-notes)
11. [Next steps](#next-steps)
12. [Built with, team and license](#built-with)

---

## The problem

> [!IMPORTANT]
> A forecast of "40 °C" does not tell a brick carrier when to rest. Heat stress depends on humidity, sun, wind and **how hard you work**.

- 🌡️ **Extreme heat.** Nepal's record high, 46.4 °C, was measured in the Terai, at Dhangadhi ([DHM](https://dpnet.org.np/public/uploads/files/Heat_Wave_DHM_DPNET_Govind%202024-05-05%2008-49-54.pdf)). The Terai had 50 days above 40 °C in 2024 ([GHHIN/CEEW, citing DHM](https://www.ceew.in/sites/default/files/ceew-nepal-warming-world-heat-health-action.pdf)).
- 👷 **Unprotected workers.** 84.6 % of Nepal's workers are informal ([ILO, NLFS 2017/18](https://www.ilo.org/sites/default/files/2026-09/Brief_Employment%20_floods_Nepal%20.pdf)). About 186,000 people work in Nepal's 966 brick-making factories, which keep running into the hot months before the monsoon ([CBS/ILO/UNICEF](https://www.ilo.org/publications/report-employment-relationship-survey-brick-industry-nepal)).
- 📢 **No useful warning.** Official heat-wave bulletins are daily, district-level and based on air temperature alone. Workers report no trusted warning channel and no rules for working in heat ([PLOS ONE 2025](https://doi.org/10.1371/journal.pone.0329557)). No heat early warning reaches all vulnerable groups ([GHHIN/CEEW](https://www.ceew.in/sites/default/files/ceew-nepal-warming-world-heat-health-action.pdf)).

## How to use it

| Step | You do | ShramSafe shows |
|:---:|---|---|
| **1** | **Where?** Tap one of 10 Terai towns, or choose your exact work site on a Terai-only map (tap, or use GPS) | The forecast for that town or spot |
| **2** | **What work?** Light, Moderate, Heavy or Very heavy, with everyday examples and pictures | Advice for that workload |
| **3** | **Read the answer** | One sentence ("Today: work normally until 10 am. Extra rest from 10 am to 5 pm…"), a 24-hour **Day Dial** coloured by risk (always with an icon and a word), the advice for right now, and water in glasses |

**For the crew:** one tap prints an A4 bilingual schedule, or makes a picture to send to a WhatsApp/Viber group. One supervisor's phone can protect workers who have no smartphone.

**For supervisors:** on any day with limits, a "plan the shift" note gives the best hours for heavy work, the total rest the crew needs between 5 am and 8 pm, and a reminder that breaks only protect workers if they don't cost pay. It is printed on the poster too.

## Features

<table>
<tr>
<td width="50%" valign="top">

### 🗺️ Choose on map
Only spots inside the 20 Terai districts (outlined) are accepted. The forecast is for that exact spot. Map © OpenStreetMap contributors.

<img src="docs/screenshots/map_panel_1280.png" alt="Step 1 on a laptop: town buttons above the Terai-only map with a pin placed by GPS">

</td>
<td width="50%" valign="top">

### ⏱️ Work/rest timer
One tap starts a countdown for this hour's work and rest minutes. The phone beeps and vibrates to switch, and reminds workers to drink every 15 minutes (NIOSH).

<p align="center"><img src="docs/screenshots/timer_360.png" alt="Work/rest timer on a phone: 44:58 left in the work phase and a reminder to drink a glass of water" width="210"></p>

</td>
</tr>
<tr>
<td valign="top">

### 🆕 New to this heat?
Marks hours above OSHA's lower limit for workers not yet used to heat, with NIOSH's build-up rule.

<img src="docs/screenshots/new_worker_markers.png" alt="Day dial with 'New to this heat?' on: dark dots mark hours above OSHA's 23 °C WBGT limit for heavy work, explained in the legend and in the hour card">

</td>
<td valign="top">

### 🖨️ Crew poster and share image
An A4 bilingual schedule to print, with the supervisor's shift note and a QR code that opens the live forecast for the same town and work type. Or a picture for a WhatsApp/Viber group, in English or Nepali.

<p align="center"><img src="docs/screenshots/share_image_ne_replay.png" alt="Share image in Nepali with the day's schedule for heavy work in Nepalgunj" width="230"></p>

</td>
</tr>
</table>

**Also:**

<table>
<tr><td>📅 <b>7-day view</b></td><td>For planning shifts. Days 3–7 are the raw forecast, and are labelled so.</td></tr>
<tr><td>📶 <b>Offline, installs like an app</b></td><td>A service worker keeps the site and the last forecast. A saved real forecast is refreshed daily as a backup.</td></tr>
<tr><td>🔗 <b>Share link</b></td><td><code>?city=nepalgunj&amp;work=heavy&amp;lang=ne</code>, with a preview image for WhatsApp/Viber.</td></tr>
<tr><td>♿ <b>Accessible</b></td><td>0 violations in an axe-core WCAG 2.1 AA audit (both languages, both themes). The dial works with a keyboard. Every colour is paired with an icon and a word.</td></tr>
<tr><td>🔥 <b>Replay a real hot day</b></td><td>The hottest day in the data for each town.</td></tr>
<tr><td>❓ <b>How do we know?</b></td><td>The method, real accuracy numbers and weaknesses, inside the app.</td></tr>
<tr><td>🔊 <b>More</b></td><td>Read-aloud where the phone has a voice, light and dark themes.</td></tr>
</table>

## How it works

<p align="center"><img src="docs/how-it-works.svg" alt="How it works: Open-Meteo forecast, then heat stress (WBGT, Liljegren 2008), then AI correction trained on 2024-25, then work/rest and water from NIOSH 2016 Table 8-1, then the Day Dial, headline, poster and share image" width="900"></p>

1. The browser fetches the hourly forecast from Open-Meteo.
2. It computes **WBGT** (Wet Bulb Globe Temperature), the heat measure NIOSH recommends for workers ([NIOSH 2016](https://www.cdc.gov/niosh/docs/2016-106/pdfs/2016-106.pdf)). It uses the Liljegren method, as OSHA's WBGT calculator does ([OSHA](https://www.osha.gov/heat-exposure/wbgt-calculator)).
3. A small model corrects the forecast's repeating errors.
4. Each hour's WBGT is looked up in NIOSH Table 8-1 for the chosen work type, exactly as published.

Everything runs in the browser: no server, no API key.

## The AI model and results

Weather forecasts make errors that repeat by place, hour and season. We trained a **Model Output Statistics** model. It predicts the gap between the forecast WBGT and WBGT from ERA5 reanalysis, from forecast variables, time and town. The forecast was issued about 24 h ahead ([Open-Meteo Previous Runs API](https://open-meteo.com/en/docs/previous-runs-api)).

| Train | Choose model | Test once |
|:---:|:---:|:---:|
| Apr–Sep 2024 | Apr–Sep 2025 | **Apr–Sep 2026**, 10 towns, 43,920 hours |

- **Chosen by validation:** gradient boosting (200 trees of depth ≤ 3). Validation MAE 0.871 °C, vs 0.873 for the best ridge and 1.285 for the raw forecast.
- **Runs in the browser** from a 148 KB JSON file (35 KB gzipped). The JS output equals Python to 1e-6 (tested).
- **Safety margin, also chosen on validation:** the app looks up work and rest with the AI estimate **+ 1.0 °C**, the 80th percentile of the model's 2025 working-hour errors, so real heat stress was at or below it in 4 of 5 working hours. On 2025 this cut under-warned dangerous hours from 28 % to 8 %. The app still shows the best estimate as the number ([D42](docs/DECISIONS.md)).

### Test results (Apr–Sep 2026)

| Method | Avg. error, WBGT °C (MAE) | Right heat row | Dangerous hours shown as no limit | Dangerous hours under-warned | Safe hours shown with a limit |
|---|:---:|:---:|:---:|:---:|:---:|
| **ShramSafe AI + 1 °C margin (what the app uses)** | 1.18 | 56.5% | **0.05%** | **9.9%** | 24.6% |
| ShramSafe AI, no margin | **1.01** | **64.8%** | 0.3% | 32.2% | 11.5% |
| Raw forecast (Open-Meteo, 1 day ahead) | 1.52 | 49.6% | 2.2% | 57.9% | 4.3% |
| Same hour yesterday (ERA5) | 1.14 | 61.3% | 0.8% | 32.3% | 16.0% |
| Normal for the date (ERA5 2014–23) | 1.30 | 55.4% | 0.4% | 46.9% | 23.7% |

<details>
<summary><b>What the columns mean</b></summary>

- **Dangerous hour:** real WBGT ≥ 82 °F (27.8 °C), where moderate work already needs rest breaks.
- **Shown as no limit:** predicted below the table (< 78 °F).
- **Under-warned:** shown in a lower heat row than really happened.
- **Safe hours shown with a limit:** real WBGT below the table, but the app asks for rest breaks. This is the cost of the margin: lost work time, not danger.
- **Same hour yesterday** needs ERA5, which arrives about 5 days late, so a live app cannot use it.

</details>

> [!WARNING]
> **Where it is weak**
> - Errors are largest in Bharatpur (1.15 °C).
> - In Butwal the model is not better than "same hour yesterday" (1.14 vs 1.12 °C), a baseline a live app cannot use.
> - Even with the safety margin, it shows a lower heat row than reality for 10% of dangerous hours (raw forecast: 58%). The margin roughly doubles the safe hours that get a limit (11% → 25%).
> - Daytime hours (7 am–3 pm), when most outdoor work happens, have the largest errors: 1.2–1.3 °C, vs about 0.8–0.9 °C at night (notebook, error by hour).

## What makes it different

| | Hourly work/rest minutes | Workload-specific | Nepali-first | Offline-safe | Shareable crew poster | AI-corrected local forecast |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Generic weather apps / [Nepal Weather Official app](https://apps.apple.com/ec/app/id6781927855) | No | No | Partly (listings disagree) | Caches last forecast | No | Not stated |
| [DHM heat-wave bulletins](https://www.dhm.gov.np/uploads/dhm/climateService/Heat_wave_bulletin_year_2023_issue2_09June2023.pdf) | No (daily, district) | No | Yes | PDF | No | Not stated |
| [SHRAM](https://shram.info) (UC Berkeley, India) | No (hourly risk zones, no minutes) | Yes | No (English, India only) | Not stated | No | No (raw Open-Meteo) |
| **ShramSafe** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

Each cell for other tools comes from their own pages ([details](docs/SOURCES.md#existing-tools-readme-comparison)).

## Run it in 60 seconds

```bash
# website (uses the committed model and data)
python3 -m http.server 8000 -d web        # open http://localhost:8000
```

```bash
# tests
node --test web/tests/*.test.js
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m pytest model/tests
```

```bash
# full pipeline: download (cached), train, evaluate, export to web/data/
.venv/bin/jupyter nbconvert --to notebook --execute --inplace model/shramsafe.ipynb
```

## Project layout

```text
web/                 the app: plain HTML, CSS and JS modules, no build step
  heat.js, model.js    WBGT and the AI correction (mirror the Python, tested to 1e-6)
  advice.js            headline, new-worker hours and timer logic
  data/                model weights, metrics, replay day, daily forecast snapshot, Terai outline
  i18n/                English and Nepali strings
  tests/               node --test suites
model/
  shramsafe.ipynb      the full pipeline; "Run all" reproduces every number
  src/                 heat.py, fetch.py, train.py, export.py
  tests/               pytest, incl. thermofeel reference cases
scripts/             screenshots, accessibility audit, Terai outline builder
docs/                SOURCES, DECISIONS, RESEARCH, PILOT (field-test kit), screenshots
.github/workflows/   Pages deploy (tests first) and the daily forecast snapshot
```

## Data and sources

| What | Source | Licence |
|---|---|---|
| Weather | [Open-Meteo](https://open-meteo.com/) Forecast, Previous Runs and Historical Weather APIs | CC BY 4.0 |
| Reanalysis | ERA5: "Generated using Copernicus Climate Change Service information" | Copernicus licence |
| Town coordinates | GeoNames (via Open-Meteo geocoding). Nepali names: Wikipedia | |
| Map | © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, via [Leaflet](https://leafletjs.com) | Attribution required; Leaflet BSD-2 |
| Terai outline | Survey Department of Nepal boundaries via [OCHA HDX](https://data.humdata.org/dataset/cod-ab-npl); districts per CBS Population Monograph 2014 | CC BY-IGO |
| Guidance | NIOSH 2016 criteria document (Table 8-1), OSHA workload classes | |

Every number and claim: [docs/SOURCES.md](docs/SOURCES.md). Choices: [docs/DECISIONS.md](docs/DECISIONS.md). Research notes: [docs/RESEARCH.md](docs/RESEARCH.md).

## Limitations and honest notes

- ERA5 reanalysis is a 25 km computer reconstruction, not a ground station. The model learns to match ERA5, not a thermometer at your site.
- WBGT is computed for a person in the sun. Shade lowers it; heavy clothing raises the risk.
- Table 8-1 comes from US military guidance (via NIOSH) and gives nothing below 78 °F WBGT. The app says so instead of inventing numbers.
- General guidance, not medical advice.
- **Knowing is not the same as being able to rest.** If a break costs a worker pay, the advice may not be followed. The app cannot change how work is paid; the supervisor note and the [pilot kit](docs/PILOT.md) say so plainly.
- **Not yet tested with a real crew.** All results above compare forecasts with weather data. Whether crews actually rest, and what it costs them, is what the [pilot kit](docs/PILOT.md) is for.
- **Reach depends on people.** A worker in the Terai will not find a website alone. It needs a ward office, an employer, an NGO or a future SMS/voice channel to pass it on; the printed poster with its QR code is the first step.
- The Nepali text is machine-drafted (every string is listed for review in `web/i18n/ne.json` `_review_keys`).
- The model was trained and tested on April–September only. October turned out about as hot as April in the data, and the app runs year-round, so accuracy outside April–September is not validated.
- During development a debug run on four towns printed test-season numbers before the final run; nothing was changed after it ([DECISIONS D24](docs/DECISIONS.md)).

## Next steps

1. SMS or voice-call alerts for feature phones, sent the evening before a hot day.
2. Run the [pilot kit](docs/PILOT.md) with one ward office or brick-making factory: did breaks happen, did anyone fall ill, was pay lost.
3. Correct against DHM station observations where they can be obtained.
4. Bikram Sambat dates in Nepali mode and a validated "working in shade" option.

## Built with

- **AI tools:** Made with Claude by Anthropic. [Claude Code](https://claude.com/claude-code) (Claude Opus 5.5) wrote the code, trained and tested the model, and wrote the docs and screenshot scripts during the hackathon, directed and reviewed by the team.
- **Libraries:** numpy, pandas, scikit-learn, matplotlib, requests, pytest, Jupyter; ECMWF thermofeel (Apache-2.0) as the WBGT reference in tests; Leaflet (BSD-2) for the map and qrcode-generator (MIT) for the poster QR code, both vendored; Playwright for screenshots. No front-end framework.
- **Font:** Mukta (Ek Type, SIL OFL).
- **Data:** Open-Meteo (CC BY 4.0), ERA5 (Copernicus C3S), GeoNames.

## Team

| Role | Name | Work done |
|---|---|---|
| Leader | Sugam Ghimire | Made sure everyone did their part and kept the team on track |
| Researcher | Abhiyan Bajracharya | Found the data the project uses |
| Coder | Akash Gurung | Made the repository and built the code together with Claude Code |
| Presenter | Avinesh Dotel | Pitched the original idea, tested the website and suggested improvements |

## License

Code: [MIT](LICENSE). Data keeps its own licence (Open-Meteo CC BY 4.0; Copernicus ERA5 licence).
