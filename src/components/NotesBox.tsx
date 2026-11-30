import { useEffect, useRef, useState } from "react";
import { useTripData } from "../api/derived";
import { useMutations } from "../api/hooks";

/** Apuntes generales con guardado diferido (1,2 s) y sin pisar lo que se está escribiendo. */
export function NotesBox() {
  const { trip } = useTripData();
  const { saveNotes } = useMutations();
  const [text, setText] = useState(trip.notes);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (dirty.current && document.activeElement === ref.current) return;
    setText(trip.notes);
  }, [trip.notes]);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    if (ref.current && ref.current.value !== trip.notes) saveNotes.mutate(ref.current.value);
  };

  return (
    <div className="general">
      <label htmlFor="gnotes">Apuntes del viaje</label>
      <textarea
        ref={ref}
        id="gnotes"
        placeholder="Reservas, tarjeta de turismo, qué empacar, teléfonos, presupuesto…"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          dirty.current = true;
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(flush, 1200);
        }}
        onBlur={flush}
      />
    </div>
  );
}
