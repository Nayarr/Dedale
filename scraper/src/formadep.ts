/**
 * Client HTTP Formadep360.
 * - une instance = une session ASP.NET liée à UN département (la session mémorise le dep) ;
 * - User-Agent navigateur obligatoire (sinon ASP.NET sert une page dégradée sans postback) ;
 * - semaine choisie par postback du bouton correspondant sur /multi/multi_edt.
 */
import { parseHiddenFields, parsePromos, parseWeeks, type Promo, type PublishedWeek } from "./parse.js";

const BASE = "https://www.formadep360.fr";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

export class Formadep {
  private cookies = new Map<string, string>();

  private constructor(readonly departmentId: number, private readonly delayMs: number) {}

  static async open(departmentId: number, delayMs = 300): Promise<{ client: Formadep; promos: Promo[] }> {
    const client = new Formadep(departmentId, delayMs);
    const html = await client.request(`${BASE}/Extra/extra_edt?dep=${departmentId}`);
    if (!client.cookies.has("ASP.NET_SessionId")) throw new Error(`Pas de session Formadep pour dep=${departmentId}`);
    return { client, promos: parsePromos(html) };
  }

  /** Page de la promo (semaine courante) avec la liste des semaines publiées */
  async promoPage(promoId: number): Promise<{ html: string; weeks: PublishedWeek[] }> {
    const html = await this.request(`${BASE}/multi/multi_edt?type=2&promo=${promoId}`);
    return { html, weeks: parseWeeks(html) };
  }

  /** Page d'une semaine donnée (postback du bouton de semaine depuis promoPage) */
  async weekPage(promoId: number, promoHtml: string, week: PublishedWeek): Promise<string> {
    const form = new URLSearchParams(parseHiddenFields(promoHtml));
    form.set(week.button, String(week.week));
    return this.request(`${BASE}/multi/multi_edt?type=2&promo=${promoId}`, form);
  }

  private async request(url: string, body?: URLSearchParams): Promise<string> {
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    const headers: Record<string, string> = { "User-Agent": UA };
    if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    if (body) headers["Content-Type"] = "application/x-www-form-urlencoded";

    const res = await fetch(url, { method: body ? "POST" : "GET", headers, body, redirect: "manual" });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const eq = pair!.indexOf("=");
      if (eq > 0) this.cookies.set(pair!.slice(0, eq).trim(), pair!.slice(eq + 1).trim());
    }
    if (res.status !== 200) {
      throw new Error(`Formadep ${res.status} sur ${url}${res.headers.get("location") ? ` -> ${res.headers.get("location")}` : ""}`);
    }
    return res.text();
  }
}
