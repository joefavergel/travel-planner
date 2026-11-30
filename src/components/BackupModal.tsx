import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "../api/client";
import { TRIP_KEY } from "../api/hooks";

/** Copiar o cargar el viaje completo. Acepta también el respaldo del HTML original. */
export function BackupModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    api.backup().then((b) => setText(JSON.stringify(b, null, 1)), () => setMsg("No se pudo leer el respaldo"));
  }, []);

  const load = async () => {
    if (!armed) {
      setArmed(true);
      setMsg("Esto reemplaza todo el itinerario. Vuelve a tocar para confirmar.");
      return;
    }
    try {
      const r = await api.importBackup(JSON.parse(text));
      await qc.invalidateQueries({ queryKey: TRIP_KEY });
      setMsg(`Cargado: ${r.items} actividades y vuelos, ${r.places} sitios`);
      setArmed(false);
    } catch (e) {
      setMsg(e instanceof Error && !(e instanceof SyntaxError) ? e.message : "El texto no es un respaldo válido");
      setArmed(false);
    }
  };

  return (
    <div className="modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-labelledby="bk-t">
        <h2 id="bk-t">Respaldo del itinerario</h2>
        <p className="hint">
          Este texto contiene todo el itinerario y los sitios guardados. Cópialo para guardarlo; pega uno recibido (también sirve el del HTML
          anterior) y cárgalo para reemplazar el actual.
        </p>
        <textarea spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="actions" style={{ padding: 0, border: 0 }}>
          <button
            type="button"
            className="btn"
            onClick={() => navigator.clipboard.writeText(text).then(() => setMsg("Copiado"), () => setMsg("Selecciona el texto y cópialo"))}
          >
            Copiar
          </button>
          <button type="button" className={"btn" + (armed ? " danger" : "")} onClick={load}>
            {armed ? "Sí, reemplazar" : "Cargar este texto"}
          </button>
          <span className="sp" />
          <span className="hint">{msg}</span>
          <button type="button" className="btn primary" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
