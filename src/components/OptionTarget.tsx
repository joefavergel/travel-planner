import { useTripData } from "../api/derived";

/** Lista de actividades (no vuelos) para agregarles un sitio como opción. */
export function OptionTarget({ placeId, onPick, label = "Agregar como opción a…" }: { placeId?: string; onPick: (itemId: string) => void; label?: string }) {
  const { list, day } = useTripData();
  const acts = list.filter((it) => it.kind === "act" && (!placeId || !it.options.includes(placeId)));
  if (!acts.length) return null;
  return (
    <select aria-label={label} value="" onChange={(e) => e.target.value && onPick(e.target.value)}>
      <option value="">{label}</option>
      {acts.map((it) => (
        <option key={it.id} value={it.id}>
          {day(it.day).dow} {day(it.day).n}
          {it.time ? " " + it.time : ""} · {it.title || "Sin título"}
          {it.options.length ? ` (${it.options.length} opc.)` : ""}
        </option>
      ))}
    </select>
  );
}
