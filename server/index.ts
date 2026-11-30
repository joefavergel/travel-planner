import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createApp } from "./app.js";
import { openDb } from "./db.js";

const port = Number(process.env.PORT || 8787);
const tripCode = process.env.TRIP_CODE || "";
const sessionSecret = process.env.SESSION_SECRET || "dev-secret";
const prod = process.env.NODE_ENV === "production";

if (prod && tripCode && sessionSecret === "dev-secret") {
  console.error("Define SESSION_SECRET en producción.");
  process.exit(1);
}

const db = openDb(process.env.DATABASE_PATH || "./data/trip.db");
const root = new Hono();
root.route("/", createApp({ db, tripCode, sessionSecret }));

if (prod) {
  root.use("/*", serveStatic({ root: "./dist" }));
  root.get("*", serveStatic({ path: "./dist/index.html" }));
}

serve({ fetch: root.fetch, port }, (info) => {
  console.log(`API lista en http://localhost:${info.port}${tripCode ? "" : " (sin código de acceso)"}`);
});
