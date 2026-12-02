import type { Item, Place, RouteLeg, TransportRule, TravelMode, Trip } from "../../shared/types";

export const CLIENT_ID = Math.random().toString(36).slice(2, 10);

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch("/api" + path, {
    credentials: "same-origin",
    ...init,
    headers: { "content-type": "application/json", "x-client-id": CLIENT_ID, ...(init.headers || {}) },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, (body && body.error) || "Error " + r.status);
  return body as T;
}

const put = <T>(path: string, data: unknown) => call<T>(path, { method: "PUT", body: JSON.stringify(data) });

export const api = {
  session: () => call<{ authRequired: boolean; ok: boolean }>("/session"),
  login: (code: string) => call<{ ok: true }>("/login", { method: "POST", body: JSON.stringify({ code }) }),
  logout: () => call<{ ok: true }>("/logout", { method: "POST" }),
  trip: () => call<Trip>("/trip"),
  savePlace: (p: Place) => put<Place>("/places/" + encodeURIComponent(p.id), p),
  deletePlace: (id: string) => call("/places/" + encodeURIComponent(id), { method: "DELETE" }),
  saveItem: (it: Item) => put<Item>("/items/" + encodeURIComponent(it.id), it),
  deleteItem: (id: string) => call("/items/" + encodeURIComponent(id), { method: "DELETE" }),
  saveNotes: (text: string) => put("/notes", { text }),
  setTransport: (day: string, rules: Omit<TransportRule, "day">[]) => put("/transport/" + encodeURIComponent(day), { rules }),
  routes: (legs: { from: string; to: string; mode: TravelMode }[]) =>
    call<{ legs: (RouteLeg | null)[] }>("/routes", { method: "POST", body: JSON.stringify({ legs }) }),
  backup: () => call<Trip>("/backup"),
  importBackup: (data: unknown) =>
    call<{ ok: true; places: number; items: number }>("/backup/import", { method: "POST", body: JSON.stringify(data) }),
};
