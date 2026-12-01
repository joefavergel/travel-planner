import { useCallback } from "react";
import { newItem } from "../../shared/trip";
import type { Item, Place } from "../../shared/types";
import { newId } from "../../shared/util";
import { candidateToPlace } from "../lib/places";
import { useUI, type Candidate } from "../state/ui";
import { useTripData } from "./derived";
import { useMutations } from "./hooks";

/** Acciones de alto nivel que unen buscador, sitios guardados y timeline. */
export function useTripActions() {
  const { trip, days } = useTripData();
  const m = useMutations();

  const findSaved = useCallback(
    (c: Candidate): Place | undefined =>
      (c.savedId && trip.places.find((p) => p.id === c.savedId)) ||
      (c.googlePlaceId ? trip.places.find((p) => p.googlePlaceId === c.googlePlaceId) : undefined),
    [trip.places],
  );

  /** Guarda el candidato como sitio (o reutiliza el existente) y devuelve su id. */
  const saveCandidate = useCallback(
    (c: Candidate): string => {
      const existing = findSaved(c);
      if (existing) return existing.id;
      const p = candidateToPlace(c);
      m.savePlace.mutate(p, { onError: (e) => useUI.getState().setError(e.message) });
      return p.id;
    },
    [findSaved, m.savePlace],
  );

  /** Crea una actividad (sin guardar todavía) con el sitio y abre el editor para poner la hora. */
  const planPlace = useCallback(
    (placeId: string, name: string, cat: Place["cat"], day?: string) => {
      const ui = useUI.getState();
      const sel = ui.sel ? trip.items.find((i) => i.id === ui.sel) : undefined;
      // Sin día elegido: el de la llegada a la isla (o el primero del viaje).
      const fallback = trip.items.find((f) => f.kind === "flight" && f.to === "ADZ")?.day ?? days[0].d;
      const d = day || sel?.day || fallback;
      // Un sitio de hospedaje se planea como hotel (llegada y salida); lo demás, como actividad.
      const base = newItem(cat === "hotel" ? "hotel" : "act", d, newId(), Date.now());
      ui.openEditor({ ...base, title: name, cat: cat === "hotel" ? "hotel" : cat, placeId }, true);
    },
    [trip.items, days],
  );

  const planCandidate = useCallback(
    (c: Candidate, day?: string) => {
      const id = saveCandidate(c);
      const p = findSaved(c);
      planPlace(id, p?.name || c.name, p?.cat || c.cat, day);
    },
    [saveCandidate, findSaved, planPlace],
  );

  /** Agrega un sitio como opción de una actividad ya guardada. */
  const addOption = useCallback(
    (itemId: string, placeId: string) => {
      const it = trip.items.find((i) => i.id === itemId);
      if (!it || it.options.includes(placeId)) return;
      m.saveItem.mutate({ ...it, options: [...it.options, placeId] }, { onError: (e) => useUI.getState().setError(e.message) });
    },
    [trip.items, m.saveItem],
  );

  /** Elige una de las opciones como el lugar de la actividad (la conserva en la lista). */
  const chooseOption = useCallback(
    (itemId: string, placeId: string | null) => {
      const it = trip.items.find((i) => i.id === itemId);
      if (!it) return;
      const options = placeId && !it.options.includes(placeId) ? [...it.options, placeId] : it.options;
      m.saveItem.mutate({ ...it, placeId, options }, { onError: (e) => useUI.getState().setError(e.message) });
    },
    [trip.items, m.saveItem],
  );

  /** Cambia el presupuesto y/o el gasto de un ítem ya guardado (spent: null = sin confirmar). */
  const setMoney = useCallback(
    (itemId: string, patch: Partial<Pick<Item, "cost" | "spent">>) => {
      const it = trip.items.find((i) => i.id === itemId);
      if (!it) return;
      m.saveItem.mutate({ ...it, ...patch }, { onError: (e) => useUI.getState().setError(e.message) });
    },
    [trip.items, m.saveItem],
  );

  return { ...m, findSaved, saveCandidate, planPlace, planCandidate, addOption, chooseOption, setMoney };
}
