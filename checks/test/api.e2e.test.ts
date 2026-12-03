/**
 * Tests E2E de l'API Supabase, utilisée exactement comme le fera le front (supabase-js) :
 * vrais comptes, RLS, fonctions RPC, temps réel.
 * Pré-requis : Supabase lancé (`npm run db:start`) avec migrations + seed.
 */
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, env, serviceClient } from "../src/env.js";
import { evaluate, type HealthReport } from "../src/health.js";

const RUN = Date.now().toString(36);
const TEST_PROMO = 999_000 + Math.floor(Math.random() * 999);
const admin = serviceClient();

interface User {
  id: string;
  email: string;
  db: SupabaseClient;
}
const users: User[] = [];

async function newUser(name: string): Promise<User> {
  // « prenom.nom » comme une vraie adresse UPEC : le nom affiché sera « Prenom E. »
  const email = `${name}.e2e${RUN}@etu.u-pec.fr`;
  const password = `pw-${RUN}-${Math.random().toString(36).slice(2)}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const db = createClient(env().url, env().anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: signErr } = await db.auth.signInWithPassword({ email, password });
  if (signErr) throw signErr;
  const u = { id: data.user.id, email, db };
  users.push(u);
  return u;
}

const minutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Attend qu'un canal temps réel soit abonné (false si erreur ou délai dépassé) */
function waitSubscribed(channel: RealtimeChannel, timeoutMs = 10_000): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs);
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") { clearTimeout(timer); resolve(true); }
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") { clearTimeout(timer); resolve(false); }
    });
  });
}

/**
 * Juste après `supabase start`, le service temps réel peut mettre quelques secondes à accepter
 * les connexions : on attend qu'un abonnement de test aboutisse ET reçoive un événement.
 */
async function waitForRealtime(u: User, deadlineMs = 60_000) {
  const end = Date.now() + deadlineMs;
  for (let attempt = 1; Date.now() < end; attempt++) {
    let gotEvent: () => void = () => {};
    const event = new Promise<void>((r) => (gotEvent = r));
    const ch = u.db.channel(`e2e-warmup-${RUN}-${attempt}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "reports", filter: `user_id=eq.${u.id}` }, () => gotEvent());
    if (await waitSubscribed(ch, 5_000)) {
      await u.db.rpc("report_room", { p_room_id: "GEA-08", p_kind: "empty" });
      const ok = await Promise.race([event.then(() => true), sleep(3_000).then(() => false)]);
      await u.db.removeChannel(ch);
      if (ok) return;
    } else {
      await u.db.removeChannel(ch);
    }
    await sleep(2_000);
  }
  throw new Error("le service temps réel ne répond pas");
}

async function presenceOf(u: User) {
  const { data, error } = await admin.from("presences").select("*").eq("user_id", u.id).order("created_at", { ascending: false }).limit(1).single();
  if (error) throw error;
  return data;
}

let alice: User, bob: User, carol: User;
let nextClassStart: string; // début du cours de test dans INFO-017

// Les présences sont prises « maintenant » : sans horaires d'ouverture le temps des tests, ils passent
// à toute heure (la règle 8:00 - 19:30 est testée dans supabase/tests/database/horaires.test.sql).
let openingHours: { key: string; value: unknown }[] = [];

beforeAll(async () => {
  [alice, bob, carol] = await Promise.all([newUser("alice"), newUser("bob"), newUser("carol")]);

  const { data: hours, error: hErr } = await admin.from("app_config").select("key, value").in("key", ["iut_opening", "iut_closing"]);
  if (hErr) throw hErr;
  openingHours = hours ?? [];
  const { error: dErr } = await admin.from("app_config").delete().in("key", ["iut_opening", "iut_closing"]);
  if (dErr) throw dErr;

  // promo de test + cours relatifs à maintenant (insérés avec la clé service, comme le scraper)
  await admin.from("departments").upsert({ id: 32, name: "Informatique" });
  const { error: pErr } = await admin.from("promos").insert({ id: TEST_PROMO, department_id: 32, name: `E2E ${RUN}` });
  if (pErr) throw pErr;
  nextClassStart = minutes(60);
  const { error: cErr } = await admin.from("classes").insert([
    { formadep_id: 1, promo_id: TEST_PROMO, room_raw: "INFO-013", room_id: "INFO-013", starts_at: minutes(-30), ends_at: minutes(60), module: "E2E-cours-en-cours", teacher: "TEST" },
    { formadep_id: 2, promo_id: TEST_PROMO, room_raw: "INFO-017", room_id: "INFO-017", starts_at: nextClassStart, ends_at: minutes(180), module: "E2E-cours-a-venir", teacher: "TEST" },
  ]);
  if (cErr) throw cErr;

  await waitForRealtime(bob);
}, 90_000);

afterAll(async () => {
  if (openingHours.length) await admin.from("app_config").upsert(openingHours);
  for (const u of users) {
    await u.db.removeAllChannels();
    await admin.auth.admin.deleteUser(u.id); // profils, présences et signalements partent en cascade
  }
  await admin.from("promos").delete().eq("id", TEST_PROMO); // cours en cascade
  await admin.from("unknown_rooms").delete().like("room_raw", `E2E%`);
});

describe("comptes", () => {
  it("refuse une adresse non universitaire", async () => {
    const { error } = await anonClient().auth.signInWithOtp({ email: `e2e-${RUN}@gmail.com` });
    expect(error?.message).toMatch(/universitaire/);
  });

  it("crée un profil au nom « Prénom N. » tiré de l'adresse", async () => {
    const { data } = await alice.db.from("profiles").select("id, display_name").eq("id", alice.id).single();
    expect(data).toEqual({ id: alice.id, display_name: "Alice E." });
  });

  it("interdit de changer son nom, celui des autres et son statut de blocage", async () => {
    expect((await alice.db.from("profiles").update({ display_name: "Le Boss" }).eq("id", alice.id)).error?.code).toBe("42501");
    expect((await alice.db.from("profiles").update({ display_name: "pirate" }).eq("id", bob.id)).error?.code).toBe("42501");
    expect((await alice.db.from("profiles").update({ dnd_banned_until: null }).eq("id", alice.id)).error?.code).toBe("42501");
    const { data } = await alice.db.from("profiles").select("display_name").eq("id", alice.id).single();
    expect(data?.display_name).toBe("Alice E.");
  });
});

describe("données de référence", () => {
  it("rien n'est lisible sans compte", async () => {
    const { data } = await anonClient().from("rooms").select("id");
    expect(data).toEqual([]);
  });

  it("4 bâtiments et les salles du site de Vitry", async () => {
    const { data: buildings } = await alice.db.from("buildings").select("id, name").order("id");
    expect(buildings?.map((b) => b.id)).toEqual(["CHIMIE", "GEA", "INFO", "RT"]);
    const { data: rooms } = await alice.db.from("rooms").select("id, building_id, floor, label, kind, bookable, map_shape");
    expect(rooms!.length).toBeGreaterThanOrEqual(50);
    expect(rooms).toContainEqual(expect.objectContaining({ id: "INFO-112", building_id: "INFO", floor: 1, bookable: true }));
    expect(rooms).toContainEqual(expect.objectContaining({ id: "CH-025", building_id: "CHIMIE", bookable: false }));
  });

  it("les cours sont lisibles avec leur salle et leurs horaires", async () => {
    const { data } = await alice.db.from("classes").select("room_id, module, teacher, starts_at, ends_at, cancelled").eq("promo_id", TEST_PROMO).order("starts_at");
    expect(data).toHaveLength(2);
    expect(data![0]).toMatchObject({ room_id: "INFO-013", module: "E2E-cours-en-cours", cancelled: false });
    expect(new Date(data![0]!.starts_at).getTime()).toBeLessThan(Date.now());
  });

  it("les annonces (blocus…) sont lisibles", async () => {
    const { error } = await alice.db.from("announcements").select("message, level, starts_at, ends_at");
    expect(error).toBeNull();
  });
});

describe("état des salles", () => {
  it("room_status renvoie tous les champs utiles au front", async () => {
    const { data, error } = await alice.db.rpc("room_status");
    expect(error).toBeNull();
    const byId = new Map(data!.map((r: { room_id: string }) => [r.room_id, r]));
    expect(byId.get("INFO-013")).toMatchObject({ status: "class", class_module: "E2E-cours-en-cours", building_id: "INFO" });
    expect(byId.get("INFO-002")).toMatchObject({ status: "free", people: 0 });
    expect(byId.get("INFO-017")).toMatchObject({ status: "free" });
    // free_until = début du prochain cours du jour (heure de Paris), null s'il n'y en a plus aujourd'hui :
    // entre 23:00 et minuit, le cours de test (dans 1 h) tombe le lendemain.
    const parisDay = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(d));
    const freeUntil = (byId.get("INFO-017") as { free_until: string | null }).free_until;
    if (parisDay(nextClassStart) === parisDay(new Date())) {
      expect(new Date(freeUntil!).getTime()).toBeGreaterThan(Date.now());
      expect(new Date(freeUntil!).getTime()).toBeLessThanOrEqual(new Date(nextClassStart).getTime());
    } else expect(freeUntil).toBeNull();
    expect(Object.keys(data![0]).sort()).toEqual(
      ["building_id", "class_ends_at", "class_module", "dnd_until", "floor", "free_until", "people", "room_id", "status"]);
  });

  it("free_rooms exclut les salles en cours et sur tout le créneau demandé", async () => {
    const { data } = await alice.db.rpc("free_rooms", { p_from: minutes(0), p_to: minutes(90) });
    const ids = data!.map((r: { room_id: string }) => r.room_id);
    expect(ids).not.toContain("INFO-013"); // cours en cours
    expect(ids).not.toContain("INFO-017"); // cours dans 1h
    expect(ids).not.toContain("CH-025"); // labo non réservable
    expect(ids).toContain("INFO-002");
  });
});

describe("présences", () => {
  it("le temps réel prévient les autres quand quelqu'un s'installe", async () => {
    let onInsert: (row: Record<string, unknown>) => void = () => {};
    const received = new Promise<Record<string, unknown>>((resolve) => (onInsert = resolve));
    const channel = bob.db.channel(`e2e-presences-${RUN}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "presences" }, (p) => {
        if ((p.new as { user_id: string }).user_id === alice.id) onInsert(p.new);
      });
    const subscribed = await waitSubscribed(channel);
    // la présence est créée quoi qu'il arrive : un souci de temps réel ne doit pas faire tomber les tests suivants
    const { error } = await alice.db.rpc("start_presence", {
      p_room_id: "INFO-002", p_mode: "open", p_ends_at: minutes(90), p_group_size: 3, p_note: "révisions",
    });
    expect(error).toBeNull();
    expect(subscribed, "abonnement temps réel impossible").toBe(true);
    const row = await Promise.race([received, sleep(10_000).then(() => null)]);
    expect(row, "aucun événement temps réel reçu").toMatchObject({ room_id: "INFO-002", mode: "open", group_size: 3 });
  });

  it("les autres voient la présence avec le nom, et la salle passe en « partagée »", async () => {
    const { data } = await bob.db.from("live_presences").select("room_id, mode, group_size, note, display_name").eq("user_id", alice.id);
    expect(data).toEqual([{ room_id: "INFO-002", mode: "open", group_size: 3, note: "révisions", display_name: "Alice E." }]);
    const { data: st } = await bob.db.rpc("room_status");
    expect(st!.find((r: { room_id: string }) => r.room_id === "INFO-002")).toMatchObject({ status: "shared", people: 3 });
  });

  it("insertion directe interdite : il faut passer par les règles", async () => {
    const { error } = await bob.db.from("presences").insert({ user_id: bob.id, room_id: "INFO-018", mode: "dnd", starts_at: minutes(0), ends_at: minutes(60) });
    expect(error?.code).toBe("42501");
  });

  it("une présence est coupée au début du cours suivant", async () => {
    const { data, error } = await carol.db.rpc("start_presence", { p_room_id: "INFO-017", p_mode: "open", p_ends_at: minutes(115) });
    try {
      expect(error).toBeNull();
      expect(new Date(data.ends_at).getTime()).toBe(new Date(nextClassStart).getTime());
    } finally {
      if (data) await carol.db.rpc("leave_presence", { p_presence_id: data.id });
    }
  });

  it("« ne pas déranger » refusé s'il y a déjà du monde, accepté ailleurs", async () => {
    const refused = await bob.db.rpc("start_presence", { p_room_id: "INFO-002", p_mode: "dnd", p_ends_at: minutes(60) });
    expect(refused.error?.message).toMatch(/déjà du monde/);
    const ok = await bob.db.rpc("start_presence", { p_room_id: "INFO-016", p_mode: "dnd", p_ends_at: minutes(60), p_group_size: 4, p_note: "SAE" });
    expect(ok.error).toBeNull();
    const { data: st } = await carol.db.rpc("room_status");
    expect(st!.find((r: { room_id: string }) => r.room_id === "INFO-016")).toMatchObject({ status: "dnd", people: 4 });
  });

  it("on ne rejoint pas un groupe « ne pas déranger »", async () => {
    const { error } = await carol.db.rpc("start_presence", { p_room_id: "INFO-016", p_mode: "open", p_ends_at: minutes(60) });
    expect(error?.message).toMatch(/ne pas être dérangé/);
  });

  it("un seul signalement « personne ici » annule le « ne pas déranger »", async () => {
    const { error } = await carol.db.rpc("report_room", { p_room_id: "INFO-016", p_kind: "empty" });
    expect(error).toBeNull();
    expect(await presenceOf(bob)).toMatchObject({ end_reason: "contested" });
    const { data: st } = await carol.db.rpc("room_status");
    expect(st!.find((r: { room_id: string }) => r.room_id === "INFO-016")).toMatchObject({ status: "free" });
  });

  it("signalement « occupée » : la salle disparaît des salles libres", async () => {
    expect((await carol.db.rpc("report_room", { p_room_id: "INFO-018", p_kind: "occupied", p_note: "groupe de L3" })).error).toBeNull();
    const { data } = await carol.db.rpc("free_rooms", { p_from: minutes(0), p_to: minutes(30) });
    expect(data!.map((r: { room_id: string }) => r.room_id)).not.toContain("INFO-018");
    await carol.db.rpc("report_room", { p_room_id: "INFO-018", p_kind: "empty" });
  });

  it("prolonger puis partir plus tôt libère la salle", async () => {
    const p = await presenceOf(alice);
    const ext = await alice.db.rpc("extend_presence", { p_presence_id: p.id, p_ends_at: minutes(110) });
    expect(ext.error).toBeNull();
    const left = await alice.db.rpc("leave_presence", { p_presence_id: p.id });
    expect(left.data).toMatchObject({ end_reason: "left" });
    const { data: st } = await alice.db.rpc("room_status");
    expect(st!.find((r: { room_id: string }) => r.room_id === "INFO-002")).toMatchObject({ status: "free", people: 0 });
  });

  it("impossible de terminer la présence de quelqu'un d'autre", async () => {
    const started = await carol.db.rpc("start_presence", { p_room_id: "INFO-019", p_mode: "open", p_ends_at: minutes(30) });
    const { error } = await alice.db.rpc("leave_presence", { p_presence_id: started.data.id });
    expect(error?.message).toMatch(/introuvable/);
  });
});

describe("scraper et supervision (clé service)", () => {
  it("un utilisateur ne peut ni injecter des cours ni lire le rapport de santé", async () => {
    expect((await alice.db.rpc("ingest_week", { p_promo_id: TEST_PROMO, p_week_start: "2026-10-05", p_items: [] })).error).not.toBeNull();
    expect((await alice.db.rpc("health_report")).error).not.toBeNull();
  });

  it("ingest_week relie les salles et journalise les inconnues", async () => {
    const { data, error } = await admin.rpc("ingest_week", {
      p_promo_id: TEST_PROMO, p_week_start: "2026-10-05",
      p_items: [
        { formadep_id: 100, date: "2026-10-05", start: "09:45", end: "12:45", room_raw: "INFO-017", room_code: "INFO-017", module: "R1.02-Web" },
        { formadep_id: 101, date: "2026-10-06", start: "08:00", end: "09:30", room_raw: `E2E-${RUN}`, room_code: `E2E-${RUN}`, module: "R1.05" },
      ],
    });
    expect(error).toBeNull();
    expect(data).toMatchObject({ inserted: 2 });
    const { data: unknown } = await admin.from("unknown_rooms").select("room_raw").eq("room_raw", `E2E-${RUN}`);
    expect(unknown).toHaveLength(1);
  });

  it("health_report renvoie les indicateurs attendus", async () => {
    const { data, error } = await admin.rpc("health_report");
    expect(error).toBeNull();
    const r = data as HealthReport;
    expect(r.rooms.total).toBeGreaterThanOrEqual(50);
    expect(r.classes_by_department.map((d) => d.department)).toEqual(expect.arrayContaining([2, 14, 31, 32]));
    expect(r.classes_by_department.find((d) => d.department === 32)!.this_week).toBeGreaterThanOrEqual(1);
    expect(evaluate(r).find((c) => c.name === "salles")?.level).toBe("ok");
  });
});
