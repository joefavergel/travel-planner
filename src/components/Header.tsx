import { useDroppable } from "@dnd-kit/core";
import { rangeLabel, type DayInfo } from "../../shared/trip";
import { focusDay, useTripData } from "../api/derived";
import { facts } from "../lib/itinerary";
import { useUI } from "../state/ui";

export type Status = { kind: "ok" | "busy" | "bad"; text: string };

export function Header({ status }: { status: Status }) {
  const data = useTripData();
  return (
    <div className="head">
      <div className="eyebrow">
        <span>{rangeLabel(data.days)}</span>
        <span className="status" data-s={status.kind} role="status">
          {status.text}
        </span>
      </div>
      <h1>
        San Andrés, <em>los dos</em>
      </h1>
      <div className="facts">
        {facts(data.trip).map(([a, b, c], i) => (
          <span key={i}>
            {a}
            <b>{b}</b>
            {c}
          </span>
        ))}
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
  const on = useUI((s) => s.mapDay === d.d);
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={[isOver && "drop", on && "on"].filter(Boolean).join(" ") || undefined}
      style={{ ["--day" as string]: d.c }}
      aria-label={`Ir al ${d.long} ${d.n}`}
      aria-pressed={on}
      title={on ? "Tocar de nuevo para ver todos los días en el mapa" : "Ver solo este día en el mapa"}
      onClick={() => {
        const ui = useUI.getState();
        // The active card clears the map filter; any other card sets it to its day.
        ui.setMapDay(on ? null : d.d);
        ui.goDay(d.d);
        focusDay(data, d.d);
      }}
    >
      <small>{d.dow}</small>
      <b>{d.n}</b>
      <i>{count ? count + (count === 1 ? " plan" : " planes") : "libre"}</i>
    </button>
  );
}
