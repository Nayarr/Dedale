/**
 * Découpage du libellé d'une séance Formadep et normalisation des noms de salles.
 *
 * Format commun à tous les départements :
 *   MODULE<espaces> - SALLE[ - SALLE2]{"|" ou " - "}PROF [TYPE - n]
 * ex. "FI1B-R1.01-Dev                      - INFO-017|BOUAOUNE"
 *     "RT1A-RT1A2-R104 SystèmesElec              - RT-109 - PARESYS [TP - 2]"
 *     "RT1C-RT1C1-R104 SystèmesElec - Séance annulée - RT-102 - KRIVOSIC [TP - 2]"
 */

export interface Label {
  module: string;
  rooms: string[];
  teacher: string;
  kind: string;
  cancelled: boolean;
}

export function splitLabel(input: string): Label {
  let txt = input.replace(/ /g, " ").trim();

  let kind = "";
  const kindMatch = txt.match(/\s*\[([^\]]*)\]\s*$/);
  if (kindMatch) {
    kind = kindMatch[1]!.trim();
    txt = txt.slice(0, kindMatch.index);
  }

  const cancelled = /annul/i.test(txt);
  txt = txt.replace(/\s*-?\s*S[ée]ance annul[ée]e\s*/gi, " ");

  let left: string;
  let teacher: string;
  const pipe = txt.lastIndexOf("|");
  if (pipe >= 0) {
    left = txt.slice(0, pipe);
    teacher = txt.slice(pipe + 1);
  } else {
    const sep = txt.lastIndexOf(" - ");
    left = sep >= 0 ? txt.slice(0, sep) : txt;
    teacher = sep >= 0 ? txt.slice(sep + 3) : "";
  }

  left = left.trim();
  // le module est suivi d'une longue suite d'espaces (colonne à largeur fixe)
  const m = left.match(/^(.*?\S)\s{2,}(?:-\s*(.*))?$/) ?? left.match(/^(.*?) - (.*)$/);
  const module = (m ? m[1]! : left).trim();
  const roomPart = m ? (m[2] ?? "") : "";
  const tokens = roomPart
    .split(/\s+-\s+|,/)
    .map((s) => s.trim().replace(/[._]+$/, ""))
    .filter(Boolean);
  // « ANNULÉ » / « Reporté » à la place de la salle : la séance n'a pas lieu dans la salle
  const marker = /^(annul[ée]e?|report[ée]e?)$/i;
  const rooms = tokens.filter((t) => !marker.test(t));

  return { module, rooms, teacher: teacher.trim(), kind, cancelled: cancelled || tokens.some((t) => marker.test(t)) };
}

/**
 * Code de salle normalisé, préfixé par le bâtiment du site de Vitry :
 *   'INFO-017', 'RT-006BIS', 'RT-006-006BIS' (006 et 006 bis ensemble), 'CH-035' (Chimie : '035', 'CH 035', 'CH35'), 'GEA-04' (GEA : '04'),
 *   'AMPHI-CHIMIE', 'AMPHI-RT'
 * ou null si le texte n'est pas une salle ('DISTANCIEL', 'en attente de salle'…).
 */
export function normalizeRoom(raw: string): string | null {
  const s = raw.trim().toUpperCase().replace(/[._]+$/, "");
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^RT-AMPHI\b/))) return "AMPHI-RT";
  // deux parties d'une salle à cloison mobile réservées ensemble : 'RT-006_006BIS' -> 'RT-006-006BIS'
  if ((m = s.match(/^(INFO|RT)-(\d{3})(BIS)?[_/+\s]+(\d{3})(BIS)?\b/)))
    return `${m[1]}-${m[2]}${m[3] ?? ""}-${m[4]}${m[5] ?? ""}`;
  if ((m = s.match(/^(INFO|RT)-(\d{3})(BIS)?/))) return `${m[1]}-${m[2]}${m[3] ?? ""}`;
  if ((m = s.match(/^CH\s?(\d{2,3})\b/))) return `CH-${m[1]!.padStart(3, "0")}`;
  if ((m = s.match(/^(?:SALLE\s+)?(\d{3})\b/))) return `CH-${m[1]}`;
  if ((m = s.match(/^(?:SALLE\s+)?(\d{2})\b/))) return `GEA-${m[1]}`;
  if ((m = s.match(/^AMPHI[\s-]*(.+)$/))) return `AMPHI-${m[1]!.replace(/[\s-]+/g, "-")}`;
  return null;
}
