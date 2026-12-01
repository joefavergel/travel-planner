import { blankItem, CATS, isDay } from "./trip.js";
import { TRAVEL_MODES, type Cat, type Item, type Place, type TransportRule, type TravelMode, type Trip } from "./types.js";
import { isTime, num, safeUrl, validLatLng } from "./util.js";

const str = (v: unknown, max = 4000) => (v == null ? "" : String(v).slice(0, max));
const cat = (v: unknown): Cat => (typeof v === "string" && v in CATS ? (v as Cat) : "otro");

/**
 * Convierte cualquier respaldo aceptado en un Trip normalizado:
 *  - el formato del HTML original: { items: {id: {..., place:{name,lat,lng,approx}}}, notes }
 *  - el formato nuevo: { places: Place[], items: Item[], notes, transport }
 * Los lugares incrustados se vuelven filas de `places` (sin googlePlaceId) y se enlazan por id.
 */
export function normalizeBackup(raw: unknown, now = Date.now()): Trip {
  if (!raw || typeof raw !== "object") throw new Error("El respaldo no es un objeto JSON");
  const r = raw as Record<string, unknown>;
  const notes = str(r.notes, 20000);
  const places: Place[] = [];
  const byKey = new Map<string, string>();

  const addPlace = (p: Record<string, unknown>, id?: string): string | null => {
    if (!validLatLng(p.lat, p.lng)) return null;
    const lat = num(p.lat)!,
      lng = num(p.lng)!;
    const name = str(p.name, 120) || "Punto en el mapa";
    const key = name.toLowerCase() + "|" + lat.toFixed(5) + "|" + lng.toFixed(5);
    const existing = byKey.get(key);
    if (existing) return existing;
    const pid = id || "p" + (places.length + 1).toString(36) + now.toString(36);
    places.push({
      id: pid,
      googlePlaceId: typeof p.googlePlaceId === "string" && p.googlePlaceId ? p.googlePlaceId : null,
      name,
      lat,
      lng,
      approx: !!p.approx,
      cat: cat(p.cat),
      primaryType: typeof p.primaryType === "string" ? p.primaryType : null,
      note: str(p.note),
      fetchedAt: num(p.fetchedAt),
      createdAt: num(p.createdAt) ?? now,
    });
    byKey.set(key, pid);
    return pid;
  };

  if (Array.isArray(r.places)) {
    for (const p of r.places) if (p && typeof p === "object") addPlace(p as Record<string, unknown>, str((p as Place).id, 64) || undefined);
  }

  const rawItems: Record<string, unknown>[] = Array.isArray(r.items)
    ? (r.items as Record<string, unknown>[])
    : r.items && typeof r.items === "object"
      ? Object.entries(r.items as Record<string, Record<string, unknown>>).map(([id, v]) => ({ id, ...v }))
      : [];
  if (!Array.isArray(r.items) && (!r.items || typeof r.items !== "object")) throw new Error("El respaldo no tiene «items»");

  const items: Item[] = [];
  for (const it of rawItems) {
    if (!it || typeof it !== "object") continue;
    const day = str(it.day, 10);
    if (!isDay(day)) continue;
    const kind = it.kind === "flight" || it.kind === "hotel" ? it.kind : "act";
    const endDay = kind !== "flight" && isDay(it.endDay) && it.endDay > day ? it.endDay : "";
    if (kind === "hotel" && !endDay) continue;
    let placeId: string | null = typeof it.placeId === "string" && places.some((p) => p.id === it.placeId) ? (it.placeId as string) : null;
    if (!placeId && it.place && typeof it.place === "object") {
      placeId = addPlace({ ...(it.place as Record<string, unknown>), cat: it.cat });
    }
    const options = Array.isArray(it.options)
      ? [...new Set((it.options as unknown[]).filter((o): o is string => typeof o === "string" && places.some((p) => p.id === o)))]
      : [];
    items.push(
      blankItem({
        id: str(it.id, 64) || "a" + items.length,
        kind,
        day,
        time: isTime(it.time) ? it.time : "",
        end: isTime(it.end) ? it.end : "",
        title: str(it.title, 120),
        cat: cat(it.cat),
        placeId,
        options,
        notes: str(it.notes),
        phone: str(it.phone, 80),
        ref: str(it.ref, 80),
        cost: num(it.cost),
        spent: num(it.spent),
        link: safeUrl(it.link) ?? "",
        airline: str(it.airline, 60),
        from: str(it.from, 3),
        to: str(it.to, 3),
        ts: num(it.ts) ?? 0,
        endDay,
      }),
    );
  }
  const transport: TransportRule[] = [];
  for (const t of Array.isArray(r.transport) ? (r.transport as Record<string, unknown>[]) : []) {
    if (!t || typeof t !== "object" || !isDay(t.day) || !TRAVEL_MODES.includes(t.mode as TravelMode)) continue;
    const start = isTime(t.start) ? t.start : "",
      end = isTime(t.end) ? t.end : "";
    if ((start || end) && !(start && end && start < end)) continue;
    transport.push({ day: t.day, start, end, mode: t.mode as TravelMode });
  }
  return { places, items, notes, transport };
}
