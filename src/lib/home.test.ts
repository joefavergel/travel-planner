import { describe, expect, it } from "vitest";
import { blankItem, buildDays, DAY_COLORS, DEFAULT_FLIGHTS, dayInfo, shortRangeLabel } from "../../shared/trip";
import type { Item, Place, RouteLeg } from "../../shared/types";
import { badgeOf, dayFrame, dayRows, defaultDay, fmtDist, legLabel, routeSummary, savedLabel, sheetFields, sheetHeader, showsOn, type SheetData } from "./home";
import { placeMap, type Leg } from "./itinerary";

const place = (id: string, over: Partial<Place> = {}): Place => ({
  id, googlePlaceId: null, name: id, lat: 12.5, lng: -81.7, approx: false, cat: "otro", primaryType: null, note: "", fetchedAt: null, createdAt: 0, ...over,
});
const stop = (id: string) => ({ id, lat: 0, lng: 0 });
const leg = (mode: Leg["mode"], after = "x"): Leg => ({ from: stop("a"), to: stop("b"), mode, after });
const route = (distanceM: number, durationS = 600): RouteLeg => ({ polyline: "", distanceM, durationS });
const data = (places: Place[]): SheetData => ({ places: placeMap(places), day: (d) => dayInfo(d) });

describe("defaultDay", () => {
  const days = ["2026-12-03", "2026-12-04", "2026-12-05"];
  it("is today during the trip and the first day otherwise", () => {
    expect(defaultDay(days, "2026-12-01")).toBe("2026-12-03");
    expect(defaultDay(days, "2026-12-04")).toBe("2026-12-04");
    expect(defaultDay(days, "2026-12-05")).toBe("2026-12-05");
    expect(defaultDay(days, "2026-12-20")).toBe("2026-12-03");
  });
});

describe("dayFrame", () => {
  const flight = (day: string, from: string, to: string) => blankItem({ kind: "flight", day, time: "10:00", end: "12:00", from, to });
  const list = [
    flight("2026-12-03", "BGA", "BOG"),
    blankItem({ day: "2026-12-03", placeId: "bga1" }),
    blankItem({ day: "2026-12-03", placeId: "bga2" }),
    flight("2026-12-04", "BOG", "ADZ"),
    blankItem({ day: "2026-12-05", placeId: "beach" }),
    flight("2026-12-08", "ADZ", "BOG"),
  ];
  const places = placeMap([
    place("bga1", { lat: 7.1, lng: -73.1 }),
    place("bga2", { lat: 7.2, lng: -73.0 }),
    place("beach", { lat: 12.55, lng: -81.7 }),
  ]);

  it("frames the default day on load by its places, not the island overview", () => {
    const day = defaultDay(["2026-12-03", "2026-12-04", "2026-12-05"], "2026-12-02");
    expect(dayFrame(list, places, day)).toEqual({ kind: "bounds", bounds: { south: 7.1, north: 7.2, west: -73.1, east: -73.0 }, maxZoom: 14.5 });
  });
  it("zooms to a lone place, falls back to airports, then to the island or flights overview", () => {
    expect(dayFrame(list, places, "2026-12-05")).toEqual({ kind: "point", lat: 12.55, lng: -81.7, zoom: 14 });
    expect(dayFrame(list, places, "2026-12-04")).toMatchObject({ kind: "bounds", maxZoom: 14.5 });
    expect(dayFrame(list, places, "2026-12-06")).toEqual({ kind: "view", view: "island" });
    expect(dayFrame(list, places, "2026-12-10")).toEqual({ kind: "view", view: "route" });
  });
});

describe("showsOn", () => {
  it("covers an item's own day, a hotel's check-out and multi-day continuations", () => {
    const act = blankItem({ day: "2026-12-05" });
    expect(showsOn(act, "2026-12-05")).toBe(true);
    expect(showsOn(act, "2026-12-06")).toBe(false);
    const hotel = blankItem({ kind: "hotel", day: "2026-12-05", endDay: "2026-12-08" });
    expect(showsOn(hotel, "2026-12-08")).toBe(true);
    expect(showsOn(hotel, "2026-12-06")).toBe(false);
    const tour = blankItem({ day: "2026-12-05", endDay: "2026-12-07" });
    expect(showsOn(tour, "2026-12-06")).toBe(true);
    expect(showsOn(tour, "2026-12-07")).toBe(true);
    expect(showsOn(tour, "2026-12-08")).toBe(false);
    const flight = blankItem({ kind: "flight", day: "2026-12-05", time: "23:30", end: "00:40", from: "ADZ", to: "BOG" });
    expect(showsOn(flight, "2026-12-05")).toBe(true);
    expect(showsOn(flight, "2026-12-06")).toBe(false);
  });
});

describe("badgeOf", () => {
  const places = placeMap([place("p"), place("q", { approx: true }), place("o1")]);
  const nums = { a: 3, ap: 4, cont: 7 };
  it("follows the badge table", () => {
    expect(badgeOf({ it: blankItem({ kind: "flight" }) }, nums, places)).toEqual({ filled: true, icon: "plane", text: "" });
    expect(badgeOf({ it: blankItem({ kind: "hotel" }) }, nums, places)).toEqual({ filled: true, icon: "bed", text: "" });
    expect(badgeOf({ it: blankItem({ kind: "hotel" }), out: true }, nums, places)).toEqual({ filled: true, icon: "bed", text: "" });
    expect(badgeOf({ it: blankItem({ id: "a", placeId: "p" }) }, nums, places)).toEqual({ filled: true, text: "3", approx: false });
    expect(badgeOf({ it: blankItem({ id: "ap", placeId: "q" }) }, nums, places)).toEqual({ filled: true, text: "4", approx: true });
    expect(badgeOf({ it: blankItem({ cat: "traslado" }) }, nums, places)).toEqual({ filled: true, icon: "car", text: "" });
    expect(badgeOf({ it: blankItem({ options: ["o1"] }) }, nums, places)).toEqual({ filled: false, text: "?" });
    expect(badgeOf({ it: blankItem() }, nums, places)).toEqual({ filled: false, text: "" });
    expect(badgeOf({ it: blankItem({ id: "cont", placeId: "p" }), cont: "2026-12-06" }, nums, places)).toEqual({ filled: false, text: "7" });
    expect(badgeOf({ it: blankItem({ id: "cont" }), cont: "2026-12-06" }, nums, places)).toEqual({ filled: false, text: "" });
  });
});

describe("dayRows", () => {
  it("lists check-outs and continuations with the day's own items", () => {
    const list = [
      blankItem({ id: "h", kind: "hotel", day: "2026-12-04", endDay: "2026-12-05", time: "15:00", end: "12:00" }),
      blankItem({ id: "t", day: "2026-12-04", endDay: "2026-12-06", time: "10:00" }),
      blankItem({ id: "a", day: "2026-12-05", time: "09:00" }),
    ];
    expect(dayRows(list, "2026-12-05").map((e) => [e.it.id, !!e.out, e.cont ?? ""])).toEqual([
      ["t", false, "2026-12-05"],
      ["a", false, ""],
      ["h", true, ""],
    ]);
  });
});

describe("fmtDist and legLabel", () => {
  it("formats distances", () => {
    expect(fmtDist(612)).toBe("610 m");
    expect(fmtDist(4100)).toBe("4,1 km");
    expect(fmtDist(14300)).toBe("14 km");
  });
  it("formats a leg", () => {
    expect(legLabel(route(600, 480), "WALK")).toBe("8 min a pie · 600 m");
    expect(legLabel(route(4100, 720), "DRIVE")).toBe("12 min en carro · 4,1 km");
    expect(legLabel(route(50, 20), "WALK")).toBe("1 min a pie · 50 m");
  });
});

describe("routeSummary", () => {
  const vie = dayInfo("2026-12-04");
  it("sums the legs with route data and names their modes", () => {
    const legs = [leg("DRIVE"), leg("WALK"), leg("DRIVE"), leg("WALK")];
    expect(routeSummary(vie, legs, [route(4100), route(600), route(4500), route(600)], [])).toEqual({
      title: "Ruta del viernes 4",
      sub: "5 paradas · 9,8 km en carro y a pie",
    });
    expect(routeSummary(vie, [leg("TWO_WHEELER")], [route(14000)], []).sub).toBe("2 paradas · 14 km en moto");
  });
  it("says when no leg has route data", () => {
    expect(routeSummary(vie, [leg(null), leg(null)], undefined, [])).toEqual({ title: "Ruta del viernes 4", sub: "3 paradas · sin transporte elegido" });
  });
  it("shows the day's flights as an airport chain", () => {
    const fl = [
      blankItem({ id: "1", kind: "flight", day: "2026-12-10", from: "ADZ", to: "BOG" }),
      blankItem({ id: "2", kind: "flight", day: "2026-12-10", from: "BOG", to: "BGA" }),
    ];
    expect(routeSummary(dayInfo("2026-12-10"), [], undefined, fl)).toEqual({ title: "Vuelos del jueves 10", sub: "ADZ → BOG → BGA" });
  });
  it("tells a free day from a day without places", () => {
    expect(routeSummary(dayInfo("2026-12-08"), [], undefined, [blankItem({ day: "2026-12-08" })])).toEqual({ title: "Martes 8", sub: "Sin lugares en el mapa" });
    expect(routeSummary(dayInfo("2026-12-09"), [], undefined, [])).toEqual({ title: "Miércoles 9", sub: "Día libre" });
  });
});

describe("savedLabel", () => {
  it("prefers the unassigned count", () => {
    expect(savedLabel(9, 26)).toEqual(["", "9", " sitios guardados sin asignar"]);
    expect(savedLabel(1, 26)).toEqual(["", "1", " sitio guardado sin asignar"]);
    expect(savedLabel(0, 26)).toEqual(["", "26", " sitios guardados"]);
    expect(savedLabel(0, 1)).toEqual(["", "1", " sitio guardado"]);
    expect(savedLabel(0, 0)).toEqual(["", "", "Sitios guardados"]);
  });
});

describe("activity sheet", () => {
  const map = (it: Item, places: Place[] = []) => Object.fromEntries(sheetFields(it, data(places)).map((f) => [f.label, f.value]));

  it("shows a flight that lands the next day", () => {
    const f = blankItem({ kind: "flight", day: "2026-12-04", time: "23:10", end: "00:40", from: "ADZ", to: "BOG", airline: "JetSMART JA5361" });
    expect(sheetHeader(f, data([]))).toEqual({ kind: "Vuelo", when: "viernes 4", title: "ADZ → BOG · JetSMART JA5361" });
    expect(sheetFields(f, data([])).map((x) => x.label)).toEqual(["Ruta", "Aerolínea y vuelo", "Fecha", "Sale", "Llega", "Duración"]);
    expect(map(f)).toMatchObject({ Ruta: "ADZ → BOG", Fecha: "viernes 4", Sale: "23:10", Llega: "00:40 (+1)", Duración: "1 h 30 min" });
  });

  it("shows a hotel whose place name differs from its title", () => {
    const h = blankItem({ kind: "hotel", day: "2026-12-04", endDay: "2026-12-06", time: "15:00", end: "12:00", title: "Aqualina", placeId: "p", ref: "X1" });
    expect(sheetHeader(h, data([place("p", { name: "Aqualina Inn" })])).kind).toBe("Hotel");
    expect(map(h, [place("p", { name: "Aqualina Inn" })])).toEqual({
      Hotel: "Aqualina",
      Sitio: "Aqualina Inn",
      Día: "viernes 4",
      "Check-in": "15:00",
      "Check-out": "domingo 6 a las 12:00",
      Estadía: "2 noches",
      "Reserva o código": "X1",
    });
    expect(map({ ...h, title: "Aqualina Inn" }, [place("p", { name: "Aqualina Inn" })]).Sitio).toBeUndefined();
  });

  it("shows a multi-day activity with options and a chosen place", () => {
    const places = [place("o1", { name: "Pollo kikiriki" }), place("o2", { name: "Restaurante Sol y Sombra", approx: true })];
    const a = blankItem({ day: "2026-12-05", endDay: "2026-12-06", time: "13:00", end: "14:15", title: "Almuerzo", cat: "comida", placeId: "o2", options: ["o1", "o2"], cost: 50000, spent: 48000, notes: "Mesa\nafuera" });
    expect(map(a, places)).toEqual({
      "Qué van a hacer": "Almuerzo",
      Sitio: "Restaurante Sol y Sombra · ubicación aproximada",
      Día: "sábado 5 al domingo 6",
      Hora: "13:00 a 14:15",
      Categoría: "Comida",
      Opciones: "A Pollo kikiriki · B Restaurante Sol y Sombra (elegida)",
      Presupuesto: "$ 50.000",
      Gastado: "$ 48.000",
      Comentarios: "Mesa\nafuera",
    });
  });

  it("omits empty fields, names transfers and only links safe URLs", () => {
    const t = blankItem({ day: "2026-12-05", title: "Taxi", cat: "traslado", link: "https://example.com/x" });
    expect(sheetHeader(t, data([])).kind).toBe("Traslado");
    expect(sheetFields(t, data([]))).toEqual([
      { label: "Qué van a hacer", value: "Taxi" },
      { label: "Día", value: "sábado 5" },
      { label: "Categoría", value: "Traslado" },
      { label: "Enlace", value: "Abrir enlace", href: "https://example.com/x" },
    ]);
    expect(sheetFields({ ...t, link: "javascript:alert(1)" }, data([])).some((f) => f.href)).toBe(false);
  });
});

describe("shortRangeLabel and the day palette", () => {
  const days = (...d: string[]) => d.map((x) => ({ d: x }));
  it("formats ranges", () => {
    expect(shortRangeLabel(days("2026-12-03", "2026-12-10"))).toBe("3–10 dic 2026");
    expect(shortRangeLabel(days("2026-11-28", "2026-12-03"))).toBe("28 nov – 3 dic 2026");
    expect(shortRangeLabel(days("2026-12-28", "2027-01-03"))).toBe("28 dic 2026 – 3 ene 2027");
    expect(shortRangeLabel(days("2026-12-05"))).toBe("5 dic 2026");
  });
  it("colors days by position, cycling after 8", () => {
    const d = buildDays([...DEFAULT_FLIGHTS, blankItem({ id: "x", day: "2026-12-12" })]);
    expect(d.length).toBeGreaterThan(8);
    d.forEach((x, i) => expect(x.c).toBe(DAY_COLORS[i % 8]));
    expect(d[8].c).toBe(DAY_COLORS[0]);
  });
});
