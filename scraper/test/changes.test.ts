import { describe, expect, it } from "vitest";
import { byDevice, concernsGroup, describe as describeChange, messageFor, type Change, type PushTarget } from "../src/changes.js";

const now = new Date("2026-12-03T09:00:00+01:00"); // jeudi
const session = (module: string, start: string, rooms: string[] | null, cancelled = false) => ({
  module,
  starts_at: new Date(start).toISOString(),
  ends_at: new Date(new Date(start).getTime() + 2 * 3600_000).toISOString(),
  cancelled,
  rooms,
});
const change = (id: number, kind: Change["kind"], old: Change["old"], neu: Change["new"]): Change => ({
  change_id: id,
  kind,
  module: (neu ?? old)!.module,
  starts_at: (neu ?? old)!.starts_at,
  old,
  new: neu,
});

describe("texte des notifications", () => {
  it("salle, horaire, annulation, ajout", () => {
    const a = session("FI1A-FI1A2-R1.05-SQL", "2026-12-03T10:15:00+01:00", ["INFO-016"]);
    const b = session("FI1A-FI1A2-R1.05-SQL", "2026-12-03T10:15:00+01:00", ["RT-109"]);
    expect(describeChange(change(1, "room", a, b), now)).toMatchObject({
      title: "R1.05 SQL · changement de salle",
      body: "Aujourd'hui 10:15 : INFO-016 → RT-109",
    });
    const later = session("FI1A-FI1A2-R1.05-SQL", "2026-12-04T14:00:00+01:00", ["RT-109"]);
    expect(describeChange(change(2, "time", a, later), now).body).toBe("Aujourd'hui 10:15 → demain 14:00 · RT-109");
    expect(describeChange(change(3, "cancelled", a, { ...a, cancelled: true }), now).title).toBe("R1.05 SQL · annulé");
    const added = session("FI1A-R1.01-Dev", "2026-12-08T08:30:00+01:00", null);
    expect(describeChange(change(4, "added", null, added), now)).toMatchObject({ title: "Nouveau cours : R1.01 Dev", body: "Mar. 8 déc. 08:30 · sans salle" });
  });

  it("résume plusieurs changements en une notification", () => {
    const a = session("FI1A-R1.05-SQL", "2026-12-03T10:15:00+01:00", ["INFO-016"]);
    const list = [1, 2, 3, 4, 5].map((i) => change(i, "cancelled", a, { ...a, cancelled: true }));
    const m = messageFor(list, now);
    expect(m.title).toBe("5 changements dans ton emploi du temps");
    expect(m.body.split("\n")).toHaveLength(4);
    expect(m.body).toContain("et 2 autres");
  });
});

describe("destinataires", () => {
  const a = session("FI1A-FI1A2-R1.05-SQL", "2026-12-03T10:15:00+01:00", ["INFO-016"]);
  const c = change(1, "room", a, { ...a, rooms: ["RT-109"] });
  it("seulement le groupe concerné", () => {
    expect(concernsGroup(c, "FI1A", "FI1A2")).toBe(true);
    expect(concernsGroup(c, "FI1A", null)).toBe(true);
    expect(concernsGroup(c, "FI1A", "FI1A1")).toBe(false);
    expect(concernsGroup(c, "FI1B", null)).toBe(false);
  });

  it("une notification par appareil", () => {
    const t = (endpoint: string, td: string, tp: string | null, ch: Change): PushTarget => ({
      ...ch,
      user_id: endpoint,
      group_td: td,
      group_tp: tp,
      endpoint,
      p256dh: "k",
      auth: "a",
    });
    const c2 = change(2, "cancelled", a, { ...a, cancelled: true });
    const devices = byDevice([t("e1", "FI1A", "FI1A2", c), t("e1", "FI1A", "FI1A2", c2), t("e2", "FI1A", "FI1A1", c), t("e3", "FI1B", null, c)]);
    expect([...devices.keys()]).toEqual(["e1"]);
    expect(devices.get("e1")!.changes).toHaveLength(2);
  });
});
