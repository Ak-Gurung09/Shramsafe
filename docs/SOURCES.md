# Sources

Every fact, number, threshold or formula in the code, UI or README traces to a row here or to output of `model/shramsafe.ipynb`. Accessed 2026-12-20 unless noted. "Read" means the page or PDF text was opened and checked during the build session; "search summary" means only a search-engine summary was seen (used for context only, never for numbers in the app).

## Heat metric and solar geometry

| ID | Source | Publisher, date | Supports |
|---|---|---|---|
| S1 | Liljegren JC, Carhart RA, Lawday P, Tschopp S, Sharp R. "Modeling the wet bulb globe temperature using standard meteorological measurements." J Occup Environ Hyg 5(10):645–655. https://doi.org/10.1080/15459620802310770 | JOEH, 2008 | WBGT model used (`heat.py`, `heat.js`). Citation and model description confirmed via the OSHA WBGT calculator page and thermofeel docs (S2, S3). |
| S2 | ECMWF thermofeel 2.3.0, `thermofeel/liljegren.py` and `calculate_wbgt_liljegren` (Apache-2.0). https://github.com/ecmwf/thermofeel ; docs https://thermofeel.readthedocs.io | ECMWF, read from installed package source | Reference implementation we port line by line; it states it was "transcribed from Liljegren's reference C code … and validated bit-for-bit against that reference". Test inputs `tests/thermofeel_testcases.csv` and expected values `tests/wbgt_liljegren.csv` copied to `model/tests/`. |
| S3 | OSHA Outdoor WBGT Calculator. https://www.osha.gov/heat-exposure/wbgt-calculator | US OSHA | OSHA uses the Liljegren algorithm to estimate outdoor WBGT from standard weather inputs. |
| S4 | Lemke B, Kjellstrom T. "Calculating workplace WBGT from meteorological data: a tool for climate change assessment." Ind Health 50(4):267–278. https://doi.org/10.2486/indhealth.ms1352 | Industrial Health, 2012 (search summary) | Recommends Liljegren for outdoor WBGT. Context only. |
| S5 | NOAA Global Monitoring Division, "General Solar Position Calculations." https://gml.noaa.gov/grad/solcalc/solareqns.PDF | NOAA GML (read) | Fractional year, equation of time, declination, hour angle, cos(zenith) equations in `cos_zenith`. |

## Work/rest, water and workload guidance

| ID | Source | Publisher, date | Supports |
|---|---|---|---|
| S6 | NIOSH. *Criteria for a Recommended Standard: Occupational Exposure to Heat and Hot Environments.* DHHS (NIOSH) Pub. No. 2016-106. https://www.cdc.gov/niosh/docs/2016-106/pdfs/2016-106.pdf | NIOSH/CDC, Feb 2016 (PDF read) | (a) WBGT is the recommended workplace heat metric because it includes air temperature, humidity, wind and radiation. (b) **Table 8-1 "Recommendations for fluid replacement during warm weather conditions"** (adapted from DOD 2007): WBGT rows 78–81.9, 82–84.9, 85–87.9, 88–89.9, 90+ °F; work/rest minutes and water (qt/h) for Easy (250 W), Moderate (425 W) and Hard (600 W) work; footnotes "Fluid intake should not exceed 1.5 qt·h-1; daily fluid intake generally should not exceed 12 quarts" and "Rest = sitting or standing, in the shade if possible". (c) "drink 1 cup (8 oz.) of water every 15–20 minutes" (p. viii and Table 6-1). (d) Acclimatization: "For new workers, the schedule should be no more than 20% of the usual duration of work in the hot environment on day 1 and no more than 20% increase each day" (Table 6-1). (e) RAL/REL equations (not used in the app). |
| S7 | OSHA, Heat – Hazard Recognition. https://www.osha.gov/heat-exposure/hazards | US OSHA (read via fetch) | Workload classes and examples: Light 180 W (sitting/standing, minimal arm work, driving, standing watch), Moderate 300 W (pushing/pulling light carts, normal walking, raking, cooking, hand tools), Heavy 415 W (carrying loads, shovelling, sawing, roofing), Very heavy 520 W (near maximum pace, climbing stairs or ladders, axe work). "In general, assume that workers are unacclimatized if they have been doing the job for less than 1-2 weeks." **Table 2 "Heat stress recommendations, adapted from NIOSH guidelines (2016)"**, effective WBGT limit for unacclimatized workers (action limit) / acclimatized workers (TLV): Light 28 / 30 °C, Moderate 25 / 28 °C, Heavy 23 / 26 °C, Very heavy 21 / 25 °C (re-read 2026-12-20). The page does not say whether these are for continuous work. Used only for the "New to this heat?" marker. |
| S8 | OSHA Technical Manual Sec. III Ch. 4, Heat Stress. https://www.osha.gov/otm/section-3-health-hazards/chapter-4 | US OSHA, updated 2017-09-15 (read via fetch) | ACGIH TLV work/rest table is copyrighted and "not publicly available", so we did **not** use it. |

## Weather data

| ID | Source | Publisher | Supports |
|---|---|---|---|
| S9 | Open-Meteo Forecast API docs. https://open-meteo.com/en/docs | Open-Meteo (read) | Hourly variables; `shortwave_radiation` is "average of the preceding hour", `*_instant` variables are instantaneous; `forecast_days` 0–16, `past_days` 0–92. For South Asia best_match uses global models (ICON, GFS, IFS). CORS: response header `access-control-allow-origin: *` (tested). |
| S10 | Open-Meteo Previous Runs API. https://open-meteo.com/en/docs/previous-runs-api | Open-Meteo (read) | `*_previous_day1` = value forecast ~24 h before valid time; "Most models are archived from January 2024". Tested: best_match day-1 variables populated for 2024-04-15, 2024-06-15, 2025-04-15 at Nepalgunj; empty for 2024-01-05. |
| S11 | Open-Meteo Historical Weather API. https://open-meteo.com/en/docs/historical-weather-api | Open-Meteo (read) | ERA5 0.25° hourly, 1940–present, "Daily with 5 days delay". Required credit "Generated using Copernicus Climate Change Service information". |
| S12 | Open-Meteo Historical Forecast API. https://open-meteo.com/en/docs/historical-forecast-api | Open-Meteo (read) | "Each run's first few hours are stitched into a continuous hourly timeseries" — i.e. short lead time, so **not** used as a day-ahead forecast (see DECISIONS D4). |
| S13 | Open-Meteo licence and terms. https://open-meteo.com/en/licence , https://open-meteo.com/en/terms | Open-Meteo (read) | Data "offered under Attribution 4.0 International (CC BY 4.0)"; attribution link required; free non-commercial use under 10,000 calls/day, 5,000/hour, 600/minute. |
| S14 | GeoNames gazetteer via Open-Meteo Geocoding API, e.g. https://geocoding-api.open-meteo.com/v1/search?name=Nepalgunj&countryCode=NP | GeoNames / Open-Meteo (queried) | City coordinates and elevation in `web/data/cities.json` (GeoNames IDs listed per city). Cross-checked against English Wikipedia infobox coordinates (within ~0.05° for all except Mahendranagar, where Wikipedia's Bhimdatta article uses the municipality area). |
| S15 | Nepali city names: English and Nepali Wikipedia article titles (e.g. https://ne.wikipedia.org/wiki/विराटनगर_महानगरपालिका ). | Wikipedia | Devanagari names in `cities.json`. Spelling variants exist (वीरगञ्ज/वीरगन्ज, नेपालगञ्ज/नेपालगन्ज). |

## Map and Terai outline

| ID | Source | Publisher, date | Supports |
|---|---|---|---|
| G1 | Nepal – Subnational Administrative Boundaries (COD-AB), district level `npl_admin2`. https://data.humdata.org/dataset/cod-ab-npl | Survey Department of Nepal / UN RCO Nepal via OCHA HDX, updated 2026-12-18; licence **CC BY-IGO** | District shapes dissolved and simplified into `web/data/terai.json` by `scripts/build_terai.py`. |
| G2 | CBS, *Population Monograph of Nepal 2014*, Vol. I, Table 2.5 and Table 2.12. https://eeca.unfpa.org/sites/default/files/pub-pdf/PopulationMonograph2014Volume1.pdf | Central Bureau of Statistics / NPC Secretariat, 2014 | The 20 Tarai districts: Jhapa, Morang, Sunsari, Saptari, Siraha; Dhanusa, Mahottari, Sarlahi, Rautahat, Bara, Parsa, Chitawan; Nawalparasi, Rupandehi, Kapilbastu; Dang, Banke, Bardiya; Kailali, Kanchanpur. Table 2.12: "Total districts 16 39 20 75" (Mountains, Hill, Tarai, Total). Found and read by a research sub-agent. |
| G3 | OSMF Tile Usage Policy. https://operations.osmfoundation.org/policies/tiles/ ; OSMF Licence FAQ https://osmfoundation.org/wiki/Licence_and_Legal_FAQ | OpenStreetMap Foundation (search summary) | Tiles from tile.openstreetmap.org need attribution; heavy use needs permission; prefetch / "save area for offline" is prohibited, so the service worker does not cache tiles. |
| G4 | Leaflet 1.9.4, npm tarball (sha1 checked against the registry) | Volodymyr Agafonkin et al., BSD-2-Clause (`web/vendor/leaflet/LICENSE`) | Map library, vendored and loaded only when the map opens. |

## Nepal / Terai context (README "problem" section)

| ID | Source | Publisher, date | Exact claim used |
|---|---|---|---|
| N1 | G. K. Jha, "Heat Wave" presentation, DHM, hosted by DPNet. https://dpnet.org.np/public/uploads/files/Heat_Wave_DHM_DPNET_Govind%202024-05-05%2008-49-54.pdf | DHM, April/May 2024 | "All time extreme: Dhangadhi- 46.4 ⁰C on 5th June 1995." DHM heat-wave definition: hot/very hot/extreme hot day = Tmax ≥ 90th/95th/99th percentile; mild/moderate/extreme heat wave = such days for ≥ 3 consecutive days. |
| N2 | DHM Climate Division, "May 2024 – Preliminary precipitation and temperature summary." https://www.dhm.gov.np/uploads/dhm/climateService/May_2024-Preliminary_precipitation_and_temperature_summary.pdf | DHM, 8 Jul 2024 | "The highest daily maximum temperature of 45.2C was recorded at Tikapur station on 30th May" (previous station record 45.0 °C, 2012-06-13). |
| N3 | Dhangadhi Heat Action Plan 2025. https://www.climatecentre.org/wp-content/uploads/Dhangadhi-Heat-Action-Plan-2025.pdf | Red Cross Red Crescent Climate Centre / Nepal Red Cross, 2 Jun 2025 | "for the past 33 years, the maximum temperature has exceeded 40°C every year" (Dhangadhi); heat alert system "disorganized and ineffective … some residents receive alerts while others do not". |
| N4 | "Living with Heat in Nepal." https://www.ceew.in/sites/default/files/ceew-nepal-warming-world-heat-health-action.pdf | GHHIN South Asia Hub / CEEW, Oct 2026 | "In 2024, the Terai recorded 50 extremely hot days with temperatures above 40°C" (citing DHM); "no systematic heat early warning system reaching all vulnerable groups is yet in place". |
| N5 | ILO Brief, employment and floods, Nepal. https://www.ilo.org/sites/default/files/2026-09/Brief_Employment%20_floods_Nepal%20.pdf | ILO, Sep 2026 | "The most recent dedicated Nepal Labour Force Survey 2017/18 estimated that 84.6 per cent of employed people were in informal employment". |
| N6 | CBS, ILO, UNICEF. *Report on Employment Relationship Survey in the Brick Industry in Nepal.* https://www.ilo.org/publications/report-employment-relationship-survey-brick-industry-nepal | CBS/ILO/UNICEF, Dec 2020 | 966 kilns; "186,150 individuals" in brick production, "of which 176,373 are manual workers"; kilns open after Dashain (mid-Sep to mid-Oct) and close mid-March to mid-May; main workers average 52 hours/week. |
| N7 | NDRRMA, "Plan of Action for Risk Reduction and Response on Measures for Protection from Heat Wave 2024." https://dpnet.org.np/uploads/files/Heatwavd%20related%202081In%20english%202024-06-11%2009-40-14.pdf | Government of Nepal, 2024 | Asks for daily-wage workers (farmers, factory workers…) to be able to "work on morning and evening shifts". |
| N8 | Sharma et al., PLOS ONE 20(8): e0329557. https://doi.org/10.1371/journal.pone.0329557 | Peer-reviewed, 13 Aug 2025 | Survey of 356 outdoor workers in 8 districts: "lack of accessible and trusted channels for disseminating heatwave warnings"; "no structured policy or provision to facilitate work under extreme heat conditions". |
| N9 | Pradhan B et al., "Heat stress impact on cardiovascular health and outdoor workers' productivity in Nepal" (Bara and Parsa), Ind Health 51:101–112. https://www.jniosh.johas.go.jp/en/indu_hel/doc/IH_51_1_101.pdf | Industrial Health, 2013 | Conditions in hot months "too hot to the workers to work continuously during the day"; max WBGT 35 °C in farm fields. |
| N10 | Mercy Corps Nepal, extreme heat policy brief. https://europe.mercycorps.org/sites/default/files/2025-09/extreme-heat-nepal-policy-brief.pdf | Mercy Corps, 2025 | "For the many families who are dependent on daily wage labour, avoiding dangerous working conditions during very hot days is not an option." |

## Existing tools (README comparison)

| ID | Product | Evidence read | What it does / does not do |
|---|---|---|---|
| C1 | DHM heat-wave bulletin | https://www.dhm.gov.np/uploads/dhm/climateService/Heat_wave_bulletin_year_2023_issue2_09June2023.pdf ; N1 | Nepali PDF, mostly observed maxima, district narrative, one-day warning map; one generic precaution line; no hourly or work/rest guidance. Public advice in N1: avoid sun 12:00–3:00 pm, hydrate. |
| C2 | Nepal Weather Official app (DHM/NITC) | https://apps.apple.com/ec/app/id6781927855 ; https://www.nepalitelecom.com/nepal-weather-official-app | Hourly and 7-day forecasts, warnings for rain/thunder/lightning/flood/landslide; heat alerts not mentioned; caches last forecast. |
| C3 | OSHA-NIOSH Heat Safety Tool | https://www.cdc.gov/niosh/heat-stress/communication-resources/app.html | Heat-index risk levels and hourly heat-index forecast (US NOAA data); English/Spanish; "not receiving updates at this time". |
| C4 | SHRAM (UC Berkeley IECC, India, beta) | https://shram.info ; https://iecc.gspp.berkeley.edu/?p=6526 | Closest tool: hourly heat forecasts by Indian district from Open-Meteo, four workload levels, sun/shade toggle, qualitative advice ("Frequent breaks and hydration needed"); English only; no minutes-per-hour, no bias correction stated, India only. |
| C5 | Hamro Patro | https://www.hamropatro.com/en/apps/nepali-patro | Nepali calendar app listing "local weather forecasts"; no heat feature found. |

## Software and AI tools

| Tool | Licence | Use |
|---|---|---|
| Claude Code (Claude Opus 5.5), Anthropic | — | Wrote the code, research notes and docs during the hackathon. |
| numpy, pandas, scikit-learn, matplotlib, requests, pytest, jupyter | BSD/MIT-style | Data pipeline, model, tests, notebook. |
| thermofeel 2.3.0 (ECMWF) | Apache-2.0 | Reference implementation for the WBGT tests. |
| Mukta font (Google Fonts, Ek Type) | SIL OFL 1.1 | Latin + Devanagari typeface. |
| Leaflet 1.9.4 | BSD-2-Clause | Map panel. |
| qrcode-generator 2.0.4 (Kazuhiko Arase), `web/vendor/qrcode-generator/` | MIT | QR code on the crew poster; npm tarball sha1 checked against the registry, loaded only when the answer screen is shown. |
| shapely | BSD-3-Clause | Builds the Terai outline (dev only). |
