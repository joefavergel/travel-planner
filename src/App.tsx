import { DndContext, DragOverlay, PointerSensor, pointerWithin, rectIntersection, type CollisionDetection, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { useIsMutating, useQuery } from "@tanstack/react-query";
import { APIProvider } from "@vis.gl/react-google-maps";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTripActions } from "./api/actions";
import { api, ApiError } from "./api/client";
import { TripProvider, useTripData } from "./api/derived";
import { useLiveSync, useTrip } from "./api/hooks";
import { BackupModal } from "./components/BackupModal";
import { BudgetPanel } from "./components/Budget";
import { EditorDrawer } from "./components/EditorDrawer";
import { Header, type Status } from "./components/Header";
import { Icon } from "./components/icons";
import { TripMap } from "./components/map/TripMap";
import { NotesBox } from "./components/NotesBox";
import { SavedPlaces } from "./components/SavedPlaces";
import { Timeline } from "./components/Timeline";
import { budgetOf } from "./lib/itinerary";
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
  const tab = useUI((s) => s.tab);
  const { trip } = useTripData();
  const { pendingCount } = budgetOf(trip.items);
  const [backup, setBackup] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  useRefreshStalePlaces();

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
        ? { kind: "ok", text: "Compartido · guardado" }
        : live === "offline"
          ? { kind: "bad", text: "Sin conexión: puede estar desactualizado" }
          : { kind: "busy", text: "Conectando…" };

  return (
    <DragLayer>
      <div className="app">
        <section className="plan" aria-label="Itinerario">
          <Header status={status} />
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "plan"} onClick={() => useUI.getState().setTab("plan")}>
              Itinerario
            </button>
            <button type="button" role="tab" aria-selected={tab === "sitios"} onClick={() => useUI.getState().setTab("sitios")}>
              Sitios guardados <span className="count">{trip.places.length}</span>
            </button>
            <button type="button" role="tab" aria-selected={tab === "presupuesto"} onClick={() => useUI.getState().setTab("presupuesto")}>
              Presupuesto
              {pendingCount ? (
                <span className="count" title="Por confirmar como gasto">
                  {pendingCount}
                </span>
              ) : null}
            </button>
          </div>
          <div className="scroll" ref={scrollRef}>
            {tab === "plan" ? (
              <>
                <Timeline scrollRef={scrollRef} />
                <NotesBox />
              </>
            ) : tab === "sitios" ? (
              <SavedPlaces />
            ) : (
              <BudgetPanel />
            )}
            <div className="foot">
              <button type="button" className="linkbtn" onClick={() => setBackup(true)}>
                Respaldo: copiar o cargar el itinerario
              </button>
            </div>
          </div>
          <EditorDrawer />
        </section>
        <TripMap />
      </div>
      {backup ? <BackupModal onClose={() => setBackup(false)} /> : null}
    </DragLayer>
  );
}

/** Primero lo que está bajo el puntero; si no hay nada (táctil), por solapamiento. */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

/** Arrastrar un sitio guardado a un día (barra de días o sección del día) crea la actividad. */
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

/** Refresca lat/lng de los sitios de Google con más de 30 días (caché permitida por los términos). */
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
