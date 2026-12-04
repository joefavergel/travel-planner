import { useEffect, useRef } from "react";
import type { Item } from "../../shared/types";
import { useTripData } from "../api/derived";
import { sheetFields, sheetHeader } from "../lib/home";
import { useUI } from "../state/ui";
import { Icon } from "./icons";
import { useOverlayFocus } from "./useOverlayFocus";

/** Read-only sheet of the item whose row was clicked; the pencil is the way into editing. */
export function ActivitySheet() {
  const id = useUI((s) => s.sheetId);
  const { trip } = useTripData();
  const it = id ? trip.items.find((x) => x.id === id) : undefined;
  // The item was deleted (here or by the other traveler) while its sheet was open.
  useEffect(() => {
    if (id && !it) useUI.getState().closeOverlay();
  }, [id, it]);
  return it ? <Sheet it={it} /> : null;
}

function Sheet({ it }: { it: Item }) {
  const data = useTripData();
  const close = useRef<HTMLButtonElement>(null);
  useOverlayFocus(close);
  const h = sheetHeader(it, data);
  return (
    <aside className="sheet" role="dialog" aria-label={"Detalle de " + h.title} style={{ ["--day" as string]: data.day(it.day).c }}>
      <header>
        <div>
          <div className="kicker">
            {h.kind} · {h.when}
          </div>
          <h2>{h.title}</h2>
        </div>
        <button type="button" className="iconbtn sm" aria-label="Editar" title="Editar" onClick={() => useUI.getState().openEditor({ ...it }, false)}>
          <Icon name="edit" />
        </button>
        <button ref={close} type="button" className="iconbtn sm" aria-label="Cerrar" onClick={() => useUI.getState().closeOverlay()}>
          ×
        </button>
      </header>
      <div className="sheetbody">
        <dl className="fields">
          {sheetFields(it, data).map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>
                {f.href ? (
                  <a href={f.href} target="_blank" rel="noopener noreferrer">
                    {f.value}
                  </a>
                ) : (
                  f.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </aside>
  );
}
