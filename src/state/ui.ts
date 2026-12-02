import { create } from "zustand";
import type { Cat, Item } from "../../shared/types";
import { showsOn } from "../lib/home";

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

/** `padRight`: pixels of the map hidden on the right (by the sheet), so the target lands in the visible part. */
export type Camera =
  | { kind: "bounds"; bounds: google.maps.LatLngBoundsLiteral; maxZoom?: number; padRight?: number; n: number }
  | { kind: "point"; lat: number; lng: number; zoom: number; padRight?: number; n: number }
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

/** What `reveal` needs to know about an item (`Pick` is shadowed by the interface above). */
type Dated = { kind: Item["kind"]; day: string; endDay: string };

export type Overlay = "none" | "trip" | "account" | "sheet" | "saved";

interface UI {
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
  error: string | null;
  screen: "home" | "budget";
  /** Day shown in the timeline. null only until Shell sets the default (readers use useSelectedDay). */
  day: string | null;
  /** The map shows the selected day or the whole trip. */
  mapScope: "day" | "trip";
  /** The one overlay that is open (at most one at a time). */
  overlay: Overlay;
  /** Item shown in the read-only sheet; set only while overlay === "sheet". */
  sheetId: string | null;

  select(id: string | null, from?: "map" | "list"): void;
  setHot(id: string | null): void;
  /** Also closes any overlay, returns to home and shows the item's day. */
  openEditor(item: Item, isNew: boolean): void;
  patchEditor(p: Partial<Item>): void;
  moveDraft(ll: { lat: number; lng: number } | null): void;
  closeEditor(): void;
  setCandidate(c: Candidate | null): void;
  startPick(p: Pick): void;
  stopPick(): void;
  focus(c: Omit<Extract<Camera, { kind: "bounds" }>, "n"> | Omit<Extract<Camera, { kind: "point" }>, "n">): void;
  setView(v: "island" | "route"): void;
  setError(e: string | null): void;
  setScreen(s: UI["screen"]): void;
  /** Day strip: shows the day in the timeline and on the map (mapScope = "day"), and closes the sheet. */
  selectDay(day: string): void;
  /** If the item has no row on the current day, shows its first day. Keeps mapScope. */
  reveal(it: Dated): void;
  setMapScope(s: UI["mapScope"]): void;
  /** Opens trip, account or saved; calling it with the one already open closes it. */
  toggleOverlay(o: "trip" | "account" | "saved"): void;
  openSheet(id: string): void;
  closeOverlay(): void;
}

/** The day to show so that the item has a row on it (no change if it already has one on the current day). */
const revealed = (s: { day: string | null }, it: Dated) => (s.day && showsOn(it, s.day) ? {} : { day: it.day });

let n = 0;
export const useUI = create<UI>((set) => ({
  sel: null,
  selFrom: null,
  selN: 0,
  hot: null,
  editor: null,
  candidate: null,
  pick: null,
  camera: null,
  view: "island",
  error: null,
  screen: "home",
  day: null,
  mapScope: "day",
  overlay: "none",
  sheetId: null,

  select: (sel, from = "list") => set({ sel, selFrom: from, selN: ++n }),
  setHot: (hot) => set((s) => (s.hot === hot ? s : { hot })),
  openEditor: (item, isNew) =>
    set((s) => ({ editor: { item, isNew, moved: null }, candidate: null, overlay: "none", sheetId: null, screen: "home", ...revealed(s, item) })),
  patchEditor: (p) => set((s) => (s.editor ? { editor: { ...s.editor, item: { ...s.editor.item, ...p }, moved: "placeId" in p ? null : s.editor.moved } } : s)),
  moveDraft: (moved) => set((s) => (s.editor ? { editor: { ...s.editor, moved } } : s)),
  closeEditor: () => set({ editor: null, pick: null }),
  setCandidate: (candidate) => set({ candidate }),
  startPick: (pick) => set({ pick, candidate: null }),
  stopPick: () => set({ pick: null }),
  focus: (c) => set({ camera: { ...c, n: ++n } as Camera }),
  setView: (view) => set({ view, camera: { kind: "view", view, n: ++n } }),
  setError: (error) => set({ error }),
  setScreen: (screen) => set({ screen }),
  selectDay: (day) => set((s) => ({ day, mapScope: "day", ...(s.overlay === "sheet" ? { overlay: "none", sheetId: null } : {}) })),
  reveal: (it) => set((s) => revealed(s, it)),
  setMapScope: (mapScope) => set({ mapScope }),
  toggleOverlay: (o) => set((s) => ({ overlay: s.overlay === o ? "none" : o, sheetId: null })),
  openSheet: (sheetId) => set({ overlay: "sheet", sheetId }),
  closeOverlay: () => set({ overlay: "none", sheetId: null }),
}));
