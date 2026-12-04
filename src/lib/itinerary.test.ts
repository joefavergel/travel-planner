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
  it("formats like the original", () => {
    expect(fmtDur(65)).toBe("1 h 05 min");
    expect(fmtDur(45)).toBe("45 min");
    expect(fmtDur(120)).toBe("2 h");
    expect(fmtDur(1500)).toBe("1 d 1 h");
    expect(fmtDur(-1)).toBe("");
  });
});

describe("itinerary", () => {
  it("detects the overnight layover in Bogotá between the 4th and the 5th", () => {
    const list = sorted(DEFAULT_FLIGHTS);
    const lay = layoverAfter(list[0], list)!;
    expect(lay.next.id).toBe("vuelo-2");
    expect(lay.overnight).toBe(true);
    expect(fmtDur(lay.m)).toBe("5 h 30 min");
    expect(layoverAfter(list[1], list)).toBeNull(); // arrives at ADZ and the next one leaves days later (> 36 h)
  });

  it("sorts by day and time, leaving items without a time at the end", () => {
    const a = blankItem({ id: "a", day: "2026-12-06", time: "" , ts: 1 });
    const b = blankItem({ id: "b", day: "2026-12-06", time: "08:00", ts: 2 });
    const c = blankItem({ id: "c", day: "2026-12-05", time: "23:00", ts: 3 });
    expect(sorted([a, b, c]).map((x) => x.id)).toEqual(["c", "b", "a"]);
  });

  it("numbers only activities with a place, in trip order", () => {
    const places = placeMap([place("p1"), place("p2")]);
    const list = sorted([
      blankItem({ id: "x", day: "2026-12-07", time: "10:00", placeId: "p1" }),
      blankItem({ id: "y", day: "2026-12-06", time: "10:00", placeId: "p2" }),
      blankItem({ id: "z", day: "2026-12-06", time: "11:00" }),
    ]);
    expect(numbering(list, places)).toEqual({ y: 1, x: 2 });
  });

  it("computes the header facts", () => {
    const trip: Trip = { places: [place("p1"), place("p2")], items: [...DEFAULT_FLIGHTS, blankItem({ id: "a", day: "2026-12-06", placeId: "p1", cost: 50000 })], notes: "", transport: [] };
    const f = facts(trip, new Date(2026, 10, 9));
    expect(f[0]).toEqual(["Faltan ", "25", " días"]);
    expect(f[1]).toEqual(["", "3", " noches en San Andrés"]);
    expect(f[2]).toEqual(["", "1", " actividad"]);
    // Budget, spend and unassigned places are no longer facts.
    expect(f).toHaveLength(3);
    expect(unassignedPlaces(trip).map((p) => p.id)).toEqual(["p2"]);
  });

  it("sums budget, spend and what is pending confirmation", () => {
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
    expect(facts(trip, new Date(2026, 10, 9)).some(([a, b]) => a.includes("Presupuesto") || a.includes("Gastado") || b.startsWith("$"))).toBe(false);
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

  it("links several options to an activity", () => {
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

  it("default days keep the labels of the original and start the day palette", () => {
    const days = buildDays(DEFAULT_FLIGHTS);
    expect(days.map((d) => [d.d, d.dow, d.n, d.tag])).toEqual([
      ["2026-12-04", "Vie", 4, "Salida de Bucaramanga"],
      ["2026-12-05", "Sáb", 5, "Llegada a la isla"],
      ["2026-12-06", "Dom", 6, "Día completo en la isla"],
      ["2026-12-07", "Lun", 7, "Día de las Velitas"],
      ["2026-12-08", "Mar", 8, "Festivo · vuelo de regreso en la noche"],
      ["2026-12-09", "Mié", 9, "De vuelta en Bucaramanga"],
    ]);
    expect(days[0].c).toBe("#8b6cff");
    expect(rangeLabel(days)).toBe("4 al 9 de diciembre de 2026");
  });

  it("days follow the flights and don't hide activities", () => {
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

  it("hotels: nights, trip days through check-out, and they don't count as activities", () => {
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

  it("multi-day activities: a single day by default, they continue until the end day", () => {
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

  it("validates real dates", () => {
    expect(isDay("2026-12-04")).toBe(true);
    expect(isDay("2026-02-31")).toBe(false);
    expect(isDay("2026-12-4")).toBe(false);
    expect(isDay("")).toBe(false);
  });

  it("flight arriving the next day: correct duration and layover", () => {
    const a = blankItem({ id: "a", kind: "flight", day: "2026-12-04", time: "23:10", end: "00:40", from: "BGA", to: "BOG" });
    const b = blankItem({ id: "b", kind: "flight", day: "2026-12-05", time: "04:00", end: "07:25", from: "BOG", to: "ADZ" });
    expect(flightInfo(a)!.dur).toBe(90);
    const lay = layoverAfter(a, sorted([a, b]))!;
    expect(lay.next.id).toBe("b");
    expect(fmtDur(lay.m)).toBe("3 h 20 min");
  });

  it("maps Google types to categories", () => {
    expect(catFromTypes(["beach"])).toBe("playa");
    expect(catFromTypes(["seafood_restaurant"])).toBe("comida");
    expect(catFromTypes(["night_club"])).toBe("noche");
    expect(catFromTypes(["resort_hotel"])).toBe("hotel");
    expect(catFromTypes(["tourist_attraction"])).toBe("ver");
    expect(catFromTypes([null])).toBe("otro");
  });
});

describe("day transport and legs", () => {
  const D = "2026-12-06";
  const rules = [
    { day: D, start: "", end: "", mode: "TWO_WHEELER" as const },
    { day: D, start: "12:00", end: "15:00", mode: "WALK" as const },
  ];

  it("uses the range that contains the time, otherwise the whole-day mode", () => {
    expect(modeAt(rules, "09:00")).toBe("TWO_WHEELER");
    expect(modeAt(rules, "12:00")).toBe("WALK");
    expect(modeAt(rules, "15:00")).toBe("TWO_WHEELER");
    expect(modeAt(rules, "")).toBe("TWO_WHEELER");
    expect(modeAt([rules[1]], "16:00")).toBeNull();
    expect(modeAt([], "10:00")).toBeNull();
  });

  it("joins the day's places in order and picks the mode by departure time", () => {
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
    // a leaves 12:30 → walk; b→b is skipped; b leaves 13:30 → walk; c leaves 16:00 → motorbike.
    expect(legs.map((l) => [l.from.id, l.to.id, l.mode])).toEqual([
      ["a", "b", "WALK"],
      ["b", "c", "WALK"],
      ["c", "d", "TWO_WHEELER"],
      // The 20:00 flight leaves from San Andrés: from d (leaves 18:00) to the airport.
      ["d", "air:ADZ", "TWO_WHEELER"],
    ]);
    // The activity being edited doesn't count, and a day without transport has no mode.
    expect(dayLegs(list, places, D, rules, "2").map((l) => l.to.id)).toEqual(["b", "c", "d", "air:ADZ"]);
    // If removing it joins two different places, that provisional leg has no mode (it is not requested from Google).
    expect(dayLegs(list, places, D, rules, "4").map((l) => [l.from.id, l.to.id, l.mode])).toEqual([
      ["a", "b", "WALK"],
      ["b", "d", null],
      ["d", "air:ADZ", "TWO_WHEELER"],
    ]);
    expect(dayLegs(list, places, D, []).every((l) => l.mode === null)).toBe(true);
  });

  it("includes the check-out of a hotel checked into on another day, at check-out time", () => {
    const places = placeMap(["desayuno", "playa", "hotel1", "hotel2"].map(place));
    const list = sorted([
      blankItem({ id: "h1", kind: "hotel", day: "2026-12-04", endDay: D, time: "15:00", end: "12:00", placeId: "hotel1" }),
      blankItem({ id: "1", day: D, time: "08:15", end: "09:00", placeId: "desayuno" }),
      blankItem({ id: "2", day: D, time: "10:00", end: "11:30", placeId: "playa" }),
      blankItem({ id: "h2", kind: "hotel", day: D, endDay: "2026-12-06", time: "15:00", end: "12:00", placeId: "hotel2" }),
    ]);
    // Hotel 1's check-out (12:00) is the third stop; they leave from there at 12:00 → walking range.
    expect(dayLegs(list, places, D, rules).map((l) => [l.from.id, l.to.id, l.mode])).toEqual([
      ["desayuno", "playa", "TWO_WHEELER"],
      ["playa", "hotel1", "TWO_WHEELER"],
      ["hotel1", "hotel2", "WALK"],
    ]);
    // Hotel 1's check-in day doesn't include the check-out.
    expect(dayLegs(list, places, "2026-12-04", rules)).toEqual([]);
  });

  it("goes to the airport before a flight and leaves the airport on arrival, with no leg for the flight", () => {
    const V = "2026-12-04";
    const places = placeMap(["modelia", "aqualina"].map(place));
    const list = sorted([
      blankItem({ id: "h1", kind: "hotel", day: "2026-12-03", endDay: V, time: "19:00", end: "05:30", placeId: "modelia" }),
      blankItem({ id: "f", kind: "flight", day: V, time: "08:00", end: "10:24", from: "BOG", to: "ADZ" }),
      blankItem({ id: "h2", kind: "hotel", day: V, endDay: "2026-12-05", time: "15:00", end: "12:00", placeId: "aqualina" }),
      // Arrives the next day: the arrival (00:40) is a stop on the 5th, not the 4th.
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

describe("leg start rows", () => {
  it("tags each leg with the key of the timeline row where it starts", () => {
    const V = "2026-12-04";
    const places = placeMap(["modelia", "aqualina", "cafe"].map(place));
    const list = sorted([
      blankItem({ id: "h1", kind: "hotel", day: "2026-12-03", endDay: V, time: "19:00", end: "05:30", placeId: "modelia" }),
      blankItem({ id: "f", kind: "flight", day: V, time: "08:00", end: "10:24", from: "BOG", to: "ADZ" }),
      blankItem({ id: "c", day: V, time: "11:00", end: "12:00", placeId: "cafe" }),
      blankItem({ id: "h2", kind: "hotel", day: V, endDay: "2026-12-05", time: "15:00", end: "12:00", placeId: "aqualina" }),
      blankItem({ id: "g", kind: "flight", day: V, time: "20:00", end: "21:00", from: "ADZ", to: "BOG" }),
    ]);
    expect(dayLegs(list, places, V, []).map((l) => [l.after, l.to.id])).toEqual([
      ["h1:out", "air:BOG"],
      ["f", "cafe"],
      ["c", "aqualina"],
      ["h2:in", "air:ADZ"],
    ]);
  });
});

describe("where the travelers are according to the flights", () => {
  it("uses the destination of the last flight that already left, or the origin of the first", () => {
    // BGA→BOG Dec 4 21:25 · BOG→ADZ Dec 5 04:00 · ADZ→BOG Dec 8 21:25 · BOG→BGA Dec 9 06:45
    expect(whereAt(DEFAULT_FLIGHTS, "2026-12-04", "10:00")).toBe("BGA");
    expect(whereAt(DEFAULT_FLIGHTS, "2026-12-04", "")).toBe("BOG");
    expect(whereAt(DEFAULT_FLIGHTS, "2026-12-05", "03:00")).toBe("BOG");
    expect(whereAt(DEFAULT_FLIGHTS, "2026-12-05", "09:00")).toBe("ADZ");
    expect(whereAt(DEFAULT_FLIGHTS, "2026-12-08", "22:00")).toBe("BOG");
    expect(whereAt(DEFAULT_FLIGHTS, "2026-12-10", "")).toBe("BGA");
    expect(whereAt([], "2026-12-05", "10:00")).toBeNull();
  });
});

describe("map filter by day", () => {
  it("shows what occupies that day: flights when departing or arriving, hotels on all their nights, multi-day activities", () => {
    const night = blankItem({ kind: "flight", day: "2026-12-04", time: "23:30", end: "00:40", from: "ADZ", to: "BOG" });
    expect(["2026-12-03", "2026-12-04", "2026-12-05"].map((d) => onDay(night, d))).toEqual([false, true, true]);
    const hotel = blankItem({ kind: "hotel", day: "2026-12-05", endDay: "2026-12-08" });
    expect(["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-08", "2026-12-09"].map((d) => onDay(hotel, d))).toEqual([false, true, true, true, false]);
    const act = blankItem({ day: "2026-12-06" });
    expect(["2026-12-05", "2026-12-06", "2026-12-07"].map((d) => onDay(act, d))).toEqual([false, true, false]);
    expect(onDay({ ...act, endDay: "2026-12-07" }, "2026-12-07")).toBe(true);
  });
});
