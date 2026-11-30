import { describe, expect, it } from "vitest";
import { DEFAULT_FLIGHTS, blankItem, buildDays, continuesOn, isDay, newItem, nightsOf, rangeLabel } from "../../shared/trip";
import type { Place, Trip } from "../../shared/types";
import { fmtDur } from "../../shared/util";
import { catFromTypes } from "./geo";
import { facts, flightInfo, layoverAfter, numbering, optionsOf, placeMap, sorted, unassignedPlaces, usage } from "./itinerary";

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
    const trip: Trip = { places: [place("p1"), place("p2")], items: [...DEFAULT_FLIGHTS, blankItem({ id: "a", day: "2026-12-06", placeId: "p1", cost: 50000 })], notes: "" };
    const f = facts(trip, new Date(2026, 10, 9));
    expect(f[0]).toEqual(["Faltan ", "25", " días"]);
    expect(f[1]).toEqual(["", "3", " noches y 86 h en la isla"]);
    expect(f[2]).toEqual(["", "1", " actividad"]);
    expect(f[3]).toEqual(["", "1", " sitio sin asignar"]);
    expect(unassignedPlaces(trip).map((p) => p.id)).toEqual(["p2"]);
  });

  it("relaciona varias opciones con una actividad", () => {
    const trip: Trip = {
      places: [place("r1"), place("r2"), place("r3"), place("libre")],
      items: [blankItem({ id: "alm", day: "2026-12-06", options: ["r1", "r2", "r3"], placeId: "r2" })],
      notes: "",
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
    const trip: Trip = { places: [], items: [...flights, act], notes: "" };
    expect(facts(trip, new Date(2026, 10, 20))[0]).toEqual(["Faltan ", "10", " días"]);
  });

  it("hoteles: noches, días del viaje hasta la salida y no cuentan como actividades", () => {
    const hotel = newItem("hotel", "2026-12-05", "h", 1);
    expect(hotel).toMatchObject({ kind: "hotel", cat: "hotel", time: "15:00", end: "12:00", endDay: "2026-12-06" });
    const stay = { ...hotel, endDay: "2026-12-11", placeId: "p1" };
    expect(nightsOf(stay)).toBe(6);
    expect(buildDays([...DEFAULT_FLIGHTS, stay]).at(-1)!.d).toBe("2026-12-11");
    const trip: Trip = { places: [place("p1")], items: [...DEFAULT_FLIGHTS, stay], notes: "" };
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
