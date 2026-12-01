# Travel Planner

A free, open-source app for planning trips together: a day-by-day itinerary, a map of your saved places, and live sync across every traveler's devices.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](#contributing)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)

> [!NOTE]
> **Early stage.** Travel Planner started as a single-page artifact for planning a couple's trip to San Andrés, Colombia (December 4–9, 2026), and grew into a full web app. It still carries that first trip's settings, and the interface is currently in Spanish only. See the [roadmap](#roadmap).

## Table of contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Scripts](#scripts)
- [Project structure](#project-structure)
- [Deployment](#deployment)
- [Google Maps Platform terms](#google-maps-platform-terms)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

## Features

- **Map and search** powered by Google Maps (Maps JavaScript API + Places API (New)).
  - Search follows where you are. While adding or editing an activity or hotel, results are limited to the city where the flights put you that day and time (for a hotel, where you sleep that night). Otherwise the visible map area gets priority. Quick-filter chips (Beaches, Restaurants…) run a text search inside that area.
  - Tapping a point of interest on the Google map opens the app's own place card.
- **Saved places**
  - Anything you search for can be saved.
  - From the *Saved places* tab, drag a place onto a day in the day bar, or use *Assign to…*. This creates the activity and opens the editor so you can set the time.
  - On the map, unassigned places show as hollow pins. Assigned ones show as numbered pins in the day's color, connected by that day's route.
  - A day filter shows only one day on the map (its activities, hotel, flights and route) and frames it. Pick the day in the selector on the map or tap its card in the day bar; tap the card again (or pick *All days*) to see everything.
- **Routes by day** (Routes API): choose how you get around each day (walking, car or taxi, motorbike, bicycle, bus), optionally with time ranges that override it (e.g. walking from 12:00 to 15:00). Stops follow the timeline: activities, hotel check-ins and check-outs, and airports (the departure airport at flight time and the arrival airport at landing time, with no leg for the flight itself). Each leg between consecutive stops takes the mode in effect when you leave the first one, and is drawn on the map along the real streets. Legs are stored in the database, so each one is requested from Google only once. Days without a mode keep the straight dotted line.
- **Flights, hotels and activities**, including activities that span more than one day.
- **Live sync** between devices over Server-Sent Events, with optimistic updates.
- **Backups**: export the trip and import it again, including the format of the original HTML artifact.

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, Vite, TanStack Query, Zustand, dnd-kit, `@vis.gl/react-google-maps` |
| Backend | Node.js, Hono, Drizzle ORM, SQLite (`better-sqlite3`), Zod |
| Tests | Vitest |

## Getting started

### Prerequisites

- **Node.js 22.9 or newer**, needed for `--env-file-if-exists`.
- A **Google Cloud** project with billing enabled, for Google Maps.

### Installation

```bash
git clone https://github.com/joefavergel/travel-planner.git
cd travel-planner
npm install
cp .env.example .env   # fill in your keys
npm run dev            # API on :8787 + Vite on :5173 (proxies /api)
```

Then open <http://localhost:5173>.

### Google Cloud setup

1. Enable the **Maps JavaScript API**, the **Places API (New)** and the **Routes API**.
2. Create an API key restricted by **HTTP referrer** (your domain and `http://localhost:5173/*`) and limited to the first two APIs.
3. Create a second, **server-only** key limited to the **Routes API** (restricted by IP address in production) and set it as `GOOGLE_ROUTES_API_KEY`. The browser key can't be used for this, because the server's requests carry no referrer.
4. Create a **Map ID** (JavaScript, vector) under *Map Management* and set it as `VITE_GOOGLE_MAP_ID`. If it is missing, the app falls back to `DEMO_MAP_ID`.

### Environment variables

| Variable | Description |
|---|---|
| `VITE_GOOGLE_MAPS_API_KEY` | Google Maps API key (see above) |
| `VITE_GOOGLE_MAP_ID` | Map ID, required for advanced markers |
| `GOOGLE_ROUTES_API_KEY` | Server-only key for the Routes API. Without it, days are joined by straight lines. |
| `TRIP_CODE` | Shared code that protects the trip. If empty, the API asks for no code. Leave it empty only in development. |
| `SESSION_SECRET` | Long random string used to sign sessions |
| `DATABASE_PATH` | Path to the SQLite file (default `./data/trip.db`) |
| `PORT` | API port (default `8787`) |

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Development: API + frontend |
| `npm test` | Tests: itinerary logic, and the API against an in-memory SQLite database |
| `npm run typecheck` | Type-checks the frontend and the server |
| `npm run build && npm start` | Production: a single Node process serves `dist/` and `/api` |
| `npm run db:generate` | Generates a migration after changing `server/schema.ts` |
| `npm run db:import -- backup.json` | Replaces the trip with a backup (old HTML format or the new one) |

## Project structure

```
shared/          types, trip constants, utilities, legacy backup conversion
server/          Hono (app.ts), Routes API client (routes.ts), Drizzle schema, repository, SQLite + migrations (drizzle/)
src/lib/         pure logic: ordering, layovers, numbering, legs per day, header data, geo, Google Places
src/api/         HTTP client, TanStack Query (optimistic), SSE, high-level actions
src/state/       UI state (Zustand): selection, hover, editor, candidate, camera
src/components/  Header, Timeline, EditorDrawer, SavedPlaces, PlaceSearch, map/TripMap
```

## Deployment

SQLite needs a persistent disk, so the app cannot be hosted as a static site. Fly.io or Railway with a volume mounted at `data/` work, as does a VPS. Set `NODE_ENV=production`, `TRIP_CODE`, `SESSION_SECRET` and `DATABASE_PATH`.

## Google Maps Platform terms

How the app caches Places data:

- `google_place_id` is stored indefinitely.
- Coordinates are cached with `fetched_at` and refreshed every 30 days.
- The place name is the user's own editable label.
- Addresses and other Places details are not stored. They are fetched when the place card opens.

How the app caches Routes data:

- Each leg (mode, origin, destination) is stored in `route_legs` with its encoded polyline, distance, duration and `fetched_at`, and requested again after 30 days. "No route found" is stored too, so unreachable legs (for example to a cay by boat) are not billed on every load.
- Moving a place changes the leg's key, so its route is requested again.

Before deploying publicly, check this against the [current service-specific terms](https://cloud.google.com/maps-platform/terms/maps-service-terms) for Places and Routes.

## Roadmap

- [ ] Support any trip and destination. Dates, airports and map bounds are currently hard-coded in `shared/trip.ts`.
- [ ] English interface (currently Spanish only).
- [ ] Free public web app.
- [ ] iOS app.

Ideas and feedback are welcome in [issues](https://github.com/joefavergel/travel-planner/issues).

## Contributing

Contributions of all sizes are welcome: bug reports, ideas, documentation and code.

1. Open an [issue](https://github.com/joefavergel/travel-planner/issues) to report a bug or discuss a change before starting larger work.
2. Fork the repository and create a branch from `master`.
3. Make your changes and add tests where it makes sense.
4. Make sure `npm test` and `npm run typecheck` pass.
5. Open a pull request describing what changed and why.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `chore:`…).

Use your own Google Maps keys and never commit your `.env` file.

## License

Released under the [MIT License](LICENSE). © 2026 joefavergel
