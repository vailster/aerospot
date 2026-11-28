# AeroSpot ✈️

AeroSpot shows plane spotters which runways are likely in use at London's airports, what the light is like, and where to stand. It covers:

* **London Heathrow (LHR)**
* **London Gatwick (LGW)**
* **London City (LCY)**
* **London Biggin Hill (BQH)**

Runway predictions are estimates for planning a spotting trip, not for operational use.

---

## ✨ Features

### Runway prediction
* **Per-airport wind.** Live mode uses each airport's METAR (aviationweather.gov, through the site's `/api` proxy) and falls back to Open-Meteo model data.
* **Head- and tailwind components** are calculated against each runway's real heading. Heathrow keeps its westerly preference up to a 5 kt tailwind; the other airports land into wind.
* **Heathrow:**
  * The westerly alternation swaps runways at 15:00 and the pattern changes each Monday at 06:00.
  * Easterly operations land on 09L and depart from 09R.
  * The 23:30–04:30 quiet period and the 04:30–06:00 early-arrivals window are modelled.
* **Opening hours:**
  * London City: Mon–Fri 06:30–22:30, Saturday until 12:30, Sunday from 12:30.
  * Biggin Hill: published weekday and weekend hours.
  * Gatwick: 24 hours.
* **UK time everywhere.** All rules use Europe/London time, so the results are the same wherever you are browsing from.

### Live traffic
* Shows nearby aircraft on the map, from adsb.fi with adsb.lol as a fallback.
* Works out the runway in use from aircraft on final approach and climb-out.
* When at least two aircraft are clearly lined up on one runway, the site shows that observed runway instead of the wind-based prediction, and says what the prediction was. Air traffic control weighs things the wind alone can't show, such as a wet runway or the forecast.
* The ADS-B feeds and aviationweather.gov don't allow requests straight from a browser, so a small Firebase function (`functions/`) fetches them. One London-wide request covers all four airports, and Firebase's CDN caches the result for 15 seconds (METARs for 5 minutes), so upstream traffic doesn't grow with the number of visitors. It only reaches those fixed sources, so it can't be used as an open proxy.

### Light for photography
* The sidebar shows sunrise, sunset, golden hour and the sun's position for London (they differ by only a couple of minutes between the airports).
* Each airport page has a "Light at the Spots" card: a bar for each spot showing when it is front-lit, side-lit or backlit through the day, the front-lit times, and a marker for now.
* Each spot is also rated for the light right now, based on which way you face to shoot from it.

### Runway diagram
* An at-a-glance picture of each airport, drawn to scale from real coordinates (north up).
* Labelled, arrowed approach and climb-out paths ("LANDING 27L", "DEPARTING 27R"), with a small plane flying along each one.
* The wind's direction and speed are shown across the top, so you can see aircraft landing into it.
* Runway ends in use are highlighted, and a runway used for both landings and departures has its own style.
* **Heathrow:** a switch previews the other half of the day's alternation (before or after 15:00).

### Spotting locations
* Numbered spots, with the same numbers on the diagram, the map and the spot list. On the diagram, a wedge shows which way you face.
* Spots light up when they suit the current runway configuration.
* An OpenStreetMap map shows every spot alongside live aircraft.
* Each spot has an illustrative photo, access notes, tips and a directions link.
* Each airport page has a "Good to Know" card of tips, such as Heathrow's 15:00 runway swap or London City's weekend closure.

### Simulation & sharing
* Pick any date and time (UK) to see the planned runways and that day's forecast or historical wind. You can also set the wind by hand.
* The current view, including simulated time and wind, is kept in the URL. For example, `#/lcy?t=2026-07-04T15:00&wind=090/12`.

### Installable & accessible
* Installable as an app (PWA) that keeps working on poor signal: the site files and recently viewed map tiles are cached.
* Keyboard accessible:
  * The compass is a slider that responds to the arrow keys.
  * Spot cards, diagram pins and map pins can be reached and opened with the keyboard.
  * The spot details open in a native dialog that closes with Escape.
* Honours reduced-motion settings, including pausing the diagram's moving planes.

---

## 🛠️ Project structure

```
public/                 Everything that is deployed
  index.html, styles.css
  js/data.js            Airports, runways, hours, tips, spotting locations (edit facts here)
  js/ops.js             Pure runway / hours / alternation logic
  js/time.js            Europe/London time helpers
  js/sun.js             Sun position and sun times
  js/weather.js         METAR + Open-Meteo fetching
  js/traffic.js         ADS-B fetching and runway inference
  js/urlstate.js        Shareable URL state
  js/diagram.js         Runway diagram SVG
  js/icons.js           Renders the Lucide icon subset
  js/main.js            UI
  sw.js, manifest.webmanifest
  vendor/               Self-hosted Leaflet 1.9.4 and a generated Lucide icon subset
functions/              The /api proxy (Firebase Cloud Function, europe-west2)
  proxy.js              Fetching, trimming and caching; no Firebase dependencies
  index.js              The Firebase wrapper
test/, functions/test/  Unit tests (node:test, no dependencies)
scripts/build-icons.mjs Regenerates vendor/icons.js from the icons the site references
```

No build step and no third-party scripts at runtime. Everything is served from the site itself, under a strict Content Security Policy (`firebase.json`). Live traffic and METARs come from the site's own `/api` function; the browser only contacts Open-Meteo and the OpenStreetMap tile server directly.

Rules marked `VERIFY` in `public/js/data.js` should be checked against the airports' current publications. This includes the Heathrow alternation reference week, which takes one line to flip.

---

## 🚀 Running locally

```bash
npm run dev          # site + /api function in the Firebase emulator: http://localhost:5000
npm run serve        # site only (no live traffic or METARs): http://localhost:8080
npm test             # unit tests
npm install && npm run build:icons   # only after adding a new icon
```

Icons are picked up from `data-lucide="..."` in the HTML, `icon('...')` in the scripts, and `icon: '...'` in `public/js/data.js`.

Pushing to `main` runs the tests, then deploys the `/api` function and the site. Each pull request gets a preview URL; previews deploy the site only and use the live `/api` function.

### One-time setup for the function

The function needs the Firebase project on the **Blaze** (pay-as-you-go) plan. This site's usage should stay within the free allowance; set a budget alert in Google Cloud to be sure. Then:

1. Deploy the function once from your own computer, signed in with your own account. This enables the required Google Cloud APIs:
   ```bash
   npm ci --prefix functions
   npx firebase-tools@15.36.0 deploy --only functions --project aerospot-vailster
   ```
2. In Google Cloud Console → IAM, give the GitHub deploy service account (`github-action-…@aerospot-vailster.iam.gserviceaccount.com`) the **Cloud Functions Admin** and **Service Account User** roles, so merges can redeploy the function.
