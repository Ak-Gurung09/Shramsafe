# 3-minute demo script

**Before you go on stage**
- Open the live site on the projector laptop and on one phone. Pick Nepalgunj + Heavy once so it is remembered.
- Open `docs/screenshots/` in a second tab (backup).
- Turn the phone's volume up if you plan to use Read aloud (only shows if the phone has a voice for the language).

## Script (about 3:00)

| Time | Say | Do |
|---|---|---|
| 0:00 | "In the Terai, a brick carrier and a shopkeeper face the same forecast but very different danger. A weather app shows one temperature for everyone. Nobody tells a worker *when* to rest, and for how long." | — |
| 0:20 | "ShramSafe answers in three taps." | Show the site. Tap **Nepalgunj**, then **Heavy**. |
| 0:35 | "One sentence tells the crew when to work and when to rest. The dial shows every hour of the day: blue is normal work, yellow short breaks, orange half and half, red mostly rest. Every colour also has an icon and a word." | Point at the headline, then the dial. Tap one hour to show minutes of work and rest and glasses of water. |
| 1:00 | "It is built for Nepali speakers first." | Tap **नेपाली** in the header. Show the Nepali headline. Tap back. |
| 1:15 | "Today is cool, so let's replay a real hot day from the data." | Tap **Replay a real hot day**. Read the banner date aloud. Point to the long red/orange stretch and the headline. |
| 1:45 | "Most workers have no smartphone. The supervisor prints this poster or sends it as a picture to the crew's WhatsApp or Viber group." | Tap **Share as image** (or **Print poster**) and show the result. |
| 2:10 | "How do we know? We compute WBGT, the heat measure NIOSH recommends for workers. Then our AI corrects the forecast. On the 2026 season it never saw, it cut the average error from 1.52 to 1.01 degrees WBGT, and hours shown as 'no limit' when they were dangerous fell from 2.2% to 0.3%." | Open **How do we know?** and point at the table. Read the "Where it is weak" line too. |
| 2:40 | "Hour-by-hour, workload-specific, Nepali-first, works offline. One supervisor's phone protects a whole crew. Thank you." | — |

Numbers come from `web/data/metrics.json` (test season 2026) and are shown in "How do we know?".

## Backup plan
- **No internet:** the site falls back to a real saved forecast and says so in the yellow banner. Replay needs no weather API: its data ships with the site.
- **Site will not load at all:** run `python -m http.server 8000 -d web` on the laptop and open `http://localhost:8000`.
- **Projector fails:** show `docs/screenshots/hero_mobile_replay.png`, `w1280_en_light_replay.png` and `share_image_en_replay.png` from a phone.

## Likely judge questions

**Why not just use the weather forecast?**
A forecast gives temperature, not what a worker should do; heat stress also depends on humidity, sun, wind and how hard the work is. ShramSafe turns the forecast into WBGT and then into minutes of work and rest from a published NIOSH table, for the worker's own type of work.

**How accurate is it?**
On the 2026 hot season, which the model never saw, its average error was 1.01 °C WBGT against 1.52 °C for the raw forecast, and it picked the right heat row 65% of the time (raw: 50%); it still shows a lower heat row than reality for about a third of dangerous hours. It is checked against ERA5 reanalysis, not thermometers at work sites, so local errors can be larger.

**How do workers without smartphones get it?**
The supervisor, kiln owner or ward office prints the A4 poster or shares the picture in the crew's WhatsApp/Viber group. Next we want SMS or voice calls for feature phones.
