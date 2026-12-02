import { useCallback } from "react";
import { newItem } from "../../shared/trip";
import type { Item, Place } from "../../shared/types";
import { newId } from "../../shared/util";
import { candidateToPlace } from "../lib/places";
import { useUI, type Candidate } from "../state/ui";
import { useTripData } from "./derived";
import { useMutations } from "./hooks";

/** High-level actions that tie together search, saved places and the timeline. */
export function useTripActions() {
  const { trip, days } = useTripData();
  const m = useMutations();

  const findSaved = useCallback(
    (c: Candidate): Place | undefined =>
      (c.savedId && trip.places.find((p) => p.id === c.savedId)) ||
      (c.googlePlaceId ? trip.places.find((p) => p.googlePlaceId === c.googlePlaceId) : undefined),
    [trip.places],
  );

  /** Saves the candidate as a place (or reuses the existing one) and returns its id. */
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

  /** Creates an activity (not saved yet) with the place and opens the editor to set the time. */
  const planPlace = useCallback(
    (placeId: string, name: string, cat: Place["cat"], day?: string) => {
      const ui = useUI.getState();
      const sel = ui.sel ? trip.items.find((i) => i.id === ui.sel) : undefined;
      // No day chosen: use the day of arrival on the island (or the first day of the trip).
      const fallback = trip.items.find((f) => f.kind === "flight" && f.to === "ADZ")?.day ?? days[0].d;
      const d = day || sel?.day || fallback;
      // A lodging place is planned as a hotel (check-in and check-out); anything else, as an activity.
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

  /** Adds a place as an option of an already saved activity. */
  const addOption = useCallback(
    (itemId: string, placeId: string) => {
      const it = trip.items.find((i) => i.id === itemId);
      if (!it || it.options.includes(placeId)) return;
      m.saveItem.mutate({ ...it, options: [...it.options, placeId] }, { onError: (e) => useUI.getState().setError(e.message) });
    },
    [trip.items, m.saveItem],
  );

  /** Picks one of the options as the activity's place (keeps it in the list). */
  const chooseOption = useCallback(
    (itemId: string, placeId: string | null) => {
      const it = trip.items.find((i) => i.id === itemId);
      if (!it) return;
      const options = placeId && !it.options.includes(placeId) ? [...it.options, placeId] : it.options;
      m.saveItem.mutate({ ...it, placeId, options }, { onError: (e) => useUI.getState().setError(e.message) });
    },
    [trip.items, m.saveItem],
  );

  /** Changes the budget and/or spend of an already saved item (spent: null = unconfirmed). */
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
