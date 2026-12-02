import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Item, Place, TransportRule, Trip } from "../../shared/types";
import type { Leg } from "../lib/itinerary";
import { api, ApiError, CLIENT_ID } from "./client";

export const TRIP_KEY = ["trip"] as const;

export function useTrip() {
  return useQuery({ queryKey: TRIP_KEY, queryFn: api.trip, staleTime: 30_000 });
}

/** Mutation with an optimistic update of the trip cache. */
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
  const setTransport = useTripMutation(
    (v: { day: string; rules: Omit<TransportRule, "day">[] }) => api.setTransport(v.day, v.rules),
    (t, v) => ({ ...t, transport: [...t.transport.filter((r) => r.day !== v.day), ...v.rules.map((r) => ({ ...r, day: v.day }))] }),
  );
  return { savePlace, deletePlace, saveItem, deleteItem, saveNotes, setTransport };
}

/**
 * Routes of the legs that have a mode (in the same order; null = no route or no mode).
 * The server caches them in the database, so each leg is requested from Google only once.
 */
export function useRoutes(legs: Leg[]) {
  const asked = legs.flatMap((l) => (l.mode ? [{ from: l.from.id, to: l.to.id, mode: l.mode }] : []));
  // Coordinates are part of the key: if a place moves, the leg is requested again.
  const key = legs.map((l) => `${l.mode}|${l.from.lat},${l.from.lng}|${l.to.lat},${l.to.lng}`);
  return useQuery({
    queryKey: ["routes", ...key],
    queryFn: async () => {
      const { legs: got } = await api.routes(asked);
      let i = 0;
      return legs.map((l) => (l.mode ? got[i++] : null));
    },
    enabled: asked.length > 0,
    staleTime: Infinity,
    retry: (n, e) => !(e instanceof ApiError && (e.status === 503 || e.status === 400)) && n < 2,
  });
}

export type LiveState = "connecting" | "live" | "offline";

/** Listens to /api/events and refreshes the trip when someone else changes something. */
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
        /* refresh anyway */
      }
      qc.invalidateQueries({ queryKey: TRIP_KEY });
    });
    es.onerror = () => setState(es.readyState === EventSource.CLOSED ? "offline" : "connecting");
    return () => es.close();
  }, [enabled, qc]);
  return state;
}
