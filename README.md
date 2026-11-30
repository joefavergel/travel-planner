# San Andrés, los dos — itinerario

App web del itinerario del viaje (4 al 9 de diciembre de 2026). Nació de `san-andres-itinerario.html`, que se conserva como referencia.

- **Mapa y buscador**: Google Maps (Maps JavaScript API + Places API (New)).
  - El buscador usa autocompletado restringido a la isla y chips (Playas, Restaurantes…) que hacen una búsqueda por texto.
  - Al tocar un punto de interés en el mapa de Google se abre la tarjeta propia de la app.
- **Sitios guardados**:
  - Todo lo que se busca se puede guardar.
  - Desde la pestaña *Sitios guardados*, un sitio se arrastra a un día (en la barra de días) o se asigna con *Asignar a…*. Así se crea la actividad y se abre el editor para poner la hora.
  - En el mapa, un sitio sin asignar aparece como pin hueco; uno asignado, como pin numerado con el color del día y la ruta punteada de ese día.
- **Persistencia**: SQLite en un servidor Node pequeño (Hono + Drizzle), con sincronización en vivo (SSE) entre dispositivos.

## Puesta en marcha

```bash
npm install
cp .env.example .env   # completar las claves
npm run dev            # API en :8787 + Vite en :5173 (redirige /api)
```

En Google Cloud:
1. Habilitar **Maps JavaScript API** y **Places API (New)**.
2. Crear una clave de API restringida por **referer HTTP** (tu dominio y `http://localhost:5173/*`) y limitada a esas dos APIs.
3. Crear un **Map ID** (JavaScript, vectorial) en *Map Management* y ponerlo en `VITE_GOOGLE_MAP_ID`. Si falta, la app usa `DEMO_MAP_ID`.

Si `TRIP_CODE` está vacío, la API no pide código. Déjalo vacío solo en desarrollo.

## Scripts

| Script | Qué hace |
|---|---|
| `npm run dev` | Desarrollo (API + frontend) |
| `npm test` | Pruebas: lógica del itinerario y API sobre SQLite en memoria |
| `npm run build && npm start` | Producción: un solo proceso Node sirve `dist/` y `/api` |
| `npm run db:generate` | Genera una migración después de cambiar `server/schema.ts` |
| `npm run db:import -- respaldo.json` | Reemplaza el viaje con un respaldo (formato del HTML viejo o el nuevo) |

## Despliegue

SQLite necesita disco persistente, así que la app no se puede alojar como sitio estático. Sirven Fly.io o Railway con un volumen montado en `data/`, o un VPS. Hay que definir `NODE_ENV=production`, `TRIP_CODE`, `SESSION_SECRET` y `DATABASE_PATH`.

## Estructura

```
shared/      tipos, constantes del viaje, utilidades, conversión del respaldo antiguo
server/      Hono (app.ts), esquema Drizzle, repo, SQLite + migraciones (drizzle/)
src/lib/     lógica pura: orden, escalas, numeración, datos del encabezado, geo, Google Places
src/api/     cliente HTTP, TanStack Query (optimista), SSE, acciones de alto nivel
src/state/   estado de UI (Zustand): selección, hover, editor, candidato, cámara
src/components/  Header, Timeline, EditorDrawer, SavedPlaces, PlaceSearch, map/TripMap
```

## Términos de Google (caché)

- `google_place_id` se guarda indefinidamente.
- Las coordenadas son caché con `fetched_at` y se refrescan cada 30 días.
- El nombre del sitio es una etiqueta propia y editable.
- La dirección y los demás detalles de Places no se guardan; se piden al abrir la tarjeta del lugar.

Antes de publicar, confirma esto contra los [términos vigentes de Places](https://cloud.google.com/maps-platform/terms/maps-service-terms).
