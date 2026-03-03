# entur-transport

Lightweight TypeScript client for the [Entur API](https://developer.entur.org/) — Norwegian public transport (bus, ferry, train, metro, tram). Zero dependencies.

Covers **all of Norway**: Ruter, Vy, FRAM, Kolumbus, AtB, Skyss, Tromsø, and 50+ other operators.

## Features

- **Search stops** by name (geocoder with location bias)
- **Departure board** — next departures from any stop, with real-time data
- **Trip planner** — route from A to B with transfers, walking, multi-modal
- **Convenience functions** — search + query in one call
- **Zero dependencies** — uses native `fetch` (Node 18+)
- **Typed** — full TypeScript types for all responses

## Install

```bash
npm install entur-transport
```

Or just copy `src/index.ts` into your project — it's a single file.

## Quick start

```typescript
import { configure, departuresFromName, tripFromNames } from "entur-transport";

// Required: identify your app to Entur
configure({ clientName: "mycompany-myapp" });

// Next departures from Oslo S
const deps = await departuresFromName("Oslo S", 5);
deps?.departures.forEach(d =>
  console.log(`${d.expectedTime} — Line ${d.line} → ${d.destination}`)
);

// Trip from Oslo S to Bergen
const trip = await tripFromNames("Oslo S", "Bergen stasjon");
trip?.trips.forEach(t =>
  console.log(`${t.startTime} → ${t.endTime} (${t.durationMinutes} min)`)
);
```

## API

### `configure(config)`

Must be called before using any other function.

```typescript
configure({
  clientName: "mycompany-myapp",         // Required — identifies you to Entur
  focus: { lat: 59.91, lon: 10.75 },     // Optional — bias search results toward a location
});
```

### `searchStops(query, maxResults?, focus?)`

Search for stops/stations by name. Returns NSR IDs needed for other functions.

```typescript
const stops = await searchStops("Jernbanetorget", 3);
// [{ id: "NSR:StopPlace:58366", name: "Jernbanetorget", label: "Jernbanetorget, Oslo", ... }]
```

### `getDepartures(stopId, count?, timeRangeSeconds?)`

Get upcoming departures from a stop by NSR ID.

```typescript
const { stopName, departures } = await getDepartures("NSR:StopPlace:58366", 10);
departures.forEach(d => {
  const rt = d.realtime ? " (real-time)" : "";
  console.log(`${d.expectedTime} — Line ${d.line} → ${d.destination} [${d.mode}]${rt}`);
});
```

### `planTrip(fromId, toId, dateTime?, numTrips?)`

Plan a trip between two stops. Returns multiple options with legs (walking, bus, ferry, etc.).

```typescript
const trips = await planTrip(
  "NSR:StopPlace:59872",   // Oslo S
  "NSR:StopPlace:58366",   // Bergen stasjon
  "2026-03-04T08:00:00+01:00",
  3
);

trips.forEach(trip => {
  console.log(`${trip.startTime} → ${trip.endTime} (${trip.durationMinutes} min)`);
  trip.legs.forEach(leg => {
    if (leg.mode === "foot") {
      console.log(`  Walk: ${leg.from} → ${leg.to}`);
    } else {
      console.log(`  ${leg.line}: ${leg.from} → ${leg.to}`);
    }
  });
});
```

### `departuresFromName(stopName, count?)`

Convenience: search stop by name → get departures. Returns `null` if stop not found.

### `tripFromNames(fromName, toName, dateTime?, numTrips?)`

Convenience: search both stops by name → plan trip. Returns `null` if either stop not found.

## Real-time data

Departures include both scheduled and real-time data:

- `scheduledTime` — from the timetable
- `expectedTime` — real-time adjusted (if available)
- `realtime` — `true` when real-time tracking is active

Not all operators provide real-time data for all routes. When `realtime` is `false`, `expectedTime` equals `scheduledTime`.

## Entur API

This library wraps two Entur APIs:

- **Journey Planner v3** (GraphQL) — departures, trip planning
- **Geocoder** (REST) — stop search by name

The Entur API is **free and open** under the NLOD license. No API key needed — just the `ET-Client-Name` header (set via `configure()`).

Rate limits apply but are generous for normal use. See [Entur's rate limit policy](https://developer.entur.org/) for details.

## Requirements

- Node.js 18+ (uses native `fetch`)
- TypeScript 5+ (if using source)

## License

MIT
