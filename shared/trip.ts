import type { AirportCode, Cat, Item, ItemKind, TravelMode } from "./types.js";

export interface DayInfo {
  d: string;
  dow: string;
  long: string;
  n: number;
  /** Lowercase month name ("diciembre"). */
  month: string;
  tag: string;
  c: string;
}

/** Default dates (those of the initial flights); the actual days come from the flights and activities. */
export const TRIP_START = "2026-12-04";
export const TRIP_END = "2026-12-09";
/** Maximum number of days the trip can span (prevents a mistyped year from creating hundreds of days). */
export const MAX_TRIP_DAYS = 60;

const DOW = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const DOW_LONG = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** Day palette ("Arrecife"), assigned by the day's position in the trip and cycling every 8 days. */
export const DAY_COLORS = ["#8b6cff", "#ff7a45", "#ff5c8a", "#e0a43a", "#3dbb6a", "#4c9bff", "#22b8c9", "#c77dff"];
const MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** Special dates prepended to the day label when they fall within the trip. */
const SPECIAL: Record<string, string> = {
  "2026-12-07": "Día de las Velitas",
  "2026-12-08": "Festivo",
};

const utc = (d: string) => {
  const [y, m, dd] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd));
};
const iso = (t: Date) => t.toISOString().slice(0, 10);

/** A real YYYY-MM-DD date (rejects 2026-02-31) within a reasonable range of years. */
export function isDay(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const y = Number(s.slice(0, 4));
  return y >= 2000 && y <= 2100 && iso(utc(s)) === s;
}

export const addDays = (d: string, n: number) => {
  const t = utc(d);
  t.setUTCDate(t.getUTCDate() + n);
  return iso(t);
};

/** Days between two dates (b − a). */
export const dayDiff = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / 864e5);

/** All the dates each itinerary item occupies (hotels also their check-out day). */
export const itemDays = (items: Pick<Item, "day" | "endDay">[]) => items.flatMap((it) => (it.endDay ? [it.day, it.endDay] : [it.day]));

export const KIND_LABEL: Record<ItemKind, string> = { flight: "Vuelo", hotel: "Hotel", act: "Actividad" };

export const MODE_LABEL: Record<TravelMode, string> = { WALK: "A pie", DRIVE: "Carro o taxi", TWO_WHEELER: "Moto", BICYCLE: "Bicicleta", TRANSIT: "Bus" };

/** How many days a set of dates spans (from first to last, inclusive). */
export function spanOf(days: string[]): number {
  const v = days.filter(isDay).sort();
  return v.length ? dayDiff(v[0], v[v.length - 1]) + 1 : 0;
}

/** Basic info for any date (no label and a neutral color). */
export function dayInfo(d: string, c = "#868e96", tag = ""): DayInfo {
  const t = utc(d);
  return { d, dow: DOW[t.getUTCDay()], long: DOW_LONG[t.getUTCDay()], n: t.getUTCDate(), month: MONTHS[t.getUTCMonth()], tag, c };
}

const partOfDay = (time: string) => (!time ? "" : time >= "18:00" ? " en la noche" : time >= "12:00" ? " en la tarde" : " en la mañana");

/**
 * Trip days: from the first to the last day with a flight or an activity (no gaps),
 * colored by position and labeled based on the flights.
 */
export function buildDays(items: Item[]): DayInfo[] {
  const used = itemDays(items).filter(isDay).sort();
  const first = used[0] ?? TRIP_START;
  const last = used.length ? used[used.length - 1] : TRIP_END;
  const span = Math.min(dayDiff(first, last) + 1, MAX_TRIP_DAYS);

  const flights = items
    .filter((f) => f.kind === "flight" && isDay(f.day))
    .sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time));
  const arrive = flights.find((f) => f.to === "ADZ");
  const leave = [...flights].reverse().find((f) => f.from === "ADZ");
  const home = flights[0];
  const back = flights[flights.length - 1];

  const flightTag = (d: string): string => {
    if (arrive?.day === d) return "Llegada a la isla";
    if (leave?.day === d) return "Vuelo de regreso" + partOfDay(leave.time);
    if (home?.day === d && home !== arrive) return "Salida de " + (airport(home.from)?.city ?? home.from);
    if (back?.day === d && back !== leave) return "De vuelta en " + (airport(back.to)?.city ?? back.to);
    if (arrive && leave && d > arrive.day && d < leave.day) return "Día completo en la isla";
    return "";
  };

  return Array.from({ length: span }, (_, i) => {
    const d = addDays(first, i);
    const ft = flightTag(d);
    const sp = SPECIAL[d];
    const tag = sp && ft && ft !== "Día completo en la isla" ? `${sp} · ${ft[0].toLowerCase()}${ft.slice(1)}` : sp || ft;
    return dayInfo(d, DAY_COLORS[i % DAY_COLORS.length], tag);
  });
}

/** Date range label (UI text), e.g. "4 al 9 de diciembre de 2026", "28 de noviembre al 3 de diciembre de 2026"… */
export function rangeLabel(days: DayInfo[]): string {
  if (!days.length) return "";
  const a = days[0],
    b = days[days.length - 1];
  const ya = a.d.slice(0, 4),
    yb = b.d.slice(0, 4);
  if (a.d === b.d) return `${a.n} de ${a.month} de ${ya}`;
  if (ya !== yb) return `${a.n} de ${a.month} de ${ya} al ${b.n} de ${b.month} de ${yb}`;
  if (a.month !== b.month) return `${a.n} de ${a.month} al ${b.n} de ${b.month} de ${yb}`;
  return `${a.n} al ${b.n} de ${b.month} de ${yb}`;
}

/** Short date range label (UI text): "3–10 dic 2026", "28 nov – 3 dic 2026", "28 dic 2026 – 3 ene 2027", "5 dic 2026". */
export function shortRangeLabel(days: Pick<DayInfo, "d">[]): string {
  if (!days.length) return "";
  const [ya, ma, da] = days[0].d.split("-").map(Number);
  const [yb, mb, db] = days[days.length - 1].d.split("-").map(Number);
  const a = `${da} ${MONTHS_SHORT[ma - 1]}`,
    b = `${db} ${MONTHS_SHORT[mb - 1]}`;
  if (ya !== yb) return `${a} ${ya} – ${b} ${yb}`;
  if (ma !== mb) return `${a} – ${b} ${yb}`;
  if (da !== db) return `${da}–${b} ${yb}`;
  return `${b} ${yb}`;
}

export interface Airport {
  city: string;
  full: string;
  lat: number;
  lng: number;
}
export const AIR: Record<AirportCode, Airport> = {
  BGA: { city: "Bucaramanga", full: "Aeropuerto Palonegro", lat: 7.1265, lng: -73.1848 },
  BOG: { city: "Bogotá", full: "Aeropuerto El Dorado", lat: 4.7016, lng: -74.1469 },
  ADZ: { city: "San Andrés", full: "Aeropuerto Gustavo Rojas Pinilla", lat: 12.5836, lng: -81.7112 },
};
export const airport = (code: string): Airport | undefined => (AIR as Record<string, Airport>)[code];
/** Id of an airport as a stop on the day's route (saved places use their own id). */
export const airStopId = (code: string) => "air:" + code;

export const CATS: Record<Cat, string> = {
  playa: "Playa",
  comida: "Comida",
  tour: "Tour",
  ver: "Para ver",
  noche: "Noche",
  compras: "Compras",
  hotel: "Hospedaje",
  traslado: "Traslado",
  otro: "Otro",
};

/** [south, west] – [north, east] of the island. */
export const ISLAND_BOUNDS = { south: 12.478, west: -81.745, north: 12.609, east: -81.68 };
/** Search box: the island, its cays and the surrounding sea. */
export const SEARCH_BOX = { south: 12.4, north: 12.66, west: -81.8, east: -81.62 };
/** Place search area for each destination (the city and its surroundings). */
export const AREA: Record<AirportCode, typeof SEARCH_BOX> = {
  ADZ: SEARCH_BOX,
  BOG: { south: 4.45, north: 4.84, west: -74.25, east: -73.98 },
  BGA: { south: 6.94, north: 7.22, west: -73.22, east: -73.0 },
};

export function blankItem(over: Partial<Item> = {}): Item {
  return {
    id: "",
    kind: "act",
    day: "2026-12-05",
    time: "",
    end: "",
    title: "",
    cat: "otro",
    placeId: null,
    options: [],
    notes: "",
    phone: "",
    ref: "",
    cost: null,
    spent: null,
    link: "",
    airline: "",
    from: "",
    to: "",
    ts: 0,
    endDay: "",
    ...over,
  };
}

/** New draft of each kind. Hotels check in at 15:00 and check out the next day at 12:00. */
export function newItem(kind: ItemKind, day: string, id: string, ts: number): Item {
  if (kind === "flight") return blankItem({ id, kind, day, ts });
  if (kind === "hotel") return blankItem({ id, kind, day, ts, cat: "hotel", time: "15:00", end: "12:00", endDay: addDays(day, 1) });
  return blankItem({ id, day, ts });
}

/** Does a multi-day activity continue (or end) on that day, other than its first day? */
export const continuesOn = (it: Pick<Item, "kind" | "day" | "endDay">, day: string) => it.kind === "act" && isDay(it.endDay) && it.day < day && day <= it.endDay;

/** Nights of a hotel stay (0 if dates are missing). */
export const nightsOf = (h: Pick<Item, "day" | "endDay">) => (isDay(h.day) && isDay(h.endDay) ? Math.max(0, dayDiff(h.day, h.endDay)) : 0);

export const DEFAULT_FLIGHTS: Item[] = [
  blankItem({ id: "vuelo-1", kind: "flight", day: "2026-12-04", time: "21:25", end: "22:30", from: "BGA", to: "BOG", title: "Vuelo a Bogotá", ts: 1 }),
  blankItem({ id: "vuelo-2", kind: "flight", day: "2026-12-05", time: "04:00", end: "07:25", from: "BOG", to: "ADZ", title: "Vuelo a San Andrés", ts: 2 }),
  blankItem({ id: "vuelo-3", kind: "flight", day: "2026-12-08", time: "21:25", end: "23:35", from: "ADZ", to: "BOG", title: "Vuelo a Bogotá", ts: 3 }),
  blankItem({ id: "vuelo-4", kind: "flight", day: "2026-12-09", time: "06:45", end: "07:52", from: "BOG", to: "BGA", title: "Vuelo a Bucaramanga", ts: 4 }),
];
