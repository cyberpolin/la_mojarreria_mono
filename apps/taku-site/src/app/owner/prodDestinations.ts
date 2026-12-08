export function isGroupDestination(value: string) {
  return value.trim().toLowerCase().endsWith("@g.us");
}

// "2 grupos · 1 repartidor", or the single destination's name.
export function destinationsSummary(
  destinations: readonly string[],
  names: Readonly<Record<string, string>>,
) {
  if (destinations.length === 1) {
    const only = destinations[0] ?? "";
    return names[only] || (isGroupDestination(only) ? "1 grupo" : only);
  }
  const groups = destinations.filter(isGroupDestination).length;
  const drivers = destinations.length - groups;
  const parts = [
    groups ? `${groups} ${groups === 1 ? "grupo" : "grupos"}` : "",
    drivers
      ? `${drivers} ${drivers === 1 ? "repartidor" : "repartidores"}`
      : "",
  ].filter(Boolean);
  return parts.join(" · ");
}
