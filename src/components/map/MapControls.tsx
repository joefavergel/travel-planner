import { useMap } from "@vis.gl/react-google-maps";
import { useDayLegs, useSelectedDay, useTripData } from "../../api/derived";
import { routeSummary, showsOn } from "../../lib/home";
import { HAS_GOOGLE } from "../../lib/places";
import { useUI } from "../../state/ui";
import { Stroke } from "../icons";

/** Bottom left: the selected day's route (hidden when the map shows the whole trip). */
export function RouteCard() {
  const scope = useUI((s) => s.mapScope);
  if (scope !== "day") return null;
  return <RouteCardBody />;
}

function RouteCardBody() {
  const data = useTripData();
  const day = useSelectedDay();
  const { legs, routes } = useDayLegs(day);
  const d = data.day(day);
  const { title, sub } = routeSummary(d, legs, routes, data.list.filter((it) => showsOn(it, day)));
  return (
    <div className="routecard" style={{ ["--day" as string]: d.c }}>
      <b>{title}</b>
      <span>{sub}</span>
    </div>
  );
}

/** Bottom right: Presupuesto and the zoom buttons. */
export function FloatingButtons() {
  return (
    <div className="fabs">
      <button type="button" className="fab" aria-label="Presupuesto" title="Presupuesto" onClick={() => useUI.getState().setScreen("budget")}>
        <Stroke name="chart" />
      </button>
      {HAS_GOOGLE ? <Zoom /> : null}
    </div>
  );
}

function Zoom() {
  const map = useMap();
  const by = (n: number) => map?.setZoom((map.getZoom() ?? 0) + n);
  return (
    <div className="zoom">
      <button type="button" aria-label="Acercar" title="Acercar" onClick={() => by(1)}>
        +
      </button>
      <button type="button" aria-label="Alejar" title="Alejar" onClick={() => by(-1)}>
        −
      </button>
    </div>
  );
}
