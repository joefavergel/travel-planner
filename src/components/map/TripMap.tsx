import {
  AdvancedMarker,
  APILoadingStatus,
  ColorScheme,
  InfoWindow,
  Map,
  Polyline,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
  type MapMouseEvent,
} from "@vis.gl/react-google-maps";
import { Fragment, useEffect, useState } from "react";
import { AIR, CATS, ISLAND_BOUNDS, MODE_LABEL } from "../../../shared/trip";
import type { AirportCode } from "../../../shared/types";
import { useTripActions } from "../../api/actions";
import { focusDay, useDayLegs, useSelectedDay, useTripData } from "../../api/derived";
import { arc, boundsOf, mapsLink } from "../../lib/geo";
import { onDay, optionLetter } from "../../lib/itinerary";
import { HAS_GOOGLE, useFetchPlace } from "../../lib/places";
import { useUI, type Candidate } from "../../state/ui";
import { fmtDur } from "../../../shared/util";
import { Icon, MODE_ICON, Stroke } from "../icons";
import { AccountPopover } from "../AccountPopover";
import { ActivitySheet } from "../ActivitySheet";
import { OptionTarget } from "../OptionTarget";
import { SavedPanel } from "../SavedPanel";
import { PlaceSearch, savedToCandidate } from "../PlaceSearch";
import { FloatingButtons, RouteCard } from "./MapControls";

const MAP_ID = import.meta.env.VITE_GOOGLE_MAP_ID || "DEMO_MAP_ID";
const ROUTE_BOUNDS = boundsOf(Object.values(AIR))!;
/** Room for the controls over the map: search and segmented controls on top, floating buttons on the right. */
const PAD = { top: 132, left: 40, right: 96, bottom: 72 };
/** Flight arcs: light and dashed (a literal: CSS variables don't reach Google's polylines). */
const FLIGHT_COLOR = "#d6dfe0";

/** Google map with the itinerary: replaces the Leaflet MapView from the original HTML. */
export function TripMap() {
  const overlay = useUI((s) => s.overlay);
  return (
    <section className="mapwrap" aria-label="Mapa">
      {HAS_GOOGLE ? <GoogleLayer /> : <NoMap text="Falta VITE_GOOGLE_MAPS_API_KEY en .env. El itinerario sigue funcionando sin el mapa." />}
      <div className="overlay ov-search">
        <MapSearch />
      </div>
      <AccountButton />
      <div className="overlay ov-controls">
        <DayScope />
        <ViewToggle />
      </div>
      <PickBar />
      <RouteCard />
      <FloatingButtons />
      {overlay === "sheet" ? <ActivitySheet /> : overlay === "saved" ? <SavedPanel /> : overlay === "account" ? <AccountPopover /> : null}
    </section>
  );
}

function NoMap({ text }: { text: string }) {
  return (
    <div id="map">
      <div className="nomap">{text}</div>
    </div>
  );
}

function GoogleLayer() {
  const status = useApiLoadingStatus();
  const pick = useUI((s) => s.pick);
  const editing = useUI((s) => !!s.editor && s.editor.item.kind !== "flight");
  const fetchPlace = useFetchPlace();
  const act = useTripActions();

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE)
    return <NoMap text="No se pudo cargar Google Maps (revisa la clave o la conexión). El itinerario sigue funcionando; recarga para intentarlo de nuevo." />;

  const onClick = (e: MapMouseEvent) => {
    const ui = useUI.getState();
    const ll = e.detail.latLng;
    if (ui.pick && ll) {
      const done = ui.pick.done;
      ui.stopPick();
      done(ll);
      return;
    }
    if (e.detail.placeId) {
      // Google map POI: open our own card instead of Google's.
      e.stop();
      void fetchPlace(e.detail.placeId).then((c) => {
        if (!c) return;
        if (editing) {
          const id = act.saveCandidate(c);
          const ed = useUI.getState().editor;
          if (ed) ui.patchEditor({ placeId: id, ...(ed.item.title ? {} : { title: c.name }), ...(ed.isNew && ed.item.cat === "otro" ? { cat: c.cat } : {}) });
        } else ui.setCandidate({ ...c, savedId: act.findSaved(c)?.id });
      });
      return;
    }
    ui.setCandidate(null);
  };

  return (
    <div id="map" className={pick ? "picking" : undefined}>
      <Map
        mapId={MAP_ID}
        defaultBounds={{ ...ISLAND_BOUNDS, padding: PAD }}
        gestureHandling="greedy"
        disableDefaultUI
        scaleControl
        clickableIcons
        colorScheme={ColorScheme.DARK}
        draggableCursor={pick ? "crosshair" : undefined}
        onClick={onClick}
        style={{ position: "absolute", inset: 0 }}
      >
        <CameraController />
        <FlightLayer />
        <DayRoutes />
        <ActivityPins />
        <SavedPins />
        <DraftMarker />
        <CandidateInfo />
      </Map>
    </div>
  );
}

/** Day shown on the map: the selected day, or null when the map shows the whole trip. */
function useMapDay(): string | null {
  const day = useSelectedDay();
  const scope = useUI((s) => s.mapScope);
  return scope === "day" ? day : null;
}

/* ---------- camera: applies focus requests from the rest of the app ---------- */
function CameraController() {
  const map = useMap();
  const camera = useUI((s) => s.camera);
  useEffect(() => {
    if (!map || !camera) return;
    if (camera.kind === "point") {
      const zoom = Math.max(map.getZoom() ?? 0, camera.zoom);
      if (zoom !== map.getZoom()) map.setZoom(zoom);
      // With part of the map hidden on the right, the point goes to the middle of what is still visible.
      const proj = map.getProjection();
      const pt = camera.padRight && proj ? proj.fromLatLngToPoint(camera) : null;
      const center = pt && proj ? proj.fromPointToLatLng(new google.maps.Point(pt.x + camera.padRight! / 2 / 2 ** zoom, pt.y)) : null;
      map.panTo(center ?? { lat: camera.lat, lng: camera.lng });
      return;
    }
    const bounds = camera.kind === "view" ? (camera.view === "route" ? ROUTE_BOUNDS : ISLAND_BOUNDS) : camera.bounds;
    map.fitBounds(bounds, camera.kind === "bounds" && camera.padRight ? { ...PAD, right: PAD.right + camera.padRight } : PAD);
    const max = camera.kind === "bounds" ? camera.maxZoom : undefined;
    if (max) {
      const l = google.maps.event.addListenerOnce(map, "idle", () => {
        if ((map.getZoom() ?? 0) > max) map.setZoom(max);
      });
      return () => google.maps.event.removeListener(l);
    }
  }, [map, camera]);
  return null;
}

/* ---------- flights: dashed light arcs and airports ---------- */
const dotted = (scale = 1.6, repeat = "10px"): google.maps.IconSequence[] => [
  { icon: { path: google.maps.SymbolPath.CIRCLE, scale, fillOpacity: 1, strokeOpacity: 0 }, offset: "0", repeat },
];
const dashed = (repeat = "13px"): google.maps.IconSequence[] => [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 0.75, scale: 3 }, offset: "0", repeat }];

function FlightLayer() {
  const { list } = useTripData();
  const sel = useUI((s) => s.sel);
  const hot = useUI((s) => s.hot);
  const mapDay = useMapDay();
  const flights = list.filter((f) => f.kind === "flight" && f.from in AIR && f.to in AIR && (!mapDay || onDay(f, mapDay)));
  const used = new Set(flights.flatMap((f) => [f.from, f.to]));
  const hotFlight = flights.find((f) => f.id === hot);
  return (
    <>
      {flights.map((f) => {
        const icons = dashed().map((s) => ({ ...s, icon: { ...(s.icon as google.maps.Symbol), strokeColor: FLIGHT_COLOR, strokeOpacity: sel === f.id ? 0.95 : 0.55 } }));
        return (
          <Polyline
            key={f.id}
            path={arc(AIR[f.from as AirportCode], AIR[f.to as AirportCode])}
            strokeOpacity={0}
            strokeWeight={8}
            icons={icons}
            onClick={() => {
              useUI.getState().reveal(f);
              useUI.getState().select(f.id, "map");
            }}
          />
        );
      })}
      {[...used].map((code) => {
        const a = AIR[code as AirportCode];
        const isHot = hotFlight && (hotFlight.from === code || hotFlight.to === code);
        return (
          <AdvancedMarker key={code} position={a} title={`${a.full} (${a.city})`} zIndex={-1} anchorLeft="-50%" anchorTop="-50%">
            <div className={"apt" + (isHot ? " hot" : "")}>{code}</div>
          </AdvancedMarker>
        );
      })}
    </>
  );
}

/* ---------- each day's route: Google's if a transport was chosen, otherwise the dotted straight line ---------- */
function DayRoutes() {
  const { days } = useTripData();
  const mapDay = useMapDay();
  return (
    <>
      {days.filter((d) => !mapDay || d.d === mapDay).map((d) => (
        <DayRoute key={d.d} day={d.d} color={d.c} />
      ))}
    </>
  );
}

function DayRoute({ day, color }: { day: string; color: string }) {
  const geometry = useMapsLibrary("geometry");
  const { legs, routes: data } = useDayLegs(day);
  // Label of the leg under the cursor (or the last one tapped on a phone): travel mode and time.
  const [tip, setTip] = useState<{ i: number; pos: google.maps.LatLngLiteral } | null>(null);
  const straight = dashed().map((s) => ({ ...s, icon: { ...(s.icon as google.maps.Symbol), strokeColor: color } }));
  const walk = dotted(2.2, "9px").map((s) => ({ ...s, icon: { ...(s.icon as google.maps.Symbol), fillColor: color, strokeColor: color } }));
  const tipLeg = tip ? legs[tip.i] : undefined;
  const tipRoute = tip ? data?.[tip.i] : undefined;
  return (
    <>
      {legs.map((l, i) => {
        const r = data?.[i];
        if (!r || !geometry)
          return <Polyline key={i} path={[{ lat: l.from.lat, lng: l.from.lng }, { lat: l.to.lat, lng: l.to.lng }]} strokeOpacity={0} icons={straight} clickable={false} />;
        const path = geometry.encoding.decodePath(r.polyline);
        const show = (e: google.maps.MapMouseEvent) => e.latLng && setTip({ i, pos: e.latLng.toJSON() });
        return (
          <Fragment key={i}>
            {l.mode === "WALK" ? (
              <Polyline path={path} strokeOpacity={0} icons={walk} clickable={false} />
            ) : (
              <Polyline path={path} strokeColor={color} strokeOpacity={0.85} strokeWeight={5} clickable={false} />
            )}
            {/* Invisible band wider than the line, so the leg is easy to hover or tap. */}
            <Polyline path={path} strokeOpacity={0} strokeWeight={18} zIndex={1} onMouseOver={show} onClick={show} onMouseOut={() => setTip(null)} />
          </Fragment>
        );
      })}
      {tip && tipLeg?.mode && tipRoute ? (
        <AdvancedMarker position={tip.pos} zIndex={4000} anchorLeft="-50%" anchorTop="-100%">
          <div className="rtip" style={{ ["--c" as string]: color }} aria-label={MODE_LABEL[tipLeg.mode]}>
            <Icon name={MODE_ICON[tipLeg.mode]} />≈ {fmtDur(Math.max(1, Math.round(tipRoute.durationS / 60)))}
          </div>
        </AdvancedMarker>
      ) : null}
    </>
  );
}

/* ---------- activities: numbered circles in the day's color; hotels: rounded squares with the bed ---------- */
function ActivityPins() {
  const { list, places, nums, day } = useTripData();
  const sel = useUI((s) => s.sel);
  const hot = useUI((s) => s.hot);
  const editingId = useUI((s) => s.editor?.item.id);
  const mapDay = useMapDay();
  return (
    <>
      {list.map((it) => {
        if (it.kind === "flight" || !it.placeId || it.id === editingId || (mapDay && !onDay(it, mapDay))) return null;
        const p = places.get(it.placeId);
        if (!p) return null;
        const isSel = sel === it.id;
        const cls = "pin" + (p.approx ? " approx" : "") + (isSel ? " sel" : "") + (hot === it.id ? " hot" : "");
        return (
          <AdvancedMarker
            key={it.id}
            position={{ lat: p.lat, lng: p.lng }}
            title={it.title || p.name}
            zIndex={isSel ? 1000 : hot === it.id ? 900 : nums[it.id]}
            anchorLeft="-50%"
            anchorTop="-50%"
            onClick={() => {
              useUI.getState().reveal(it);
              useUI.getState().select(it.id, "map");
            }}
            onMouseEnter={() => useUI.getState().setHot(it.id)}
            onMouseLeave={() => useUI.getState().setHot(null)}
          >
            <div className={cls + (it.kind === "hotel" ? " hotel" : "")} style={{ ["--c" as string]: day(it.day).c }}>
              {it.kind === "hotel" ? <Icon name="bed" className="" /> : nums[it.id]}
            </div>
          </AdvancedMarker>
        );
      })}
    </>
  );
}

/* ---------- activity options and unassigned saved places ---------- */
function SavedPins() {
  const { trip, list, places, uses, day } = useTripData();
  const hot = useUI((s) => s.hot);
  const sel = useUI((s) => s.sel);
  const candId = useUI((s) => s.candidate?.savedId);
  const editor = useUI((s) => s.editor);
  const mapDay = useMapDay();

  // Visible options: those of undecided activities, the selected/highlighted one and the one being edited.
  const optionPins: { key: string; itemId: string; day: string; letter: string; p: (typeof trip.places)[number] }[] = [];
  for (const it0 of list) {
    const it = editor?.item.id === it0.id ? editor.item : it0;
    if (it.kind === "flight" || !it.options.length || (mapDay && !onDay(it, mapDay) && editor?.item.id !== it.id)) continue;
    const show = !it.placeId || sel === it.id || hot === it.id || editor?.item.id === it.id;
    if (!show) continue;
    it.options.forEach((pid, i) => {
      const p = places.get(pid);
      if (p && pid !== it.placeId) optionPins.push({ key: it.id + ":" + pid, itemId: it.id, day: it.day, letter: optionLetter(i), p });
    });
  }
  if (editor && !list.some((x) => x.id === editor.item.id))
    editor.item.options.forEach((pid, i) => {
      const p = places.get(pid);
      if (p && pid !== editor.item.placeId) optionPins.push({ key: "new:" + pid, itemId: editor.item.id, day: editor.item.day, letter: optionLetter(i), p });
    });
  const shownAsOption = new Set(optionPins.map((o) => o.p.id));

  return (
    <>
      {optionPins.map((o) => {
        const isHot = hot === o.itemId || hot === "place:" + o.p.id;
        return (
          <AdvancedMarker
            key={o.key}
            position={{ lat: o.p.lat, lng: o.p.lng }}
            title={`Opción ${o.letter}: ${o.p.name}`}
            zIndex={isHot ? 850 : 5}
            anchorLeft="-50%"
            anchorTop="-50%"
            onClick={() => {
              const ui = useUI.getState();
              if (!ui.editor) {
                const it = list.find((x) => x.id === o.itemId);
                if (it) ui.reveal(it);
                ui.select(o.itemId, "map");
              }
              ui.setCandidate(savedToCandidate(o.p));
            }}
            onMouseEnter={() => useUI.getState().setHot(o.itemId)}
            onMouseLeave={() => useUI.getState().setHot(null)}
          >
            <div className={"pin option" + (isHot ? " hot" : "")} style={{ ["--c" as string]: day(o.day).c }}>
              {o.letter}
            </div>
          </AdvancedMarker>
        );
      })}
      {trip.places.map((p) => {
        const chosenSomewhere = (uses.get(p.id) || []).some((u) => u.chosen);
        if (chosenSomewhere || shownAsOption.has(p.id) || p.id === editor?.item.placeId || p.id === candId) return null;
        const isHot = hot === "place:" + p.id;
        return (
          <AdvancedMarker
            key={p.id}
            position={{ lat: p.lat, lng: p.lng }}
            title={`${p.name} · guardado`}
            zIndex={isHot ? 800 : 1}
            anchorLeft="-50%"
            anchorTop="-50%"
            onClick={() => useUI.getState().setCandidate(savedToCandidate(p))}
            onMouseEnter={() => useUI.getState().setHot("place:" + p.id)}
            onMouseLeave={() => useUI.getState().setHot(null)}
          >
            <div className={"pin saved" + (isHot ? " hot" : "")}>
              <Icon name="bookmark" className="" />
            </div>
          </AdvancedMarker>
        );
      })}
    </>
  );
}

/* ---------- pin of the place being edited (draggable if it doesn't come from Google) ---------- */
function DraftMarker() {
  const editor = useUI((s) => s.editor);
  const data = useTripData();
  const p = editor?.item.placeId ? data.places.get(editor.item.placeId) : undefined;
  if (!editor || !p) return null;
  const pos = editor.moved ?? { lat: p.lat, lng: p.lng };
  const day = data.day(editor.item.day);
  return (
    <AdvancedMarker
      position={pos}
      draggable={!p.googlePlaceId}
      title={p.googlePlaceId ? p.name : "Arrastra para ajustar"}
      zIndex={3000}
      anchorLeft="-50%"
      anchorTop="-50%"
      onDragEnd={(e) => e.latLng && useUI.getState().moveDraft({ lat: e.latLng.lat(), lng: e.latLng.lng() })}
    >
      <div className="pin draft" style={{ ["--c" as string]: day.c }}>
        <Icon name="pin" className="" />
      </div>
    </AdvancedMarker>
  );
}

/* ---------- card of the chosen place ---------- */
function CandidateInfo() {
  const c = useUI((s) => s.candidate);
  const fetchPlace = useFetchPlace();
  const [details, setDetails] = useState<Candidate | null>(null);

  // For saved Google places, the address is fetched on open (it is not stored).
  useEffect(() => {
    setDetails(null);
    if (c?.googlePlaceId && !c.address) {
      let live = true;
      fetchPlace(c.googlePlaceId).then((d) => live && setDetails(d), () => {});
      return () => {
        live = false;
      };
    }
  }, [c, fetchPlace]);

  if (!c) return null;
  return (
    <>
      <AdvancedMarker position={c} zIndex={2000} anchorLeft="-50%" anchorTop="-50%">
        <div className="pin cand">
          <Icon name="pin" className="" />
        </div>
      </AdvancedMarker>
      <InfoWindow position={c} pixelOffset={[0, -18]} onCloseClick={() => useUI.getState().setCandidate(null)} headerDisabled>
        <CandidateCard c={c} address={c.address || details?.address} mapsUrl={c.mapsUrl || details?.mapsUrl} />
      </InfoWindow>
    </>
  );
}

function CandidateCard({ c, address, mapsUrl }: { c: Candidate; address?: string; mapsUrl?: string }) {
  const act = useTripActions();
  const saved = act.findSaved(c);
  const { uses, days, day } = useTripData();
  const used = saved ? uses.get(saved.id) || [] : [];
  const editing = useUI((s) => s.editor);
  const pid = () => saved?.id ?? act.saveCandidate(c);
  return (
    <div className="candcard">
      <b>{saved?.name || c.name}</b>
      <span className="sub">{[CATS[saved?.cat || c.cat], address, c.approx ? "ubicación aproximada" : ""].filter(Boolean).join(" · ")}</span>
      {used.length ? (
        <span className="sub">
          {used
            .map(({ it, chosen, letter }) => `${chosen ? "" : `Opción ${letter} · `}${it.title || "Actividad"} (${day(it.day).dow} ${day(it.day).n}${it.time ? " " + it.time : ""})`)
            .join(" · ")}
        </span>
      ) : null}
      {used
        .filter((u) => !u.chosen)
        .map(({ it }) => (
          <button key={it.id} type="button" className="btn small primary" onClick={() => act.chooseOption(it.id, saved!.id)}>
            Elegir para «{it.title || "la actividad"}»
          </button>
        ))}
      {editing && editing.item.kind === "hotel" ? (
        <div className="row2">
          <button
            type="button"
            className="btn small primary"
            onClick={() => {
              const id = pid();
              const ed = useUI.getState().editor;
              if (ed) useUI.getState().patchEditor({ placeId: id, ...(ed.item.title ? {} : { title: saved?.name || c.name }) });
              useUI.getState().setCandidate(null);
            }}
          >
            Usar este sitio para el hotel
          </button>
        </div>
      ) : editing && editing.item.kind === "act" ? (
        <div className="row2">
          <button
            type="button"
            className="btn small"
            onClick={() => {
              const id = pid();
              const ed = useUI.getState().editor;
              if (ed) useUI.getState().patchEditor({ options: [...ed.item.options.filter((x) => x !== id), id] });
              useUI.getState().setCandidate(null);
            }}
          >
            Agregar como opción a la actividad
          </button>
        </div>
      ) : (
        <>
          <div className="row2">
            {saved || c.savedId ? (
              <span className="sub">✓ En tus sitios guardados</span>
            ) : (
              <button type="button" className="btn small" onClick={() => useUI.getState().setCandidate({ ...c, savedId: act.saveCandidate(c) })}>
                Guardar sitio
              </button>
            )}
            <select aria-label="Agregar al itinerario" value="" onChange={(e) => e.target.value && act.planCandidate(c, e.target.value)}>
              <option value="">Nueva actividad el…</option>
              {days.map((d) => (
                <option key={d.d} value={d.d}>
                  {d.dow} {d.n}
                </option>
              ))}
            </select>
          </div>
          <div className="row2">
            <OptionTarget
              placeId={saved?.id}
              onPick={(itemId) => {
                const id = pid();
                act.addOption(itemId, id);
                useUI.getState().setCandidate({ ...c, savedId: id });
              }}
            />
          </div>
        </>
      )}
      <a href={mapsUrl || mapsLink({ ...c, name: saved?.name || c.name })} target="_blank" rel="noopener noreferrer">
        Ver en Google Maps
      </a>
    </div>
  );
}

/* ---------- map controls ---------- */
function MapSearch() {
  const act = useTripActions();
  return (
    <PlaceSearch
      chips
      onPick={(c) => {
        const ui = useUI.getState();
        const ed = ui.editor;
        if (ed && ed.item.kind !== "flight") {
          const id = act.saveCandidate(c);
          ui.patchEditor({ placeId: id, ...(ed.item.title ? {} : { title: c.name }) });
        } else ui.setCandidate({ ...c, savedId: act.findSaved(c)?.id ?? c.savedId });
        ui.focus({ kind: "point", lat: c.lat, lng: c.lng, zoom: 15 });
      }}
    />
  );
}

/** The map shows the selected day (and frames it) or the whole trip (the camera stays where it is). */
function DayScope() {
  const data = useTripData();
  const day = useSelectedDay();
  const scope = useUI((s) => s.mapScope);
  const d = data.day(day);
  return (
    <div className="seg" role="group" aria-label="Días en el mapa">
      <button
        type="button"
        className="dayseg"
        style={{ ["--day" as string]: d.c }}
        aria-pressed={scope === "day"}
        onClick={() => {
          useUI.getState().setMapScope("day");
          focusDay(data, day);
        }}
      >
        {d.dow} {d.n}
      </button>
      <button type="button" aria-pressed={scope === "trip"} onClick={() => useUI.getState().setMapScope("trip")}>
        Todo el viaje
      </button>
    </div>
  );
}

/** Top right: opens the account popover. */
function AccountButton() {
  const open = useUI((s) => s.overlay === "account");
  return (
    <button type="button" className="avatar" data-account-trigger aria-label="Tu cuenta" aria-expanded={open} onClick={() => useUI.getState().toggleOverlay("account")}>
      <Stroke name="user" />
    </button>
  );
}

/** Pressed only while the camera shows that overview (none when a day or an item is framed). Before any camera request the map opens on the island. */
function ViewToggle() {
  const view = useUI((s) => (!s.camera ? "island" : s.camera.kind === "view" ? s.camera.view : null));
  return (
    <div className="seg" role="group" aria-label="Vista del mapa">
      <button type="button" aria-pressed={view === "island"} onClick={() => useUI.getState().setView("island")}>
        San Andrés
      </button>
      <button type="button" aria-pressed={view === "route"} onClick={() => useUI.getState().setView("route")}>
        Vuelos
      </button>
    </div>
  );
}

function PickBar() {
  const pick = useUI((s) => s.pick);
  if (!pick) return null;
  return (
    <div className="overlay ov-pick">
      <span>Toca el mapa para ubicar «{pick.label}»</span>
      <button type="button" onClick={() => useUI.getState().stopPick()}>
        Cancelar
      </button>
    </div>
  );
}
