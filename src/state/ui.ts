import { create } from "zustand";
import type { Cat, Item } from "../../shared/types";

/** A place being looked at on the map (search result, Google POI or saved place). */
export interface Candidate {
  googlePlaceId: string | null;
  name: string;
  address?: string;
  lat: number;
  lng: number;
  primaryType?: string | null;
  cat: Cat;
  approx: boolean;
  mapsUrl?: string;
  /** id in `places` if it is already saved. */
  savedId?: string;
}

export type Camera =
  | { kind: "bounds"; bounds: google.maps.LatLngBoundsLiteral; maxZoom?: number; n: number }
  | { kind: "point"; lat: number; lng: number; zoom: number; n: number }
  | { kind: "view"; view: "island" | "route"; n: number };

interface Editor {
  item: Item;
  isNew: boolean;
  /** Coordinates moved by hand for the activity's place (persisted on save). */
  moved: { lat: number; lng: number } | null;
}

interface Pick {
  label: string;
  done: (ll: { lat: number; lng: number }) => void;
}

interface UI {
  tab: "plan" | "places" | "budget";
  sel: string | null;
  /** who requested the selection: "map" scrolls the list, "list" moves the map. */
  selFrom: "map" | "list" | null;
  selN: number;
  hot: string | null;
  editor: Editor | null;
  candidate: Candidate | null;
  pick: Pick | null;
  camera: Camera | null;
  view: "island" | "route";
  /** Day shown on the map (null = all). */
  mapDay: string | null;
  scrollDay: { day: string; n: number } | null;
  error: string | null;

  setTab(t: UI["tab"]): void;
  select(id: string | null, from?: "map" | "list"): void;
  setHot(id: string | null): void;
  /** `keepTab`: don't switch to the Itinerary tab (closing the editor returns to the tab the user was on). */
  openEditor(item: Item, isNew: boolean, keepTab?: boolean): void;
  patchEditor(p: Partial<Item>): void;
  moveDraft(ll: { lat: number; lng: number } | null): void;
  closeEditor(): void;
  setCandidate(c: Candidate | null): void;
  startPick(p: Pick): void;
  stopPick(): void;
  focus(c: Omit<Extract<Camera, { kind: "bounds" }>, "n"> | Omit<Extract<Camera, { kind: "point" }>, "n">): void;
  setView(v: "island" | "route"): void;
  setMapDay(day: string | null): void;
  goDay(day: string): void;
  setError(e: string | null): void;
}

let n = 0;
export const useUI = create<UI>((set) => ({
  tab: "plan",
  sel: null,
  selFrom: null,
  selN: 0,
  hot: null,
  editor: null,
  candidate: null,
  pick: null,
  camera: null,
  view: "island",
  mapDay: null,
  scrollDay: null,
  error: null,

  setTab: (tab) => set({ tab }),
  select: (sel, from = "list") => set({ sel, selFrom: from, selN: ++n, ...(from === "map" ? { tab: "plan" } : {}) }),
  setHot: (hot) => set((s) => (s.hot === hot ? s : { hot })),
  openEditor: (item, isNew, keepTab = false) => set({ editor: { item, isNew, moved: null }, candidate: null, ...(keepTab ? {} : { tab: "plan" }) }),
  patchEditor: (p) => set((s) => (s.editor ? { editor: { ...s.editor, item: { ...s.editor.item, ...p }, moved: "placeId" in p ? null : s.editor.moved } } : s)),
  moveDraft: (moved) => set((s) => (s.editor ? { editor: { ...s.editor, moved } } : s)),
  closeEditor: () => set({ editor: null, pick: null }),
  setCandidate: (candidate) => set({ candidate }),
  startPick: (pick) => set({ pick, candidate: null }),
  stopPick: () => set({ pick: null }),
  focus: (c) => set({ camera: { ...c, n: ++n } as Camera }),
  setView: (view) => set({ view, camera: { kind: "view", view, n: ++n } }),
  setMapDay: (mapDay) => set({ mapDay }),
  goDay: (day) => set({ scrollDay: { day, n: ++n }, tab: "plan" }),
  setError: (error) => set({ error }),
}));
