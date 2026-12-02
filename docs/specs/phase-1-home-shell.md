# Phase 1 — Home shell

- **Status:** draft for review. Do not implement until approved.
- **Branch:** `feat/phase-1-home-shell`, created from `develop`.
- **Design:** [`DESIGN.md`](../design/DESIGN.md) (source of truth), [`source/Main.dc.html`](../design/source/Main.dc.html), [`screens/web-inicio*.png`](../design/screens/).
- **Language:** code, comments, tests and this spec in English; every UI string quoted here is final Spanish copy ([`CLAUDE.md`](../../CLAUDE.md)).

## Goal

Turn today's home (three tabs, an all-days timeline and the map) into the **Web · Inicio** screen of the design ([DESIGN.md → Web · Inicio](../design/DESIGN.md#web--inicio-maindchtml)). Phase 1 changes no data, API or database. Anything the design shows that has no data behind it yet stays hidden until its phase.

## Constraints

- The current app is in use for the trip that runs from 2026-12-03 to 2026-12-10. `develop` is not touched until the user reviews this branch.
- **Client only.** No changes to `server/`, `drizzle/`, `shared/types.ts` or `shared/legacy.ts`, and no new API routes. The only shared change is in `shared/trip.ts`: the day palette and one label helper. The branch can therefore ship mid-trip without a migration, and rolling back means redeploying the previous build.
- **No new dependencies.**
- Run and test against a **copy** of `data/trip.db`, never the live database.

## Decisions (2026-12-02)

| # | Topic | Decision |
|---|---|---|
| 1 | Scope | The whole Web · Inicio screen: single-day timeline, leg rows, route card, map segmented controls, custom zoom, square hotel pins and simple flight rows. Excludes the overlays of later phases. |
| 2 | Timeline | One day at a time. The day strip filters the timeline and the map; "Todo el viaje" only affects the map. |
| 3 | Breakpoint | Two columns down to 861px. At 860px and below, keep today's stacked layout (map on top) until phase 8. |
| 4 | Old tabs | "Sitios guardados" becomes an interim side panel. "Presupuesto" becomes an interim separate screen that hosts today's `BudgetPanel`. |
| 5 | Notes and backup | Move into the trip settings modal. |
| 6 | Trip settings | Minimal modal: summary, "Apuntes del viaje" and "Respaldo". The tabs arrive in phase 2. |
| 7 | Later-phase elements | Hidden until their phase (see [Out of scope](#out-of-scope)). |
| 8 | Theme | Dark only in v1. The open question in `DESIGN.md` is updated accordingly. |
| 9 | Rows | A row's content is a read-only button that opens the sheet. **"Confirmar gasto" survives** as a separate button next to the pencil (9B). |
| 10 | Tests | Unit tests for pure functions and the UI store, plus a manual checklist. No component-test libraries. |

Accepted assumptions:

- `DESIGN.md` and `source/` now agree: no Google sign-in, no roles, no invitations. Some PNGs in `screens/` still show Google; ignore that part of them.
- `overlay` values are English identifiers, not the canvas' `ninguno | agente | …`.
- Clicking a row opens the sheet and selects its pin. The pencil closes the sheet and opens the editor. Esc closes the open overlay.
- The default day is today if it falls within the trip; otherwise it is the first day.
- The itinerary column keeps its own scroll, so the map and the floating buttons stay visible.
- These stay hardcoded until their phase: "San Andrés, los dos", "2 viajeros", "San Andrés · ADZ", "Bucaramanga · BGA", "noches en San Andrés" and the "San Andrés" view label.
- `PlaceSearch` and the place card on the map (`InfoWindow`) are only restyled. Their redesign is phase 6.
- The day footer keeps today's logic; only the label changes to "Presupuesto del día".
- The Google map uses `ColorScheme.DARK`.
- The `live` status reads "Sincronizado". The other statuses keep their text.

## Out of scope

| Element in the design | Phase 1 | Arrives in |
|---|---|---|
| Travel Agent: floating button, chat, banner, agent chips, pulse and pointer, "Travel Agent puede buscar en internet" | not rendered | 7 |
| Search panel with results and preview, "Mis guardados", day-color "Nueva actividad el…" pills | today's dropdown, restyled | 6 |
| "+ Nuevo viaje", "Editar destino, nombre y fechas", the Viajeros / Dinero / Fechas especiales tabs, trip name from data | not rendered / hardcoded | 2 |
| User name and username, avatar initial, "Cambiar contraseña", login with username and password | generic avatar icon; trip-code login unchanged | 3 |
| Theme selector (Claro / Oscuro / Sistema) | not rendered (dark only) | when a light theme exists |
| Paperclip in rows, "Adjuntos" in the sheet | not rendered | 4 |
| Presupuesto view design: KPIs, charts, .xlsx export | interim screen with today's `BudgetPanel` | 5 |
| Phone tab bar layout | today's stacked layout | 8 |

## Layout

- **Above 860px:** `.app` becomes a grid with columns `clamp(400px, 45vw, 620px) minmax(0, 1fr)`.
  - Itinerary column: a fixed block (eyebrow, title, facts, day strip) above the scrolling day (`.scroll`).
  - Map column: the map fills the column, and every control is absolutely positioned inside it ([DESIGN.md → Map column](../design/DESIGN.md#map-column)).
- **At 860px and below:** today's stacked layout (map on top at 42% of the height, itinerary below). Exceptions:
  - The activity sheet and the saved-places panel become full-screen `position: fixed` panels.
  - The account popover spans the width with 16px side margins.
  - The trip modal sits 16px from the top and scrolls internally.
- **Budget screen:** a `position: fixed` full-viewport layer above home. Home stays mounted with `inert`, so the Google map is not reloaded.

## CSS tokens (`src/styles.css`)

Values come from [DESIGN.md → Design tokens](../design/DESIGN.md#design-tokens-arrecife-dark). They are not repeated here.

1. **One dark `:root`.**
   - Replace the three theme blocks (light `:root`, `@media (prefers-color-scheme: dark)` and `:root[data-theme="dark"]`) with a single `:root`.
   - It declares every role in the [Colors](../design/DESIGN.md#colors) table, with those names and values, and sets `color-scheme: dark`.
   - It also declares the elevation from [Shape and elevation](../design/DESIGN.md#shape-and-elevation) as `--shadow-float`, `--shadow-dialog` and `--scrim`.
   - Keep `--display` and `--body`.
2. **Renames** (every usage):

   | Today | Becomes |
   |---|---|
   | `--surface` | `--surface-2` |
   | `--accent-ink` | `--on-accent` |
   | `--shadow` | `--shadow-float` (`--shadow-dialog` on dialogs, sheets and popovers) |
   | `--muted` (today `#8fa7ac`) | `--muted-2`. Sublines (`.where`, `.dtag`, row and tile sublines) then switch to the new `--muted`. |
   | `--sea-1…4` (map fallback background, login background) | `--map-sea` / `--paper` |

   `--land`, `--land-edge`, `--country`, `--country-edge` and `--home` disappear: they only exist inside the blocks being replaced, and nothing reads them.
3. **Hardcoded colors become roles:**
   - `#fff` on a day color → `--on-day`.
   - `#2b8a3e` (status, spent chip, budget bar) → `--ok` / `--ok-bg` / `--ok-fg`.
   - `#b7791f` → `--warn-fg`.
   - `#d6336c` → `--accent`.
   - The white pin border → `--ink`.
   - The hardcoded light palette of `.candcard` → roles that contrast with the background the `InfoWindow` actually renders under `ColorScheme.DARK`. Check it in the browser before choosing the roles: if it stays white, the card keeps dark text (criterion 20).
4. **Typography and shape** follow [Typography](../design/DESIGN.md#typography) and [Shape and elevation](../design/DESIGN.md#shape-and-elevation): h1 38px, day number 58px, eyebrows, `tabular-nums`, radii, 56px floating buttons, 50px avatar and touch targets of at least 44px.
5. **Removed classes:** `.tabs`, `.foot`, `.dayfilter`.

**Day palette (`shared/trip.ts`).** The exported `DAY_COLORS` replaces `COLORS` (10 colors). It holds the 8 colors of [Day palette](../design/DESIGN.md#day-palette) in order. `buildDays` keeps assigning colors by position (`i % DAY_COLORS.length`).

## UI state (`src/state/ui.ts`)

```ts
export type Overlay = "none" | "trip" | "account" | "sheet" | "saved";

interface UI {
  // Unchanged: sel, selFrom, selN, hot, editor, candidate, pick, camera, view, error and their actions.

  screen: "home" | "budget";
  /** Day shown in the timeline. null only until Shell sets the default (readers use useSelectedDay). */
  day: string | null;
  /** The map shows the selected day or the whole trip. */
  mapScope: "day" | "trip";
  overlay: Overlay;
  /** Item shown in the read-only sheet; set only while overlay === "sheet". */
  sheetId: string | null;

  setScreen(s: UI["screen"]): void;
  /** Day strip: shows the day in the timeline and on the map (mapScope = "day"), and closes the sheet. */
  selectDay(day: string): void;
  /** If the item has no row on the current day, shows its first day. Keeps mapScope. */
  reveal(it: Pick<Item, "kind" | "day" | "endDay">): void;
  setMapScope(s: UI["mapScope"]): void;
  /** Opens trip, account or saved; calling it with the one already open closes it. */
  toggleOverlay(o: "trip" | "account" | "saved"): void;
  openSheet(id: string): void;
  closeOverlay(): void;
  /** Now also: overlay = "none", screen = "home", reveal(item). The keepTab parameter is gone. */
  openEditor(item: Item, isNew: boolean): void;
}
```

- **Initial values:** `screen: "home"`, `day: null`, `mapScope: "day"`, `overlay: "none"`, `sheetId: null`.
- **Removed:** `tab`, `setTab`, `mapDay`, `setMapDay`, `scrollDay`, `goDay`, and the `keepTab` parameter of `openEditor`. `select` no longer changes tabs.
- **Camera offset:**
  - `focus()` accepts an optional `padRight` (pixels of the map hidden on the right). `CameraController` applies it as extra right padding for bounds, and as a horizontal offset for points.
  - On the two-column layout, a row click passes the sheet width, so the item's pin lands in the visible part of the map and not under the sheet.
  - `focusItem` forwards the value.
- **Invariants:**
  - At most one overlay is open ([DESIGN.md → Overlays](../design/DESIGN.md#overlays)).
  - `sheetId !== null` if and only if `overlay === "sheet"`.
  - Opening the editor closes any overlay.
- **Default day.** `Shell` sets `day` to `defaultDay(days, today)` when `day` is `null`, or when it is no longer one of the trip's days (for example, after an edit shrinks the trip). `useSelectedDay()` (in `src/api/derived.tsx`) returns the same fallback, so the first render never sees `null`.
- **Who calls `reveal`:**
  - map pin and flight-arc clicks, before `select(id, "map")`
  - the "use" chips in `SavedPlaces`
  - `EditorDrawer` after a successful save, so that an item moved to another day is shown
  - `openEditor`, internally
- **Map day filter.** `useMapDay()` in `TripMap.tsx` returns the selected day when `mapScope === "day"`, and `null` (all days) when it is `"trip"`. The drawing rules are today's `onDay` filter.

## Pure helpers

**New file: `src/lib/home.ts`**

| Function | Rule |
|---|---|
| `defaultDay(days: string[], today: string): string` | Today if it falls between the first and last day; otherwise the first day. |
| `showsOn(it, day): boolean` | True when the item has a row on that day: its own day, a hotel's check-out day (`endDay`), or a continuation day of a multi-day activity (`continuesOn`). |
| `badgeOf(entry, nums, places)` | Badge of a timeline row; see [Rows](#rows). |
| `fmtDist(m: number): string` | Under 1,000 m: meters rounded to 10 ("610 m"). Under 10 km: km with one decimal and a comma ("4,1 km"). Otherwise whole km ("14 km"). |
| `legLabel(leg: RouteLeg, mode: TravelMode): string` | `{fmtDur(minutes)} {mode phrase} · {fmtDist}`, with minutes = `max(1, round(durationS / 60))`. Mode phrases: WALK "a pie", DRIVE "en carro", TWO_WHEELER "en moto", BICYCLE "en bici", TRANSIT "en bus". Example: "8 min a pie · 600 m". |
| `routeSummary(day, legs, routes, dayItems): { title, sub }` | See [Map column](#map-column). |
| `savedLabel(unassigned: number, total: number): Fact` | Examples: `["", "9", " sitios guardados sin asignar"]`, `["", "1", " sitio guardado sin asignar"]`, `["", "26", " sitios guardados"]`. When both are 0: `["", "", "Sitios guardados"]`. |
| `sheetHeader(it, day): { kind, when, title }` and `sheetFields(it, data): { label, value, href? }[]` | See [Activity sheet](#activity-sheet). |

**Changed: `src/lib/itinerary.ts`**

- `facts()` drops the budget, spent and unassigned facts. The unassigned count becomes its own button. The nights fact reads `["", "6", " noches en San Andrés"]` (today: "noches y N h en la isla").
- `dayLegs()` adds `after: string` to each `Leg`: the key of the timeline row where the leg starts. The keys are those `Timeline` already uses:
  - flight: `it.id`
  - hotel check-in: `` `${it.id}:in` ``
  - hotel check-out: `` `${it.id}:out` ``
  - activity: `it.id`

**Changed: `shared/trip.ts`**

- `DAY_COLORS` replaces `COLORS`.
- New `shortRangeLabel(days)`, with fixed Spanish month abbreviations: "3–10 dic 2026", "28 nov – 3 dic 2026", "28 dic 2026 – 3 ene 2027" and, for a single day, "5 dic 2026".

## Components and files

| File | Change |
|---|---|
| `src/styles.css` | Tokens; restyle of header, day strip, timeline, map controls, menus, editor and search dropdown; new classes for the sheet, popover, modal, floating buttons and budget screen; removed classes listed above. |
| `shared/trip.ts` | `DAY_COLORS`, `shortRangeLabel`. |
| `src/lib/itinerary.ts` | `facts`, `Leg.after`. |
| `src/lib/home.ts` (new) | Helpers above. |
| `src/state/ui.ts` | See [UI state](#ui-state-srcstateuits). |
| `src/api/derived.tsx` | `useSelectedDay()`; `focusItem` forwards `padRight`. |
| `src/api/client.ts` | `api.logout()` → `POST /api/logout` (the route already exists). |
| `src/App.tsx` | `Shell`: no tabs, no footer link; default-day effect; global Esc → `closeOverlay`; status "Sincronizado"; mounts `TripSettings` and `BudgetScreen`. `Login` is unchanged apart from the tokens. |
| `src/components/Header.tsx` | Eyebrow, settings button, fact chips and saved-places button, day strip selection. |
| `src/components/Timeline.tsx` | Single day, row anatomy, badges, leg rows, confirm-spend button; the `scrollDay` effect goes away (scroll resets to the top on day change). |
| `src/components/Budget.tsx` | Export `ConfirmSpend` (reuses `AmountForm`). `BudgetRow` calls `openEditor(item, false)`. |
| `src/components/ActivitySheet.tsx` (new) | Read-only sheet. |
| `src/components/SavedPanel.tsx` (new) | Sheet frame around today's `SavedPlaces`. |
| `src/components/AccountPopover.tsx` (new) | Account popover. |
| `src/components/TripSettings.tsx` (new) | Modal hosting `NotesBox` and `BackupModal`. |
| `src/components/BudgetScreen.tsx` (new) | Interim Presupuesto screen. |
| `src/components/map/TripMap.tsx` | Control layout, day scope, view labels, pin shapes, light flight arcs, `ColorScheme.DARK`, no `zoomControl`; mounts the sheet, the saved-places panel and the popover. |
| `src/components/map/MapControls.tsx` (new) | `RouteCard` and `FloatingButtons` (Presupuesto + zoom). |
| `src/components/icons.tsx` | Stroke icons `sliders`, `chart`, `user`, `back` and `minus` (paths from `Main.dc.html` and `Presupuesto.dc.html` where they exist). |
| `src/components/EditorDrawer.tsx` | `reveal(item)` after a successful save; colors come from roles. |
| `src/components/SavedPlaces.tsx` | Its "use" chips call `reveal(item)` before `select(id, "map")`; nothing else changes. || `src/lib/home.test.ts`, `src/state/ui.test.ts` (new); `src/lib/itinerary.test.ts` | See [Tests](#tests). |

Unchanged apart from CSS: `NotesBox.tsx`, `BackupModal.tsx`, `PlaceSearch.tsx`, `TransportMenu.tsx`, `OptionTarget.tsx`.

## Behaviour

### Itinerary column

The base is [DESIGN.md → Itinerary column](../design/DESIGN.md#itinerary-column). This section covers only what differs from it or makes it precise.

- **Eyebrow:**
  - Left: `{rangeLabel(days)} · {N} días · 2 viajeros` ("1 día" when N = 1).
  - Right: the status (`role="status"`), with a dot in `--ok`, `--warn-fg` or `--accent`.
- **Title:** "San Andrés, <em>los dos</em>" plus a 44px settings button.
  - Sliders icon, `aria-label="Configurar el viaje"`, the same `title`, and `aria-expanded`.
  - It calls `toggleOverlay("trip")`.
- **Facts:**
  - Pill chips (`--surface-3`) from `facts()`.
  - Then a dashed pill button with `savedLabel(unassigned, total)` that calls `toggleOverlay("saved")`.
- **Day strip:**
  - The selected card is filled with its day color and uses `--on-day` text.
  - Each card has `aria-pressed` and `aria-label="Ir al {weekday} {n}"`.
  - A click calls `selectDay(d)`, then `focusDay`.
  - Cards stay drop targets (`day:` droppables), as today.
- **Day header:** 58px number in the day color, weekday, tag (`--muted`), the transport button and the dashed "Agregar" button. It is no longer sticky.
- **Day footer:** "Presupuesto del día" replaces "Presupuesto". "Gastado" and "Gastado (por confirmar)" are unchanged, and the footer stays hidden when there is nothing to show.
- **Empty day:** today's text, "Nada planeado todavía. Arrastra aquí un sitio guardado."; the day section stays a drop target.

### Rows

**Grid:** `56px 34px minmax(0, 1fr) 36px`, column gap 12px. The columns are:

| Column | Content |
|---|---|
| Time | Start time in bold. Below it, in `--muted-2`: the activity's end time, or the flight's arrival time with "(+1)" when it lands the next day. |
| Rail | 30px badge and a 2px line in the day color at 50% opacity. |
| Content | **One `<button>` that opens the sheet**, with no interactive elements inside: pre-label, title, subline, chips. |
| Actions | Pencil (`aria-label="Editar {title}"`); below it, the confirm-spend button when it applies. |

**Badges** (`badgeOf`). "Filled" means day-color background with `--on-day` content. "Hollow" means `--paper` background with a 2px dashed day-color border and day-color content.

| Row | Badge |
|---|---|
| Flight | filled, plane icon |
| Hotel, check-in and check-out | filled, bed icon (check-out is hollow today) |
| Activity with a place | filled, trip number (`numbering`); an approximate place keeps the dashed outline |
| Activity without a place, `cat = "traslado"` | filled, car icon |
| Activity without a place, with options | hollow, "?" |
| Other activity without a place | hollow, empty |
| Continuation of a multi-day activity | hollow, trip number if it has a place, otherwise empty |

**Text.** The pre-label uses the day color, 11px, 700 weight, uppercase via CSS.

| Row | Pre-label | Title | Subline |
|---|---|---|---|
| Flight | — | `{from} → {to}`, plus ` · {airline}` when set | `En el aire {dur}` |
| Hotel check-in | Llegada | title, else place name, else "Hotel" | `{n} noche(s) · salen el {weekday} {n}[ a las {end}]` |
| Hotel check-out | Salida | same | `Check-out · llegaron el {weekday} {n}` |
| Activity | — | title, else "Sin título" | Place name (plus today's "aprox." tag). For a multi-day activity, append `{N} días · hasta el {weekday} {n}[ a las {end}]`, joined with " · ". With no place but options: "Por decidir". |
| Continuation, middle day | Continúa | title | `Día {k} de {N} · empezó el {weekday} {n}` |
| Continuation, last day | Termina | title | `Empezó el {weekday} {n}` |

**Chips.** All chips are `<span>`; none is interactive.

- Category, on activities only: `--surface-3` background, `--ink-2` text.
- Money, only on the row that carries the amounts (flight, hotel check-in, the activity's first day):
  - `Gastado $ X` (`--ok-bg` / `--ok-fg`) when `spent` is set;
  - otherwise `Presupuesto $ X` when `cost` is set.
- Options that were not chosen: dashed day-color border, `{letter} {place name}`.
- What moves out of rows into the sheet: reservation, phone, link and notes, plus the clickable option chips. Inline budget editing goes away: use the editor or the Presupuesto screen.

**Confirm spend (9B):**

- Shown on an item's main row when `cost > 0` and `spent == null`.
- A 36px icon button under the pencil: check icon in `--ok`, `aria-label="Confirmar gasto de {title}"`, `title="Confirmar gasto"`, `aria-expanded`.
- It toggles today's amount form (`ConfirmSpend`), rendered below the content button in the content column. The form keeps today's behavior:
  - label "Gasto real en pesos"
  - prefilled with the budget
  - submit button "Confirmar"
  - Enter saves; Esc cancels
- Saving calls the existing `setMoney(id, { spent })`.

**States:**

- Hover: today's `.hot`.
- When the row's item is selected (`sel`), its content button gets a `--surface-2` background and an inset 1px ring in the day color.
- A row click runs `select(id, "list")`, `focusItem` (with `padRight` set to the sheet width on the two-column layout), then `openSheet(id)`.
- The pencil closes the sheet, then opens the editor.

**Leg rows:**

- One per leg from `dayLegs(list, places, day, transport)` that has a mode **and** route data from `useRoutes`. Legs without a mode, or with no route found, get no row.
- Placed right after the row named by `leg.after`. When that row is not on the day (a flight that lands after midnight), the leg goes before the first row.
- Look: an 8px ring (2px day-color border) in the rail column, and the text `legLabel` at 12px in `--muted-2`.
- `useRoutes` receives the same legs as the map's `DayRoute`, so React Query shares the cached result and the timeline adds **no** Routes API calls.
- Flight layover rows keep today's text and take the same style.

### Activity sheet

The base is [DESIGN.md → Overlays → Activity sheet](../design/DESIGN.md#overlays); there is no "Adjuntos" section in phase 1.

- **Container:** `<aside role="dialog" aria-label="Detalle de {title}">`, with the size and position given in DESIGN.md. It is drawn above the search box, avatar and floating buttons.
- **Header** (`sheetHeader`), with a 4px bottom border in the day color:
  - Eyebrow `{Vuelo|Hotel|Actividad|Traslado} · {weekday} {n}` in the color of the item's day. "Traslado" means an activity with `cat = "traslado"`.
  - Title (22px display font): the row title.
  - Pencil (`aria-label="Editar"`) and close (`aria-label="Cerrar"`).
- **Fields** (`sheetFields`): label and value rows, with the label column 130px wide in `--muted-2`. **Empty values are omitted.**

| Kind | Fields, in order |
|---|---|
| Flight | Ruta (`{from} → {to}`), Aerolínea y vuelo, Fecha (`{weekday} {n}`), Sale, Llega (with "(+1)" when it lands the next day), Duración |
| Hotel | Hotel, Sitio (the place name, only when it differs from the title), Día (`{weekday} {n}`), Check-in, Check-out (`{weekday} {n} a las {end}`), Estadía (`{n} noche(s)`) |
| Activity | Qué van a hacer, Sitio (plus " · ubicación aproximada" when approximate), Día (`{weekday} {n}`, or `{weekday} {n} al {weekday} {n}`), Hora (`{time}` or `{time} a {end}`), Categoría, Opciones (`A Pollo kikiriki · B Restaurante Sol y Sombra (elegida)`) |
| All kinds, after the above | Reserva o código, Teléfono, Presupuesto, Gastado, Comentarios (keeps line breaks), Enlace ("Abrir enlace" in a new tab, only when `safeUrl` accepts it) |

### Map column

The base is [DESIGN.md → Map column](../design/DESIGN.md#map-column).

- **Search:** today's `PlaceSearch`, placed and styled as in the design. The dropdown behaves as today.
- **Avatar:** as in the design, except for a `--surface-3` background and a generic `user` icon instead of the initial.
  - `aria-label="Tu cuenta"` and `aria-expanded`.
  - It calls `toggleOverlay("account")`.
- **Controls row** under the search box (it wraps):
  - **Day scope** group (`role="group"`, `aria-label="Días en el mapa"`):
    - `{Dow} {n}` of the selected day: filled with the day color when `mapScope = "day"`. A click runs `setMapScope("day")`, then `focusDay`.
    - "Todo el viaje": filled `--ink` with `--paper` text when active. A click runs `setMapScope("trip")` and leaves the camera where it is.
    - Both buttons use `aria-pressed`.
  - **View** group (`aria-label="Vista del mapa"`): "San Andrés" / "Vuelos" (today "La isla" / "Los vuelos"). They keep today's `setView`. The active button is `--ink` with `--paper` text.
- **Pins:**
  - Activity: a circle in the day color with an `--ink` border and the number in `--on-day`.
  - Hotel: same size, as a rounded square with the bed icon.
  - Options, saved places and the candidate: today's shapes, using roles.
  - Flight arcs: light dashed lines instead of the day color.
  - Airport labels: unchanged, using roles.
- **Google map:** `colorScheme={ColorScheme.DARK}`; `zoomControl` removed.
- **Route card** (bottom left, as in the design). Shown only when `mapScope = "day"`: a dot in the day color, then the `title` and `sub` from `routeSummary`.

  | Case | `title` | `sub` |
  |---|---|---|
  | Legs, some with route data | `Ruta del {weekday} {n}` | `{legs + 1} paradas · {fmtDist(sum)} {phrases}`; phrases are the distinct mode phrases in leg order joined with ", " and a final " y " (e.g. "5 paradas · 9,8 km en carro y a pie") |
  | Legs, none with route data | `Ruta del {weekday} {n}` | `{legs + 1} paradas · sin transporte elegido` |
  | No legs, but flights that day | `Vuelos del {weekday} {n}` | the airport chain, e.g. "ADZ → BOG → BGA" |
  | No legs, no flights | `{Weekday} {n}` | "Sin lugares en el mapa" if the day has items; "Día libre" otherwise |

- **Floating column** (bottom right, as in the design):
  - Presupuesto: `aria-label="Presupuesto"` and `title="Presupuesto"`. It calls `setScreen("budget")`.
  - Zoom: "+" (`aria-label="Acercar"`) and "−" (`aria-label="Alejar"`) change the zoom by ±1 with `useMap()`. Hidden when Google Maps is not configured.
  - There is no Travel Agent button.
- **Pick bar** ("Toca el mapa para ubicar…"): moves below the controls row.

### Overlays

- **General:**
  - One overlay at a time; each is `role="dialog"` with an `aria-label`.
  - Esc closes it. The global Esc listener ignores events that a component already stopped, such as the amount form.
  - On open, focus moves to the close button; on close, it returns to the trigger.
- **Account** (`account`): the popover from the design, with this content:
  1. Eyebrow "Mis viajes" and a close button "×" (`aria-label="Cerrar"`).
  2. Current-trip card, not interactive:
     - four mini bars in the first four day colors
     - "San Andrés, los dos"
     - `shortRangeLabel(days)`, e.g. "3–10 dic 2026"
     - a check icon in `--ok`
  3. "Cerrar sesión", only when the session reports `authRequired`. It calls `api.logout()`, then refetches `["session"]`, which shows the trip-code login.

  It also closes on an outside click or when the avatar is pressed again.
- **Trip settings** (`trip`): the modal from the design, over a `--scrim` that closes it on click, with this content:
  1. Eyebrow "Configuración del viaje", h2 "San Andrés, <em>los dos</em>" and a close button.
  2. Three summary tiles:
     - Destino: "San Andrés · ADZ"
     - Origen: "Bucaramanga · BGA"
     - Fechas: `shortRangeLabel(days)`
  3. "Apuntes del viaje": today's `NotesBox`, with debounced autosave.
  4. "Respaldo": a button "Copiar o cargar el itinerario" that opens today's `BackupModal` above the modal.
  5. Footer: "Los cambios se guardan solos."

  There is no "Editar destino, nombre y fechas" link and no tabs.
- **Saved places** (`saved`):
  - Same frame as the sheet, with the title "Sitios guardados" and a close button.
  - The body is today's `SavedPlaces`, unchanged.
  - Dragging a card onto a day card still creates the activity, because `DragLayer` wraps the whole app.

### Budget screen

- **Layer:** fixed full-viewport, `--paper` background.
- **Header:**
  - back pill "‹ San Andrés, los dos" (as in `Presupuesto.dc.html`) that calls `setScreen("home")`
  - eyebrow "Moneda del viaje · COP · 2 viajeros"
  - h1 "Presupuesto y gastos"
- **Body:** today's `BudgetPanel`, max width 720px.
- **Opening an item:** clicking an item title returns to home, shows that item's day and opens the editor.
- **Known limitation:** the browser back button is not wired to this screen; phase 5 can add it.

## Acceptance criteria

**Global**

1. `npm run typecheck`, `npm test` and `npm run build` pass.
2. `git diff develop --stat` shows no changes under `server/`, `drizzle/`, `shared/types.ts` or `shared/legacy.ts`, and `package.json` gains no dependencies.
3. `src/styles.css` has exactly one `:root` block, with no `prefers-color-scheme` and no `data-theme`. Every hex color literal in the file is inside that block.
4. Every role in [DESIGN.md → Colors](../design/DESIGN.md#colors) is declared in `:root` with its documented value.
5. The app is dark whether the operating system is in light or dark mode.
6. No tab bar is rendered, and the old footer link "Respaldo: copiar o cargar el itinerario" is gone.

**Header**

7. The eyebrow reads `{range} · {N} días · 2 viajeros`, and the status reads "Sincronizado" with a green dot while the SSE stream is live.
8. Facts show no budget or spent amounts, and the nights fact reads "{n} noches en San Andrés".
9. The saved-places button shows the label from `savedLabel` and opens the saved-places panel.
10. Day cards follow `DAY_COLORS` in order, cycling after 8. The selected card is filled. Clicking a card shows that day in the timeline and frames it on the map with `mapScope = "day"`.

**Timeline**

11. Only the selected day's rows are rendered. On load, the selected day is today when it falls within the trip, and the first day otherwise.
12. Badges follow the badge table. Check at least: a flight, a hotel check-in and check-out, a numbered activity, a transfer without a place, an undecided activity and a multi-day continuation.
13. Inside `.rows`, no button or link is nested in the content button: the selector `button button, button a` matches 0 elements.
14. Clicking a row opens its sheet, rings the row and highlights its pin. At 1440px the pin stays visible to the left of the sheet. Pressing the pencil closes the sheet and opens the editor.
15. A day with a transport mode shows leg rows such as "8 min a pie · 600 m" after their origin row. The number of `/api/routes` requests does not increase compared with `develop` for the same actions.
16. The confirm-spend button appears only when a budget is set and no spend is recorded. Enter saves, and the row's chip becomes "Gastado $ …" in green. Esc cancels without saving.
17. The future-day footer reads "Presupuesto del día". Dropping a saved place onto a day card opens the editor for a new activity on that day.

**Sheet**

18. The sheet's fields follow the sheet table, with empty values omitted. "Abrir enlace" opens in a new tab. There is no "Adjuntos" section.
19. The sheet closes with "×" or Esc.

**Map**

20. The map uses Google's dark scheme, and the place card (`InfoWindow`) is legible on it.
21. The day button shows `{Dow} {n}` filled with the day's color. "Todo el viaje" shows pins and routes for every day. Selecting a day card returns the map to day scope.
22. "San Andrés" and "Vuelos" frame the island and the flight route, as "La isla" and "Los vuelos" do today.
23. Hotel pins are rounded squares. Activity pins are day-colored circles whose numbers match the timeline. Flight arcs are light and dashed.
24. The route card shows the text from the route-card table in all four cases, and is hidden when the map shows the whole trip.
25. "+" and "−" change the zoom by 1, and Google's own zoom control is not shown.
26. No Travel Agent control appears anywhere.

**Overlays**

27. At most one overlay is open at a time: opening the account popover while the trip modal is open closes the modal. Esc closes the open overlay, a scrim click closes the modal, and an outside click closes the popover.
28. Account popover:
    - It shows the current trip with mini bars and "3–10 dic 2026" (that is, the real range).
    - It shows no name, no theme selector, no "+ Nuevo viaje", no "Cambiar contraseña" and no internet toggle.
    - "Cerrar sesión" appears only when `TRIP_CODE` is set, and it leads to the code login.
29. Trip settings:
    - It shows the three summary tiles.
    - "Apuntes del viaje" saves without a button: the text is still there after a reload.
    - "Respaldo" opens the backup modal.
    - There are no tabs and no "Editar destino…" link.
30. In the saved-places panel, searching, filtering, deleting, assigning, "Agregar como opción a…" and dragging all work as in today's tab.

**Budget**

31. The Presupuesto button opens the budget screen. The back pill returns home on the same day, and the map keeps its zoom and center, so it was not reloaded.
32. Clicking an item title in `BudgetPanel` opens the editor on home, with that item's day shown.

**Layout and accessibility**

33. At 1024px there are two columns. At 860px and below, the stacked layout applies with full-screen sheets, and every control stays reachable.
34. Day cards, the settings button, the floating buttons and the avatar are at least 44×44px.
35. Each overlay trigger has `aria-expanded`. Focus goes to the close button when an overlay opens and returns to the trigger when it closes.

## Tests

**New: `src/lib/home.test.ts`** (Vitest, node environment, like the existing tests)

- `defaultDay`: before, during and after the trip.
- `showsOn`: an item's own day; a hotel's check-out day; a middle and the last day of a multi-day activity; false on other days; a flight shows only on its departure day.
- `badgeOf`: one case per row of the badge table.
- `fmtDist`: `612 → "610 m"`, `4100 → "4,1 km"`, `14300 → "14 km"`.
- `legLabel`: WALK 480 s / 600 m → "8 min a pie · 600 m"; DRIVE uses "en carro"; a duration under one minute shows "1 min".
- `routeSummary`: the four cases of the route-card table, plus a mix of two modes.
- `savedLabel`: 9/26, 1/26, 0/26, 0/1, 0/0.
- `sheetHeader` / `sheetFields`:
  - a flight that lands the next day
  - a hotel whose place name differs from its title
  - a multi-day activity with options and a chosen place
  - empty fields omitted
  - an `href` for a valid link and none for `javascript:`
- `shortRangeLabel`: same month, across months, across years, single day.
- `buildDays`: day `i` gets `DAY_COLORS[i % 8]`, so the 9th day reuses the first color.

**New: `src/state/ui.test.ts`** (a Zustand store runs in node)

- `toggleOverlay` keeps a single overlay open, and toggling the open one closes it.
- `openSheet` / `closeOverlay` keep `sheetId` consistent.
- `selectDay` sets `day`, sets `mapScope = "day"` and closes the sheet.
- `reveal` keeps the day when the item shows on it, and switches to `it.day` otherwise. Cases: a hotel on its check-out day, and a multi-day continuation.
- `openEditor` closes any overlay, sets `screen = "home"` and reveals the item.

**Updated: `src/lib/itinerary.test.ts`**

- `facts`: the expectations for the nights text and for the removed budget, spent and unassigned facts.
- `dayLegs`: the `after` keys for a flight arrival, a hotel check-in and check-out, and an activity.

**Manual checklist**

Run `npm run dev` with `DATABASE_PATH` pointing to a copy of `data/trip.db`. Check criteria 5, 7, 10, 14–17, 20–25 and 27–35 in Chrome at 1440px, 1024px and 390px. Compare against `screens/web-inicio.png`, `web-inicio-ficha.png` and `web-inicio-perfil.png`; in `web-inicio-perfil.png`, ignore the identity row and the theme control.

## Implementation order

1. Tokens, `DAY_COLORS`, `shortRangeLabel`, the `src/lib/home.ts` helpers and their tests → `npm test`, `npm run typecheck`.
2. `ui.ts` and `ui.test.ts`; update the callers that used the removed fields → typecheck.
3. Header and Timeline (rows, legs, confirm spend) → browser check at 1440px.
4. Map column (controls, pins, route card, floating buttons, dark scheme) → browser check.
5. Overlays (sheet, saved-places panel, account, trip settings) and Esc/focus handling → browser check.
6. Budget screen → browser check.
7. Full acceptance pass at the three widths and `npm run build` → hand back for review. No merge into `develop` without the user's approval.

## Notes for the reviewer

These are choices this spec makes that were not asked explicitly; veto any of them.

- **Pin click:** clicking a pin on the map selects the item and shows its row, but does not open the sheet, so the map stays visible.
- **Day cards and scope:** choosing a day card while the map shows the whole trip switches the map back to that day.
- **Day cards and the sheet:** choosing a day card closes the sheet.
- **Hotel check-out badge:** it becomes filled, as in the design; today it is hollow.
- **Flight title:** flight rows and the sheet use `{from} → {to} · {airline}`, so the stored flight title (e.g. "Vuelo a Bogotá") is no longer shown.
- **"Confirmar gasto" button (9B):** the spec makes it an icon with a tooltip. Phones show no tooltips, and today the text "Confirmar gasto" is visible. The alternative is a small text button "Confirmar gasto" under the content, which loses the "next to the pencil" placement.

There is also some dead code I noticed and did not touch: the `.seed` and `.ov-note` classes in `styles.css`.
