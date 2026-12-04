import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { DAY_COLORS, shortRangeLabel } from "../../shared/trip";
import { api } from "../api/client";
import { useTripData } from "../api/derived";
import { useUI } from "../state/ui";
import { Icon } from "./icons";
import { useOverlayFocus } from "./useOverlayFocus";

/** Popover under the avatar: the current trip and, when the trip has a code, «Cerrar sesión». */
export function AccountPopover() {
  const { days } = useTripData();
  const qc = useQueryClient();
  const session = useQuery({ queryKey: ["session"], queryFn: api.session });
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useOverlayFocus(close);

  // A press outside closes it (the avatar toggles it by itself).
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element;
      if (ref.current?.contains(t) || t.closest?.("[data-account-trigger]")) return;
      useUI.getState().closeOverlay();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);

  const logout = async () => {
    try {
      await api.logout();
      useUI.getState().closeOverlay();
      await qc.refetchQueries({ queryKey: ["session"] });
    } catch (e) {
      useUI.getState().setError(e instanceof Error ? e.message : "No se pudo cerrar la sesión");
    }
  };

  return (
    <div ref={ref} className="popover" role="dialog" aria-label="Tu cuenta">
      <div className="pophead">
        <span className="kicker">Mis viajes</span>
        <button ref={close} type="button" className="iconbtn sm" aria-label="Cerrar" onClick={() => useUI.getState().closeOverlay()}>
          ×
        </button>
      </div>
      <div className="tripcard">
        <span className="bars" aria-hidden="true">
          {DAY_COLORS.slice(0, 4).map((c) => (
            <span key={c} style={{ background: c }} />
          ))}
        </span>
        <span className="tc">
          <b>San Andrés, los dos</b>
          <small>{shortRangeLabel(days)}</small>
        </span>
        <Icon name="check" />
      </div>
      {session.data?.authRequired ? (
        <button type="button" className="logout" onClick={logout}>
          Cerrar sesión
        </button>
      ) : null}
    </div>
  );
}
