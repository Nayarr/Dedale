import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseHiddenFields, parsePromos, parseWeek, parseWeeks, pxToTime } from "../src/parse.js";
import { mondayOf, weeksToScrape } from "../src/weeks.js";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

describe("page département", () => {
  it("liste les promos de l'Info", () => {
    expect(parsePromos(fixture("extra_edt_dep32.html"))).toEqual([
      { id: 59, name: "BUT Info 1" },
      { id: 73, name: "BUT Info FA2" },
      { id: 72, name: "BUT Info FA3" },
      { id: 60, name: "BUT Info FI2" },
      { id: 61, name: "BUT Info FI3" },
    ]);
  });
});

describe("page promo", () => {
  const html = fixture("multi_edt_promo59_get.html");

  it("liste les semaines publiées avec leur lundi", () => {
    const weeks = parseWeeks(html);
    expect(weeks.length).toBeGreaterThan(5);
    expect(weeks.find((w) => w.week === 41)).toEqual({
      week: 41, monday: "2026-10-05", button: expect.stringMatching(/^rptsemaines\$ctl\d+\$ctl00$/),
    });
  });

  it("récupère les champs cachés du postback", () => {
    const f = parseHiddenFields(html);
    expect(Object.keys(f)).toEqual(expect.arrayContaining(["__VIEWSTATE", "__EVENTVALIDATION"]));
  });

  it("choisit les semaines à récupérer", () => {
    const weeks = parseWeeks(html);
    expect(mondayOf("2026-10-08")).toBe("2026-10-05");
    expect(weeksToScrape(weeks, "2026-10-08", 2).map((w) => w.week)).toEqual([41, 42]);
  });
});

describe("conversion px -> heure", () => {
  it.each([[106, "08:00"], [182, "08:45"], [288, "09:45"], [729, "14:00"], [365, "10:30"], [365 + 157 + 1, "12:00"]])(
    "%i px -> %s", (px, t) => expect(pxToTime(px)).toBe(t));
});

describe("semaine 41 (fixtures réelles)", () => {
  // nombre de séances attendu = résultat du prototype Python sur les mêmes pages, plus les cours en amphi qu'il ratait
  it.each([
    ["week41_dep32_promo59.html", 46], // dont 2 cours en amphi (blocs sans groupe)
    ["week41_dep32_promo60.html", 24],
    ["week41_dep14_promo37.html", 59], // dont 6 séances mutualisées (SAÉ 11, blocs « flash ») et 3 en amphi
    ["week41_dep2_promo1.html", 45], // dont 4 en amphi
    ["week41_dep31_promo58.html", 54], // dont 1 en amphi
  ])("%s : %i séances, toutes datées dans la semaine", (file, expected) => {
    const items = parseWeek(fixture(file), "2026-10-05");
    expect(new Set(items.map((i) => i.formadep_id)).size).toBe(expected);
    for (const i of items) {
      expect(i.date >= "2026-10-05" && i.date <= "2026-10-10").toBe(true);
      expect(i.start < i.end).toBe(true);
      expect(i.start >= "08:00" && i.end <= "19:30").toBe(true);
    }
  });

  it("BUT Info 1 : séances connues", () => {
    const items = parseWeek(fixture("week41_dep32_promo59.html"), "2026-10-05");
    expect(items).toContainEqual(expect.objectContaining({
      date: "2026-10-05", start: "09:45", end: "12:45", room_code: "INFO-017",
      module: "FI1B-R1.02-Web", teacher: "TALLERIE",
    }));
    expect(items).toContainEqual(expect.objectContaining({
      date: "2026-10-07", start: "15:45", end: "17:15", room_code: "INFO-017", module: "FI1B-R1.01-Dev",
    }));
    // « DISTANCIEL » n'est pas une salle
    expect(items.find((i) => i.room_raw === "DISTANCIEL")?.room_code).toBeNull();
  });

  it("R&T : séances annulées détectées", () => {
    const items = parseWeek(fixture("week41_dep14_promo37.html"), "2026-10-05");
    const cancelled = items.filter((i) => i.cancelled);
    expect(cancelled.length).toBeGreaterThan(0);
    expect(cancelled.every((i) => !/annul/i.test(i.room_raw))).toBe(true);
  });
});

describe("cours en amphi de toute la promo (bloc sans groupe)", () => {
  // id="Layer167127T0" (pas de « G.. ») : l'éco de BUT Info 1 du lundi 07/12 manquait
  const items = parseWeek(fixture("week50_dep32_promo59.html"), "2026-12-07");

  it("est récupéré", () => {
    expect(items).toContainEqual(expect.objectContaining({
      formadep_id: 167127, date: "2026-12-07", module: "Amphi-R1.09-Éco", teacher: "BRIQUET", room_code: "AMPHI-RT",
    }));
  });

  it("n'est compté qu'une fois malgré ses copies dans le HTML", () => {
    expect(items.filter((i) => i.formadep_id === 167127)).toHaveLength(1);
  });
});

describe("séance de durée nulle", () => {
  // Bloc Formadep trop étroit (vu en R&T, S49 : 11:30 -> 11:30) : ignoré au lieu de faire échouer la semaine.
  const day = `<div style="height:200px; left: 4px; top:100px;"><table class='LayerDay'><tr><td class='danstab'>lun.<BR>23/11</td></tr></table></div>`;
  const block = (id: number, left: number, width: number, text: string) =>
    `<div class="dd" id="Layer${id}T1G1" style="width:${width}px;left: ${left}px;background-color: #FFFFFF; top:120px;">${text}</div>`;
  const html = day + block(1, 470, 0, "RT1A-R105 SupportsTrans - PARESYS [TD - 2]") + block(2, 470, 155, "RT1A-R108 SystExp - DUBOIS [TD - 1]");

  it("ne garde que les séances qui durent", () => {
    const items = parseWeek(html, "2026-11-23");
    expect(items.map((i) => i.formadep_id)).toEqual([2]);
    expect(items[0]!.end > items[0]!.start).toBe(true);
  });
});

describe("séances mutualisées (blocs « flash », icône éclair)", () => {
  // BUT Info FA3, semaine du 30/11/2026 : des cours FI3A suivis aussi par FA3A, affichés sans groupe
  const items = parseWeek(fixture("week49_dep32_promo72.html"), "2026-11-30");
  const flash = items.filter((c) => c.formadep_id < 0);

  it("sont lues, avec un id négatif (numérotation à part)", () => {
    expect(flash.length).toBe(11);
    expect(new Set(flash.map((c) => c.formadep_id)).size).toBe(11);
  });

  it("gardent horaires, salle et prof", () => {
    expect(flash).toContainEqual(
      expect.objectContaining({ date: "2026-11-30", start: "11:15", end: "12:45", module: "R5A09-VirtAv", room_code: "INFO-013", teacher: "ATTAL" }),
    );
    expect(flash).toContainEqual(expect.objectContaining({ date: "2026-12-01", start: "09:30", end: "11:00", module: "R5A07-AutoProd", teacher: "CHIBANI" }));
    expect(flash).toContainEqual(expect.objectContaining({ date: "2026-12-04", start: "14:00", end: "17:00", module: "SAE5.01", room_code: "INFO-002" }));
  });

  it("n'empêchent pas la lecture des séances normales", () => {
    expect(items.filter((c) => c.formadep_id > 0 && c.module.startsWith("FA3A-")).length).toBe(9);
  });
});
