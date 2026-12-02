/** Usage: npm run db:import -- path/to/backup.json
 *  Replaces the trip with the backup (original HTML format or the new one). */
import { readFileSync } from "node:fs";
import { normalizeBackup } from "../../shared/legacy.js";
import { openDb } from "../db.js";
import { replaceAll } from "../repo.js";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run db:import -- backup.json");
  process.exit(1);
}
const trip = normalizeBackup(JSON.parse(readFileSync(file, "utf8")));
replaceAll(openDb(process.env.DATABASE_PATH || "./data/trip.db"), trip);
console.log(`Imported: ${trip.items.length} activities/flights, ${trip.places.length} places.`);
