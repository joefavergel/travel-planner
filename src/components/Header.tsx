import { useDroppable } from "@dnd-kit/core";
import { rangeLabel, type DayInfo } from "../../shared/trip";
import { focusDay, useSelectedDay, useTripData } from "../api/derived";
import { savedLabel } from "../lib/home";
import { facts, unassignedPlaces } from "../lib/itinerary";
import { useUI } from "../state/ui";
import { Stroke } from "./icons";

export type Status = { kind: "ok" | "busy" | "bad"; text: string };

export function Header({ status }: { status: Status }) {
  const data = useTripData();
  const overlay = useUI((s) => s.overlay);
  const n = data.days.length;
  const [sa, sb, sc] = savedLabel(unassignedPlaces(data.trip).length, data.trip.places.length);
  return (
    <div className="head">
      <div className="eyebrow">
        <span>
          {rangeLabel(data.days)} · {n} {n === 1 ? "día" : "días"} · 2 viajeros
        </span>
        <span className="status" data-s={status.kind} role="status">
          {status.text}
        </span>
      </div>
      <div className="titlerow">
        <h1>
          San Andrés, <em>los dos</em>
        </h1>
        <button
          type="button"
          className="iconbtn"
          aria-label="Configurar el viaje"
          title="Configurar el viaje"
          aria-expanded={overlay === "trip"}
          onClick={() => useUI.getState().toggleOverlay("trip")}
        >
          <Stroke name="sliders" />
        </button>
      </div>
      <div className="facts">
        {facts(data.trip).map(([a, b, c], i) => (
          <span key={i}>
            {a}
            <b>{b}</b>
            {c}
          </span>
        ))}
        <button type="button" className="savedbtn" aria-expanded={overlay === "saved"} onClick={() => useUI.getState().toggleOverlay("saved")}>
          {sa}
          {sb ? <b>{sb}</b> : null}
          {sc}
        </button>
      </div>
      <nav className="daynav" aria-label="Días del viaje">
        {data.days.map((d) => (
          <DayButton key={d.d} d={d} count={data.list.filter((it) => it.day === d.d).length} />
        ))}
      </nav>
    </div>
  );
}

function DayButton({ d, count }: { d: DayInfo; count: number }) {
  const data = useTripData();
  const { setNodeRef, isOver } = useDroppable({ id: "day:" + d.d, data: { day: d.d } });
  const on = useSelectedDay() === d.d;
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={[isOver && "drop", on && "on"].filter(Boolean).join(" ") || undefined}
      style={{ ["--day" as string]: d.c }}
      aria-label={`Ir al ${d.long} ${d.n}`}
      aria-pressed={on}
      onClick={() => {
        useUI.getState().selectDay(d.d);
        focusDay(data, d.d);
      }}
    >
      <small>{d.dow}</small>
      <b>{d.n}</b>
      <i>{count ? count + (count === 1 ? " plan" : " planes") : "libre"}</i>
    </button>
  );
}
