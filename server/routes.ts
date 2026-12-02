import type { RouteLeg, TravelMode } from "../shared/types.js";

export interface LatLng {
  lat: number;
  lng: number;
}

/** Computes one leg. Returns null if Google finds no route (e.g. to a cay on foot); throws if the call fails. */
export type ComputeRoute = (from: LatLng, to: LatLng, mode: TravelMode) => Promise<RouteLeg | null>;

/** A cached leg is requested again after 30 days, same as place coordinates. */
export const ROUTE_TTL_MS = 30 * 24 * 3600 * 1000;

/** Cache key of a leg: if the place moves, the key changes and the leg is requested again. */
export const legKey = (a: LatLng, b: LatLng, mode: TravelMode) =>
  `${mode}|${a.lat.toFixed(5)},${a.lng.toFixed(5)}|${b.lat.toFixed(5)},${b.lng.toFixed(5)}`;

const point = (p: LatLng) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });

interface Response {
  routes?: { distanceMeters?: number; duration?: string; polyline?: { encodedPolyline?: string } }[];
}

/** Routes API (computeRoutes) without traffic or departure time: the cheapest SKU. */
export function googleRoutes(apiKey: string): ComputeRoute {
  return async (from, to, mode) => {
    const r = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline",
      },
      body: JSON.stringify({ origin: point(from), destination: point(to), travelMode: mode, languageCode: "es" }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new Error(`Routes API ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const route = ((await r.json()) as Response).routes?.[0];
    const polyline = route?.polyline?.encodedPolyline;
    if (!polyline) return null;
    return { polyline, distanceM: route.distanceMeters ?? 0, durationS: parseInt(route.duration ?? "0", 10) || 0 };
  };
}
