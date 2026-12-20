// Which model years a catalog entry can be picked for. The catalog's year
// data is patchy — of ~3,500 entries, ~1,350 have only one bound ("2015-",
// or "-2008") and ~80 have none — and the old pickers read a missing bound
// as "same as the other one", offering a single year (or none at all), so
// an owner couldn't pick their bike's real year. A missing bound now means
// open-ended, same as the backend's own check (garage.service.ts
// assertCatalogEntryFitsYear): from EARLIEST_VEHICLE_YEAR, or up to next
// year (next season's models are sold from autumn).
export const EARLIEST_VEHICLE_YEAR = 1920;

export function latestVehicleYear(now = new Date()): number {
  return now.getFullYear() + 1;
}

export function catalogYearBounds(entry: { yearFrom: number | null; yearTo: number | null }): [number, number] {
  return [entry.yearFrom ?? EARLIEST_VEHICLE_YEAR, entry.yearTo ?? latestVehicleYear()];
}

export function catalogEntryCoversYear(entry: { yearFrom: number | null; yearTo: number | null }, year: number): boolean {
  const [from, to] = catalogYearBounds(entry);
  return year >= from && year <= to;
}

// Every year any of the entries can be picked for, newest first.
export function catalogYearOptions(entries: { yearFrom: number | null; yearTo: number | null }[]): number[] {
  const years = new Set<number>();
  for (const entry of entries) {
    const [from, to] = catalogYearBounds(entry);
    for (let year = to; year >= from; year--) years.add(year);
  }
  return [...years].sort((a, b) => b - a);
}
