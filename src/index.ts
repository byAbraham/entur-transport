const ENTUR_GRAPHQL = "https://api.entur.io/journey-planner/v3/graphql";
const ENTUR_GEOCODER = "https://api.entur.io/geocoder/v1/autocomplete";

// --- Configuration ---

export interface EnturConfig {
  /** Required. Identifies your app to Entur (e.g. "mycompany-myapp"). */
  clientName: string;
  /** Optional. Bias geocoder results toward a location (lat/lon). */
  focus?: { lat: number; lon: number };
}

let config: EnturConfig = {
  clientName: "entur-transport-npm",
};

/**
 * Configure the client. Must be called before using any other function.
 *
 * @example
 * configure({ clientName: "mycompany-myapp" })
 * configure({ clientName: "mycompany-myapp", focus: { lat: 59.91, lon: 10.75 } }) // Oslo
 */
export function configure(cfg: EnturConfig): void {
  config = cfg;
}

// --- Types ---

export interface StopResult {
  /** NSR ID, e.g. "NSR:StopPlace:40404" */
  id: string;
  name: string;
  /** Full label including locality, e.g. "Moa trafikkterminal, Ålesund" */
  label: string;
  county: string;
  locality: string;
  /** e.g. ["busStation"], ["onstreetBus"], ["ferryStop"] */
  category: string[];
}

export interface Departure {
  /** Line number/code, e.g. "101", "4", "1068" */
  line: string;
  /** Full line name */
  lineName: string;
  /** Destination as shown on the front of the vehicle */
  destination: string;
  /** Scheduled departure (ISO 8601) */
  scheduledTime: string;
  /** Expected departure — real-time adjusted if available (ISO 8601) */
  expectedTime: string;
  /** true if expectedTime is based on real-time data */
  realtime: boolean;
  /** Transport mode: "bus", "water", "rail", "coach", etc. */
  mode: string;
}

export interface TripLeg {
  /** Transport mode: "foot", "bus", "water", "rail", etc. */
  mode: string;
  from: string;
  to: string;
  line?: string;
  lineName?: string;
  scheduledDeparture?: string;
  expectedDeparture?: string;
  expectedArrival?: string;
  realtime: boolean;
}

export interface TripPattern {
  startTime: string;
  endTime: string;
  durationMinutes: number;
  legs: TripLeg[];
}

// --- GraphQL helper ---

async function gql(query: string, variables?: Record<string, unknown>): Promise<any> {
  const body: Record<string, unknown> = { query };
  if (variables) body.variables = variables;

  const res = await fetch(ENTUR_GRAPHQL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "ET-Client-Name": config.clientName,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Entur API error ${res.status}: ${text.slice(0, 300)}`);
  }

  const json = (await res.json()) as { data?: any; errors?: any[] };
  if (json.errors?.length) {
    throw new Error(`Entur GraphQL error: ${JSON.stringify(json.errors[0])}`);
  }
  return json.data;
}

// --- Public API ---

/**
 * Search for stops/stations by name.
 * Returns matching stop places with NSR IDs.
 *
 * @param query - Search term, e.g. "Oslo S", "Bergen stasjon", "Moa"
 * @param maxResults - Max results to return (default 5)
 * @param focus - Override the default focus point for this query
 *
 * @example
 * const stops = await searchStops("Oslo S")
 * console.log(stops[0].id) // "NSR:StopPlace:59872"
 */
export async function searchStops(
  query: string,
  maxResults = 5,
  focus?: { lat: number; lon: number }
): Promise<StopResult[]> {
  const params = new URLSearchParams({
    text: query,
    lang: "no",
    size: String(maxResults),
    layers: "venue",
  });

  const f = focus || config.focus;
  if (f) {
    params.set("focus.point.lat", String(f.lat));
    params.set("focus.point.lon", String(f.lon));
  }

  const res = await fetch(`${ENTUR_GEOCODER}?${params}`, {
    headers: { "ET-Client-Name": config.clientName },
  });

  if (!res.ok) {
    throw new Error(`Geocoder error ${res.status}`);
  }

  const data = (await res.json()) as { features?: any[] };
  return (data.features || []).map((f: any) => ({
    id: f.properties.id,
    name: f.properties.name,
    label: f.properties.label,
    county: f.properties.county || "",
    locality: f.properties.locality || "",
    category: f.properties.category || [],
  }));
}

/**
 * Get upcoming departures from a stop.
 *
 * @param stopId - NSR ID, e.g. "NSR:StopPlace:40404"
 * @param count - Number of departures (default 10)
 * @param timeRangeSeconds - How far ahead to look in seconds (default 7200 = 2 hours)
 *
 * @example
 * const { stopName, departures } = await getDepartures("NSR:StopPlace:59872")
 * departures.forEach(d => console.log(`${d.expectedTime} — Line ${d.line} → ${d.destination}`))
 */
export async function getDepartures(
  stopId: string,
  count = 10,
  timeRangeSeconds = 7200
): Promise<{ stopName: string; departures: Departure[] }> {
  const query = `
    query ($id: String!, $count: Int!, $timeRange: Int!) {
      stopPlace(id: $id) {
        name
        estimatedCalls(numberOfDepartures: $count, timeRange: $timeRange) {
          aimedDepartureTime
          expectedDepartureTime
          realtime
          destinationDisplay { frontText }
          serviceJourney {
            line {
              publicCode
              name
              transportMode
            }
          }
        }
      }
    }
  `;

  const data = await gql(query, { id: stopId, count, timeRange: timeRangeSeconds });

  if (!data.stopPlace) {
    throw new Error(`Stop not found: ${stopId}`);
  }

  const departures: Departure[] = (data.stopPlace.estimatedCalls || []).map((call: any) => ({
    line: call.serviceJourney.line.publicCode || "",
    lineName: call.serviceJourney.line.name || "",
    destination: call.destinationDisplay?.frontText || "",
    scheduledTime: call.aimedDepartureTime,
    expectedTime: call.expectedDepartureTime,
    realtime: call.realtime,
    mode: call.serviceJourney.line.transportMode || "bus",
  }));

  return { stopName: data.stopPlace.name, departures };
}

/**
 * Plan a trip from one stop to another.
 *
 * @param fromId - Origin NSR ID
 * @param toId - Destination NSR ID
 * @param dateTime - Departure time (ISO 8601). Default: now
 * @param numTrips - Number of trip options (default 3)
 *
 * @example
 * const trips = await planTrip("NSR:StopPlace:59872", "NSR:StopPlace:58366")
 * trips.forEach(t => console.log(`${t.startTime} → ${t.endTime} (${t.durationMinutes} min)`))
 */
export async function planTrip(
  fromId: string,
  toId: string,
  dateTime?: string,
  numTrips = 3
): Promise<TripPattern[]> {
  const dt = dateTime || new Date().toISOString();

  const query = `
    query ($from: Location!, $to: Location!, $dateTime: DateTime!, $num: Int!) {
      trip(from: $from, to: $to, dateTime: $dateTime, numTripPatterns: $num) {
        tripPatterns {
          startTime
          endTime
          duration
          legs {
            mode
            line {
              publicCode
              name
            }
            fromPlace { name }
            toPlace { name }
            fromEstimatedCall {
              aimedDepartureTime
              expectedDepartureTime
              realtime
            }
            toEstimatedCall {
              expectedArrivalTime
            }
          }
        }
      }
    }
  `;

  const data = await gql(query, {
    from: { place: fromId },
    to: { place: toId },
    dateTime: dt,
    num: numTrips,
  });

  return (data.trip?.tripPatterns || []).map((tp: any) => ({
    startTime: tp.startTime,
    endTime: tp.endTime,
    durationMinutes: Math.round((tp.duration || 0) / 60),
    legs: tp.legs.map((leg: any) => ({
      mode: leg.mode,
      from: leg.fromPlace.name,
      to: leg.toPlace.name,
      line: leg.line?.publicCode || undefined,
      lineName: leg.line?.name || undefined,
      scheduledDeparture: leg.fromEstimatedCall?.aimedDepartureTime || undefined,
      expectedDeparture: leg.fromEstimatedCall?.expectedDepartureTime || undefined,
      expectedArrival: leg.toEstimatedCall?.expectedArrivalTime || undefined,
      realtime: leg.fromEstimatedCall?.realtime || false,
    })),
  }));
}

/**
 * Convenience: search stop by name, then get departures.
 *
 * @example
 * const result = await departuresFromName("Oslo S")
 * if (result) {
 *   console.log(`Departures from ${result.stopName}:`)
 *   result.departures.forEach(d => console.log(`  ${d.expectedTime} — ${d.line} → ${d.destination}`))
 * }
 */
export async function departuresFromName(
  stopName: string,
  count = 10
): Promise<{ stopName: string; stopId: string; departures: Departure[] } | null> {
  const stops = await searchStops(stopName, 1);
  if (stops.length === 0) return null;

  const stop = stops[0];
  const result = await getDepartures(stop.id, count);
  return { ...result, stopId: stop.id };
}

/**
 * Convenience: search stops by name, then plan trip.
 *
 * @example
 * const result = await tripFromNames("Oslo S", "Bergen stasjon")
 * if (result) {
 *   result.trips.forEach(t => console.log(`${t.startTime} → ${t.endTime} (${t.durationMinutes} min)`))
 * }
 */
export async function tripFromNames(
  fromName: string,
  toName: string,
  dateTime?: string,
  numTrips = 3
): Promise<{ from: StopResult; to: StopResult; trips: TripPattern[] } | null> {
  const [fromStops, toStops] = await Promise.all([
    searchStops(fromName, 1),
    searchStops(toName, 1),
  ]);

  if (fromStops.length === 0 || toStops.length === 0) return null;

  const trips = await planTrip(fromStops[0].id, toStops[0].id, dateTime, numTrips);
  return { from: fromStops[0], to: toStops[0], trips };
}
