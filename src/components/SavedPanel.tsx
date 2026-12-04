import { useRef } from "react";
import { useUI } from "../state/ui";
import { SavedPlaces } from "./SavedPlaces";
import { useOverlayFocus } from "./useOverlayFocus";

/** Interim side panel (same frame as the activity sheet) around today's saved places list. */
export function SavedPanel() {
  const close = useRef<HTMLButtonElement>(null);
  useOverlayFocus(close);
  return (
    <aside className="sheet savedpanel" role="dialog" aria-label="Sitios guardados">
      <header>
        <div>
          <h2>Sitios guardados</h2>
        </div>
        <button ref={close} type="button" className="iconbtn sm" aria-label="Cerrar" onClick={() => useUI.getState().closeOverlay()}>
          ×
        </button>
      </header>
      <div className="sheetbody">
        <SavedPlaces />
      </div>
    </aside>
  );
}
