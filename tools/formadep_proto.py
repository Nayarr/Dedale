"""Prototype de scraper Formadep360 -> JSON (validation de faisabilité, pas le code final).

Usage :
    python tools/formadep_proto.py <dep> <semaine>            # toutes les promos du département
    python tools/formadep_proto.py <dep> <semaine> <promo>    # une seule promo

Sortie JSON sur stdout : liste de séances {promo, jour, date, debut, fin, module, salles, prof, type, annulee, brut}.
"""
import html
import http.cookiejar
import json
import re
import sys
import urllib.parse
import urllib.request

BASE = "https://www.formadep360.fr"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"

# Échelle horizontale de la grille (calée sur l'image d'en-tête barre_edt2.gif) : 8h00 = 106px, 104px par heure.
X0, PX_PER_HOUR, H0 = 106, 104, 8

DAY_RE = re.compile(
    r"height:(\d+)px;\s*left:\s*4px;\s*top:(\d+)px;[^>]*><table class='LayerDay'.*?danstab'>([a-z]+)\.<BR>(\d\d/\d\d)", re.S)
DD_RE = re.compile(
    r'<div class="dd" id="Layer(\d+)T\d+G\d+[^"]*" style="[^"]*?width:(\d+)px;[^"]*?left:\s*(\d+)px;'
    r'background-color:\s*(#[0-9A-Fa-f]+);\s*top:(\d+)px;[^"]*">(.*?)</div>', re.S)
WEEK_BTN_RE = r'name="(rptsemaines\$ctl\d+\$ctl00)" value="{sem}"'


class Formadep:
    """Une instance = une session ASP.NET liée à UN département (la session mémorise le dep)."""

    def __init__(self, dep: int):
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.op.addheaders = [("User-Agent", UA)]  # sans UA navigateur, ASP.NET sert une page dégradée
        page = self._get(f"{BASE}/Extra/extra_edt?dep={dep}")  # pose ASP.NET_SessionId
        self.promos = {v: html.unescape(n) for v, n in re.findall(r'<option[^>]*value="(\d+)"[^>]*>([^<]*)', page)}

    def _get(self, url):
        return self.op.open(url, timeout=30).read().decode("utf-8", "replace")

    def _post(self, url, data):
        return self.op.open(url, urllib.parse.urlencode(data).encode(), timeout=30).read().decode("utf-8", "replace")

    def week_html(self, promo, sem):
        """GET multi_edt puis postback du bouton de la semaine. None si la semaine n'est pas publiée."""
        url = f"{BASE}/multi/multi_edt?type=2&promo={promo}"
        page = self._get(url)
        btn = re.search(WEEK_BTN_RE.format(sem=sem), page)
        if not btn:
            return None
        form = dict(re.findall(r'name="(__[A-Z]+)" id="__[A-Z]+" value="([^"]*)"', page))
        form[btn.group(1)] = str(sem)
        return self._post(url, form)


def hhmm(x):
    m = round((x - X0) / PX_PER_HOUR * 60 / 15) * 15 + H0 * 60
    return f"{m // 60:02d}:{m % 60:02d}"


def split_label(txt):
    """'module<espaces> - salle(s)|prof [type - n]'  (séparateur prof : '|' ou ' - ')."""
    txt = txt.replace("\xa0", " ").strip()
    m = re.search(r"\s*\[([^\]]*)\]\s*$", txt)
    typ = m.group(1) if m else ""
    if m:
        txt = txt[:m.start()]
    annulee = "annul" in txt.lower()
    txt = re.sub(r"\s*-?\s*S[ée]ance annul[ée]e\s*", " ", txt, flags=re.I)
    if "|" in txt:
        left, prof = txt.rsplit("|", 1)
    else:
        left, _, prof = txt.rpartition(" - ")
    m = re.match(r"^(.*?\S)\s{2,}(?:-\s*(.*))?$", left.strip()) or re.match(r"^(.*?) - (.*)$", left.strip())
    module, salle = (m.group(1), m.group(2) or "") if m else (left, "")
    salles = [s.strip().rstrip("._") for s in re.split(r"\s+-\s+|,", salle) if s.strip()]
    return {"module": module.strip(), "salles": salles, "prof": prof.strip(), "type": typ, "annulee": annulee}


def parse(page):
    days = [(int(t), int(t) + int(h), d, dt) for h, t, d, dt in DAY_RE.findall(page)]
    out, seen = [], set()
    for sid, w, left, color, top, inner in DD_RE.findall(page):
        if sid in seen:  # chaque bloc est présent en double dans le HTML
            continue
        seen.add(sid)
        txt = html.unescape(re.sub(r"<br\s*/?>", "|", re.sub(r"<(?!br)[^>]+>", "", inner), flags=re.I)).strip()
        day = next(((d, dt) for a, b, d, dt in days if a <= int(top) < b), (None, None))
        out.append({"id": int(sid), "jour": day[0], "date": day[1],
                    "debut": hhmm(int(left)), "fin": hhmm(int(left) + int(w) + 1),
                    "couleur": color, **split_label(txt), "brut": txt})
    return out


if __name__ == "__main__":
    dep, sem = int(sys.argv[1]), sys.argv[2]
    f = Formadep(dep)
    promos = [sys.argv[3]] if len(sys.argv) > 3 else list(f.promos)
    result = []
    for p in promos:
        page = f.week_html(p, sem)
        events = parse(page) if page else []
        print(f"{p:>4} {f.promos.get(p, '?'):28} {len(events):3} séances{'' if page else ' (semaine non publiée)'}",
              file=sys.stderr)
        result += [{"promo": f.promos.get(p), **e} for e in events]
    json.dump(result, sys.stdout, ensure_ascii=False, indent=1)
