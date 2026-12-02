import { DndContext, DragOverlay, PointerSensor, pointerWithin, rectIntersection, type CollisionDetection, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { useIsMutating, useQuery } from "@tanstack/react-query";
import { APIProvider } from "@vis.gl/react-google-maps";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTripActions } from "./api/actions";
import { api, ApiError } from "./api/client";
import { focusDay, TripProvider, useSelectedDay, useTripData } from "./api/derived";
import { useLiveSync, useTrip } from "./api/hooks";
import { BudgetScreen } from "./components/BudgetScreen";
import { EditorDrawer } from "./components/EditorDrawer";
import { Header, type Status } from "./components/Header";
import { Icon } from "./components/icons";
import { TripMap } from "./components/map/TripMap";
import { Timeline } from "./components/Timeline";
import { TripSettings } from "./components/TripSettings";
import { defaultDay, localDay } from "./lib/home";
import { HAS_GOOGLE, STALE_MS, useFetchPlace } from "./lib/places";
import { useUI } from "./state/ui";

export function App() {
  const session = useQuery({ queryKey: ["session"], queryFn: api.session });
  if (session.isPending) return <div className="loading">Abriendo…</div>;
  if (session.data?.authRequired && !session.data.ok) return <Login onOk={() => session.refetch()} />;
  return <TripGate />;
}

function TripGate() {
  const trip = useTrip();
  if (trip.isPending) return <div className="loading">Cargando el itinerario…</div>;
  if (trip.isError || !trip.data)
    return (
      <div className="loading">
        {trip.error instanceof ApiError && trip.error.status === 401 ? "La sesión expiró: recarga la página." : "No se pudo cargar el itinerario. Revisa que el servidor esté corriendo."}
      </div>
    );
  const body = (
    <TripProvider trip={trip.data}>
      <Shell />
    </TripProvider>
  );
  return HAS_GOOGLE ? (
    <APIProvider apiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY} language="es" region="CO" libraries={["places", "marker"]}>
      {body}
    </APIProvider>
  ) : (
    body
  );
}

function Shell() {
  const live = useLiveSync(true);
  const saving = useIsMutating();
  const error = useUI((s) => s.error);
  const day = useUI((s) => s.day);
  const overlay = useUI((s) => s.overlay);
  const screen = useUI((s) => s.screen);
  const data = useTripData();
  const { days } = data;
  const selectedDay = useSelectedDay();
  const framed = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  useRefreshStalePlaces();

  // Default day: today if it falls within the trip, otherwise the first day (also when the chosen day left the trip).
  useEffect(() => {
    if (!day || !days.some((d) => d.d === day)) useUI.setState({ day: defaultDay(days.map((d) => d.d), localDay()) });
  }, [day, days]);

  // Frame the day shown on load, once (later the day cards and the map controls move the camera).
  useEffect(() => {
    if (framed.current) return;
    framed.current = true;
    focusDay(data, selectedDay);
  }, [data, selectedDay]);

  // Esc closes the open overlay. Events a component already stopped (e.g. the amount form) never get here.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || useUI.getState().overlay === "none") return;
      // Blurring first lets a focused field (the trip notes) save before it unmounts.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      useUI.getState().closeOverlay();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => useUI.getState().setError(null), 6000);
    return () => clearTimeout(t);
  }, [error]);

  const status: Status = error
    ? { kind: "bad", text: error }
    : saving
      ? { kind: "busy", text: "Guardando…" }
      : live === "live"
        ? { kind: "ok", text: "Sincronizado" }
        : live === "offline"
          ? { kind: "bad", text: "Sin conexión: puede estar desactualizado" }
          : { kind: "busy", text: "Conectando…" };

  return (
    <DragLayer>
      {/* Home stays mounted under the budget screen (inert), so the Google map keeps its state. */}
      <div className="app" inert={screen === "budget"}>
        <section className="plan" aria-label="Itinerario">
          <Header status={status} />
          <div className="scroll" ref={scrollRef}>
            <Timeline scrollRef={scrollRef} />
          </div>
          <EditorDrawer />
        </section>
        <TripMap />
      </div>
      {overlay === "trip" ? <TripSettings /> : null}
      {screen === "budget" ? <BudgetScreen /> : null}
    </DragLayer>
  );
}

/** First whatever is under the pointer; if there is nothing (touch), by overlap. */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

/** Dragging a saved place onto a day (day bar or day section) creates the activity. */
function DragLayer({ children }: { children: ReactNode }) {
  const { places } = useTripData();
  const act = useTripActions();
  const [dragging, setDragging] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }));
  const onEnd = (e: DragEndEvent) => {
    setDragging(null);
    document.body.classList.remove("dragging");
    const placeId = e.active.data.current?.placeId as string | undefined;
    const day = e.over?.data.current?.day as string | undefined;
    const p = placeId ? places.get(placeId) : undefined;
    if (p && day) act.planPlace(p.id, p.name, p.cat, day);
  };
  const p = dragging ? places.get(dragging) : undefined;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={(e) => {
        setDragging((e.active.data.current?.placeId as string) ?? null);
        document.body.classList.add("dragging");
      }}
      onDragEnd={onEnd}
      onDragCancel={() => {
        setDragging(null);
        document.body.classList.remove("dragging");
      }}
    >
      {children}
      <DragOverlay dropAnimation={null}>
        {p ? (
          <div className="dragcard">
            <Icon name="pin" className="" />
            {p.name}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

/** Refreshes lat/lng of Google places older than 30 days (caching allowed by the terms). */
function useRefreshStalePlaces() {
  const { trip } = useTripData();
  const fetchPlace = useFetchPlace();
  const { savePlace } = useTripActions();
  const done = useRef(new Set<string>());
  useEffect(() => {
    const now = Date.now();
    for (const p of trip.places) {
      if (!p.googlePlaceId || done.current.has(p.id) || (p.fetchedAt && now - p.fetchedAt < STALE_MS)) continue;
      done.current.add(p.id);
      fetchPlace(p.googlePlaceId)
        .then((c) => c && savePlace.mutate({ ...p, lat: c.lat, lng: c.lng, fetchedAt: Date.now() }))
        .catch(() => done.current.delete(p.id));
    }
  }, [trip.places, fetchPlace, savePlace]);
}

function Login({ onOk }: { onOk: () => void }) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  return (
    <div className="login">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api.login(code);
            onOk();
          } catch (x) {
            setErr(x instanceof Error ? x.message : "No se pudo entrar");
          }
        }}
      >
        <h1>
          San Andrés, <em>los dos</em>
        </h1>
        <label className="hint" htmlFor="code">
          Escribe el código del viaje para ver y editar el itinerario.
        </label>
        <input id="code" type="text" autoFocus autoComplete="current-password" value={code} onChange={(e) => setCode(e.target.value)} />
        {err ? <p className="err">{err}</p> : null}
        <button type="submit" className="btn primary">
          Entrar
        </button>
      </form>
    </div>
  );
}
