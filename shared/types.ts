export const CAT_KEYS = ["playa", "comida", "tour", "ver", "noche", "compras", "hotel", "traslado", "otro"] as const;
export type Cat = (typeof CAT_KEYS)[number];

export type AirportCode = "BGA" | "BOG" | "ADZ";

/** The three kinds of things added to the itinerary. */
export const ITEM_KINDS = ["flight", "hotel", "act"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/** Saved place. For Google places, `name` is our own (editable) label and
 *  lat/lng are a temporary cache (refreshed after 30 days using `fetchedAt`). */
export interface Place {
  id: string;
  googlePlaceId: string | null;
  name: string;
  lat: number;
  lng: number;
  approx: boolean;
  cat: Cat;
  primaryType: string | null;
  note: string;
  fetchedAt: number | null;
  createdAt: number;
}

export interface Item {
  id: string;
  kind: ItemKind;
  /** Flight: departure date. Hotel: arrival date (check-in). Activity: the day. */
  day: string;
  time: string;
  end: string;
  title: string;
  cat: Cat;
  /** Chosen place (numbered in the list and on the map). */
  placeId: string | null;
  /** Candidate places to decide on later, in order (A, B, C…). May include the chosen one. */
  options: string[];
  notes: string;
  phone: string;
  ref: string;
  /** Budget (COP, for both travelers). */
  cost: number | null;
  /** Confirmed actual spend (COP). null = not spent yet. */
  spent: number | null;
  link: string;
  airline: string;
  from: string;
  to: string;
  ts: number;
  /** Hotel: departure date (check-out). Activity: last day if it spans several days (empty = a single day). Empty for flights. */
  endDay: string;
}

/** Travel modes (those of Google's Routes API). */
export const TRAVEL_MODES = ["WALK", "DRIVE", "TWO_WHEELER", "BICYCLE", "TRANSIT"] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

/** A day's transport. Without `start`/`end` it applies to the whole day; with them, it is a time range that overrides the whole-day one. */
export interface TransportRule {
  day: string;
  start: string;
  end: string;
  mode: TravelMode;
}

/** Route of a leg between two places, as returned (and cached) by the server. */
export interface RouteLeg {
  /** Google encoded polyline. */
  polyline: string;
  distanceM: number;
  durationS: number;
}

export interface Trip {
  places: Place[];
  items: Item[];
  notes: string;
  transport: TransportRule[];
}

/** Backup format of the original HTML (san-andres-itinerario.html). */
export interface LegacyBackup {
  items: Record<string, Record<string, unknown>>;
  notes?: string;
}
