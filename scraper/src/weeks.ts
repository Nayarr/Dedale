import type { PublishedWeek } from "./parse.js";

/** Lundi ('YYYY-MM-DD') de la semaine contenant la date donnée */
export function mondayOf(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Semaines à récupérer : les `ahead` premières semaines publiées à partir de la semaine de référence */
export function weeksToScrape(weeks: PublishedWeek[], refDate: string, ahead: number): PublishedWeek[] {
  const refMonday = mondayOf(refDate);
  return weeks
    .filter((w) => w.monday >= refMonday)
    .sort((a, b) => a.monday.localeCompare(b.monday))
    .slice(0, ahead);
}
