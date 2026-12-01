import { useEffect, useRef, useState } from "react";
import { MODE_LABEL } from "../../shared/trip";
import { TRAVEL_MODES, type TravelMode } from "../../shared/types";
import { isTime } from "../../shared/util";
import { useTripData } from "../api/derived";
import { useMutations } from "../api/hooks";
import { useUI } from "../state/ui";
import { Icon } from "./icons";

interface Range {
  start: string;
  end: string;
  mode: TravelMode;
}

/** Etiqueta corta para el botón del encabezado (en el teléfono el encabezado es angosto). */
const SHORT: Record<TravelMode, string> = { WALK: "A pie", DRIVE: "Carro", TWO_WHEELER: "Moto", BICYCLE: "Bici", TRANSIT: "Bus" };

const valid = (r: Range) => isTime(r.start) && isTime(r.end) && r.start < r.end;

/** Botón del encabezado del día para elegir el transporte: el de todo el día y, si quieren, por franjas de horas. */
export function TransportMenu({ day }: { day: string }) {
  const { trip } = useTripData();
  const { setTransport } = useMutations();
  const saved = trip.transport.filter((r) => r.day === day);
  const whole = saved.find((r) => !r.start)?.mode ?? null;
  const savedRanges = saved.filter((r) => r.start);
  const [open, setOpen] = useState(false);
  // Borrador de las franjas: una franja a medio escribir (p. ej. 15:00 a 12:00) no se guarda hasta que sea válida.
  const [ranges, setRanges] = useState<Range[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        ref.current?.querySelector<HTMLButtonElement>(".add")?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const save = (w: TravelMode | null, rs: Range[]) => {
    setRanges(rs);
    const rules = [...(w ? [{ start: "", end: "", mode: w }] : []), ...rs.filter(valid)];
    setTransport.mutate({ day, rules }, { onError: (e) => useUI.getState().setError(e.message) });
  };
  const patch = (i: number, p: Partial<Range>) => save(whole, ranges.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const label = whole ? SHORT[whole] + (savedRanges.length ? " +" + savedRanges.length : "") : savedRanges.length ? "Por horas" : "Transporte";

  return (
    // Sin `position`: el menú se ancla al encabezado del día (sticky) y no se sale del panel por la izquierda.
    <div className="twrap" ref={ref}>
      <button
        type="button"
        className={"add" + (saved.length ? " on" : "")}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Medio de transporte del día"
        onClick={() => {
          if (!open) setRanges(savedRanges.map(({ start, end, mode }) => ({ start, end, mode })));
          setOpen((o) => !o);
        }}
      >
        <Icon name="car" />
        {label}
      </button>
      {open ? (
        <div className="tmenu" role="dialog" aria-label="Transporte del día">
          <label>
            <span>Todo el día</span>
            <select value={whole ?? ""} onChange={(e) => save((e.target.value as TravelMode) || null, ranges)} autoFocus>
              <option value="">Sin elegir (línea recta)</option>
              {TRAVEL_MODES.map((m) => (
                <option key={m} value={m}>
                  {MODE_LABEL[m]}
                </option>
              ))}
            </select>
          </label>
          <span className="tl">Por horas</span>
          {ranges.map((r, i) => (
            <div className={"trange" + (valid(r) ? "" : " bad")} key={i}>
              <input type="time" aria-label="Desde" value={r.start} onChange={(e) => patch(i, { start: e.target.value })} />
              <input type="time" aria-label="Hasta" value={r.end} onChange={(e) => patch(i, { end: e.target.value })} />
              <select aria-label="Transporte de la franja" value={r.mode} onChange={(e) => patch(i, { mode: e.target.value as TravelMode })}>
                {TRAVEL_MODES.map((m) => (
                  <option key={m} value={m}>
                    {MODE_LABEL[m]}
                  </option>
                ))}
              </select>
              <button type="button" className="edit" aria-label="Quitar franja" onClick={() => save(whole, ranges.filter((_, j) => j !== i))}>
                <Icon name="trash" />
              </button>
            </div>
          ))}
          {ranges.some((r) => !valid(r)) ? <small className="warn">Cada franja tiene que empezar antes de terminar; no se guarda hasta corregirla.</small> : null}
          <button
            type="button"
            className="btn small"
            disabled={ranges.length >= 11}
            onClick={() => save(whole, [...ranges, { start: "12:00", end: "15:00", mode: whole === "WALK" ? "DRIVE" : "WALK" }])}
          >
            + Agregar franja
          </button>
          <small>Cuenta la hora en que salen de cada sitio. Fuera de las franjas se usa el de todo el día.</small>
        </div>
      ) : null}
    </div>
  );
}
