import { useEffect, useRef, useState } from "react";
import { shortRangeLabel } from "../../shared/trip";
import { useTripData } from "../api/derived";
import { useUI } from "../state/ui";
import { BackupModal } from "./BackupModal";
import { NotesBox } from "./NotesBox";
import { useOverlayFocus } from "./useOverlayFocus";

/** Closes the modal after blurring the focused field, so the notes flush their pending save while still mounted. */
const shut = () => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  useUI.getState().closeOverlay();
};

/** Minimal trip settings: summary, trip notes and backup. The tabs arrive in phase 2. */
export function TripSettings() {
  const { days } = useTripData();
  const [backup, setBackup] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  useOverlayFocus(close);

  // With the backup open, Esc closes only the backup (before the global listener sees it).
  useEffect(() => {
    if (!backup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setBackup(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [backup]);

  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && shut()}>
      <div className="tripmodal" role="dialog" aria-label="Configuración del viaje">
        <header>
          <div>
            <div className="kicker">Configuración del viaje</div>
            <h2>
              San Andrés, <em>los dos</em>
            </h2>
          </div>
          <button ref={close} type="button" className="iconbtn sm" aria-label="Cerrar" onClick={shut}>
            ×
          </button>
        </header>
        <div className="tiles">
          <div>
            <small>Destino</small>
            <b>San Andrés · ADZ</b>
          </div>
          <div>
            <small>Origen</small>
            <b>Bucaramanga · BGA</b>
          </div>
          <div>
            <small>Fechas</small>
            <b>{shortRangeLabel(days)}</b>
          </div>
        </div>
        <NotesBox />
        <section className="tsec">
          <h3>Respaldo</h3>
          <button type="button" className="btn" onClick={() => setBackup(true)}>
            Copiar o cargar el itinerario
          </button>
        </section>
        <p className="hint">Los cambios se guardan solos.</p>
      </div>
      {backup ? <BackupModal onClose={() => setBackup(false)} /> : null}
    </div>
  );
}
