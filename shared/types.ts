export const CAT_KEYS = ["playa", "comida", "tour", "ver", "noche", "compras", "hotel", "traslado", "otro"] as const;
export type Cat = (typeof CAT_KEYS)[number];

export type AirportCode = "BGA" | "BOG" | "ADZ";

/** Los tres tipos de cosas que se agregan al itinerario. */
export const ITEM_KINDS = ["flight", "hotel", "act"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/** Sitio guardado. Para lugares de Google, `name` es una etiqueta propia (editable) y
 *  lat/lng son caché temporal (se refresca a los 30 días con `fetchedAt`). */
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
  /** Vuelo: fecha de salida. Hotel: fecha de llegada (check-in). Actividad: el día. */
  day: string;
  time: string;
  end: string;
  title: string;
  cat: Cat;
  /** Lugar elegido (numerado en la lista y en el mapa). */
  placeId: string | null;
  /** Sitios opcionados para decidir después, en orden (A, B, C…). Puede incluir el elegido. */
  options: string[];
  notes: string;
  phone: string;
  ref: string;
  /** Presupuesto (COP, los dos). */
  cost: number | null;
  /** Gasto real confirmado (COP). null = todavía no se ha gastado. */
  spent: number | null;
  link: string;
  airline: string;
  from: string;
  to: string;
  ts: number;
  /** Hotel: fecha de salida (check-out). Actividad: último día si dura varios días (vacío = un solo día). Vacío para vuelos. */
  endDay: string;
}

/** Medios de transporte (los de la Routes API de Google). */
export const TRAVEL_MODES = ["WALK", "DRIVE", "TWO_WHEELER", "BICYCLE", "TRANSIT"] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

/** Transporte de un día. Sin `start`/`end` es el del día entero; con ellos, una franja que manda sobre el del día. */
export interface TransportRule {
  day: string;
  start: string;
  end: string;
  mode: TravelMode;
}

/** Ruta de un tramo entre dos sitios, tal como la devuelve (y guarda) el servidor. */
export interface RouteLeg {
  /** Polilínea codificada de Google. */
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

/** Formato del respaldo del HTML original (san-andres-itinerario.html). */
export interface LegacyBackup {
  items: Record<string, Record<string, unknown>>;
  notes?: string;
}
