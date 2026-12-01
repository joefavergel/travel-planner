import { describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { openDb } from "./db.js";
import type { ComputeRoute } from "./routes.js";

const json = (body: unknown, method = "PUT") => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

function setup(tripCode = "", computeRoute?: ComputeRoute) {
  return createApp({ db: openDb(":memory:"), tripCode, sessionSecret: "test", computeRoute });
}

describe("API del viaje", () => {
  it("carga los cuatro vuelos la primera vez", async () => {
    const app = setup();
    const trip = await (await app.request("/api/trip")).json();
    expect(trip.items.map((i: { id: string }) => i.id).sort()).toEqual(["vuelo-1", "vuelo-2", "vuelo-3", "vuelo-4"]);
    expect(trip.places).toEqual([]);
  });

  it("guarda un sitio, lo asigna a una actividad y al borrarlo deja la actividad sin lugar", async () => {
    const app = setup();
    let r = await app.request("/api/places/p1", json({ googlePlaceId: "ChIJ123", name: "Johnny Cay", lat: 12.6, lng: -81.69, cat: "playa" }));
    expect(r.status).toBe(200);
    r = await app.request("/api/items/a1", json({ day: "2026-12-05", time: "10:00", title: "Lancha a Johnny Cay", placeId: "p1", cat: "playa" }));
    expect(r.status).toBe(200);
    let trip = await (await app.request("/api/trip")).json();
    expect(trip.items.find((i: { id: string }) => i.id === "a1").placeId).toBe("p1");

    await app.request("/api/places/p1", { method: "DELETE" });
    trip = await (await app.request("/api/trip")).json();
    expect(trip.places).toHaveLength(0);
    expect(trip.items.find((i: { id: string }) => i.id === "a1").placeId).toBeNull();
  });

  it("guarda varias opciones en orden, elige una y limpia las opciones al borrar un sitio", async () => {
    const app = setup();
    for (const [pid, name] of [["r1", "La Regatta"], ["r2", "Miss Celia"], ["r3", "Donde Francesca"]])
      await app.request("/api/places/" + pid, json({ name, lat: 12.58, lng: -81.7, cat: "comida" }));
    let r = await app.request("/api/items/alm", json({ day: "2026-12-06", time: "13:00", title: "Almuerzo", cat: "comida", options: ["r2", "r1", "r3", "r1"] }));
    expect((await r.json()).options).toEqual(["r2", "r1", "r3"]);
    let it = (await (await app.request("/api/trip")).json()).items.find((i: { id: string }) => i.id === "alm");
    expect(it).toMatchObject({ placeId: null, options: ["r2", "r1", "r3"] });

    r = await app.request("/api/items/alm", json({ ...it, placeId: "r1" }));
    expect(r.status).toBe(200);
    await app.request("/api/places/r2", { method: "DELETE" });
    it = (await (await app.request("/api/trip")).json()).items.find((i: { id: string }) => i.id === "alm");
    expect(it).toMatchObject({ placeId: "r1", options: ["r1", "r3"] });

    expect((await app.request("/api/items/alm", json({ ...it, options: ["nope"] }))).status).toBe(400);
  });

  it("rechaza fechas inválidas, viajes demasiado largos y sitios inexistentes", async () => {
    const app = setup();
    expect((await app.request("/api/items/x", json({ day: "2026-02-31", title: "x" }))).status).toBe(400);
    expect((await app.request("/api/items/x", json({ day: "dic 6", title: "x" }))).status).toBe(400);
    // Un año mal escrito en un vuelo alargaría el viaje a cientos de días.
    expect((await app.request("/api/items/vuelo-4", json({ kind: "flight", day: "2027-12-09", from: "BOG", to: "BGA" }))).status).toBe(400);
    expect((await app.request("/api/items/x", json({ day: "2026-12-06", title: "x", placeId: "nope" }))).status).toBe(400);
  });

  it("guarda un hotel con llegada y salida, y rechaza salidas que no son después de la llegada", async () => {
    const app = setup();
    await app.request("/api/places/h1", json({ name: "Grand Sirenis", lat: 12.58, lng: -81.69, cat: "hotel" }));
    const hotel = { kind: "hotel", day: "2026-12-05", endDay: "2026-12-08", time: "15:00", end: "12:00", title: "Grand Sirenis", placeId: "h1", cat: "hotel" };
    expect((await app.request("/api/items/hot", json(hotel))).status).toBe(200);
    const it = (await (await app.request("/api/trip")).json()).items.find((i: { id: string }) => i.id === "hot");
    expect(it).toMatchObject({ kind: "hotel", day: "2026-12-05", endDay: "2026-12-08" });
    expect((await app.request("/api/items/hot2", json({ ...hotel, endDay: "2026-12-05" }))).status).toBe(400);
    expect((await app.request("/api/items/hot2", json({ ...hotel, endDay: "" }))).status).toBe(400);
    // Una salida demasiado lejos alarga el viaje más de la cuenta.
    expect((await app.request("/api/items/hot2", json({ ...hotel, endDay: "2027-06-01" }))).status).toBe(400);
    // Las actividades pueden durar varios días; por defecto duran uno solo.
    const r = await app.request("/api/items/a1", json({ day: "2026-12-06", title: "Tour", endDay: "2026-12-07" }));
    expect((await r.json()).endDay).toBe("2026-12-07");
    const r1 = await app.request("/api/items/a2", json({ day: "2026-12-06", title: "Playa" }));
    expect((await r1.json()).endDay).toBe("");
    expect((await app.request("/api/items/a3", json({ day: "2026-12-06", title: "x", endDay: "2026-12-06" }))).status).toBe(400);
    // Los vuelos no guardan fecha final.
    const f = await app.request("/api/items/vuelo-1", json({ kind: "flight", day: "2026-12-04", from: "BGA", to: "BOG", endDay: "2026-12-05" }));
    expect((await f.json()).endDay).toBe("");
  });

  it("permite cambiar la fecha y la ruta de un vuelo fuera de los días originales", async () => {
    const app = setup();
    const r = await app.request("/api/items/vuelo-4", json({ kind: "flight", day: "2026-12-11", time: "08:00", end: "09:10", from: "BOG", to: "BGA" }));
    expect(r.status).toBe(200);
    const trip = await (await app.request("/api/trip")).json();
    expect(trip.items.find((i: { id: string }) => i.id === "vuelo-4")).toMatchObject({ day: "2026-12-11", time: "08:00" });
  });

  it("importa el respaldo del HTML original y convierte los lugares incrustados en sitios", async () => {
    const app = setup();
    const legacy = {
      items: {
        "vuelo-2": { kind: "flight", day: "2026-12-05", time: "04:00", end: "07:25", from: "BOG", to: "ADZ", title: "Vuelo" },
        a1: { kind: "act", day: "2026-12-06", time: "09:00", title: "Playa", cat: "playa", place: { name: "Spratt Bight", lat: 12.585, lng: -81.698, approx: true } },
        a2: { kind: "act", day: "2026-12-07", title: "Otra vez", place: { name: "Spratt Bight", lat: 12.585, lng: -81.698, approx: true } },
      },
      notes: "Llevar bloqueador",
    };
    const r = await app.request("/api/backup/import", json(legacy, "POST"));
    expect(await r.json()).toMatchObject({ ok: true, places: 1, items: 3 });
    const trip = await (await app.request("/api/trip")).json();
    expect(trip.notes).toBe("Llevar bloqueador");
    const pid = trip.places[0].id;
    expect(trip.items.filter((i: { placeId: string }) => i.placeId === pid)).toHaveLength(2);
    expect(trip.places[0]).toMatchObject({ name: "Spratt Bight", approx: true, cat: "playa", googlePlaceId: null });
  });

  it("exige el código del viaje cuando está configurado", async () => {
    const app = setup("velitas");
    expect((await app.request("/api/trip")).status).toBe(401);
    expect((await app.request("/api/login", json({ code: "mal" }, "POST"))).status).toBe(401);
    const ok = await app.request("/api/login", json({ code: "velitas" }, "POST"));
    expect(ok.status).toBe(200);
    const cookie = ok.headers.get("set-cookie")!.split(";")[0];
    expect((await app.request("/api/trip", { headers: { cookie } })).status).toBe(200);
  });

  it("guarda el transporte del día con franjas, lo exporta y lo valida", async () => {
    const app = setup();
    const rules = [{ mode: "TWO_WHEELER" }, { start: "12:00", end: "15:00", mode: "WALK" }];
    expect((await app.request("/api/transport/2026-12-06", json({ rules }))).status).toBe(200);
    let trip = await (await app.request("/api/trip")).json();
    expect(trip.transport).toEqual([
      { day: "2026-12-06", start: "", end: "", mode: "TWO_WHEELER" },
      { day: "2026-12-06", start: "12:00", end: "15:00", mode: "WALK" },
    ]);
    // Reemplaza el día entero; lista vacía lo borra.
    await app.request("/api/transport/2026-12-06", json({ rules: [{ mode: "DRIVE" }] }));
    trip = await (await app.request("/api/trip")).json();
    expect(trip.transport).toEqual([{ day: "2026-12-06", start: "", end: "", mode: "DRIVE" }]);
    // El respaldo lo conserva.
    const backup = await (await app.request("/api/backup")).json();
    await app.request("/api/transport/2026-12-06", json({ rules: [] }));
    expect((await (await app.request("/api/trip")).json()).transport).toEqual([]);
    await app.request("/api/backup/import", json(backup, "POST"));
    expect((await (await app.request("/api/trip")).json()).transport).toEqual(trip.transport);

    const bad = (b: unknown, day = "2026-12-06") => app.request("/api/transport/" + day, json(b)).then((r) => r.status);
    expect(await bad({ rules: [{ mode: "BOAT" }] })).toBe(400);
    expect(await bad({ rules: [{ start: "15:00", end: "12:00", mode: "WALK" }] })).toBe(400);
    expect(await bad({ rules: [{ start: "15:00", mode: "WALK" }] })).toBe(400);
    expect(await bad({ rules: [{ mode: "WALK" }, { mode: "DRIVE" }] })).toBe(400);
    expect(await bad({ rules: [] }, "2026-02-31")).toBe(400);
  });

  it("guarda presupuesto y gasto, y el respaldo los conserva", async () => {
    const app = setup();
    const item = (id: string) => app.request("/api/trip").then((r) => r.json()).then((t) => t.items.find((i: { id: string }) => i.id === id));
    await app.request("/api/items/tour", json({ day: "2026-12-06", title: "Tour", cost: 200000 }));
    expect(await item("tour")).toMatchObject({ cost: 200000, spent: null });
    // Confirmar el presupuesto como gasto, ajustado.
    await app.request("/api/items/tour", json({ ...(await item("tour")), spent: 180000 }));
    expect(await item("tour")).toMatchObject({ cost: 200000, spent: 180000 });
    // Un gasto sin presupuesto, y un gasto de 0 también cuenta como confirmado.
    await app.request("/api/items/vuelo-1", json({ ...(await item("vuelo-1")), spent: 0 }));
    expect(await item("vuelo-1")).toMatchObject({ cost: null, spent: 0 });

    const backup = await (await app.request("/api/backup")).json();
    await app.request("/api/items/tour", json({ ...(await item("tour")), spent: null }));
    expect((await item("tour")).spent).toBeNull();
    await app.request("/api/backup/import", json(backup, "POST"));
    expect(await item("tour")).toMatchObject({ cost: 200000, spent: 180000 });
    expect((await item("vuelo-1")).spent).toBe(0);

    expect((await app.request("/api/items/tour", json({ day: "2026-12-06", spent: -5 }))).status).toBe(400);
  });

  it("calcula cada tramo una sola vez y guarda también cuando no hay ruta", async () => {
    const compute = vi.fn<ComputeRoute>(async (_a, b) => (b.lat > 12.6 ? null : { polyline: "abc", distanceM: 1200, durationS: 300 }));
    const app = setup("", compute);
    await app.request("/api/places/hotel", json({ name: "Hotel", lat: 12.58, lng: -81.7 }));
    await app.request("/api/places/playa", json({ name: "Spratt Bight", lat: 12.585, lng: -81.698 }));
    await app.request("/api/places/cayo", json({ name: "Johnny Cay", lat: 12.603, lng: -81.69 }));
    const legs = [
      { from: "hotel", to: "playa", mode: "WALK" },
      { from: "playa", to: "cayo", mode: "WALK" },
      { from: "hotel", to: "playa", mode: "WALK" },
      { from: "hotel", to: "nope", mode: "WALK" },
    ];
    const ask = async () => (await app.request("/api/routes", json({ legs }, "POST"))).json();
    const first = await ask();
    expect(first.legs).toEqual([{ polyline: "abc", distanceM: 1200, durationS: 300 }, null, { polyline: "abc", distanceM: 1200, durationS: 300 }, null]);
    expect(compute).toHaveBeenCalledTimes(2);
    expect(await ask()).toEqual(first);
    expect(compute).toHaveBeenCalledTimes(2);
    // Otro modo u otro sitio es otro tramo.
    await app.request("/api/routes", json({ legs: [{ from: "hotel", to: "playa", mode: "DRIVE" }] }, "POST"));
    expect(compute).toHaveBeenCalledTimes(3);
    expect((await app.request("/api/routes", json({ legs: [{ from: "a", to: "b", mode: "BOAT" }] }, "POST"))).status).toBe(400);
    // Los aeropuertos conocidos también son extremos válidos (coordenadas del servidor).
    const air = await app.request("/api/routes", json({ legs: [{ from: "air:ADZ", to: "hotel", mode: "DRIVE" }] }, "POST"));
    expect((await air.json()).legs[0]).toMatchObject({ polyline: "abc" });
    expect(compute).toHaveBeenLastCalledWith({ city: "San Andrés", full: "Aeropuerto Gustavo Rojas Pinilla", lat: 12.5836, lng: -81.7112 }, expect.objectContaining({ lat: 12.58 }), "DRIVE");
    expect((await app.request("/api/routes", json({ legs: [{ from: "air:XXX", to: "hotel", mode: "DRIVE" }] }, "POST"))).status).toBe(400);
  });

  it("no guarda los errores de Google y responde 503 si no hay clave", async () => {
    let fail = true;
    const compute = vi.fn<ComputeRoute>(async () => {
      if (fail) throw new Error("Routes API 500");
      return { polyline: "x", distanceM: 1, durationS: 1 };
    });
    const app = setup("", compute);
    await app.request("/api/places/a", json({ name: "A", lat: 12.58, lng: -81.7 }));
    await app.request("/api/places/b", json({ name: "B", lat: 12.59, lng: -81.7 }));
    const body = json({ legs: [{ from: "a", to: "b", mode: "DRIVE" }] }, "POST");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await app.request("/api/routes", body)).status).toBe(502);
    fail = false;
    expect((await (await app.request("/api/routes", body)).json()).legs[0]).toMatchObject({ polyline: "x" });
    expect(compute).toHaveBeenCalledTimes(2);

    expect((await setup().request("/api/routes", body)).status).toBe(503);
  });
});
