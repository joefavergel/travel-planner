/** Uso: npm run db:import -- ruta/al/respaldo.json
 *  Reemplaza el viaje con el respaldo (formato del HTML original o el nuevo). */
import { readFileSync } from "node:fs";
import { normalizeBackup } from "../../shared/legacy.js";
import { openDb } from "../db.js";
import { replaceAll } from "../repo.js";

const file = process.argv[2];
if (!file) {
  console.error("Uso: npm run db:import -- respaldo.json");
  process.exit(1);
}
const trip = normalizeBackup(JSON.parse(readFileSync(file, "utf8")));
replaceAll(openDb(process.env.DATABASE_PATH || "./data/trip.db"), trip);
console.log(`Importado: ${trip.items.length} actividades/vuelos, ${trip.places.length} sitios.`);
