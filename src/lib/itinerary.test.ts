import { describe, expect, it } from "vitest";
import { DEFAULT_FLIGHTS, blankItem, buildDays, continuesOn, isDay, newItem, nightsOf, rangeLabel } from "../../shared/trip";
import type { Place, Trip } from "../../shared/types";
import { fmtDur } from "../../shared/util";
import { catFromTypes } from "./geo";
import { budgetOf, dayBudget, dayLegs, dayTotal, facts, onDay, whereAt, flightInfo, layoverAfter, modeAt, numbering, optionsOf, placeMap, sorted, unassignedPlaces, usage } from "./itinerary";

const place = (id: string): Place => ({
  id, googlePlaceId: null, name: id, lat: 12.5, lng: -81.7, approx: false, cat: "otro", primaryType: null, note: "", fetchedAt: null, createdAt: 0,
});

describe("fmtDur", () => {
  it("formatea como el original", () => {
    expect(fmtDur(65)).toBe("1 h 05 min");
    expect(fmtDur(45)).toBe("45 min");
    expect(fmtDur(120)).toBe("2 h");
    expect(fmtDur(1500)).toBe("1 d 1 h");
    expect(fmtDur(-1)).toBe("");
  });
});

describe("itinerario", () => {
  it("detecta la escala nocturna en Bogotá entre el 4 y el 5", () => {
    const list = sorted(DEFAULT_FLIGHTS);
    const lay = layoverAfter(list[0], list)!;
    expect(lay.next.id).toBe("vuelo-2");
    expect(lay.overnight).toBe(true);
    expect(fmtDur(lay.m)).toBe("5 h 30 min");
    expect(layoverAfter(list[1], list)).toBeNull(); // llega a ADZ y el próximo sale días después (> 36 h)
  });

  it("ordena por día, hora y deja sin hora al final", () => {
    const a = blankItem({ id: "a", day: "2026-12-06", time: "" , ts: 1 });
    const b = blankItem({ id: "b", day: "2026-12-06", time: "08:00", ts: 2 });
    const c = blankItem({ id: "c", day: "2026-12-05", time: "23:00", ts: 3 });
    expect(sorted([a, b, c]).map((x) => x.id)).toEqual(["c", "b", "a"]);
  });

  it("numera solo las actividades con sitio, en orden del viaje", () => {
    const places = placeMap([place("p1"), place("p2")]);
    const list = sorted([
      blankItem({ id: "x", day: "2026-12-07", time: "10:00", placeId: "p1" }),
      blankItem({ id: "y", day: "2026-12-06", time: "10:00", placeId: "p2" }),
      blankItem({ id: "z", day: "2026-12-06", time: "11:00" }),
    ]);
    expect(numbering(list, places)).toEqual({ y: 1, x: 2 });
  });

  it("calcula los datos del encabezado", () => {
    const trip: Trip = { places: [place("p1"), place("p2")], items: [...DEFAULT_FLIGHTS, blankItem({ id: "a", day: "2026-12-06", placeId: "p1", cost: 50000 })], notes: "", transport: [] };
    const f = facts(trip, new Date(2026, 10, 9));
    expect(f[0]).toEqual(["Faltan ", "25", " días"]);
    expect(f[1]).toEqual(["", "3", " noches y 86 h en la isla"]);
    expect(f[2]).toEqual(["", "1", " actividad"]);
    expect(f[3]).toEqual(["", "1", " sitio sin asignar"]);
    expect(f[4]).toEqual(["Presupuesto ", "$ 50.000", ""]);
    expect(f).toHaveLength(5);
    expect(unassignedPlaces(trip).map((p) => p.id)).toEqual(["p2"]);
  });

  it("suma presupuesto, gastos y lo pendiente por confirmar", () => {
    const items = [
      blankItem({ id: "a", cost: 100000 }),
      blankItem({ id: "b", cost: 50000, spent: 60000 }),
      blankItem({ id: "c", spent: 20000 }),
      blankItem({ id: "d", cost: 30000, spent: 0 }),
      blankItem({ id: "e" }),
    ];
    expect(budgetOf(items)).toEqual({ budget: 180000, spent: 80000, pending: 100000, projected: 180000, pendingCount: 1 });
    expect(budgetOf([])).toEqual({ budget: 0, spent: 0, pending: 0, projected: 0, pendingCount: 0 });
    const trip: Trip = { places: [], items: [...DEFAULT_FLIGHTS, ...items], notes: "", transport: [] };
    expect(facts(trip, new Date(2026, 10, 9)).slice(-2)).toEqual([
      ["Presupuesto ", "$ 180.000", ""],
      ["Gastado ", "$ 80.000", ""],
    ]);
  });

  it("sums a day's budget, counting each item on the day it starts", () => {
    const items = [
      blankItem({ id: "v", kind: "flight", day: "2026-11-10", cost: 400000 }),
      blankItem({ id: "h", kind: "hotel", day: "2026-11-10", endDay: "2026-11-13", cost: 900000 }),
      blankItem({ id: "t", day: "2026-11-10", endDay: "2026-11-11", cost: 150000, spent: 120000 }),
      blankItem({ id: "x", day: "2026-11-11", cost: 30000 }),
    ];
    expect(dayBudget(items, "2026-11-10")).toEqual({ budget: 1450000, spent: 120000, pending: 1300000, projected: 1420000, pendingCount: 2 });
    expect(dayBudget(items, "2026-11-11")).toEqual({ budget: 30000, spent: 0, pending: 30000, projected: 30000, pendingCount: 1 });
    expect(dayBudget(items, "2026-11-13").projected).toBe(0);
  });

  it("shows the budget before the day and the spending from the day itself on", () => {
    const items = [
      blankItem({ id: "a", day: "2026-11-10", cost: 100000 }),
      blankItem({ id: "b", day: "2026-11-10", cost: 50000, spent: 70000 }),
      blankItem({ id: "c", day: "2026-11-10", spent: 20000 }),
      blankItem({ id: "d", day: "2026-11-11", cost: 30000, spent: 25000 }),
      blankItem({ id: "e", day: "2026-11-12", spent: 40000 }),
    ];
    const before = new Date(2026, 10, 9, 23, 59);
    const sameDay = new Date(2026, 10, 10, 8, 0);
    const after = new Date(2026, 10, 13, 0, 1);
    expect(dayTotal(items, "2026-11-10", before)).toEqual({ past: false, amount: 150000, pending: false });
    expect(dayTotal(items, "2026-11-10", sameDay)).toEqual({ past: true, amount: 190000, pending: true });
    expect(dayTotal(items, "2026-11-10", after)).toEqual({ past: true, amount: 190000, pending: true });
    expect(dayTotal(items, "2026-11-11", after)).toEqual({ past: true, amount: 25000, pending: false });
    expect(dayTotal(items, "2026-11-12", before)).toBeNull();
    expect(dayTotal(items, "2026-11-13", after)).toBeNull();
  });

  it("relaciona varias opciones con una actividad", () => {
    const trip: Trip = {
      places: [place("r1"), place("r2"), place("r3"), place("libre")],
      items: [blankItem({ id: "alm", day: "2026-12-06", options: ["r1", "r2", "r3"], placeId: "r2" })],
      notes: "",
      transport: [],
    };
    const opts = optionsOf(trip.items[0], placeMap(trip.places));
    expect(opts.map((o) => [o.p.id, o.letter, o.chosen])).toEqual([["r1", "A", false], ["r2", "B", true], ["r3", "C", false]]);
    const u = usage(trip);
    expect(u.get("r2")).toEqual([{ it: trip.items[0], chosen: true, letter: "B" }]);
    expect(u.get("r3")![0].chosen).toBe(false);
    expect(unassignedPlaces(trip).map((p) => p.id)).toEqual(["libre"]);
  });

  it("los días por defecto conservan colores y etiquetas del original", () => {
    const days = buildDays(DEFAULT_FLIGHTS);
    expect(days.map((d) => [d.d, d.dow, d.n, d.tag])).toEqual([
      ["2026-12-04", "Vie", 4, "Salida de Bucaramanga"],
      ["2026-12-05", "Sáb", 5, "Llegada a la isla"],
      ["2026-12-06", "Dom", 6, "Día completo en la isla"],
      ["2026-12-07", "Lun", 7, "Día de las Velitas"],
      ["2026-12-08", "Mar", 8, "Festivo · vuelo de regreso en la noche"],
      ["2026-12-09", "Mié", 9, "De vuelta en Bucaramanga"],
    ]);
    expect(days[0].c).toBe("#6d4fd8");
    expect(rangeLabel(days)).toBe("4 al 9 de diciembre de 2026");
  });

  it("los días siguen a los vuelos y no esconden actividades", () => {
    const flights = DEFAULT_FLIGHTS.map((f) =>
      f.id === "vuelo-1" ? { ...f, day: "2026-11-30" } : f.id === "vuelo-2" ? { ...f, day: "2026-12-01" } : f.id === "vuelo-4" ? { ...f, day: "2026-12-10" } : f,
    );
    const act = blankItem({ id: "a", day: "2026-12-09", title: "Almuerzo" });
    const days = buildDays([...flights, act]);
    expect(days[0].d).toBe("2026-11-30");
    expect(days.at(-1)!.d).toBe("2026-12-10");
    expect(days).toHaveLength(11);
    expect(days.find((d) => d.d === "2026-12-01")!.tag).toBe("Llegada a la isla");
    expect(rangeLabel(days)).toBe("30 de noviembre al 10 de diciembre de 2026");
    expect(sorted([...flights, act]).map((x) => x.id)).toContain("a");
    const trip: Trip = { places: [], items: [...flights, act], notes: "", transport: [] };
    expect(facts(trip, new Date(2026, 10, 20))[0]).toEqual(["Faltan ", "10", " días"]);
  });

  it("hoteles: noches, días del viaje hasta la salida y no cuentan como actividades", () => {
    const hotel = newItem("hotel", "2026-12-05", "h", 1);
    expect(hotel).toMatchObject({ kind: "hotel", cat: "hotel", time: "15:00", end: "12:00", endDay: "2026-12-06" });
    const stay = { ...hotel, endDay: "2026-12-11", placeId: "p1" };
    expect(nightsOf(stay)).toBe(6);
    expect(buildDays([...DEFAULT_FLIGHTS, stay]).at(-1)!.d).toBe("2026-12-11");
    const trip: Trip = { places: [place("p1")], items: [...DEFAULT_FLIGHTS, stay], notes: "", transport: [] };
    const list = sorted(trip.items);
    expect(facts(trip, new Date(2026, 10, 9)).find((f) => f[2].includes("actividad"))).toEqual(["", "0", " actividades"]);
    expect(numbering(list, placeMap(trip.places))).toEqual({});
  });

  it("actividades de varios días: por defecto un solo día, siguen hasta el día final", () => {
    const a = newItem("act", "2026-12-06", "a", 1);
    expect(a.endDay).toBe("");
    expect(continuesOn(a, "2026-12-07")).toBe(false);
    const tour = { ...a, endDay: "2026-12-08" };
    expect(continuesOn(tour, "2026-12-06")).toBe(false);
    expect(continuesOn(tour, "2026-12-07")).toBe(true);
    expect(continuesOn(tour, "2026-12-08")).toBe(true);
    expect(continuesOn(tour, "2026-12-09")).toBe(false);
    expect(buildDays([tour]).map((d) => d.d)).toEqual(["2026-12-06", "2026-12-07", "2026-12-08"]);
  });

  it("valida fechas reales", () => {
    expect(isDay("2026-12-04")).toBe(true);
    expect(isDay("2026-02-31")).toBe(false);
    expect(isDay("2026-12-4")).toBe(false);
    expect(isDay("")).toBe(false);
  });

  it("vuelo que llega al día siguiente: duración y escala correctas", () => {
    const a = blankItem({ id: "a", kind: "flight", day: "2026-12-04", time: "23:10", end: "00:40", from: "BGA", to: "BOG" });
    const b = blankItem({ id: "b", kind: "flight", day: "2026-12-05", time: "04:00", end: "07:25", from: "BOG", to: "ADZ" });
    expect(flightInfo(a)!.dur).toBe(90);
    const lay = layoverAfter(a, sorted([a, b]))!;
    expect(lay.next.id).toBe("b");
    expect(fmtDur(lay.m)).toBe("3 h 20 min");
  });

  it("traduce tipos de Google a categorías", () => {
    expect(catFromTypes(["beach"])).toBe("playa");
    expect(catFromTypes(["seafood_restaurant"])).toBe("comida");
    expect(catFromTypes(["night_club"])).toBe("noche");
    expect(catFromTypes(["resort_hotel"])).toBe("hotel");
    expect(catFromTypes(["tourist_attraction"])).toBe("ver");
    expect(catFromTypes([null])).toBe("otro");
  });
});

describe("transporte y tramos del día", () => {
  const D = "2026-12-06";
  const rules = [
    { day: D, start: "", end: "", mode: "TWO_WHEELER" as const },
    { day: D, start: "12:00", end: "15:00", mode: "WALK" as const },
  ];

  it("usa la franja que contiene la hora y si no el modo del día", () => {
    expect(modeAt(rules, "09:00")).toBe("TWO_WHEELER");
    expect(modeAt(rules, "12:00")).toBe("WALK");
    expect(modeAt(rules, "15:00")).toBe("TWO_WHEELER");
    expect(modeAt(rules, "")).toBe("TWO_WHEELER");
    expect(modeAt([rules[1]], "16:00")).toBeNull();
    expect(modeAt([], "10:00")).toBeNull();
  });

  it("une los sitios del día en orden y elige el modo por la hora de salida", () => {
    const places = placeMap(["a", "b", "c", "d"].map(place));
    const list = sorted([
      blankItem({ id: "1", day: D, time: "09:00", end: "12:30", placeId: "a" }),
      blankItem({ id: "2", day: D, time: "13:00", placeId: "b" }),
      blankItem({ id: "3", day: D, time: "13:30", placeId: "b" }),
      blankItem({ id: "4", day: D, time: "16:00", placeId: "c" }),
      blankItem({ id: "sin", day: D, time: "17:00" }),
      blankItem({ id: "5", day: D, time: "18:00", end: "10:00", endDay: "2026-12-07", placeId: "d" }),
      blankItem({ id: "6", day: "2026-12-07", time: "11:00", placeId: "a" }),
      blankItem({ id: "f", kind: "flight", day: D, time: "20:00", from: "ADZ", to: "BOG" }),
    ]);
    const legs = dayLegs(list, places, D, rules);
    // a sale 12:30 → a pie; b→b se salta; b sale 13:30 → a pie; c sale 16:00 → moto.
    expect(legs.map((l) => [l.from.id, l.to.id, l.mode])).toEqual([
      ["a", "b", "WALK"],
      ["b", "c", "WALK"],
      ["c", "d", "TWO_WHEELER"],
      // El vuelo de las 20:00 sale de San Andrés: de d (sale 18:00) al aeropuerto.
      ["d", "air:ADZ", "TWO_WHEELER"],
    ]);
    // La actividad que se edita no cuenta, y un día sin transporte no tiene modo.
    expect(dayLegs(list, places, D, rules, "2").map((l) => l.to.id)).toEqual(["b", "c", "d", "air:ADZ"]);
    // Si quitarla une dos sitios distintos, ese tramo provisional no tiene modo (no se pide a Google).
    expect(dayLegs(list, places, D, rules, "4").map((l) => [l.from.id, l.to.id, l.mode])).toEqual([
      ["a", "b", "WALK"],
      ["b", "d", null],
      ["d", "air:ADZ", "TWO_WHEELER"],
    ]);
    expect(dayLegs(list, places, D, []).every((l) => l.mode === null)).toBe(true);
  });

  it("incluye la salida de un hotel que llegó otro día, a la hora del check-out", () => {
    const places = placeMap(["desayuno", "playa", "hotel1", "hotel2"].map(place));
    const list = sorted([
      blankItem({ id: "h1", kind: "hotel", day: "2026-12-04", endDay: D, time: "15:00", end: "12:00", placeId: "hotel1" }),
      blankItem({ id: "1", day: D, time: "08:15", end: "09:00", placeId: "desayuno" }),
      blankItem({ id: "2", day: D, time: "10:00", end: "11:30", placeId: "playa" }),
      blankItem({ id: "h2", kind: "hotel", day: D, endDay: "2026-12-06", time: "15:00", end: "12:00", placeId: "hotel2" }),
    ]);
    // La salida del hotel 1 (12:00) es la tercera parada; de ahí salen a las 12:00 → franja a pie.
    expect(dayLegs(list, places, D, rules).map((l) => [l.from.id, l.to.id, l.mode])).toEqual([
      ["desayuno", "playa", "TWO_WHEELER"],
      ["playa", "hotel1", "TWO_WHEELER"],
      ["hotel1", "hotel2", "WALK"],
    ]);
    // El día de llegada del hotel 1 no tiene la salida.
    expect(dayLegs(list, places, "2026-12-04", rules)).toEqual([]);
  });

  it("va al aeropuerto antes de un vuelo y sale del aeropuerto al llegar, sin tramo por el vuelo", () => {
    const V = "2026-12-04";
    const places = placeMap(["modelia", "aqualina"].map(place));
    const list = sorted([
      blankItem({ id: "h1", kind: "hotel", day: "2026-12-03", endDay: V, time: "19:00", end: "05:30", placeId: "modelia" }),
      blankItem({ id: "f", kind: "flight", day: V, time: "08:00", end: "10:24", from: "BOG", to: "ADZ" }),
      blankItem({ id: "h2", kind: "hotel", day: V, endDay: "2026-12-05", time: "15:00", end: "12:00", placeId: "aqualina" }),
      // Llega al día siguiente: la llegada (00:40) es parada del día 5, no del 4.
      blankItem({ id: "g", kind: "flight", day: V, time: "23:30", end: "00:40", from: "ADZ", to: "BOG" }),
    ]);
    const car = [{ day: V, start: "", end: "", mode: "DRIVE" as const }];
    expect(dayLegs(list, places, V, car).map((l) => [l.from.id, l.to.id, l.mode])).toEqual([
      ["modelia", "air:BOG", "DRIVE"],
      ["air:ADZ", "aqualina", "DRIVE"],
      ["aqualina", "air:ADZ", "DRIVE"],
    ]);
    expect(dayLegs(list, places, "2026-12-05", car).map((l) => [l.from.id, l.to.id])).toEqual([["air:BOG", "aqualina"]]);
  });
});

describe("dónde están según los vuelos", () => {
  it("usa el destino del último vuelo que ya salió, o el origen del primero", () => {
    // BGA→BOG 4 dic 21:25 · BOG→ADZ 5 dic 04:00 · ADZ→BOG 8 dic 21:25 · BOG→BGA 9 dic 06:45
    expect(whereAt(DEFAULT_FLIGHTS, "2026-12-04", "10:00")).toBe("BGA");
    expect(whereAt(DEFAULT_FLIGHTS, "2026-12-04", "")).toBe("BOG");
    expect(whereAt(DEFAULT_FLIGHTS, "2026-12-05", "03:00")).toBe("BOG");
    expect(whereAt(DEFAULT_FLIGHTS, "2026-12-05", "09:00")).toBe("ADZ");
    expect(whereAt(DEFAULT_FLIGHTS, "2026-12-08", "22:00")).toBe("BOG");
    expect(whereAt(DEFAULT_FLIGHTS, "2026-12-10", "")).toBe("BGA");
    expect(whereAt([], "2026-12-05", "10:00")).toBeNull();
  });
});

describe("filtro del mapa por día", () => {
  it("muestra lo que ocupa ese día: vuelos al salir o llegar, hoteles todas sus noches, actividades de varios días", () => {
    const night = blankItem({ kind: "flight", day: "2026-12-04", time: "23:30", end: "00:40", from: "ADZ", to: "BOG" });
    expect(["2026-12-03", "2026-12-04", "2026-12-05"].map((d) => onDay(night, d))).toEqual([false, true, true]);
    const hotel = blankItem({ kind: "hotel", day: "2026-12-05", endDay: "2026-12-08" });
    expect(["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-08", "2026-12-09"].map((d) => onDay(hotel, d))).toEqual([false, true, true, true, false]);
    const act = blankItem({ day: "2026-12-06" });
    expect(["2026-12-05", "2026-12-06", "2026-12-07"].map((d) => onDay(act, d))).toEqual([false, true, false]);
    expect(onDay({ ...act, endDay: "2026-12-07" }, "2026-12-07")).toBe(true);
  });
});
