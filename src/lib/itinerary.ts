import { addDays, airport, airStopId, buildDays, isDay, type Airport } from "../../shared/trip";
import type { AirportCode, Item, Place, TransportRule, TravelMode, Trip } from "../../shared/types";
import { isTime, mins, money } from "../../shared/util";

/** Orden del timeline: día, hora (sin hora al final del día), luego creación. */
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

/** El vuelo llega al día siguiente (p. ej. sale 23:10 y llega 00:40). */
export const arrivesNextDay = (f: Item) => isTime(f.time) && isTime(f.end) && f.end < f.time;

/** Minutos absolutos de una fecha y hora (para comparar y restar). */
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

/** Escala después de un vuelo: el siguiente vuelo que sale del aeropuerto de llegada, sin otro vuelo en medio. */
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
 * Dónde están un día a una hora según los vuelos: el destino del último vuelo que ya salió,
 * o el origen del primero si todavía no han volado. Sin hora, cuenta el final del día (donde duermen).
 */
export function whereAt(items: Item[], day: string, time: string): AirportCode | null {
  const t = stamp(day, isTime(time) ? time : "23:59");
  const dep = (f: Item) => depOf(f) ?? stamp(f.day, "12:00");
  const flights = items.filter((f) => f.kind === "flight" && isDay(f.day) && airport(f.from) && airport(f.to)).sort((a, b) => dep(a) - dep(b));
  if (!flights.length) return null;
  return (flights.findLast((f) => dep(f) <= t)?.to ?? flights[0].from) as AirportCode;
}

/** Número de cada actividad con lugar (1, 2, 3… en orden del viaje), igual en la lista y en el mapa. Los hoteles van con su ícono. */
export function numbering(list: Item[], places: Map<string, Place>): Record<string, number> {
  const out: Record<string, number> = {};
  let n = 0;
  for (const it of list) if (it.kind === "act" && it.placeId && places.has(it.placeId)) out[it.id] = ++n;
  return out;
}

/** Datos del encabezado como [antes, en negrita, después]. */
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

/** Totales de presupuesto y gastos (cada ítem cuenta una vez, aunque se vea en varios días). */
export interface Budget {
  /** Suma de los presupuestos. */
  budget: number;
  /** Suma de los gastos confirmados. */
  spent: number;
  /** Presupuesto de lo que todavía no se ha confirmado como gasto. */
  pending: number;
  /** Cómo va a terminar: lo gastado más lo pendiente. */
  projected: number;
  /** Cuántos ítems tienen presupuesto sin confirmar. */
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

/** Cómo usa una actividad un sitio: como lugar elegido o como una de sus opciones. */
export interface Use {
  it: Item;
  chosen: boolean;
  /** Letra de la opción (A, B, C…) o null si no está entre las opciones. */
  letter: string | null;
}

export const optionLetter = (i: number) => String.fromCharCode(65 + (i % 26));

/** Actividades que usan cada sitio (elegido u opcionado), en orden del viaje. */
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

/** Opciones de una actividad, con su letra y si es la elegida. */
export function optionsOf(it: Item, places: Map<string, Place>): { p: Place; letter: string; chosen: boolean }[] {
  return (it.options || []).flatMap((pid, i) => {
    const p = places.get(pid);
    return p ? [{ p, letter: optionLetter(i), chosen: pid === it.placeId }] : [];
  });
}

/**
 * ¿Se muestra en el mapa al filtrar por ese día? Vuelos: el día en que salen o llegan.
 * Hoteles: de la llegada a la salida (también las noches de en medio). Actividades: del día en que empiezan al último.
 */
export function onDay(it: Item, day: string): boolean {
  if (it.kind === "flight") return it.day === day || (arrivesNextDay(it) && addDays(it.day, 1) === day);
  return it.day <= day && day <= (it.endDay || it.day);
}

/** Modo de transporte a una hora: la franja que la contiene, si no el del día entero (o null si no eligieron). */
export function modeAt(rules: TransportRule[], time: string): TravelMode | null {
  const range = isTime(time) ? rules.find((r) => r.start && r.end && r.start <= time && time < r.end) : undefined;
  return (range ?? rules.find((r) => !r.start && !r.end))?.mode ?? null;
}

/** Un punto de la ruta del día: un sitio guardado o un aeropuerto (id `air:BOG`). */
export interface Stop {
  id: string;
  lat: number;
  lng: number;
}

export interface Leg {
  from: Stop;
  to: Stop;
  /** null: el día no tiene transporte para ese tramo, se dibuja la línea recta punteada. */
  mode: TravelMode | null;
}

/**
 * Tramos del día en el orden del timeline, entre paradas consecutivas (las mismas de la línea del mapa).
 * Paradas: lo que empieza ese día, la salida (check-out) de los hoteles y los aeropuertos de los vuelos
 * (el de salida a la hora del vuelo y el de llegada a la hora en que aterrizan). Entre los dos aeropuertos
 * de un vuelo no hay tramo: ese trayecto es el vuelo.
 * El modo sale de la hora en que se sale de la parada: la hora final de la actividad, o la de inicio si no tiene
 * (o si dura varios días, porque entonces la hora final es de otro día); el check-out; o la hora de llegada del vuelo.
 * La actividad que se está editando (`skipId`) se quita, y el tramo que une a sus vecinos queda sin modo:
 * es provisional y no vale la pena pedírselo a Google.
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
