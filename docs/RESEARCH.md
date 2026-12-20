# Research notes (Phase 1)

Source IDs refer to [SOURCES.md](SOURCES.md).

## 1. Heat-stress metric

| Claim | Source |
|---|---|
| WBGT is NIOSH's recommended workplace heat metric because it combines air temperature, humidity, wind speed and radiation. | S6 |
| Liljegren et al. (2008) estimate outdoor WBGT (globe and natural wet-bulb temperatures) from standard weather variables: temperature, humidity, wind, solar radiation, pressure, sun angle. | S1, S3 |
| OSHA's online outdoor WBGT calculator uses Liljegren's algorithm. | S3 |
| ECMWF thermofeel 2.3.0 contains a Liljegren implementation transcribed from the reference C code, with test vectors. | S2 |

**Verdict:** use outdoor WBGT (sun-exposed) by Liljegren. Open-Meteo provides every input (2 m temperature, relative humidity, surface pressure, 10 m wind, instantaneous global and direct radiation); cos(zenith) is computed with NOAA's equations (S5). Heat Index fallback was not needed.

Reference values for tests: thermofeel's own test inputs (`thermofeel_testcases.csv`, 50 cases) and expected Liljegren WBGT (`wbgt_liljegren.csv`). Our port matches them to 1e-6 K, and matches `thermofeel.calculate_wbgt_liljegren` on 2,000 random Terai-like inputs to 1e-9 °C.

## 2. Work/rest guidance

| Claim | Source |
|---|---|
| NIOSH 2016 Table 8-1 gives work/rest minutes per hour and water (qt/h) by WBGT row and work class (Easy 250 W, Moderate 425 W, Hard 600 W). Rows start at 78 °F WBGT. | S6 |
| Fluid intake should not exceed 1.5 qt/h or generally 12 qt/day. Rest means sitting or standing, in shade if possible. | S6 |
| NIOSH: drink 1 cup (8 oz) every 15–20 min; acclimatize new workers starting at ≤ 20 % of usual duration on day 1, +≤ 20 %/day. | S6 |
| OSHA workload classes: Light 180 W, Moderate 300 W, Heavy 415 W, Very heavy 520 W, with examples. | S7 |
| The ACGIH TLV/Action Limit work/rest table is copyrighted and not publicly available. | S8 |

Table 8-1 as used (WBGT °F → work/rest min, water qt/h):

| WBGT °F | Easy 250 W | Moderate 425 W | Hard 600 W |
|---|---|---|---|
| 78–81.9 | unlimited, 0.5 | unlimited, 0.75 | 40/20, 0.75 |
| 82–84.9 | unlimited, 0.5 | 50/10, 0.75 | 30/30, 1.0 |
| 85–87.9 | unlimited, 0.75 | 40/20, 0.75 | 30/30, 1.0 |
| 88–89.9 | unlimited, 0.75 | 30/30, 0.75 | 20/40, 1.0 |
| 90+ | 50/10, 1.0 | 20/40, 1.0 | 10/50, 1.0 |

Caveats recorded: the table comes from US military guidance (DOD 2007) and does not state whether it is for acclimatized people; it gives nothing below 78 °F (25.6 °C) WBGT and no "stop work" row. We show these limits plainly in the app ("How do we know?").

## 3. Nepal / Terai context (kept: facts with a credible source)

1. Nepal's all-time highest temperature: Dhangadhi 46.4 °C on 5 June 1995 (DHM, N1).
2. 30 May 2024: Tikapur 45.2 °C, a new station record (DHM, N2).
3. The Terai had 50 days above 40 °C in 2024 (CEEW/GHHIN citing DHM, N4).
4. DHM heat-wave definition is percentile-based: ≥ 3 consecutive days above the 90th/95th/99th percentile of Tmax (N1). It is about air temperature, not humidity or workload.
5. 84.6 % of employed people in Nepal work informally (NLFS 2017/18 via ILO, N5).
6. Brick industry: 966 kilns, ~186,000 people; season runs from Dashain to mid-March–mid-May, i.e. into the pre-monsoon heat (CBS/ILO/UNICEF, N6).
7. Gaps: no systematic heat early warning reaching all vulnerable groups (N4); workers report no trusted warning channel and no work-in-heat rules (N8, peer-reviewed); Nepal's 2024 heat plan asks for morning/evening shifts for daily-wage workers (N7).

Dropped: Dhangadhi "46.4 °C in 2019" (wrong year; it was 1995). Nepalgunj 44.2 °C "ever" record (news claim contradicted by DHM's 45 °C in 1995). Unverified kiln counts.

## 4. Data sources

| API | Coverage | Resolution | Limits | CORS | Licence | Verdict |
|---|---|---|---|---|---|---|
| Forecast API | 0–16 days ahead, `past_days` ≤ 92 | best_match (global models for Nepal) | 600/min, 5,000/h, 10,000/day (free, non-commercial) | `*` (tested) | CC BY 4.0 | Used live in the browser and for `snapshot.json`. |
| Historical Weather (ERA5) | 1940–present, ~5-day delay | 0.25°, hourly | same | `*` | CC BY 4.0 + Copernicus credit | Used as "actuals" (target), 2014–2026. |
| Previous Runs | most models from Jan 2024 | as forecast | same | `*` | CC BY 4.0 | Used as the day-ahead forecast for training (2024–2026). |
| Historical Forecast | ~2021/2022– | stitched first hours of each run | same | `*` | CC BY 4.0 | Not used: short lead time, not a day-ahead forecast. |

DHM station data: no free, no-key, downloadable hourly station feed was found in this session, so it was not evaluated further. Listed as a next step.

## 5. Cities

Ten Terai towns from east to west, coordinates and elevation from GeoNames (S14), Nepali names from Wikipedia titles (S15): Biratnagar, Rajbiraj, Janakpur, Birgunj, Bharatpur, Bhairahawa, Butwal, Nepalgunj, Dhangadhi, Mahendranagar.

Nepali clock format: CLDR `ne` uses Devanagari digits and day-period words; DHM bulletins write times as "दिउँसो ०३:०० बजे" (day part + time + बजे). The app writes "दिउँसो ३ बजे".

## 6. Existing tools

See SOURCES C1–C5. Summary: DHM bulletins are daily, mostly observed, district-level PDFs in Nepali with generic advice. The new DHM app has hourly weather but no heat alerts in its listing. The US OSHA-NIOSH app uses heat index from US NOAA data and is no longer updated. SHRAM (UC Berkeley, India) is the closest idea: hourly, workload-specific, Open-Meteo-based, but India-only, English-only, qualitative advice, no bias correction stated. We found no tool that gives hourly work/rest minutes by workload, in Nepali, for Nepal.
