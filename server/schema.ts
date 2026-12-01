import { integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const places = sqliteTable("places", {
  id: text("id").primaryKey(),
  googlePlaceId: text("google_place_id"),
  name: text("name").notNull(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  approx: integer("approx", { mode: "boolean" }).notNull().default(false),
  cat: text("cat").notNull().default("otro"),
  primaryType: text("primary_type"),
  note: text("note").notNull().default(""),
  fetchedAt: integer("fetched_at"),
  createdAt: integer("created_at").notNull(),
});

export const items = sqliteTable("items", {
  id: text("id").primaryKey(),
  kind: text("kind", { enum: ["flight", "act", "hotel"] }).notNull().default("act"),
  day: text("day").notNull(),
  time: text("time").notNull().default(""),
  end: text("end").notNull().default(""),
  title: text("title").notNull().default(""),
  cat: text("cat").notNull().default("otro"),
  placeId: text("place_id").references(() => places.id, { onDelete: "set null" }),
  notes: text("notes").notNull().default(""),
  phone: text("phone").notNull().default(""),
  ref: text("ref").notNull().default(""),
  /** Presupuesto (COP). */
  cost: integer("cost"),
  /** Gasto real confirmado (COP). null = todavía no se ha gastado. */
  spent: integer("spent"),
  link: text("link").notNull().default(""),
  airline: text("airline").notNull().default(""),
  from: text("from").notNull().default(""),
  to: text("to").notNull().default(""),
  ts: integer("ts").notNull().default(0),
  /** Hoteles: día de salida (check-out). Vacío para vuelos y actividades. */
  endDay: text("end_day").notNull().default(""),
});

export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
});

/** Transporte de cada día: una fila sin start/end para el día entero y, opcionalmente, franjas de horas. */
export const dayTransport = sqliteTable(
  "day_transport",
  {
    day: text("day").notNull(),
    pos: integer("pos").notNull(),
    start: text("start").notNull().default(""),
    end: text("end").notNull().default(""),
    mode: text("mode").notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.pos] })],
);

/** Caché de la Routes API: un tramo por (modo, origen, destino). `polyline` null = Google no encontró ruta. */
export const routeLegs = sqliteTable("route_legs", {
  key: text("key").primaryKey(),
  polyline: text("polyline"),
  distanceM: integer("distance_m"),
  durationS: integer("duration_s"),
  fetchedAt: integer("fetched_at").notNull(),
});

/** Sitios opcionados para una actividad (p. ej. varios restaurantes para un almuerzo). */
export const itemOptions = sqliteTable(
  "item_options",
  {
    itemId: text("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    placeId: text("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    pos: integer("pos").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.placeId] })],
);
