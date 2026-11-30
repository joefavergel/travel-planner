import { Hono, type MiddlewareHandler } from "hono";
import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import { streamSSE } from "hono/streaming";
import { EventEmitter } from "node:events";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { normalizeBackup } from "../shared/legacy.js";
import { isDay, itemDays, MAX_TRIP_DAYS, spanOf } from "../shared/trip.js";
import { CAT_KEYS, ITEM_KINDS, type Item, type Place } from "../shared/types.js";
import { safeUrl } from "../shared/util.js";
import type { DB } from "./db.js";
import * as repo from "./repo.js";

export interface AppOptions {
  db: DB;
  /** Código compartido del viaje. Vacío = sin autenticación (desarrollo). */
  tripCode?: string;
  sessionSecret?: string;
}

const COOKIE = "trip_session";
const time = z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/)]);
const cat = z.enum(CAT_KEYS);
const id = z.string().min(1).max(64).regex(/^[\w-]+$/);

const PlaceIn = z.object({
  googlePlaceId: z.string().max(300).nullable().default(null),
  name: z.string().trim().min(1).max(120),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  approx: z.boolean().default(false),
  cat: cat.default("otro"),
  primaryType: z.string().max(80).nullable().default(null),
  note: z.string().max(4000).default(""),
  fetchedAt: z.number().int().nullable().default(null),
  createdAt: z.number().int().optional(),
});

const ItemIn = z.object({
  kind: z.enum(ITEM_KINDS).default("act"),
  day: z.string().refine(isDay, "Fecha inválida"),
  endDay: z.union([z.literal(""), z.string().refine(isDay, "Fecha de salida inválida")]).default(""),
  time: time.default(""),
  end: time.default(""),
  title: z.string().max(120).default(""),
  cat: cat.default("otro"),
  placeId: id.nullable().default(null),
  options: z.array(id).max(20).default([]).transform((a) => [...new Set(a)]),
  notes: z.string().max(4000).default(""),
  phone: z.string().max(80).default(""),
  ref: z.string().max(80).default(""),
  cost: z.number().int().min(0).nullable().default(null),
  link: z.string().max(500).default("").transform((u) => (u ? (safeUrl(u) ?? "") : "")),
  airline: z.string().max(60).default(""),
  from: z.string().max(3).default(""),
  to: z.string().max(3).default(""),
  ts: z.number().int().default(0),
});

export function createApp({ db, tripCode = "", sessionSecret = "dev-secret" }: AppOptions) {
  const bus = new EventEmitter();
  bus.setMaxListeners(100);
  const changed = (entity: string, origin: string | undefined) => bus.emit("changed", { entity, origin: origin ?? null });

  repo.seedIfNeeded(db);

  const app = new Hono().basePath("/api");

  // ---------- sesión ----------
  const codeOk = (code: string) => {
    const a = Buffer.from(code),
      b = Buffer.from(tripCode);
    return a.length === b.length && timingSafeEqual(a, b);
  };
  const authed = async (c: Parameters<MiddlewareHandler>[0]) =>
    !tripCode || (await getSignedCookie(c, sessionSecret, COOKIE)) === "ok";

  app.get("/session", async (c) => c.json({ authRequired: !!tripCode, ok: await authed(c) }));
  app.post("/login", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    if (tripCode && !codeOk(code)) return c.json({ error: "Código incorrecto" }, 401);
    await setSignedCookie(c, COOKIE, "ok", sessionSecret, {
      httpOnly: true,
      sameSite: "Lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 120,
    });
    return c.json({ ok: true });
  });
  app.post("/logout", (c) => {
    deleteCookie(c, COOKIE, { path: "/" });
    return c.json({ ok: true });
  });

  app.use("*", async (c, next) => {
    if (!(await authed(c))) return c.json({ error: "Falta el código del viaje" }, 401);
    await next();
  });

  // ---------- lectura ----------
  app.get("/trip", (c) => c.json(repo.getTrip(db)));

  // ---------- sitios ----------
  app.put("/places/:id", async (c) => {
    const pid = id.safeParse(c.req.param("id"));
    const body = PlaceIn.safeParse(await c.req.json().catch(() => null));
    if (!pid.success || !body.success) return c.json({ error: "Sitio inválido", issues: body.error?.issues }, 400);
    const place: Place = { ...body.data, id: pid.data, createdAt: body.data.createdAt ?? Date.now() };
    repo.upsertPlace(db, place);
    changed("places", c.req.header("x-client-id"));
    return c.json(place);
  });
  app.delete("/places/:id", (c) => {
    repo.deletePlace(db, c.req.param("id"));
    changed("places", c.req.header("x-client-id"));
    return c.json({ ok: true });
  });

  // ---------- actividades y vuelos ----------
  app.put("/items/:id", async (c) => {
    const iid = id.safeParse(c.req.param("id"));
    const body = ItemIn.safeParse(await c.req.json().catch(() => null));
    if (!iid.success || !body.success) return c.json({ error: "Actividad inválida", issues: body.error?.issues }, 400);
    const it: Item = { ...body.data, id: iid.data };
    if (it.kind === "flight") it.endDay = "";
    else if (it.kind === "hotel" && (!it.endDay || it.endDay <= it.day)) return c.json({ error: "La salida del hotel tiene que ser después de la llegada" }, 400);
    else if (it.kind === "act" && it.endDay && it.endDay <= it.day) return c.json({ error: "Una actividad de varios días tiene que terminar después del día en que empieza" }, 400);
    const trip = repo.getTrip(db);
    const known = new Set(trip.places.map((p) => p.id));
    if ([it.placeId, ...it.options].some((p) => p && !known.has(p))) return c.json({ error: "El sitio no existe" }, 400);
    if (spanOf(itemDays([it, ...trip.items.filter((x) => x.id !== it.id)])) > MAX_TRIP_DAYS)
      return c.json({ error: `Con esa fecha el viaje duraría más de ${MAX_TRIP_DAYS} días` }, 400);
    repo.upsertItem(db, it);
    changed("items", c.req.header("x-client-id"));
    return c.json(it);
  });
  app.delete("/items/:id", (c) => {
    repo.deleteItem(db, c.req.param("id"));
    changed("items", c.req.header("x-client-id"));
    return c.json({ ok: true });
  });

  // ---------- apuntes ----------
  app.put("/notes", async (c) => {
    const body = z.object({ text: z.string().max(20000) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Texto inválido" }, 400);
    repo.setMeta(db, "notes", body.data.text);
    changed("notes", c.req.header("x-client-id"));
    return c.json({ ok: true });
  });

  // ---------- respaldo ----------
  app.get("/backup", (c) => c.json({ version: 2, exportedAt: new Date().toISOString(), ...repo.getTrip(db) }));
  app.post("/backup/import", async (c) => {
    try {
      const trip = normalizeBackup(await c.req.json());
      repo.replaceAll(db, trip);
      changed("all", c.req.header("x-client-id"));
      return c.json({ ok: true, places: trip.places.length, items: trip.items.length });
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : "Respaldo inválido" }, 400);
    }
  });

  // ---------- tiempo real (SSE) ----------
  app.get("/events", (c) =>
    streamSSE(c, async (stream) => {
      let open = true;
      const onChange = (ev: unknown) => void stream.writeSSE({ event: "changed", data: JSON.stringify(ev) });
      bus.on("changed", onChange);
      stream.onAbort(() => {
        open = false;
        bus.off("changed", onChange);
      });
      await stream.writeSSE({ event: "hello", data: "{}" });
      while (open) {
        await stream.sleep(25000);
        if (open) await stream.writeSSE({ event: "ping", data: "{}" });
      }
    }),
  );

  return app;
}
