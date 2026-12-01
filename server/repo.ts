import { asc, eq } from "drizzle-orm";
import { DEFAULT_FLIGHTS } from "../shared/trip.js";
import type { Cat, Item, Place, RouteLeg, TransportRule, TravelMode, Trip } from "../shared/types.js";
import type { DB } from "./db.js";
import { dayTransport, itemOptions, items, meta, places, routeLegs } from "./schema.js";

type PlaceRow = typeof places.$inferSelect;
type ItemRow = typeof items.$inferSelect;

const toPlace = (r: PlaceRow): Place => ({ ...r, cat: r.cat as Cat });
const toItem = (r: ItemRow, options: string[] = []): Item => ({ ...r, cat: r.cat as Cat, options });

export function getTrip(db: DB): Trip {
  const p = db.select().from(places).all().map(toPlace);
  const opts = new Map<string, string[]>();
  for (const o of db.select().from(itemOptions).orderBy(asc(itemOptions.pos)).all()) opts.set(o.itemId, [...(opts.get(o.itemId) || []), o.placeId]);
  const i = db.select().from(items).all().map((r) => toItem(r, opts.get(r.id)));
  const n = db.select().from(meta).where(eq(meta.key, "notes")).get();
  const t = db
    .select()
    .from(dayTransport)
    .orderBy(asc(dayTransport.day), asc(dayTransport.pos))
    .all()
    .map(({ day, start, end, mode }): TransportRule => ({ day, start, end, mode: mode as TravelMode }));
  return { places: p, items: i, notes: n?.value ?? "", transport: t };
}

/** Reemplaza el transporte de un día (lista vacía = sin transporte). */
export function setDayTransport(db: DB, day: string, rules: Omit<TransportRule, "day">[]) {
  db.transaction((tx) => {
    tx.delete(dayTransport).where(eq(dayTransport.day, day)).run();
    rules.forEach((r, pos) => tx.insert(dayTransport).values({ ...r, day, pos }).run());
  });
}

/** Tramo guardado: undefined si no está en caché, `leg` null si Google no encontró ruta. */
export function getRouteLeg(db: DB, key: string): { leg: RouteLeg | null; fetchedAt: number } | undefined {
  const r = db.select().from(routeLegs).where(eq(routeLegs.key, key)).get();
  if (!r) return undefined;
  return { leg: r.polyline != null ? { polyline: r.polyline, distanceM: r.distanceM ?? 0, durationS: r.durationS ?? 0 } : null, fetchedAt: r.fetchedAt };
}

export function saveRouteLeg(db: DB, key: string, leg: RouteLeg | null, fetchedAt: number) {
  const row = { polyline: leg?.polyline ?? null, distanceM: leg?.distanceM ?? null, durationS: leg?.durationS ?? null, fetchedAt };
  db.insert(routeLegs).values({ key, ...row }).onConflictDoUpdate({ target: routeLegs.key, set: row }).run();
}

export function upsertPlace(db: DB, p: Place) {
  const { id, ...rest } = p;
  db.insert(places).values(p).onConflictDoUpdate({ target: places.id, set: rest }).run();
}

export function deletePlace(db: DB, id: string) {
  db.delete(places).where(eq(places.id, id)).run();
}

export function upsertItem(db: DB, it: Item) {
  const { id, options, ...rest } = it;
  db.transaction((tx) => {
    tx.insert(items).values({ id, ...rest }).onConflictDoUpdate({ target: items.id, set: rest }).run();
    tx.delete(itemOptions).where(eq(itemOptions.itemId, id)).run();
    options.forEach((placeId, pos) => tx.insert(itemOptions).values({ itemId: id, placeId, pos }).run());
  });
}

export function deleteItem(db: DB, id: string) {
  db.delete(items).where(eq(items.id, id)).run();
}

export function setMeta(db: DB, key: string, value: string) {
  db.insert(meta).values({ key, value }).onConflictDoUpdate({ target: meta.key, set: { value } }).run();
}

/** Reemplaza todo el viaje (importación de respaldo). */
export function replaceAll(db: DB, trip: Trip) {
  db.transaction((tx) => {
    tx.delete(itemOptions).run();
    tx.delete(items).run();
    tx.delete(places).run();
    tx.delete(dayTransport).run();
    for (const p of trip.places) tx.insert(places).values(p).run();
    for (const { options, ...it } of trip.items) {
      tx.insert(items).values(it).run();
      options.forEach((placeId, pos) => tx.insert(itemOptions).values({ itemId: it.id, placeId, pos }).run());
    }
    trip.transport.forEach((r, pos) => tx.insert(dayTransport).values({ ...r, pos }).run());
    tx.insert(meta).values({ key: "notes", value: trip.notes }).onConflictDoUpdate({ target: meta.key, set: { value: trip.notes } }).run();
    tx.insert(meta).values({ key: "seeded", value: "1" }).onConflictDoUpdate({ target: meta.key, set: { value: "1" } }).run();
  });
}

/** Carga los cuatro vuelos la primera vez (si luego los borran, no vuelven). */
export function seedIfNeeded(db: DB) {
  const seeded = db.select().from(meta).where(eq(meta.key, "seeded")).get();
  if (seeded) return false;
  db.transaction((tx) => {
    if (!tx.select().from(items).limit(1).get()) for (const { options: _o, ...f } of DEFAULT_FLIGHTS) tx.insert(items).values(f).run();
    tx.insert(meta).values({ key: "seeded", value: "1" }).run();
  });
  return true;
}
