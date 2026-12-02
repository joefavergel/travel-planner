import { useRef } from "react";
import { useUI } from "../state/ui";
import { BudgetPanel } from "./Budget";
import { Stroke } from "./icons";
import { useOverlayFocus } from "./useOverlayFocus";

/** Interim Presupuesto screen: a full-viewport layer over home (home stays mounted, so the map is not reloaded). */
export function BudgetScreen() {
  const back = useRef<HTMLButtonElement>(null);
  useOverlayFocus(back);
  return (
    <div className="budgetscreen">
      <main className="bwrap" aria-label="Presupuesto y gastos">
        <button ref={back} type="button" className="backpill" onClick={() => useUI.getState().setScreen("home")}>
          <Stroke name="back" />
          San Andrés, los dos
        </button>
        <p className="kicker">Moneda del viaje · COP · 2 viajeros</p>
        <h1>Presupuesto y gastos</h1>
        <BudgetPanel />
      </main>
    </div>
  );
}
