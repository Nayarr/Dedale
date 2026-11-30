// Période de cours d'après le calendrier des vacances (sans réseau : réponses de l'API enregistrées)
import { describe, expect, it, vi } from "vitest";
import { parseHolidays, resolveSchoolPeriod, schoolPeriodFrom, weekdaysToCheck } from "../src/calendar.js";

// Zone C (Créteil), année 2026-2027, telles que renvoyées par data.education.gouv.fr
const records = [
  { description: "Vacances de la Toussaint", start_date: "2026-10-16T22:00:00+00:00", end_date: "2026-11-01T23:00:00+00:00", population: "-" },
  { description: "Vacances de Noël", start_date: "2026-12-18T23:00:00+00:00", end_date: "2027-01-03T23:00:00+00:00", population: "-" },
  { description: "Vacances d'Hiver", start_date: "2027-02-05T23:00:00+00:00", end_date: "2027-02-21T23:00:00+00:00", population: "-" },
  { description: "Pont de l'Ascension", start_date: "2027-05-06T22:00:00+00:00", end_date: "2027-05-06T22:00:00+00:00", population: "-" },
  { description: "Vacances d'Été", start_date: "2027-07-02T22:00:00+00:00", end_date: "2027-08-31T22:00:00+00:00", population: "Enseignants" },
  { description: "Vacances d'Été", start_date: "2027-07-02T22:00:00+00:00", end_date: "2027-09-01T22:00:00+00:00", population: "Élèves" },
];
const holidays = parseHolidays(records);
const at = (iso: string) => new Date(iso);

describe("semaines regardées", () => {
  it("du lundi de cette semaine au vendredi de la suivante, à Paris", () => {
    const days = weekdaysToCheck(at("2026-11-30T09:00:00Z")).map((d) => d.toISOString().slice(0, 10));
    expect(days).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
  });

  it("dimanche soir : la semaine qui se termine et la suivante", () => {
    const days = weekdaysToCheck(at("2026-12-06T20:00:00Z"));
    expect(days[0]!.toISOString().slice(0, 10)).toBe("2026-11-30");
  });

  it("dimanche 23h30 à Paris (22h30 UTC) reste dimanche", () => {
    expect(weekdaysToCheck(at("2026-12-06T22:30:00Z"))[0]!.toISOString().slice(0, 10)).toBe("2026-11-30");
  });
});

describe("période de cours", () => {
  it("semaine normale = cours", () => {
    expect(schoolPeriodFrom(at("2026-11-30T09:00:00Z"), holidays).value).toBe(true);
  });

  it("dernière semaine avant Noël : on attend encore des cours", () => {
    expect(schoolPeriodFrom(at("2026-12-14T09:00:00Z"), holidays).value).toBe(true);
  });

  it("au milieu des vacances de Noël : pas de cours", () => {
    const p = schoolPeriodFrom(at("2026-12-21T09:00:00Z"), holidays);
    expect(p.value).toBe(false);
    expect(p.reason).toContain("Vacances de Noël");
  });

  it("dernière semaine de Noël : la rentrée du lundi 4 janvier compte", () => {
    expect(schoolPeriodFrom(at("2026-12-28T09:00:00Z"), holidays).value).toBe(true);
  });

  it("le pont de l'Ascension (début = fin) dure une journée", () => {
    const pont = holidays.find((h) => h.description.startsWith("Pont"))!;
    expect(pont.end.getTime() - pont.start.getTime()).toBe(24 * 3600 * 1000);
    expect(schoolPeriodFrom(at("2027-05-03T09:00:00Z"), holidays).value).toBe(true);
  });

  it("été : les dates « Enseignants » sont ignorées, celles des élèves comptent", () => {
    expect(holidays.filter((h) => h.description === "Vacances d'Été")).toHaveLength(1);
    expect(schoolPeriodFrom(at("2027-07-12T09:00:00Z"), holidays).value).toBe(false);
  });
});

describe("résolution", () => {
  const api = (body: unknown, ok = true) => vi.fn(async () => ({ ok, status: ok ? 200 : 503, json: async () => body }) as Response);

  it("la variable force le résultat, sans appeler l'API", async () => {
    const f = api({ results: records });
    expect((await resolveSchoolPeriod(at("2026-12-21T09:00:00Z"), "true", f)).value).toBe(true);
    expect((await resolveSchoolPeriod(at("2026-11-30T09:00:00Z"), "false", f)).value).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });

  it("variable vide : calendrier officiel", async () => {
    const r = await resolveSchoolPeriod(at("2026-12-21T09:00:00Z"), "", api({ results: records }));
    expect(r.value).toBe(false);
  });

  it("API en panne : indéterminé (zéro séance reste un avertissement)", async () => {
    const r = await resolveSchoolPeriod(at("2026-11-30T09:00:00Z"), undefined, api({}, false));
    expect(r.value).toBeUndefined();
    expect(r.reason).toContain("calendrier indisponible");
  });

  it("réponse inattendue : indéterminé", async () => {
    const r = await resolveSchoolPeriod(at("2026-11-30T09:00:00Z"), undefined, api({ error: "x" }));
    expect(r.value).toBeUndefined();
  });
});
