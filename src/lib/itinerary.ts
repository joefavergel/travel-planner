import { addDays, airport, airStopId, buildDays, isDay, type Airport } from "../../shared/trip";
import type { AirportCode, Item, Place, TransportRule, TravelMode, Trip } from "../../shared/types";
import { isTime, mins, money } from "../../shared/util";

/** Timeline order: day, time (items without a time go at the end of the day), then creation. */
export function sorted(items: Item[]): Item[] {
  return items
    .filter((it) => it && isDay(it.day))
    .slice()
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) ||
        (isTime(a.time) ? a.time : "99:99").localeCompare(isTime(b.time) ? b.time : "99:99") ||
        (a.ts || 0) - (b.ts || 0),
    );
}

export function placeMap(places: Place[]): Map<string, Place> {
  return new Map(places.map((p) => [p.id, p]));
}

/** The flight arrives the next day (e.g. departs 23:10 and arrives 00:40). */
export const arrivesNextDay = (f: Item) => isTime(f.time) && isTime(f.end) && f.end < f.time;

/** Absolute minutes of a date and time (to compare and subtract). */
const stamp = (d: string, t: string) => mins("2000-01-01", "00:00", d, t);
const depOf = (f: Item) => (isTime(f.time) ? stamp(f.day, f.time) : null);
const arrOf = (f: Item) => (isTime(f.end) ? stamp(f.day, f.end) + (arrivesNextDay(f) ? 1440 : 0) : null);

export function flightInfo(it: Item): { a: Airport; b: Airport; dur: number | null } | null {
  const a = airport(it.from),
    b = airport(it.to);
  if (!a || !b) return null;
  const dep = depOf(it),
    arr = arrOf(it);
  return { a, b, dur: dep != null && arr != null ? arr - dep : null };
}

/** Layover after a flight: the next flight leaving from the arrival airport, with no other flight in between. */
export function layoverAfter(f: Item, list: Item[]): { m: number; next: Item; overnight: boolean } | null {
  const arr = f.kind === "flight" ? arrOf(f) : null;
  if (arr == null) return null;
  const next = list.find((g) => g.kind === "flight" && g !== f && g.from === f.to && (depOf(g) ?? -Infinity) > arr);
  if (!next) return null;
  const from = depOf(f) ?? arr,
    to = depOf(next)!;
  const between = list.some((g) => {
    const t = g.kind === "flight" && g !== f && g !== next ? depOf(g) : null;
    return t != null && t > from && t < to;
  });
  if (between) return null;
  const m = to - arr;
  if (m <= 0 || m > 36 * 60) return null;
  return { m, next, overnight: next.day !== f.day };
}

/**
 * Where the travelers are on a day at a time according to the flights: the destination of the last flight that already left,
 * or the origin of the first one if they haven't flown yet. Without a time, the end of the day counts (where they sleep).
 */
export function whereAt(items: Item[], day: string, time: string): AirportCode | null {
  const t = stamp(day, isTime(time) ? time : "23:59");
  const dep = (f: Item) => depOf(f) ?? stamp(f.day, "12:00");
  const flights = items.filter((f) => f.kind === "flight" && isDay(f.day) && airport(f.from) && airport(f.to)).sort((a, b) => dep(a) - dep(b));
  if (!flights.length) return null;
  return (flights.findLast((f) => dep(f) <= t)?.to ?? flights[0].from) as AirportCode;
}

/** Number of each activity with a place (1, 2, 3… in trip order), the same in the list and on the map. Hotels use their icon. */
export function numbering(list: Item[], places: Map<string, Place>): Record<string, number> {
  const out: Record<string, number> = {};
  let n = 0;
  for (const it of list) if (it.kind === "act" && it.placeId && places.has(it.placeId)) out[it.id] = ++n;
  return out;
}

/** Header facts as [before, bold, after]. */
export type Fact = [string, string, string];
export function facts(trip: Trip, today = new Date()): Fact[] {
  const list = sorted(trip.items);
  const out: Fact[] = [];
  const t = new Date(today);
  t.setHours(0, 0, 0, 0);
  const [y, mo, d] = buildDays(trip.items)[0].d.split("-").map(Number);
  const left = Math.round((new Date(y, mo - 1, d).getTime() - t.getTime()) / 864e5);
  if (left > 1) out.push(["Faltan ", String(left), " días"]);
  else if (left === 1) out.push(["", "Mañana", " salen"]);
  else if (left === 0) out.push(["", "Hoy", " salen"]);
  const arr = list.find((f) => f.kind === "flight" && f.to === "ADZ"),
    dep = list.find((f) => f.kind === "flight" && f.from === "ADZ");
  if (arr && dep && isTime(arr.end) && isTime(dep.time)) {
    const nights = Math.round((Date.parse(dep.day) - Date.parse(arr.day)) / 864e5);
    const m = mins(arr.day, arr.end, dep.day, dep.time);
    if (nights > 0 && m > 0) out.push(["", String(nights), ` noches y ${Math.floor(m / 60)} h en la isla`]);
  }
  const acts = list.filter((it) => it.kind === "act").length;
  out.push(["", String(acts), acts === 1 ? " actividad" : " actividades"]);
  const unassigned = unassignedPlaces(trip).length;
  if (unassigned) out.push(["", String(unassigned), unassigned === 1 ? " sitio sin asignar" : " sitios sin asignar"]);
  const b = budgetOf(list);
  if (b.budget > 0) out.push(["Presupuesto ", money(b.budget), ""]);
  if (b.spent > 0) out.push(["Gastado ", money(b.spent), ""]);
  return out;
}

/** Budget and spend totals (each item counts once, even if it shows on several days). */
export interface Budget {
  /** Sum of the budgets. */
  budget: number;
  /** Sum of the confirmed spends. */
  spent: number;
  /** Budget of what has not been confirmed as spend yet. */
  pending: number;
  /** How it will end up: spent plus pending. */
  projected: number;
  /** How many items have an unconfirmed budget. */
  pendingCount: number;
}

export function budgetOf(items: Item[]): Budget {
  let budget = 0,
    spent = 0,
    pending = 0,
    pendingCount = 0;
  for (const it of items) {
    budget += it.cost || 0;
    if (it.spent != null) spent += it.spent;
    else if (it.cost) {
      pending += it.cost;
      pendingCount++;
    }
  }
  return { budget, spent, pending, projected: spent + pending, pendingCount };
}

/**
 * Totals for one day: each item counts in full on the day it starts (where its amounts are shown):
 * a flight on its departure day, a hotel on its check-in day and a multi-day activity on its first day.
 */
export const dayBudget = (items: Item[], day: string): Budget => budgetOf(items.filter((it) => it.day === day));

/** Day footer. Before the day, the budget; from the day itself on, the spending (unconfirmed items at their budget). */
export interface DayTotal {
  past: boolean;
  amount: number;
  /** The day has started and some amounts are not yet confirmed as spent. */
  pending: boolean;
}

export function dayTotal(items: Item[], day: string, today = new Date()): DayTotal | null {
  const t = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  const b = dayBudget(items, day);
  if (day > t) return b.budget ? { past: false, amount: b.budget, pending: false } : null;
  return b.projected ? { past: true, amount: b.projected, pending: b.pendingCount > 0 } : null;
}

/** How an activity uses a place: as the chosen place or as one of its options. */
export interface Use {
  it: Item;
  chosen: boolean;
  /** Option letter (A, B, C…) or null if it is not among the options. */
  letter: string | null;
}

export const optionLetter = (i: number) => String.fromCharCode(65 + (i % 26));

/** Activities that use each place (chosen or as an option), in trip order. */
export function usage(trip: Trip): Map<string, Use[]> {
  const m = new Map<string, Use[]>();
  const add = (pid: string, u: Use) => m.set(pid, [...(m.get(pid) || []), u]);
  for (const it of sorted(trip.items)) {
    const opts = it.options || [];
    opts.forEach((pid, i) => add(pid, { it, chosen: pid === it.placeId, letter: optionLetter(i) }));
    if (it.placeId && !opts.includes(it.placeId)) add(it.placeId, { it, chosen: true, letter: null });
  }
  return m;
}

/** An activity's options, with their letter and whether each is the chosen one. */
export function optionsOf(it: Item, places: Map<string, Place>): { p: Place; letter: string; chosen: boolean }[] {
  return (it.options || []).flatMap((pid, i) => {
    const p = places.get(pid);
    return p ? [{ p, letter: optionLetter(i), chosen: pid === it.placeId }] : [];
  });
}

/**
 * Is it shown on the map when filtering by that day? Flights: the day they depart or arrive.
 * Hotels: from check-in to check-out (including the nights in between). Activities: from their first day to their last.
 */
export function onDay(it: Item, day: string): boolean {
  if (it.kind === "flight") return it.day === day || (arrivesNextDay(it) && addDays(it.day, 1) === day);
  return it.day <= day && day <= (it.endDay || it.day);
}

/** Travel mode at a given time: the range that contains it, otherwise the whole-day one (or null if none was chosen). */
export function modeAt(rules: TransportRule[], time: string): TravelMode | null {
  const range = isTime(time) ? rules.find((r) => r.start && r.end && r.start <= time && time < r.end) : undefined;
  return (range ?? rules.find((r) => !r.start && !r.end))?.mode ?? null;
}

/** A point on the day's route: a saved place or an airport (id `air:BOG`). */
export interface Stop {
  id: string;
  lat: number;
  lng: number;
}

export interface Leg {
  from: Stop;
  to: Stop;
  /** null: the day has no transport for that leg, so the dotted straight line is drawn. */
  mode: TravelMode | null;
}

/**
 * The day's legs in timeline order, between consecutive stops (the same ones as the line on the map).
 * Stops: whatever starts that day, hotel check-outs and flight airports
 * (the departure one at the flight time and the arrival one at landing time). There is no leg between
 * a flight's two airports: that stretch is the flight itself.
 * The mode comes from the time the travelers leave the stop: the activity's end time, or its start time if it has none
 * (or if it spans several days, because then the end time belongs to another day); the check-out; or the flight's arrival time.
 * The activity being edited (`skipId`) is removed, and the leg joining its neighbors gets no mode:
 * it is provisional and not worth requesting from Google.
 */
export function dayLegs(list: Item[], places: Map<string, Place>, day: string, transport: TransportRule[], skipId?: string): Leg[] {
  const rules = transport.filter((r) => r.day === day);
  type S = { it: Item; p: Stop; at: string; leave: string; boards?: boolean };
  const air = (code: string): Stop | undefined => {
    const a = airport(code);
    return a && { id: airStopId(code), lat: a.lat, lng: a.lng };
  };
  const at = (t: string) => (isTime(t) ? t : "99:99");
  const stops = list
    .flatMap((it): S[] => {
      if (it.kind === "flight") {
        const a = air(it.from),
          b = air(it.to);
        if (!a || !b) return [];
        const out: S[] = [];
        if (it.day === day && isTime(it.time)) out.push({ it, p: a, at: it.time, leave: it.time, boards: true });
        if (isTime(it.end) && (arrivesNextDay(it) ? addDays(it.day, 1) : it.day) === day) out.push({ it, p: b, at: it.end, leave: it.end });
        return out;
      }
      const p = it.placeId ? places.get(it.placeId) : undefined;
      if (!p) return [];
      if (it.day === day) return [{ it, p, at: at(it.time), leave: !it.endDay && isTime(it.end) ? it.end : it.time }];
      if (it.kind === "hotel" && it.endDay === day) return [{ it, p, at: at(it.end), leave: it.end }];
      return [];
    })
    .sort((a, b) => a.at.localeCompare(b.at));
  const legs: Leg[] = [];
  let prev: S | undefined;
  let skipped = false;
  for (const s of stops) {
    if (s.it.id === skipId) {
      skipped = true;
      continue;
    }
    if (prev && !prev.boards && prev.p.id !== s.p.id) legs.push({ from: prev.p, to: s.p, mode: skipped ? null : modeAt(rules, prev.leave) });
    prev = s;
    skipped = false;
  }
  return legs;
}

export function unassignedPlaces(trip: Trip): Place[] {
  const used = new Set(trip.items.flatMap((i) => [i.placeId, ...(i.options || [])]).filter(Boolean));
  return trip.places.filter((p) => !used.has(p.id));
}
