/**
 * Vacances scolaires (zone C, Créteil) d'après le calendrier officiel en données ouvertes,
 * pour savoir si le health check doit attendre des cours cette semaine et la suivante.
 * https://data.education.gouv.fr/explore/dataset/fr-en-calendrier-scolaire/
 */

export const CALENDAR_API =
  "https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-calendrier-scolaire/records";
export const LOCATION = "Créteil";

export interface Holiday {
  description: string;
  start: Date;
  /** jour de la rentrée (exclu) */
  end: Date;
}

interface ApiRecord {
  description: string;
  start_date: string;
  end_date: string;
  population: string | null;
}

const DAY = 24 * 3600 * 1000;

/** Vacances qui touchent la période [from, to]. Lève une erreur si l'API ne répond pas correctement. */
export async function fetchHolidays(from: Date, to: Date, fetchImpl: typeof fetch = fetch): Promise<Holiday[]> {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const where = `location="${LOCATION}" and end_date>="${iso(new Date(from.getTime() - DAY))}" and start_date<="${iso(to)}"`;
  const url = `${CALENDAR_API}?select=description,start_date,end_date,population&where=${encodeURIComponent(where)}&limit=50`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`calendrier scolaire : HTTP ${res.status}`);
  const body = (await res.json()) as { results?: ApiRecord[] };
  if (!Array.isArray(body.results)) throw new Error("calendrier scolaire : réponse inattendue");
  return parseHolidays(body.results);
}

/** Les dates de l'API sont des minuits à Paris ; un « pont » a un début égal à sa fin (= une journée). */
export function parseHolidays(records: ApiRecord[]): Holiday[] {
  return records
    .filter((r) => r.population !== "Enseignants")
    .map((r) => {
      const start = new Date(r.start_date);
      const end = new Date(r.end_date);
      return { description: r.description, start, end: end > start ? end : new Date(start.getTime() + DAY) };
    });
}

/** Jour « AAAA-MM-JJ » à Paris. */
function parisDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/**
 * Jours de cours possibles regardés par le health check : du lundi au vendredi de cette semaine
 * et de la suivante (mêmes semaines que `health_report`), à midi.
 */
export function weekdaysToCheck(now: Date): Date[] {
  const [y, m, d] = parisDay(now).split("-").map(Number) as [number, number, number];
  const today = Date.UTC(y, m - 1, d, 11); // vers midi à Paris (11 h UTC en hiver, 13 h en été)
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY;
  const days: Date[] = [];
  for (let w = 0; w < 2; w++) for (let i = 0; i < 5; i++) days.push(new Date(monday + (w * 7 + i) * DAY));
  return days;
}

export interface SchoolPeriod {
  /** true : on attend des cours ; false : vacances sur les deux semaines */
  value: boolean;
  /** explication affichée dans le rapport */
  reason: string;
}

/** Période de cours s'il reste au moins un jour de semaine hors vacances sur les deux semaines regardées. */
export function schoolPeriodFrom(now: Date, holidays: Holiday[]): SchoolPeriod {
  const days = weekdaysToCheck(now);
  const holidayOf = (day: Date) => holidays.find((h) => day >= h.start && day < h.end);
  const open = days.filter((day) => !holidayOf(day));
  if (open.length) return { value: true, reason: "période de cours (calendrier zone C)" };
  const names = [...new Set(days.map((day) => holidayOf(day)!.description))];
  return { value: false, reason: `${names.join(", ")} (calendrier zone C)` };
}

/**
 * Décide si l'on est en période de cours :
 * 1. la variable HEALTH_SCHOOL_PERIOD (`true` / `false`) force le résultat ;
 * 2. sinon le calendrier officiel des vacances de la zone C ;
 * 3. calendrier injoignable : `undefined` (zéro séance reste un simple avertissement).
 */
export async function resolveSchoolPeriod(
  now: Date,
  override: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<{ value: boolean | undefined; reason: string }> {
  const forced = override?.trim().toLowerCase();
  if (forced === "true" || forced === "false") {
    return { value: forced === "true", reason: `forcé par HEALTH_SCHOOL_PERIOD=${forced}` };
  }
  try {
    const days = weekdaysToCheck(now);
    return schoolPeriodFrom(now, await fetchHolidays(days[0]!, days[days.length - 1]!, fetchImpl));
  } catch (e) {
    return { value: undefined, reason: `calendrier indisponible (${(e as Error).message})` };
  }
}
