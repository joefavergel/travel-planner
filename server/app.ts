import { Hono, type MiddlewareHandler } from "hono";
import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import { streamSSE } from "hono/streaming";
import { EventEmitter } from "node:events";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { normalizeBackup } from "../shared/legacy.js";
import { AIR, airStopId, isDay, itemDays, MAX_TRIP_DAYS, spanOf } from "../shared/trip.js";
import { CAT_KEYS, ITEM_KINDS, TRAVEL_MODES, type Item, type Place, type RouteLeg } from "../shared/types.js";
import { safeUrl } from "../shared/util.js";
import type { DB } from "./db.js";
import * as repo from "./repo.js";
import { legKey, ROUTE_TTL_MS, type ComputeRoute } from "./routes.js";

export interface AppOptions {
  db: DB;
  /** Código compartido del viaje. Vacío = sin autenticación (desarrollo). */
  tripCode?: string;
  sessionSecret?: string;
  /** Cliente de la Routes API. Sin él, /api/routes responde 503 y el mapa dibuja líneas rectas. */
  computeRoute?: ComputeRoute;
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
  spent: z.number().int().min(0).nullable().default(null),
  link: z.string().max(500).default("").transform((u) => (u ? (safeUrl(u) ?? "") : "")),
  airline: z.string().max(60).default(""),
  from: z.string().max(3).default(""),
  to: z.string().max(3).default(""),
  ts: z.number().int().default(0),
});

const RuleIn = z
  .object({ start: time.default(""), end: time.default(""), mode: z.enum(TRAVEL_MODES) })
  .refine((r) => (!r.start && !r.end) || (!!r.start && !!r.end && r.start < r.end), "La franja tiene que empezar antes de terminar");

/** Un extremo del tramo: un sitio guardado o un aeropuerto (`air:BOG`). */
const stop = z.union([id, z.enum(Object.keys(AIR).map(airStopId) as [string, ...string[]])]);
const LegIn = z.object({ from: stop, to: stop, mode: z.enum(TRAVEL_MODES) });

export function createApp({ db, tripCode = "", sessionSecret = "dev-secret", computeRoute }: AppOptions) {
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

  // ---------- transporte del día ----------
  app.put("/transport/:day", async (c) => {
    const day = c.req.param("day");
    const body = z.object({ rules: z.array(RuleIn).max(12) }).safeParse(await c.req.json().catch(() => null));
    if (!isDay(day) || !body.success) return c.json({ error: "Transporte inválido", issues: body.error?.issues }, 400);
    if (body.data.rules.filter((r) => !r.start).length > 1) return c.json({ error: "Solo puede haber un transporte para el día entero" }, 400);
    repo.setDayTransport(db, day, body.data.rules);
    changed("transport", c.req.header("x-client-id"));
    return c.json({ ok: true });
  });

  // ---------- rutas (Routes API con caché en la base) ----------
  app.post("/routes", async (c) => {
    if (!computeRoute) return c.json({ error: "Falta GOOGLE_ROUTES_API_KEY en el servidor" }, 503);
    const body = z.object({ legs: z.array(LegIn).max(50) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Tramos inválidos", issues: body.error.issues }, 400);
    // Las coordenadas salen de la base y de los aeropuertos conocidos, no del cliente: la clave solo calcula rutas entre esos puntos.
    const known = new Map<string, { lat: number; lng: number }>([
      ...repo.getTrip(db).places.map((p) => [p.id, p] as const),
      ...Object.entries(AIR).map(([code, a]) => [airStopId(code), a] as const),
    ]);
    const now = Date.now();
    const pending = new Map<string, Promise<RouteLeg | null>>();
    const resolve = (l: z.infer<typeof LegIn>): Promise<RouteLeg | null> => {
      const a = known.get(l.from),
        b = known.get(l.to);
      if (!a || !b) return Promise.resolve(null);
      const key = legKey(a, b, l.mode);
      const cached = repo.getRouteLeg(db, key);
      if (cached && now - cached.fetchedAt < ROUTE_TTL_MS) return Promise.resolve(cached.leg);
      if (!pending.has(key))
        pending.set(
          key,
          computeRoute(a, b, l.mode).then((leg) => {
            repo.saveRouteLeg(db, key, leg, Date.now());
            return leg;
          }),
        );
      return pending.get(key)!;
    };
    try {
      return c.json({ legs: await Promise.all(body.data.legs.map(resolve)) });
    } catch (e) {
      console.error(e);
      return c.json({ error: "No se pudo calcular la ruta" }, 502);
    }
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
