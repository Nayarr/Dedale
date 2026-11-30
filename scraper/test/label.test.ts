import { describe, expect, it } from "vitest";
import { normalizeRoom, splitLabel } from "../src/label.js";

describe("splitLabel", () => {
  it("format Info : module - salle|prof", () => {
    expect(splitLabel("FI1B-R1.01-Dev                      - INFO-017|BOUAOUNE")).toEqual({
      module: "FI1B-R1.01-Dev", rooms: ["INFO-017"], teacher: "BOUAOUNE", kind: "", cancelled: false,
    });
  });

  it("format R&T : module - salle - prof [type]", () => {
    expect(splitLabel("RT1A-RT1A2-R104 SystèmesElec              - RT-109 - PARESYS [TP - 2]")).toEqual({
      module: "RT1A-RT1A2-R104 SystèmesElec", rooms: ["RT-109"], teacher: "PARESYS", kind: "TP - 2", cancelled: false,
    });
  });

  it("séance annulée", () => {
    const l = splitLabel("RT1C-RT1C1-R104 SystèmesElec              - Séance annulée - RT-102 - KRIVOSIC [TP - 2]");
    expect(l.cancelled).toBe(true);
    expect(l.rooms).toEqual(["RT-102"]);
    expect(l.teacher).toBe("KRIVOSIC");
  });

  it("chimie : salle à 3 chiffres et numéro de groupe", () => {
    expect(splitLabel("CH1GC-Ato                            - 033|BULTINCK [6]")).toMatchObject({
      module: "CH1GC-Ato", rooms: ["033"], teacher: "BULTINCK", kind: "6",
    });
  });

  it("GEA : salle courte suivie d'un espace", () => {
    expect(splitLabel("TDA-NP2 SAé 1.01 Situer            - 04 |SAE  [Projet SAé - 3]")).toMatchObject({
      module: "TDA-NP2 SAé 1.01 Situer", rooms: ["04"], teacher: "SAE", kind: "Projet SAé - 3",
    });
  });

  it("« ANNULÉ » / « Reporté » à la place de la salle = séance annulée", () => {
    expect(splitLabel("FI2A-R3.01-Web                      - ANNULÉ|DELECHELLE")).toMatchObject({ rooms: [], cancelled: true });
    expect(splitLabel("FI2A-R3.01-Web                      - Reporté|DELECHELLE")).toMatchObject({ rooms: [], cancelled: true });
  });

  it("pas de salle", () => {
    expect(splitLabel("LP BqAss-LP BqAs  Digit ass            |GUETTARI CORTES [TD - 6]").rooms).toEqual([]);
  });

  it("nettoie les points et soulignés finaux", () => {
    expect(splitLabel("FI2C-R3.01-Web                      - INFO-002.|BEGUE").rooms).toEqual(["INFO-002"]);
  });
});

describe("normalizeRoom", () => {
  it.each([
    ["INFO-017", "INFO-017"],
    ["INFO-112.", "INFO-112"],
    ["RT-107_", "RT-107"],
    ["RT-006BIS", "RT-006BIS"],
    ["RT-006_006BIS", "RT-006-006BIS"],
    ["RT-006_006BIS.", "RT-006-006BIS"],
    ["CH 040", "CH-040"],
    ["CH34", "CH-034"],
    ["033", "CH-033"],
    ["04", "GEA-04"],
    ["025 TP METRO", "CH-025"],
    ["122-124-126 TP ANA", "CH-122"],
    ["Salle 015", "CH-015"],
    ["AMPHI CHIMIE", "AMPHI-CHIMIE"],
    ["AMPHI-CHIMIE", "AMPHI-CHIMIE"],
    ["AMPHI -CHIMIE", "AMPHI-CHIMIE"],
    ["RT-AMPHI", "AMPHI-RT"],
    ["DISTANCIEL", null],
    ["en attente de salle", null],
    ["Etude gélifiants", null],
  ])("%s -> %s", (raw, code) => {
    expect(normalizeRoom(raw)).toBe(code);
  });
});
