import { airport, buildDays, isDay, type Airport } from "../../shared/trip";
import type { Item, Place, Trip } from "../../shared/types";
import { isTime, mins } from "../../shared/util";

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
  const total = list.reduce((s, it) => s + (it.cost || 0), 0);
  if (total > 0) out.push(["Costo estimado ", "$ " + new Intl.NumberFormat("es-CO").format(total), ""]);
  return out;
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

export function unassignedPlaces(trip: Trip): Place[] {
  const used = new Set(trip.items.flatMap((i) => [i.placeId, ...(i.options || [])]).filter(Boolean));
  return trip.places.filter((p) => !used.has(p.id));
}
