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
  cost: number | null;
  link: string;
  airline: string;
  from: string;
  to: string;
  ts: number;
  /** Hotel: fecha de salida (check-out). Actividad: último día si dura varios días (vacío = un solo día). Vacío para vuelos. */
  endDay: string;
}

export interface Trip {
  places: Place[];
  items: Item[];
  notes: string;
}

/** Formato del respaldo del HTML original (san-andres-itinerario.html). */
export interface LegacyBackup {
  items: Record<string, Record<string, unknown>>;
  notes?: string;
}
