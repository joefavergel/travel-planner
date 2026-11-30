import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Item, Place, Trip } from "../../shared/types";
import { api, CLIENT_ID } from "./client";

export const TRIP_KEY = ["trip"] as const;

export function useTrip() {
  return useQuery({ queryKey: TRIP_KEY, queryFn: api.trip, staleTime: 30_000 });
}

/** Mutación con actualización optimista sobre la caché del viaje. */
function useTripMutation<V>(fn: (v: V) => Promise<unknown>, apply: (t: Trip, v: V) => Trip) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onMutate: async (v: V) => {
      await qc.cancelQueries({ queryKey: TRIP_KEY });
      const prev = qc.getQueryData<Trip>(TRIP_KEY);
      if (prev) qc.setQueryData<Trip>(TRIP_KEY, apply(prev, v));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(TRIP_KEY, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: TRIP_KEY }),
  });
}

const upsert = <T extends { id: string }>(list: T[], x: T) => (list.some((y) => y.id === x.id) ? list.map((y) => (y.id === x.id ? x : y)) : [...list, x]);

export function useMutations() {
  const savePlace = useTripMutation(api.savePlace, (t, p: Place) => ({ ...t, places: upsert(t.places, p) }));
  const deletePlace = useTripMutation(api.deletePlace, (t, id: string) => ({
    ...t,
    places: t.places.filter((p) => p.id !== id),
    items: t.items.map((i) => ({ ...i, placeId: i.placeId === id ? null : i.placeId, options: (i.options || []).filter((o) => o !== id) })),
  }));
  const saveItem = useTripMutation(api.saveItem, (t, it: Item) => ({ ...t, items: upsert(t.items, it) }));
  const deleteItem = useTripMutation(api.deleteItem, (t, id: string) => ({ ...t, items: t.items.filter((i) => i.id !== id) }));
  const saveNotes = useTripMutation(api.saveNotes, (t, text: string) => ({ ...t, notes: text }));
  return { savePlace, deletePlace, saveItem, deleteItem, saveNotes };
}

export type LiveState = "connecting" | "live" | "offline";

/** Escucha /api/events y refresca el viaje cuando otra persona cambia algo. */
export function useLiveSync(enabled: boolean): LiveState {
  const qc = useQueryClient();
  const [state, setState] = useState<LiveState>("connecting");
  useEffect(() => {
    if (!enabled) return;
    const es = new EventSource("/api/events");
    es.addEventListener("hello", () => {
      setState("live");
      qc.invalidateQueries({ queryKey: TRIP_KEY });
    });
    es.addEventListener("changed", (e) => {
      try {
        const ev = JSON.parse((e as MessageEvent).data);
        if (ev.origin === CLIENT_ID) return;
      } catch {
        /* refrescar igual */
      }
      qc.invalidateQueries({ queryKey: TRIP_KEY });
    });
    es.onerror = () => setState(es.readyState === EventSource.CLOSED ? "offline" : "connecting");
    return () => es.close();
  }, [enabled, qc]);
  return state;
}
