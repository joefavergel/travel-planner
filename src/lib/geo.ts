import type { Cat } from "../../shared/types";

type LL = { lat: number; lng: number };

/** Arco cuadrático entre dos puntos (como en el mapa original). */
export function arc(a: LL, b: LL, k = 0.16, steps = 40): LL[] {
  const mx = (a.lng + b.lng) / 2,
    my = (a.lat + b.lat) / 2,
    dx = b.lng - a.lng,
    dy = b.lat - a.lat;
  const cx = mx - dy * k,
    cy = my + dx * k;
  const pts: LL[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      u = 1 - t;
    pts.push({ lat: u * u * a.lat + 2 * u * t * cy + t * t * b.lat, lng: u * u * a.lng + 2 * u * t * cx + t * t * b.lng });
  }
  return pts;
}

export function boundsOf(pts: LL[]): google.maps.LatLngBoundsLiteral | null {
  if (!pts.length) return null;
  let south = 90,
    north = -90,
    west = 180,
    east = -180;
  for (const p of pts) {
    south = Math.min(south, p.lat);
    north = Math.max(north, p.lat);
    west = Math.min(west, p.lng);
    east = Math.max(east, p.lng);
  }
  return { south, north, west, east };
}

/** Traduce el `primaryType`/`types` de Google Places a las categorías del itinerario. */
export function catFromTypes(types: (string | null | undefined)[]): Cat {
  const t = types.filter(Boolean).join(" ");
  const has = (...k: string[]) => k.some((x) => new RegExp("(^|\\s|_)" + x + "($|\\s|_)").test(t));
  if (has("beach")) return "playa";
  if (has("bar", "night_club", "pub", "wine_bar", "cocktail_bar", "karaoke")) return "noche";
  if (has("restaurant", "cafe", "bakery", "food", "meal_takeaway", "ice_cream_shop", "coffee_shop", "dessert_shop", "juice_shop")) return "comida";
  if (has("lodging", "hotel", "resort_hotel", "hostel", "bed_and_breakfast", "guest_house", "inn", "motel")) return "hotel";
  if (has("airport", "ferry_terminal", "bus_station", "car_rental", "taxi_stand", "transit_station", "bicycle_rental")) return "traslado";
  if (has("tour_agency", "travel_agency", "marina", "scuba", "diving", "boat_tour_agency", "aquarium")) return "tour";
  if (has("store", "shopping_mall", "market", "supermarket", "duty_free")) return "compras";
  if (has("tourist_attraction", "museum", "park", "church", "historical_landmark", "monument", "viewpoint", "natural_feature", "cultural_landmark", "point_of_interest")) return "ver";
  return "otro";
}

/** Enlace público de Google Maps (URL scheme, no requiere guardar datos de Places). */
export function mapsLink(p: { name: string; lat: number; lng: number; googlePlaceId: string | null }): string {
  const q = encodeURIComponent(p.googlePlaceId ? p.name : `${p.lat},${p.lng}`);
  return `https://www.google.com/maps/search/?api=1&query=${q}${p.googlePlaceId ? "&query_place_id=" + encodeURIComponent(p.googlePlaceId) : ""}`;
}
