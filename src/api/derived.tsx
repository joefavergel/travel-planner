import { createContext, useContext, useMemo, type ReactNode } from "react";
import { airport, buildDays, continuesOn, dayInfo, isDay, type DayInfo } from "../../shared/trip";
import type { Item, Place, Trip } from "../../shared/types";
import { boundsOf } from "../lib/geo";
import { useRoutes } from "./hooks";
import { defaultDay, localDay } from "../lib/home";
import { dayLegs, numbering, placeMap, sorted, usage, type Use } from "../lib/itinerary";
import { useUI } from "../state/ui";

export interface TripData {
  trip: Trip;
  list: Item[];
  places: Map<string, Place>;
  nums: Record<string, number>;
  uses: Map<string, Use[]>;
  /** Trip days, computed from the flights and activities. */
  days: DayInfo[];
  /** Info for a day (if it is outside the trip, a generic one with a neutral color). */
  day: (d: string) => DayInfo;
}

const Ctx = createContext<TripData | null>(null);

export function TripProvider({ trip, children }: { trip: Trip; children: ReactNode }) {
  const value = useMemo(() => {
    const list = sorted(trip.items);
    const places = placeMap(trip.places);
    const days = buildDays(trip.items);
    const byDay = new Map(days.map((d) => [d.d, d]));
    const day = (d: string) => byDay.get(d) ?? dayInfo(isDay(d) ? d : days[0].d);
    return { trip, list, places, nums: numbering(list, places), uses: usage(trip), days, day };
  }, [trip]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTripData(): TripData {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTripData used outside TripProvider");
  return v;
}

/** Day shown in the timeline: the chosen one, or the default while none is chosen (or it left the trip). */
export function useSelectedDay(): string {
  const { days } = useTripData();
  const d = useUI((s) => s.day);
  return d && days.some((x) => x.d === d) ? d : defaultDay(days.map((x) => x.d), localDay());
}

/**
 * A day's legs and their routes. The map, the timeline and the route card all use this hook,
 * so they build the same query key and share one cached Routes request.
 */
export function useDayLegs(day: string) {
  const { list, places, trip } = useTripData();
  const editingId = useUI((s) => s.editor?.item.id);
  const legs = dayLegs(list, places, day, trip.transport, editingId);
  return { legs, routes: useRoutes(legs).data };
}

/** Frames a day on the map: its places, or its airports, or the overview. */
export function focusDay(data: TripData, day: string) {
  const ui = useUI.getState();
  const todays = data.list.filter((it) => it.day === day || continuesOn(it, day));
  let pts = todays.flatMap((it) => {
    const p = it.kind !== "flight" && it.placeId ? data.places.get(it.placeId) : null;
    return p ? [{ lat: p.lat, lng: p.lng }] : [];
  });
  if (pts.length === 1) return ui.focus({ kind: "point", ...pts[0], zoom: 14 });
  if (!pts.length)
    pts = todays.flatMap((it) =>
      it.kind === "flight" ? [it.from, it.to].map(airport).filter((a): a is NonNullable<typeof a> => !!a).map((a) => ({ lat: a.lat, lng: a.lng })) : [],
    );
  const b = boundsOf(pts);
  if (!b) {
    const arr = data.list.find((f) => f.kind === "flight" && f.to === "ADZ"),
      dep = data.list.findLast((f) => f.kind === "flight" && f.from === "ADZ");
    return ui.setView(arr && dep && day >= arr.day && day <= dep.day ? "island" : "route");
  }
  ui.focus({ kind: "bounds", bounds: b, maxZoom: 14.5 });
}

/** Moves the map to an activity (or to a flight's path). `padRight`: pixels of the map hidden on the right. */
export function focusItem(data: TripData, id: string, padRight?: number) {
  const ui = useUI.getState();
  const it = data.trip.items.find((x) => x.id === id);
  if (!it) return;
  if (it.kind === "flight") {
    const a = airport(it.from),
      b = airport(it.to);
    if (a && b) ui.focus({ kind: "bounds", bounds: boundsOf([a, b])!, maxZoom: 9, padRight });
    return;
  }
  const p = it.placeId ? data.places.get(it.placeId) : null;
  if (p) ui.focus({ kind: "point", lat: p.lat, lng: p.lng, zoom: 14, padRight });
}
