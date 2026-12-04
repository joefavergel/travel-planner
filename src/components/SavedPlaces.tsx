import { useDraggable } from "@dnd-kit/core";
import { useState } from "react";
import { CATS } from "../../shared/trip";
import type { Cat, Place } from "../../shared/types";
import { useTripActions } from "../api/actions";
import { useTripData } from "../api/derived";
import { mapsLink } from "../lib/geo";
import { useUI } from "../state/ui";
import { Icon } from "./icons";
import { OptionTarget } from "./OptionTarget";
import { PlaceSearch, savedToCandidate } from "./PlaceSearch";

type Filter = "all" | "unassigned" | Cat;

/** List of saved places: search, save and assign them (by dragging onto a day or with «Asignar a…»). */
export function SavedPlaces() {
  const { trip, uses } = useTripData();
  const act = useTripActions();
  const [filter, setFilter] = useState<Filter>("all");
  const cats = [...new Set(trip.places.map((p) => p.cat))];
  const shown = trip.places
    .filter((p) => (filter === "all" ? true : filter === "unassigned" ? !uses.has(p.id) : p.cat === filter))
    .sort((a, b) => Number(uses.has(a.id)) - Number(uses.has(b.id)) || b.createdAt - a.createdAt);

  return (
    <div className="saved">
      <PlaceSearch
        mini
        chips
        placeholder="Buscar en Google y guardar…"
        onPick={(c) => {
          useUI.getState().setCandidate({ ...c, savedId: act.saveCandidate(c) });
          useUI.getState().focus({ kind: "point", lat: c.lat, lng: c.lng, zoom: 15 });
        }}
      />
      {trip.places.length ? (
        <div className="filters" role="group" aria-label="Filtrar sitios">
          {(["all", "unassigned", ...cats] as Filter[]).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === "all" ? "Todos" : f === "unassigned" ? "Sin asignar" : CATS[f as Cat]}
            </button>
          ))}
        </div>
      ) : (
        <p className="nosaved">
          Todavía no hay sitios guardados. Búscalos aquí o en el mapa, o toca un lugar del mapa de Google, y usa <b>Guardar sitio</b>. Luego
          arrástralos a un día de arriba para planearlos.
        </p>
      )}
      <div className="pcards">
        {shown.map((p) => (
          <PlaceCard key={p.id} p={p} />
        ))}
      </div>
    </div>
  );
}

function PlaceCard({ p }: { p: Place }) {
  const { uses, days, day } = useTripData();
  const act = useTripActions();
  const hot = useUI((s) => s.hot === "place:" + p.id);
  const [armed, setArmed] = useState(false);
  const used = uses.get(p.id) || [];
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: "place:" + p.id, data: { placeId: p.id } });
  const firstDay = used[0] ? day(used[0].it.day) : null;
  const chosenUses = used.filter((u) => u.chosen).length;

  const look = () => {
    useUI.getState().setCandidate(savedToCandidate(p));
    useUI.getState().focus({ kind: "point", lat: p.lat, lng: p.lng, zoom: 15 });
  };

  return (
    <article
      ref={setNodeRef}
      className={"pcard" + (hot ? " hot" : "")}
      style={{ ["--day" as string]: firstDay?.c ?? "var(--muted)", opacity: isDragging ? 0.4 : 1 }}
      onMouseEnter={() => useUI.getState().setHot("place:" + p.id)}
      onMouseLeave={() => useUI.getState().setHot(null)}
    >
      <button type="button" className="grip" aria-label={`Arrastrar ${p.name} a un día`} {...attributes} {...listeners}>
        <Icon name="grip" className="" />
      </button>
      <div style={{ display: "grid", gap: 4, minWidth: 0 }}>
        <h3 onClick={look}>{p.name}</h3>
        <div className="meta">
          <span className="chip">{CATS[p.cat]}</span>
          {p.approx ? <span className="tagx">aprox.</span> : null}
          {!used.length ? <span>Sin asignar</span> : null}
        </div>
        {used.length ? (
          <div className="uses">
            {used.map(({ it, chosen, letter }) => (
              <button
                key={it.id}
                type="button"
                className={"use" + (chosen ? "" : " opt-use")}
                title={chosen ? it.title : `Opción ${letter} para «${it.title}»`}
                style={{ ["--day" as string]: day(it.day).c }}
                onClick={() => {
                  useUI.getState().reveal(it);
                  useUI.getState().select(it.id, "map");
                  useUI.getState().focus({ kind: "point", lat: p.lat, lng: p.lng, zoom: 15 });
                }}
              >
                {chosen ? "" : `Opción ${letter} · `}
                {day(it.day).dow} {day(it.day).n}
                {it.time ? " · " + it.time : ""}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="acts">
        <a className="edit" href={mapsLink(p)} target="_blank" rel="noopener noreferrer" aria-label="Abrir en Google Maps" title="Abrir en Google Maps">
          <Icon name="open" />
        </a>
        <button
          type="button"
          className="edit"
          aria-label={armed ? "Confirmar: quitar de guardados" : "Quitar de guardados"}
          title={armed ? (used.length ? `Se quitará de ${used.length} actividad(es). ¿Seguro?` : "¿Seguro?") : "Quitar de guardados"}
          style={armed ? { color: "var(--accent)" } : undefined}
          onClick={() => (armed ? act.deletePlace.mutate(p.id) : setArmed(true))}
          onBlur={() => setArmed(false)}
        >
          <Icon name="trash" />
        </button>
      </div>
      <div className="assign">
        <select
          aria-label={`Asignar ${p.name} a un día`}
          value=""
          onChange={(e) => e.target.value && act.planPlace(p.id, p.name, p.cat, e.target.value)}
        >
          <option value="">{chosenUses ? "Asignar otra vez a…" : "Asignar a…"}</option>
          {days.map((d) => (
            <option key={d.d} value={d.d}>
              {d.dow} {d.n} · {d.tag}
            </option>
          ))}
        </select>
        <OptionTarget placeId={p.id} onPick={(itemId) => act.addOption(itemId, p.id)} />
      </div>
    </article>
  );
}
