# Travel Planner — design handoff

This folder is the spec for turning the current single-trip web app into a multi-trip web + iOS app. Read this file first, then look at the PNG of the screen you are building and use its `.dc.html` source for exact values.

- **Canvas (source of truth):** https://claude.ai/artifact/5dfqj7bkyfz9uNKWacCevF (private to the owner)
- **Exported on:** 2026-12-02
- **Language rule:** code in English, UI in Spanish (see `CLAUDE.md`). Every UI string quoted below is final Spanish copy.

## Decisions

- **Users:** the app is only for two people (Joseph and Daniela), installed on their own devices.
- **Database:** stay on SQLite (single server with a persistent volume).
- **Login:** username and password, as simple as possible. No Google sign-in, no public sign-up, no invite links. The two accounts are created on the server.
- **iOS:** ship it as an **installable web app (PWA)** from the same React codebase, added to the home screen from Safari. No Apple developer account, no Mac build step, no 7-day expiry. A native app (React Native + Expo) is a later option; if it happens, plan for the paid Apple Developer Program, because free "Personal Team" builds stop launching 7 days after install.
- **Google Cloud:** one project holds everything — the Maps keys (Places, Routes), Gemini through **Vertex AI**, and a **Cloud Storage** bucket for documents and photos. See [Google Cloud setup](#google-cloud-setup).

Where an older PNG in `screens/` still shows Google sign-in or invite links, this file and `source/` win.

## How to read this folder

| Path | What it is |
| --- | --- |
| `DESIGN.md` | This spec: principles, tokens, screens, behaviour, data model, agent harness, build order. |
| `screens/*.png` | One image per screen, exported by hand from the canvas. What the screen must look like. |
| `source/*.dc.html` | The canvas source of each screen. Exact colors, sizes, spacing, copy and interaction logic. |
| `canvas.json` | Canvas index: screen titles, sizes and order. |

About the `.dc.html` files:

- They are "Design Component" files: HTML with inline styles plus a `class Component extends DCLogic` whose `renderVals()` holds the **sample data** and the **interaction state** (which overlay is open, selected day, etc.).
- Template syntax: `{{path}}` holes, `<sc-for list=… as=…>` loops, `<sc-if value=…>` conditionals, `<dc-import name="Main">` mounts another file.
- They need the canvas runtime (`support.js`) to render, so **do not copy them into the app**. Treat them as a precise spec and rebuild with the repo's stack (React + TypeScript, `src/styles.css` variables).
- `Home-*.dc.html` are thin wrappers that mount `Main.dc.html` with an `overlay` prop (`agente`, `busqueda`, `viaje`, `perfil`, `ficha`) so each open state can be reviewed side by side. All the real markup is in `Main.dc.html`.

### Screen index

| Screen | Source | Expected PNG |
| --- | --- | --- |
| Web · Inicio | `source/Main.dc.html` | `screens/web-inicio.png` |
| Web · Inicio con Travel Agent | `source/Home-Agente.dc.html` → `Main` | `screens/web-inicio-travel-agent.png` |
| Web · Inicio con búsqueda | `source/Home-Busqueda.dc.html` → `Main` | `screens/web-inicio-busqueda.png` |
| Web · Inicio con configuración del viaje | `source/Home-Viaje.dc.html` → `Main` | `screens/web-inicio-configuracion.png` |
| Web · Inicio con menú de cuenta | `source/Home-Perfil.dc.html` → `Main` | `screens/web-inicio-perfil.png` |
| Web · Inicio con ficha de actividad | `source/Home-Ficha.dc.html` → `Main` | `screens/web-inicio-ficha.png` |
| Web · Presupuesto y gastos | `source/Presupuesto.dc.html` | `screens/web-presupuesto.png` |
| Web · Crear viaje | `source/NuevoViaje.dc.html` | `screens/web-crear-viaje.png` |
| Web · Inicio de sesión | `source/Login.dc.html` | `screens/web-login.png` |
| iOS · Itinerario | `source/ios/Home.dc.html` | `screens/ios-itinerario.png` |
| iOS · Mapa | `source/ios/Mapa.dc.html` | `screens/ios-mapa.png` |
| iOS · Detalle con documentos y fotos | `source/ios/Detalle.dc.html` | `screens/ios-detalle.png` |
| iOS · Travel Agent | `source/ios/Asistente.dc.html` | `screens/ios-travel-agent.png` |
| iOS · Presupuesto | `source/ios/Presupuesto.dc.html` | `screens/ios-presupuesto.png` |
| Spec · hardcoded → data | `source/Especificacion.dc.html` | `screens/especificacion.png` |

## Principles

1. **Home is the app.** On the web there is one main view (itinerary + map). Everything else floats over it: modals, popovers, a side sheet and the agent chat. The only separate views are **Presupuesto** (reached from its floating button) and **Crear viaje** (before a trip exists) plus **Login**.
2. **The day color is the thread.** Each trip day gets a color. That color paints the day card, the timeline badges and rail, the map pins and route, the budget bars, the agent's context chip, the activity sheet's header band and the "Nueva actividad el…" pills in search. Never show a day's content in another color.
3. **The agent uses the app ("app-use").** Travel Agent edits the itinerary directly, highlights what it touched and only summarizes in text. The chat never renders cards, previews or artifacts.
4. **Read before edit.** Tapping an activity opens a read-only sheet; the pencil is the only way into editing.
5. **No navbar.** Navigation is title button (trip settings), avatar (account), and floating buttons (Travel Agent, Presupuesto).

## Design tokens ("Arrecife", dark)

Dark is the base theme. A light theme can be derived later from the same roles.

### Colors

| Role | Value | Use |
| --- | --- | --- |
| `--paper` | `#0b1a20` | App background |
| `--surface-1` | `#0e2027` | Panels, dialogs, sheets, chat, tab bar |
| `--surface-2` | `#12262e` | Cards, inputs, segmented controls |
| `--surface-3` | `#183241` | Neutral chips, user chat bubbles, selected list rows |
| `--line` | `#23404a` | Borders, dividers |
| `--line-strong` | `#2f5d6b` | Floating dialog borders, coastline |
| `--line-dashed` | `#3c5d68` | Dashed "add" buttons |
| `--ink` | `#e7f2f1` | Primary text |
| `--ink-2` | `#c7d6d8` | Chip text, secondary body |
| `--muted` | `#a9bec2` | Sublines |
| `--muted-2` | `#8fa7ac` | Eyebrows, hints, time "end" |
| `--accent` | `#ff6f96` | Brand / Travel Agent / title emphasis |
| `--on-accent` | `#2a0713` | Text on accent |
| `--accent-soft-bg` / `-fg` / `-line` | `#3a1626` / `#ffc2d3` / `#5a2333` | Agent chips, agent banner |
| `--ok-bg` / `--ok-fg` / `--ok` | `#163a2a` / `#8fe3a8` / `#3dbb6a` | "Gastado", sync dot, export button |
| `--warn-fg` | `#f5c37a` | Pending budget |
| `--info` / `--info-fg` | `#4c9bff` / `#9cc6ff` | Web search toggle, "Buscando en internet…" |
| `--map-sea` / `--map-land` | `#0a2430` / `#163a46` | Map mock colors (the real map uses a Google dark style) |
| `--on-day` | `#10161a` | Text/icons on a day color |

### Day palette

Assigned by day position in the trip, cycling every 8 days. Replaces `COLORS` in `shared/trip.ts`.

| # | Color | # | Color |
| --- | --- | --- | --- |
| 1 | `#8b6cff` | 5 | `#3dbb6a` |
| 2 | `#ff7a45` | 6 | `#4c9bff` |
| 3 | `#ff5c8a` | 7 | `#22b8c9` |
| 4 | `#e0a43a` | 8 | `#c77dff` |

### Typography

- Display: **Bricolage Grotesque** 800 — trip title 38px web / 28px iOS, day number 58px web / 48px iOS, dialog titles 22–28px, section titles 16–20px.
- Body: **Figtree** 400/600/700 — 14–15px body, 13px sublines, 12px chips.
- Eyebrows: 12px, weight 700, uppercase, letter-spacing `.09em`, `--muted-2`.
- Times and money use `font-variant-numeric: tabular-nums`.

### Shape and elevation

- Radius: chips `999px`; buttons and inputs `10–12px`; cards `12–14px`; dialogs `16–20px`; FABs and avatars `50%`.
- Touch targets ≥ 44px. FABs 56px. Avatar 50px (web), 36–46px (iOS).
- Floating elements: `0 8px 24px rgba(0,0,0,.35)`. Dialogs and sheets: `0 18px 48px rgba(0,0,0,.5)`. Modal scrim `rgba(4,12,15,.66)`.

## Web · Inicio (`Main.dc.html`)

Two columns in a wrapping flex row: itinerary `flex: 1 1 620px; max-width: 720px` and map `flex: 999 1 520px`. On narrow screens the map drops below the itinerary.

### Itinerary column

1. **Eyebrow:** "3 al 10 de diciembre de 2026 · 8 días · 2 viajeros" + sync status ("Sincronizado", green dot) on the right.
2. **Title:** "{destino}, {nombre}" with the name in `--accent` (e.g. "San Andrés, **los dos**"). Next to it, a 44px icon button (sliders icon, `aria-label="Configurar el viaje"`) opens the **trip settings modal**.
3. **Fact chips:** countdown ("Mañana salen"), "6 noches en San Andrés", "14 actividades", and a dashed button "9 sitios guardados sin asignar" that opens the search modal. Budget figures are no longer here (they live behind the Presupuesto button).
4. **Day strip:** one card per day (weekday, number, "N planes" / "libre") with a 4px top band in the day color; the selected day is filled with its color. Selecting a day filters the timeline and the map. Cards stay drop targets for drag-and-drop as today.
5. **Agent banner** (only after Travel Agent changed something): sparkle icon, "**Travel Agent** hizo 3 cambios en el sábado 5", button "Deshacer".
6. **Day header:** big day number in the day color, long weekday, tag ("Llegada a San Andrés", "Día de las Velitas"…), transport button outlined in the day color, dashed "Agregar" button.
7. **Timeline rows** (grid `56px 34px 1fr 36px`):
   - Time column: start, end below in `--muted-2`.
   - Rail: 30px badge + 2px line, both in the day color. Badge content: activity number (activities with a place, numbered across the trip as today), plane icon (flight), bed icon (hotel), car icon (transfer). Hollow dashed badge for undecided ("?"), multi-day and place-less items.
   - Content is a **button** that opens the read-only activity sheet: optional pre-label in the day color (`LLEGADA`, `SALIDA`, `CONTINÚA`, `TERMINA`), title, **paperclip icon** when the item has attachments (`aria-label="3 adjuntos"`), subline (place, stay, flight time), chips (category; "Presupuesto $ …"; "Gastado $ …" in green; options "A Pollo kikiriki"… dashed; agent chip "Nuevo/Editado/Elegido"). No thumbnails in the timeline.
   - Pencil button (`aria-label="Editar …"`) opens the existing editor.
   - The row whose sheet is open gets `--surface-2` background and a 1px inset ring in the day color.
   - Leg rows between items: small ring in the day color + "8 min a pie · 600 m" (from `route_legs`), or the layover text for flights.
8. **Day footer:** "Presupuesto del día" + amount.

### Map column

- **Search field** at the top (`left 20px; right 88px`) → opens the search modal.
- **Avatar** (50px circle, top-right) → account popover.
- Under the search: segmented controls "{Vie 4}" (filled with the day color) / "Todo el viaje", and "{Destino}" / "Vuelos".
- **Pins:** circles in the day color with a white 2px border and the activity number; hotels and flights are rounded squares with an icon; option candidates are dashed with letters A/B/C. Route in the day color (solid); flights dashed light.
- **Route card** (bottom-left): day color dot, "Ruta del viernes 4", "5 paradas · 9,8 km en carro y a pie".
- **Floating column (bottom-right), top to bottom:** Travel Agent (56px, accent, sparkle icon; ring when the chat is open; `aria-label` "Abrir/Cerrar Travel Agent"), Presupuesto (56px, chart icon, links to the budget view; `aria-label="Presupuesto"`), then zoom + / −. Icon-only, with `title` tooltips.

### Overlays

Only one overlay is open at a time (`overlay` state: `ninguno | agente | busqueda | viaje | perfil | ficha`).

**Travel Agent chat** (`agente`) — panel 420×640 over the map, to the left of the floating column (`right: 92px; bottom: 20px`):
- Header: accent tile with sparkle, "Travel Agent", "gemini-4-neon · ve y usa la app contigo", close button.
- Context line: "Viendo contigo:" + chip with the selected day's color dot + "· mapa · presupuesto". This is what the harness sends as UI context.
- Messages: user bubbles (`--surface-3`, right); agent steps as a compact checklist in `--muted-2` ("✓ Abrió el sábado 5", "✓ Comparó las 3 opciones del almuerzo con Routes API"…); agent summary as plain text with bullet lines and an inline link-style button "Deshacer los 3"; live status line ("Buscando en internet…").
- Composer: attach (PDF/photo), textarea "Pídele que cambie algo del viaje…", web search toggle, send.
- While open, the app shows what the agent touched: the timeline switches to the affected day, touched rows get the agent chip and a pulse ring on the badge, the new pin pulses, and a pointer labelled "Travel Agent" sits next to it on the map.

**Search** (`busqueda`) — panel under the search field, max 860px wide, redesigned from today's `PlaceSearch` + `CandidateCard`:
- Top row: "Buscar en San Andrés:" + category chips (Playas, Restaurantes, Para ver, Tours y cayos, Buceo, Noche) + "Mis guardados · 26".
- Left: results, numbered 1…n (the same numbers appear on the map). Groups: "En tus sitios guardados" then "Google Maps". Each saved result shows where it is used, as chips with the day's color dot ("Opción C · sáb 5 almuerzo"). Last row: dashed "Marcar «{query}» a mano en el mapa".
- Right: preview of the highlighted result — name, category/address, primary action when it is a candidate ("Elegir para «Almuerzo en» del sábado"), "Guardar sitio" or "✓ En tus sitios guardados", **"Nueva actividad el…" as 8 buttons in each day's color** (replaces the `<select>`), **"Agregar como opción de…"** as a list of activities with their day dot (replaces the second `<select>`), "Ver en Google Maps".
- Footer: keyboard hints ("↑ ↓ para moverte · Enter elige · Esc cierra") and "con la tecnología de Google" (required attribution).

**Trip settings** (`viaje`) — centered modal (640px) with scrim:
- Header: "Configuración del viaje", trip title, close.
- Summary tiles: Destino "San Andrés · ADZ", Origen "Bucaramanga · BGA", Fechas "3–10 dic 2026"; link "Editar destino, nombre y fechas" (reuses the Crear viaje form).
- Tabs: **Viajeros** (the two users with their username; note "Los dos ven y editan todo el viaje. Los gastos se dividen entre ellos." — no roles, no invites), **Dinero** (currency, trip cap "Tope del viaje", "Dividir los gastos en partes iguales entre los 2"), **Fechas especiales** (list with day dot, add date + label, "Traer los festivos de Colombia").
- Footer: "Los cambios se guardan solos."

**Account** (`perfil`) — popover under the avatar (320px): name and "Usuario · joseph", "Mis viajes" (current trip with a check, mini day-color bars) + "+ Nuevo viaje", theme segmented (Claro / Oscuro / Sistema), toggle "Travel Agent puede buscar en internet", "Cambiar contraseña", "Cerrar sesión".

**Activity sheet** (`ficha`) — read-only side sheet, 460px, right edge of the map column:
- Header with a 4px bottom border in the item's day color: eyebrow "{Hotel|Vuelo|Actividad|Traslado} · {viernes 4}" in the day color, title, pencil (to edit), close.
- Fields as label/value rows mirroring the editor: flights (Ruta, Aerolínea y vuelo, Fecha, Sale, Llega, Duración), hotels (Hotel, Día, Check-in/Check-out, Estadía, Reserva o código, Teléfono), activities (Qué van a hacer, Sitio, Día, Hora, Categoría, Opción), plus Presupuesto and Gastado when set.
- "Adjuntos · N": 3-column grid of 104px thumbnails — PDF tiles (light page with lines and a red "PDF" tag) and photo tiles; file name under each. Tapping opens the file. Empty state: "Esta actividad no tiene archivos ni fotos."

## Web · Presupuesto y gastos (`Presupuesto.dc.html`)

Separate view; back button "‹ San Andrés, los dos" returns home.

- Title "Presupuesto y gastos", eyebrow "Moneda del viaje · COP · 2 viajeros", actions "Registrar gasto con foto del recibo" and "Exportar a Excel" (green).
- KPI tiles: Tope del viaje (with committed bar), Gastado, Pendiente por confirmar, Proyectado (+ per person).
- "Por día": columns in each day's color — solid = spent, dashed translucent = pending.
- "Por categoría": horizontal bars.
- "Movimientos": table (day dot, concepto, categoría, presupuesto, gastado, soporte) with filters Todos / Gastado / Pendiente; scrolls horizontally on small screens.
- "Exportar a Excel" card: sheets to include (Resumen, Presupuesto por día y categoría, Movimientos, enlaces a recibos), split mode, download `.xlsx` (formulas live, day colors kept).

## Web · Crear viaje (`NuevoViaje.dc.html`)

Shown when the user has no trip, from "+ Nuevo viaje", and (prefilled) from "Editar destino, nombre y fechas".

- Fields: **Destino** (Places autocomplete; detects the airport, e.g. "Aeropuerto ADZ"), **Nombre del viaje** (placeholder "Ej. los dos, luna de miel, con los niños"), **Salen desde** (Places + airport), **Desde / Hasta**.
- Live preview: "{destino}, {nombre}" and the strip of day cards in their colors.
- Buttons "Crear viaje" / "Cancelar". Note: "Viajeros, dinero y fechas especiales los configuras después, junto al título del viaje."

## Web · Inicio de sesión (`Login.dc.html`)

Username and password. Fields "Usuario" (`autocomplete="username"`) and "Contraseña" (`autocomplete="current-password"`, show/hide button), checkbox "Mantener la sesión en este dispositivo", button "Entrar". Note under the form: "¿Olvidaste la contraseña? Pídele a quien administra la app que la restablezca." No sign-up screen. Replaces today's trip-code login and keeps its signed-cookie session.

## iOS (PWA)

The iOS screens are the phone layout of the same web app, installed as a PWA. Below ~600px wide the web app switches from the two-column home to this tab-based layout. Respect safe areas (`env(safe-area-inset-*)`), and keep the tab bar above the home indicator.


Tab bar (5): **Itinerario · Mapa · Travel Agent** (raised accent circle, center) **· Presupuesto · Documentos**. Trip settings: button next to the title. Account: avatar top-right.

- **Itinerario** (`ios/Home.dc.html`): timeline only (no map). Title + settings button, horizontal day strip, day header, rows with badge/rail in the day color, one chip per row. Rows open the detail.
- **Mapa** (`ios/Mapa.dc.html`): full-screen map. Search + avatar on top, day filter chips (dot + "Vie 4"), pins and route in the day color, leg duration pills on the route ("8 min"). **Tapping a pin opens a tooltip**: day-color band, "{Vie 4} · 14:00 – 14:45", title, category/budget, leg from previous stop, buttons "Ver detalle" / "Cómo llegar". The tooltip flips below the pin when there is no room above. Bottom-left: route summary.
- **Detalle** (`ios/Detalle.dc.html`): day-colored hero card (flight shown), "Documentos" list (PDFs, "Disponibles sin conexión"), "Adjuntar PDF" / "Escanear papel", "Fotos" grid with "Cámara" / "Galería", bottom bar with spend and "Preguntar".
- **Travel Agent** (`ios/Asistente.dc.html`): full-screen chat with the same rules as web (step checklist + text summary + "Deshacer"). Shows the multimodal flow: photo of a receipt → spend recorded on the right activity.
- **Presupuesto** (`ios/Presupuesto.dc.html`): spent of cap, pending/free, "Por día / Por categoría", horizontal bars in day colors, "Registrar gasto con foto", ".xlsx" export.

## Travel Agent harness ("app-use")

- **Model:** `gemini-4-neon` (same id on the Gemini API and Vertex AI), called through **Vertex AI** with the server's service account. Thinking level: `MEDIUM` or `LOW` for direct app actions (move an activity, record a spend), `HIGH` only for planning requests — at the default `HIGH` most of the cost is thinking tokens.
- **Context per turn:** built on the server from the database — trip, stops, days, items (with options), places, `route_legs`, budget/expenses — plus UI state from the client: selected day, open overlay, map viewport. Never from the client's copy of the data.
- **Writes apply directly.** Every write goes through the same server actions the UI uses and is logged in `agent_actions` (before/after JSON) so it can be undone individually or as a batch ("Deshacer los 3"). Recommendation: deletions ask for a one-line confirmation in the chat.
- **UI feedback:** the client subscribes to agent actions and highlights touched items (agent chip, pulse ring, map pointer) while the chat is open; the banner with "Deshacer" stays after it closes.

| Group | Tools |
| --- | --- |
| Read | `get_trip`, `get_day(day)`, `list_items(filter)`, `get_budget` |
| Write | `create_item`, `update_item`, `move_item`, `delete_item`, `set_day_transport` |
| Money | `add_expense`, `set_budget`, `export_xlsx` |
| Google | `places_search_text`, `places_details`, `routes_compute` (reads/writes the `route_legs` cache) |
| Files | `read_document`, `read_photo`, `attach_to_item` |
| Interface | `ui_select_day`, `ui_focus_map`, `ui_highlight(item)`, `ui_open(busqueda \| presupuesto \| viaje)` |
| Web | `web_search`, `update_trip_settings`, `undo(action_id)` |

## Data model changes

What is hardcoded today and where it goes (full table in `source/Especificacion.dc.html`):

| Hardcoded today | Where | Becomes |
| --- | --- | --- |
| "San Andrés, los dos" | `Header.tsx`, `App.tsx` (login) | `trips.destination_label` + `trips.name` |
| Trip dates, default day `2026-12-05` | `shared/trip.ts` `TRIP_START/END`, `blankItem` | `trips.start_date`, `trips.end_date`, `trips.dates_follow_flights` |
| BGA / BOG / ADZ, `AIR`, `AirportCode` | `shared/types.ts`, `shared/trip.ts` | `trip_stops(pos, role, place_id, iata, city, lat, lng)` |
| "Llegada a la isla", "Día completo en la isla", "La isla" view | `buildDays`, `facts`, `TripMap`, `derived.tsx` | Derived from the stop with `role = destino` |
| `ISLAND_BOUNDS`, `SEARCH_BOX`, `AREA` | `shared/trip.ts` | `trip_stops.bounds` (Places viewport) |
| Seed flights `vuelo-1…4`, `seedIfNeeded` | `shared/trip.ts`, `server/repo.ts` | Empty trip; flights created by hand, by the agent or from a PDF |
| Special dates (Velitas, Festivo) | `shared/trip.ts` `SPECIAL` | `trip_special_days(date, label)` + imported holidays |
| Day `COLORS` | `shared/trip.ts` | Palette above; optional `day_meta.color` override |
| COP and "los dos" in money fields | `EditorDrawer.tsx`, `shared/util.ts` | `trips.currency`, `trips.budget_cap`, member count |
| One `spent` per item | `items.spent` | `expenses` (many per item, receipt, payer) |
| Trip-code login | `App.tsx`, `api.login` | Username + password, two accounts created on the server: `users` |
| Notes in `meta` | `meta` table | `trips.notes` |
| Single trip | `server/repo.ts`, `/api/trip` | `trips` + `trip_id` on every table |

New tables: `trips`, `trip_stops`, `trip_special_days`, `users` (id, name, username, password_hash — scrypt from `node:crypto`; both users see and edit every trip), `documents` (item_id, kind `pase | voucher | recibo | otro`, file_key, mime, size, extracted JSON), `photos` (item_id, file_key, taken_at, lat, lng, width, height), `expenses`, `chat_threads`, `chat_messages`, `agent_actions`.

Keep persisted keys untranslated (`playa`, `comida`…, `flight/act/hotel`, travel modes).

## Google Cloud setup

Everything lives in the existing Google Cloud project that already has the Places and Routes keys.

**API keys** — separate keys, each restricted:

| Key | Where it lives | Restricted to |
| --- | --- | --- |
| Browser key (`VITE_GOOGLE_MAPS_API_KEY`) | Client bundle (public by nature) | HTTP referrers of the app's domains; Maps JavaScript API + Places API (New) |
| Server key (`GOOGLE_ROUTES_API_KEY`, also used for server-side Places) | Server env only | Server use; Routes API + Places API (New). Never sent to the client. |

Gemini does not use an API key: the server calls Vertex AI with the service account below.

**Service account** — one for the server, with only:

- Storage object admin **on the app's bucket only** (not project-wide).
- Vertex AI user (to call `gemini-4-neon`).

Its key is a server secret (env var or secret file), never committed. If the server later moves into Google Cloud, use the attached service account instead of a key file.

**Cloud Storage bucket** (documents and photos):

- Private: uniform bucket-level access and public access prevention on.
- Region close to where the server runs.
- Object keys: `trips/{tripId}/items/{itemId}/{uuid}.{ext}`, stored in `documents.file_key` / `photos.file_key`.
- Upload: through the server (or a short-lived signed upload URL created by the server). Validate MIME type and size (PDF, JPEG/PNG/HEIC).
- Download: always through a stable app route, `GET /api/files/:id`, which checks the session and redirects to a V4 signed URL valid for a few minutes. Never store or hand out signed URLs in the UI: the PWA service worker caches files under `/api/files/:id`, which never changes, so attachments keep working offline after the signed URL expires.

**Cost guards** — a billing budget with email alerts on the project, and per-API quotas (Places, Routes, Vertex AI) sized for two users, so a looping agent cannot run up the bill.

**Hosting note** — Cloud Run does not fit SQLite (its disk is not persistent). Keep the server where it is today, or use a small Compute Engine VM if everything should be in Google Cloud.

## Suggested build order

1. **Home shell:** tokens and day palette, no navbar, floating buttons, account popover, title settings button, read-only activity sheet, paperclip indicator.
2. **Trip entity:** `trips` + `trip_stops`, remove the hardcoded trip/airports/seed, Crear viaje, trip settings modal (Viajeros, Dinero, Fechas especiales).
3. **Accounts:** `users` table, a CLI script to create the two accounts and reset a password, login with username + password (scrypt hashes), reuse the current signed session cookie.
4. **Attachments:** Cloud Storage bucket and service account (see [Google Cloud setup](#google-cloud-setup)), `documents`/`photos` tables, upload from the editor, `GET /api/files/:id` with signed-URL redirect, thumbnails in the activity sheet.
5. **Budget view:** `expenses`, charts, `.xlsx` export.
6. **Search redesign:** results + preview panel with day-color actions.
7. **Travel Agent:** Vertex AI client for `gemini-4-neon` (thinking level per request type), harness and tools, `agent_actions` with undo, UI highlighting, quotas and budget alerts in place before enabling it.
8. **iOS as a PWA:** phone layout (tab bar, separate map with tooltips), web app manifest and icons, service worker that caches the app shell, the current trip and its attachments for offline use ("Disponibles sin conexión"), camera via `<input type="file" accept="image/*" capture="environment">` ("Cámara") and PDF picker ("Adjuntar PDF"). "Escanear papel" in the PWA means taking a photo of the page; a real document scanner only comes with a native app.

## Sample data and placeholders

The screens use the real trip data from `data/trip.db` (flights, hotels, activities, budgets). These are **illustrative** and must not be hardcoded: leg durations/distances, the agent's lunch choice, attachment names and photos, seat numbers. Placeholders to fill from real data: `[CÓDIGO]`, `[TELÉFONO]`, `[TOTAL]`, `[RESTANTE]`.

## Open questions

- ~~Light theme: derive from the same roles or keep dark only for v1?~~ Decided (2026-12-02): **v1 is dark only.** The account popover's theme control (Claro / Oscuro / Sistema) stays hidden until a light theme is derived from the same roles.
