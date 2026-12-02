import { useMap } from "@vis.gl/react-google-maps";
import { useEffect, useRef, useState } from "react";
import { AREA, CATS, SEARCH_BOX } from "../../shared/trip";
import type { Place } from "../../shared/types";
import { norm } from "../../shared/util";
import { useTripData } from "../api/derived";
import { whereAt } from "../lib/itinerary";
import { HAS_GOOGLE, useAutocomplete, useTextSearch, type SearchArea } from "../lib/places";
import { useUI, type Candidate } from "../state/ui";
import { Icon, SearchIcon } from "./icons";

const CHIPS: [string, string][] = [
  ["Playas", "playas"],
  ["Restaurantes", "restaurantes"],
  ["Para ver", "lugares turísticos"],
  ["Tours y cayos", "tours en lancha y cayos"],
  ["Buceo", "buceo y snorkel"],
  ["Noche", "bares y discotecas"],
];

export const savedToCandidate = (p: Place): Candidate => ({
  googlePlaceId: p.googlePlaceId,
  name: p.name,
  lat: p.lat,
  lng: p.lng,
  primaryType: p.primaryType,
  cat: p.cat,
  approx: p.approx,
  savedId: p.id,
});

/**
 * Where to search. When adding or editing an itinerary item: the city where the travelers will be that day
 * at that time according to the flights (for a hotel, where they sleep that night). Otherwise: what is visible on the map.
 */
function useSearchArea(): SearchArea {
  const { trip } = useTripData();
  const ed = useUI((s) => s.editor?.item);
  const map = useMap();
  if (ed && ed.kind !== "flight") {
    const code = whereAt(trip.items, ed.day, ed.kind === "hotel" ? "" : ed.time);
    if (code) return { bounds: AREA[code], strict: true };
  }
  const view = map?.getBounds()?.toJSON();
  return view ? { bounds: view, strict: false } : { bounds: SEARCH_BOX, strict: true };
}

interface Props {
  onPick: (c: Candidate) => void;
  mini?: boolean;
  placeholder?: string;
  /** Name to use when marking a point by hand. */
  label?: () => string;
  chips?: boolean;
  id?: string;
}

/** Google Maps-style search: saved places + Places autocomplete + «mark by hand». */
export function PlaceSearch({ onPick, mini, placeholder = "Buscar playas, restaurantes, sitios…", label, chips, id }: Props) {
  const { trip } = useTripData();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [chip, setChip] = useState<{ label: string; status: "busy" | "done" | "error"; items: Candidate[] } | null>(null);
  const area = useSearchArea();
  const ac = useAutocomplete(open ? q : "", area);
  const textSearch = useTextSearch();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const off = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, []);

  const query = q.trim();
  const toks = norm(query).split(/\s+/).filter(Boolean);
  const saved = trip.places
    .filter((p) => toks.every((t) => norm(p.name + " " + CATS[p.cat]).includes(t)))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, query ? 5 : 6);

  const pick = (c: Candidate) => {
    setOpen(false);
    setQ("");
    setChip(null);
    onPick(c);
  };

  const runChip = async (lbl: string, text: string) => {
    if (chip?.label === lbl) return setChip(null);
    setChip({ label: lbl, status: "busy", items: [] });
    try {
      // Categories only search within the area (not the whole country).
      const items = await textSearch(text, { ...area, strict: true });
      setChip((c) => (c?.label === lbl ? { label: lbl, status: "done", items } : c));
    } catch {
      setChip((c) => (c?.label === lbl ? { label: lbl, status: "error", items: [] } : c));
    }
  };

  const manual = () => {
    setOpen(false);
    const name = query || label?.() || "Punto en el mapa";
    useUI.getState().startPick({
      label: name,
      done: (ll) => pick({ googlePlaceId: null, name, lat: +ll.lat.toFixed(5), lng: +ll.lng.toFixed(5), cat: "otro", approx: false }),
    });
  };

  const first = (): (() => void) | null => {
    if (saved[0] && query) return () => pick(savedToCandidate(saved[0]));
    if (ac.q === query && ac.items[0]) return () => void ac.resolve(ac.items[0]).then((c) => c && pick(c));
    return null;
  };

  return (
    <div className={"search" + (mini ? " mini" : "")} ref={root}>
      <div className="box">
        <SearchIcon />
        <input
          id={id}
          type="search"
          value={q}
          placeholder={placeholder}
          autoComplete="off"
          aria-label={placeholder}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              (e.target as HTMLInputElement).blur();
            }
            if (e.key === "Enter") {
              e.preventDefault();
              first()?.();
            }
          }}
        />
      </div>
      {open ? (
        <div className="results">
          {!query && chips && HAS_GOOGLE ? (
            <div className="fchips">
              {CHIPS.map(([lbl, text]) => (
                <button key={lbl} type="button" aria-pressed={chip?.label === lbl} onClick={() => runChip(lbl, text)}>
                  {lbl}
                </button>
              ))}
            </div>
          ) : null}
          {!query && chip ? (
            <>
              <h4>{chip.label} en la isla</h4>
              {chip.status === "busy" ? <p className="resmsg">Buscando…</p> : null}
              {chip.status === "error" ? <p className="resmsg">No se pudo consultar Google.</p> : null}
              {chip.status === "done" && !chip.items.length ? <p className="resmsg">Sin resultados.</p> : null}
              {chip.items.map((c) => (
                <button key={c.googlePlaceId} type="button" className="res" onClick={() => pick(c)}>
                  <span className="ic">
                    <Icon name="pin" className="" />
                  </span>
                  <b>{c.name}</b>
                  <span>{c.address || CATS[c.cat]}</span>
                </button>
              ))}
            </>
          ) : null}
          {saved.length ? (
            <>
              <h4>{query ? "En tus sitios guardados" : "Guardados recientemente"}</h4>
              {saved.map((p) => (
                <button key={p.id} type="button" className="res saved-hit" onClick={() => pick(savedToCandidate(p))}>
                  <span className="ic">
                    <Icon name="bookmark" className="" />
                  </span>
                  <b>{p.name}</b>
                  <span>
                    {CATS[p.cat]}
                    {p.approx ? " · ubicación aproximada" : ""}
                  </span>
                </button>
              ))}
            </>
          ) : null}
          {query && HAS_GOOGLE ? (
            <>
              <h4>Google Maps</h4>
              {!ac.ready ? <p className="resmsg">Cargando Google…</p> : null}
              {ac.ready && ac.status === "busy" && !ac.items.length ? <p className="resmsg">Buscando…</p> : null}
              {ac.status === "error" ? <p className="resmsg">No se pudo consultar Google.</p> : null}
              {ac.status === "done" && !ac.items.length ? <p className="resmsg">Sin resultados en la isla para «{query}».</p> : null}
              {ac.items.map((s) => (
                <button key={s.placeId} type="button" className="res" onClick={() => void ac.resolve(s).then((c) => c && pick(c))}>
                  <span className="ic">
                    <Icon name="pin" className="" />
                  </span>
                  <b>{s.main}</b>
                  <span>{s.secondary}</span>
                </button>
              ))}
            </>
          ) : null}
          {!HAS_GOOGLE && query ? <p className="resmsg">Configura VITE_GOOGLE_MAPS_API_KEY para buscar en Google Maps.</p> : null}
          <button type="button" className="res act" onClick={manual}>
            <span className="ic">
              <Icon name="target" className="" />
            </span>
            <b>{query ? `Marcar «${query}» a mano en el mapa` : "Marcar un punto a mano en el mapa"}</b>
            <span>Toca el sitio exacto y queda guardado</span>
          </button>
          {HAS_GOOGLE ? (
            <div className="gattr">
              con la tecnología de <b>Google</b>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
