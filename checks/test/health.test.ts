// Tests de la logique du health check (sans réseau)
import { describe, expect, it } from "vitest";
import { evaluate, type HealthReport } from "../src/health.js";

const healthy: HealthReport = {
  rooms: { total: 52, bookable: 44 },
  last_scrape: { status: "ok", finished_at: "2026-11-20T11:20:00Z", error: null },
  last_ok_scrape_age_hours: 3.2,
  classes_by_department: [
    { department: 2, name: "Chimie", this_week: 70, next_week: 65 },
    { department: 14, name: "R&T", this_week: 150, next_week: 140 },
    { department: 31, name: "GEA", this_week: 120, next_week: 110 },
    { department: 32, name: "Informatique", this_week: 130, next_week: 120 },
  ],
  room_mapping: { with_room: 400, mapped: 380, ratio: 0.95 },
  unknown_rooms_last_7_days: [],
  live_presences: 4,
  announcements: 0,
};

const levels = (r: HealthReport, o = {}) => Object.fromEntries(evaluate(r, o).map((c) => [c.name, c.level]));

describe("evaluate", () => {
  it("tout va bien", () => {
    expect(evaluate(healthy).every((c) => c.level === "ok")).toBe(true);
  });

  it("scraping trop ancien = erreur", () => {
    expect(levels({ ...healthy, last_ok_scrape_age_hours: 72 }).scraping).toBe("error");
    expect(levels({ ...healthy, last_ok_scrape_age_hours: null }).scraping).toBe("error");
  });

  it("week-end normal (vendredi 17h -> dimanche 18h) = ok", () => {
    expect(levels({ ...healthy, last_ok_scrape_age_hours: 49 }).scraping).toBe("ok");
  });

  it("salles manquantes = erreur", () => {
    expect(levels({ ...healthy, rooms: { total: 3, bookable: 3 } }).salles).toBe("error");
  });

  it("aucun cours : avertissement (vacances), erreur en période de cours", () => {
    const empty = { ...healthy, classes_by_department: healthy.classes_by_department.map((d) => ({ ...d, this_week: 0, next_week: 0 })) };
    expect(levels(empty)["cours à venir"]).toBe("warn");
    expect(levels(empty, { schoolPeriod: true })["cours à venir"]).toBe("error");
    expect(levels(empty, { schoolPeriod: false })["cours à venir"]).toBe("warn");
  });

  it("la raison (calendrier, variable) apparaît dans le détail", () => {
    const c = evaluate(healthy, { schoolPeriod: true, schoolPeriodReason: "période de cours (calendrier zone C)" }).find((x) => x.name === "cours à venir")!;
    expect(c.detail).toContain("calendrier zone C");
  });

  it("un département sans cours = avertissement", () => {
    const r = { ...healthy, classes_by_department: [...healthy.classes_by_department.slice(1), { department: 2, name: "Chimie", this_week: 0, next_week: 0 }] };
    expect(levels(r)["cours Chimie"]).toBe("warn");
  });

  it("dernier scraping en erreur et salles inconnues = avertissements", () => {
    const l = levels({ ...healthy, last_scrape: { status: "error", finished_at: null, error: "timeout" }, unknown_rooms_last_7_days: ["Salle X"] });
    expect(l["dernier scraping"]).toBe("warn");
    expect(l["salles inconnues"]).toBe("warn");
  });

  it("peu de salles reconnues = avertissement", () => {
    expect(levels({ ...healthy, room_mapping: { with_room: 100, mapped: 40, ratio: 0.4 } })["salles reconnues"]).toBe("warn");
  });
});
