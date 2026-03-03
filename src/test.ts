import { configure, searchStops, getDepartures, planTrip, departuresFromName, tripFromNames } from "./index";

// Configure with your app name and optional location bias
configure({
  clientName: "entur-transport-test",
  focus: { lat: 59.91, lon: 10.75 }, // Oslo
});

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("no-NO", {
    timeZone: "Europe/Oslo",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function main() {
  console.log("=== Search stops ===\n");
  const stops = await searchStops("Oslo S", 3);
  for (const s of stops) {
    console.log(`  ${s.id} — ${s.label} [${s.category.join(", ")}]`);
  }

  if (stops.length === 0) {
    console.log("No stops found.");
    return;
  }

  const stopId = stops[0].id;
  console.log(`\n=== Departures from ${stops[0].name} ===\n`);
  const deps = await getDepartures(stopId, 5);
  for (const d of deps.departures) {
    const time = formatTime(d.expectedTime);
    const rt = d.realtime ? " [RT]" : "";
    console.log(`  ${time} — Line ${d.line} → ${d.destination} (${d.mode})${rt}`);
  }

  console.log("\n=== Trip: Oslo S → Bergen stasjon ===\n");
  const trips = await planTrip(stopId, "NSR:StopPlace:58366", undefined, 2);
  for (let i = 0; i < trips.length; i++) {
    const t = trips[i];
    console.log(`  Option ${i + 1}: ${formatTime(t.startTime)} → ${formatTime(t.endTime)} (${t.durationMinutes} min)`);
    for (const leg of t.legs) {
      const line = leg.line ? `Line ${leg.line}` : leg.mode;
      const dep = leg.expectedDeparture ? formatTime(leg.expectedDeparture) : "";
      const arr = leg.expectedArrival ? formatTime(leg.expectedArrival) : "";
      console.log(`    ${dep} ${leg.from} → ${arr} ${leg.to} (${line})`);
    }
  }

  console.log("\n=== Convenience: departuresFromName ===\n");
  const conv = await departuresFromName("Nationaltheatret", 3);
  if (conv) {
    console.log(`  ${conv.stopName} (${conv.stopId}):`);
    for (const d of conv.departures) {
      console.log(`  ${formatTime(d.expectedTime)} — ${d.line} → ${d.destination}`);
    }
  }

  console.log("\nDone!");
}

main().catch(console.error);
