import { useMapsLibrary } from "@vis.gl/react-google-maps";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Place } from "../../shared/types";
import { newId } from "../../shared/util";
import type { Candidate } from "../state/ui";
import { catFromTypes } from "./geo";

/** Campos de Place Details (SKU Pro: sin rating ni fotos para mantener el costo bajo). */
const FIELDS = ["id", "displayName", "formattedAddress", "location", "primaryType", "types", "googleMapsURI"];

export const HAS_GOOGLE = !!import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
export const STALE_MS = 30 * 24 * 3600 * 1000;

export function toCandidate(p: google.maps.places.Place): Candidate | null {
  const loc = p.location;
  if (!loc) return null;
  return {
    googlePlaceId: p.id,
    name: p.displayName || "Lugar",
    address: p.formattedAddress || undefined,
    lat: +loc.lat().toFixed(6),
    lng: +loc.lng().toFixed(6),
    primaryType: p.primaryType ?? null,
    cat: catFromTypes([p.primaryType, ...(p.types || [])]),
    approx: false,
    mapsUrl: p.googleMapsURI || undefined,
  };
}

/** Convierte un candidato en un sitio guardado nuevo. El nombre queda como etiqueta propia y editable. */
export function candidateToPlace(c: Candidate): Place {
  return {
    id: newId("p"),
    googlePlaceId: c.googlePlaceId,
    name: c.name.slice(0, 120),
    lat: c.lat,
    lng: c.lng,
    approx: c.approx,
    cat: c.cat,
    primaryType: c.primaryType ?? null,
    note: "",
    fetchedAt: c.googlePlaceId ? Date.now() : null,
    createdAt: Date.now(),
  };
}

export function useFetchPlace() {
  const lib = useMapsLibrary("places");
  return useCallback(
    async (googlePlaceId: string): Promise<Candidate | null> => {
      if (!lib) return null;
      const p = new lib.Place({ id: googlePlaceId, requestedLanguage: "es" });
      await p.fetchFields({ fields: FIELDS });
      return toCandidate(p);
    },
    [lib],
  );
}

/** Dónde buscar: con `strict` solo da resultados dentro de la zona; sin él, solo les da prioridad. */
export interface SearchArea {
  bounds: google.maps.LatLngBoundsLiteral;
  strict: boolean;
}
const within = (a: SearchArea) => (a.strict ? { locationRestriction: a.bounds } : { locationBias: a.bounds });

export interface Suggestion {
  placeId: string;
  main: string;
  secondary: string;
  prediction: google.maps.places.PlacePrediction;
}

/** Autocompletado de Places (New) en la zona dada, con token de sesión. */
export function useAutocomplete(query: string, area: SearchArea) {
  const lib = useMapsLibrary("places");
  const token = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const [state, setState] = useState<{ q: string; status: "idle" | "busy" | "done" | "error"; items: Suggestion[] }>({ q: "", status: "idle", items: [] });

  // La zona llega como objeto nuevo en cada render: el efecto depende de su texto.
  const areaKey = JSON.stringify(area);
  useEffect(() => {
    const q = query.trim();
    if (!lib || q.length < 2) {
      setState({ q, status: "idle", items: [] });
      return;
    }
    let live = true;
    setState((s) => ({ q, status: "busy", items: s.q && q.startsWith(s.q) ? s.items : [] }));
    const t = setTimeout(async () => {
      try {
        token.current ??= new lib.AutocompleteSessionToken();
        const { suggestions } = await lib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: q,
          sessionToken: token.current,
          ...within(JSON.parse(areaKey) as SearchArea),
          language: "es",
          region: "co",
        });
        if (!live) return;
        const items = suggestions
          .map((s) => s.placePrediction)
          .filter((p): p is google.maps.places.PlacePrediction => !!p)
          .map((p) => ({ placeId: p.placeId, main: p.mainText?.text || p.text.text, secondary: p.secondaryText?.text || "", prediction: p }));
        setState({ q, status: "done", items });
      } catch {
        if (live) setState({ q, status: "error", items: [] });
      }
    }, 220);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [lib, query, areaKey]);

  /** Cierra la sesión de autocompletado pidiendo los detalles del lugar elegido. */
  const resolve = useCallback(async (s: Suggestion) => {
    const place = s.prediction.toPlace();
    await place.fetchFields({ fields: FIELDS });
    token.current = null;
    return toCandidate(place);
  }, []);

  return { ...state, ready: !!lib, resolve };
}

/** Búsqueda por texto (chips: «playas», «restaurantes»…) en la zona dada. */
export function useTextSearch() {
  const lib = useMapsLibrary("places");
  return useCallback(
    async (textQuery: string, area: SearchArea): Promise<Candidate[]> => {
      if (!lib) return [];
      const { places } = await lib.Place.searchByText({
        textQuery,
        fields: FIELDS,
        ...within(area),
        language: "es",
        region: "co",
        maxResultCount: 12,
      });
      return places.map(toCandidate).filter((c): c is Candidate => !!c);
    },
    [lib],
  );
}
