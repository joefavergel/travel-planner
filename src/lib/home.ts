import { airport, CATS, continuesOn, isDay, nightsOf, type DayInfo } from "../../shared/trip";
import type { Item, Place, RouteLeg, TravelMode } from "../../shared/types";
import { fmtDur, isTime, money, safeUrl } from "../../shared/util";
import { boundsOf } from "./geo";
import { arrivesNextDay, flightInfo, optionsOf, type Fact, type Leg } from "./itinerary";

/** Local date as YYYY-MM-DD (not UTC: in Colombia the UTC date changes at 19:00). */
export function localDay(d = new Date()): string {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

/** Day shown on load: today if it falls within the trip, otherwise the first day. */
export function defaultDay(days: string[], today: string): string {
  return days.length && today >= days[0] && today <= days[days.length - 1] ? today : days[0];
}

/** How the map frames a day: one place, the bounds of its places (or airports), or the island / flights overview. */
export type DayFrame =
  | { kind: "point"; lat: number; lng: number; zoom: number }
  | { kind: "bounds"; bounds: NonNullable<ReturnType<typeof boundsOf>>; maxZoom: number }
  | { kind: "view"; view: "island" | "route" };

export function dayFrame(list: Item[], places: Map<string, Place>, day: string): DayFrame {
  const todays = list.filter((it) => it.day === day || continuesOn(it, day));
  let pts = todays.flatMap((it) => {
    const p = it.kind !== "flight" && it.placeId ? places.get(it.placeId) : null;
    return p ? [{ lat: p.lat, lng: p.lng }] : [];
  });
  if (pts.length === 1) return { kind: "point", ...pts[0], zoom: 14 };
  if (!pts.length)
    pts = todays.flatMap((it) =>
      it.kind === "flight" ? [it.from, it.to].map(airport).filter((a): a is NonNullable<typeof a> => !!a).map((a) => ({ lat: a.lat, lng: a.lng })) : [],
    );
  const b = boundsOf(pts);
  if (!b) {
    const arr = list.find((f) => f.kind === "flight" && f.to === "ADZ"),
      dep = list.findLast((f) => f.kind === "flight" && f.from === "ADZ");
    return { kind: "view", view: arr && dep && day >= arr.day && day <= dep.day ? "island" : "route" };
  }
  return { kind: "bounds", bounds: b, maxZoom: 14.5 };
}

/** Does the item have a row on that day? Its own day, a hotel's check-out day or a continuation day of a multi-day activity. */
export const showsOn = (it: Pick<Item, "kind" | "day" | "endDay">, day: string) =>
  it.day === day || (it.kind === "hotel" && it.endDay === day) || continuesOn(it, day);

/**
 * A row of the day. Hotels appear twice: at check-in and at check-out.
 * Multi-day activities appear in full on their first day and as a continuation on the others.
 */
export interface Entry {
  it: Item;
  out?: boolean;
  /** Day on which the continuation of a multi-day activity is shown. */
  cont?: string;
}

/** Key of a timeline row (the same one `Leg.after` uses). */
export const entryKey = (e: Entry) => (e.it.kind === "hotel" ? e.it.id + (e.out ? ":out" : ":in") : e.cont ? e.it.id + ":cont" : e.it.id);

/**
 * A day's rows in time order; a hotel check-out is sorted by its check-out time.
 * An activity's continuation goes first, except on the last day, where it is sorted by its end time.
 */
export function dayRows(list: Item[], day: string): Entry[] {
  const key = (e: Entry) => {
    if (e.cont) return e.cont === e.it.endDay && isTime(e.it.end) ? e.it.end : "00:00";
    const t = e.out ? e.it.end : e.it.time;
    return isTime(t) ? t : "99:99";
  };
  const rows: Entry[] = [
    ...list.filter((it) => it.day === day).map((it) => ({ it })),
    ...list.filter((it) => it.kind === "hotel" && it.endDay === day).map((it) => ({ it, out: true })),
    ...list.filter((it) => continuesOn(it, day)).map((it) => ({ it, cont: day })),
  ];
  return rows.sort((a, b) => key(a).localeCompare(key(b)));
}

/** Badge of a timeline row. Filled: day-color background. Hollow: dashed day-color border. */
export interface Badge {
  filled: boolean;
  icon?: "plane" | "bed" | "car";
  text: string;
  /** The place is approximate (dashed outline). */
  approx?: boolean;
}

export function badgeOf(e: Entry, nums: Record<string, number>, places: Map<string, Place>): Badge {
  const { it } = e;
  if (it.kind === "flight") return { filled: true, icon: "plane", text: "" };
  if (it.kind === "hotel") return { filled: true, icon: "bed", text: "" };
  const p = it.placeId ? places.get(it.placeId) : undefined;
  if (e.cont) return { filled: false, text: p ? String(nums[it.id] ?? "") : "" };
  if (p) return { filled: true, text: String(nums[it.id] ?? ""), approx: p.approx };
  if (it.cat === "traslado") return { filled: true, icon: "car", text: "" };
  if (it.options.some((id) => places.has(id))) return { filled: false, text: "?" };
  return { filled: false, text: "" };
}

/** Distance: "610 m", "4,1 km", "14 km". */
export function fmtDist(m: number): string {
  if (m < 1000) return Math.round(m / 10) * 10 + " m";
  if (m < 10000) return (m / 1000).toFixed(1).replace(".", ",") + " km";
  return Math.round(m / 1000) + " km";
}

const MODE_PHRASE: Record<TravelMode, string> = { WALK: "a pie", DRIVE: "en carro", TWO_WHEELER: "en moto", BICYCLE: "en bici", TRANSIT: "en bus" };

/** Leg row text: "8 min a pie · 600 m". */
export function legLabel(leg: RouteLeg, mode: TravelMode): string {
  return `${fmtDur(Math.max(1, Math.round(leg.durationS / 60)))} ${MODE_PHRASE[mode]} · ${fmtDist(leg.distanceM)}`;
}

/** "a", "a y b", "a, b y c". */
const joinList = (xs: string[]) => (xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " y " + xs[xs.length - 1]);

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Route card of the map for one day. `dayItems`: the items that have a row on that day. */
export function routeSummary(day: DayInfo, legs: Leg[], routes: (RouteLeg | null)[] | undefined, dayItems: Item[]): { title: string; sub: string } {
  const when = `${day.long} ${day.n}`;
  if (legs.length) {
    const title = "Ruta del " + when;
    const stops = `${legs.length + 1} paradas`;
    const known = legs.flatMap((l, i) => {
      const r = routes?.[i];
      return r && l.mode ? [{ r, mode: l.mode }] : [];
    });
    if (!known.length) return { title, sub: stops + " · sin transporte elegido" };
    const dist = known.reduce((s, k) => s + k.r.distanceM, 0);
    const phrases = [...new Set(known.map((k) => MODE_PHRASE[k.mode]))];
    return { title, sub: `${stops} · ${fmtDist(dist)} ${joinList(phrases)}` };
  }
  const flights = dayItems.filter((it) => it.kind === "flight" && it.day === day.d);
  if (flights.length) {
    const chain: string[] = [];
    for (const f of flights) {
      if (chain[chain.length - 1] !== f.from) chain.push(f.from);
      chain.push(f.to);
    }
    return { title: "Vuelos del " + when, sub: chain.join(" → ") };
  }
  return { title: capital(when), sub: dayItems.length ? "Sin lugares en el mapa" : "Día libre" };
}

/** Label of the saved-places button in the header. */
export function savedLabel(unassigned: number, total: number): Fact {
  if (unassigned) return ["", String(unassigned), unassigned === 1 ? " sitio guardado sin asignar" : " sitios guardados sin asignar"];
  if (total) return ["", String(total), total === 1 ? " sitio guardado" : " sitios guardados"];
  return ["", "", "Sitios guardados"];
}

/** What the sheet and the rows need from the trip data. */
export interface SheetData {
  places: Map<string, Place>;
  day: (d: string) => DayInfo;
}

/** Title of an item's row and sheet. */
export function rowTitle(it: Item, places: Map<string, Place>): string {
  if (it.kind === "flight") return `${it.from} → ${it.to}` + (it.airline ? " · " + it.airline : "");
  if (it.kind === "hotel") return it.title || (it.placeId && places.get(it.placeId)?.name) || "Hotel";
  return it.title || "Sin título";
}

const KIND: Record<Item["kind"], string> = { flight: "Vuelo", hotel: "Hotel", act: "Actividad" };

export function sheetHeader(it: Item, data: SheetData): { kind: string; when: string; title: string } {
  const d = data.day(it.day);
  return { kind: it.kind === "act" && it.cat === "traslado" ? "Traslado" : KIND[it.kind], when: `${d.long} ${d.n}`, title: rowTitle(it, data.places) };
}

export interface Field {
  label: string;
  value: string;
  href?: string;
}

/** Label and value rows of the read-only sheet, mirroring the editor. Empty values are left out. */
export function sheetFields(it: Item, data: SheetData): Field[] {
  const when = (d: string) => {
    const x = data.day(d);
    return `${x.long} ${x.n}`;
  };
  const p = it.placeId ? data.places.get(it.placeId) : undefined;
  const time = (t: string) => (isTime(t) ? t : "");
  const f: [string, string][] = [];
  if (it.kind === "flight") {
    const fi = flightInfo(it);
    f.push(
      ["Ruta", `${it.from} → ${it.to}`],
      ["Aerolínea y vuelo", it.airline],
      ["Fecha", when(it.day)],
      ["Sale", time(it.time)],
      ["Llega", isTime(it.end) ? it.end + (arrivesNextDay(it) ? " (+1)" : "") : ""],
      ["Duración", fi?.dur && fi.dur > 0 ? fmtDur(fi.dur) : ""],
    );
  } else if (it.kind === "hotel") {
    const title = rowTitle(it, data.places);
    const n = nightsOf(it);
    f.push(
      ["Hotel", title],
      ["Sitio", p && p.name !== title ? p.name : ""],
      ["Día", when(it.day)],
      ["Check-in", time(it.time)],
      ["Check-out", isDay(it.endDay) ? when(it.endDay) + (isTime(it.end) ? " a las " + it.end : "") : ""],
      ["Estadía", n ? `${n} ${n === 1 ? "noche" : "noches"}` : ""],
    );
  } else {
    const opts = optionsOf(it, data.places);
    f.push(
      ["Qué van a hacer", it.title],
      ["Sitio", p ? p.name + (p.approx ? " · ubicación aproximada" : "") : ""],
      ["Día", when(it.day) + (isDay(it.endDay) ? " al " + when(it.endDay) : "")],
      ["Hora", isTime(it.time) ? it.time + (isTime(it.end) ? " a " + it.end : "") : ""],
      ["Categoría", CATS[it.cat] ?? ""],
      ["Opciones", opts.map((o) => `${o.letter} ${o.p.name}${o.chosen ? " (elegida)" : ""}`).join(" · ")],
    );
  }
  f.push(
    ["Reserva o código", it.ref],
    ["Teléfono", it.phone],
    ["Presupuesto", it.cost ? money(it.cost) : ""],
    ["Gastado", it.spent != null ? money(it.spent) : ""],
    ["Comentarios", it.notes],
  );
  const out: Field[] = f.filter(([, v]) => v).map(([label, value]) => ({ label, value }));
  const href = safeUrl(it.link);
  if (href) out.push({ label: "Enlace", value: "Abrir enlace", href });
  return out;
}
