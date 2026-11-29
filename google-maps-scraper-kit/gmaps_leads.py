#!/usr/bin/env python3
"""
gmaps_leads.py — Extraction de leads B2B via l'API officielle Google Places (New).

Aucune dépendance : Python 3.9+ standard uniquement.

Exemples :
  python gmaps_leads.py -q "importateur riz" -l "Dakar, Sénégal" -o riz_dakar.csv
  python gmaps_leads.py -f requetes/dakar_import_export.txt -l "Dakar" --region SN --emails
  python gmaps_leads.py -q "transitaire" --center 14.6928,-17.4467 --radius-km 15 --grid 3
  python gmaps_leads.py -q "grossiste alimentaire" -l "Anvers" --region BE --dry-run
"""
from __future__ import annotations

import argparse
import csv
import html
import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ENDPOINT = os.environ.get(
    "PLACES_ENDPOINT", "https://places.googleapis.com/v1/places:searchText"
)

# Champs "Pro" (≈ 32 $ / 1000 requêtes, 5 000 requêtes gratuites / mois)
FIELDS_PRO = [
    "places.id",
    "places.displayName",
    "places.formattedAddress",
    "places.location",
    "places.types",
    "places.primaryTypeDisplayName",
    "places.businessStatus",
    "places.googleMapsUri",
]
# Champs "Enterprise" (≈ 35 $ / 1000 requêtes, 1 000 requêtes gratuites / mois)
FIELDS_ENTERPRISE = [
    "places.internationalPhoneNumber",
    "places.nationalPhoneNumber",
    "places.websiteUri",
    "places.rating",
    "places.userRatingCount",
]
PRICE_PER_1000 = {"pro": 32.0, "enterprise": 35.0}
FREE_PER_MONTH = {"pro": 5000, "enterprise": 1000}

CSV_COLUMNS = [
    "nom", "categorie", "adresse", "telephone", "telephone_local", "whatsapp",
    "site_web", "emails", "note", "nb_avis", "statut", "lat", "lng",
    "google_maps", "place_id", "requete",
]

UA = "Mozilla/5.0 (compatible; LeadKit/1.0)"
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}")
EMAIL_JUNK = re.compile(
    r"(\.(png|jpe?g|gif|svg|webp|css|js)$)|example\.|sentry|wixpress|"
    r"domain\.com|email\.com|yourmail|votre|@2x|godaddy|cloudflare",
    re.I,
)
CONTACT_PATHS = ["", "/contact", "/contact-us", "/nous-contacter", "/contactez-nous", "/about"]


# --------------------------------------------------------------------------- #
# API Places
# --------------------------------------------------------------------------- #
def places_request(api_key: str, body: dict, field_mask: str, retries: int = 4) -> dict:
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        ENDPOINT,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Goog-Api-Key": api_key,
            "X-Goog-FieldMask": field_mask,
        },
    )
    delay = 2.0
    for attempt in range(retries + 1):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            msg = e.read().decode("utf-8", "replace")
            if e.code in (429, 500, 502, 503, 504) and attempt < retries:
                time.sleep(delay)
                delay *= 2
                continue
            raise SystemExit(f"[ERREUR API {e.code}] {msg[:600]}")
        except urllib.error.URLError as e:
            if attempt < retries:
                time.sleep(delay)
                delay *= 2
                continue
            raise SystemExit(f"[ERREUR RÉSEAU] {e}")
    return {}


def search(api_key, text_query, field_mask, lang, region, rect=None, max_pages=3, stats=None):
    """Text Search paginé : 20 résultats / page, 3 pages max = 60 résultats / zone."""
    body = {"textQuery": text_query, "languageCode": lang, "pageSize": 20}
    if region:
        body["regionCode"] = region
    if rect:
        body["locationRestriction"] = {"rectangle": rect}
    page = 0
    while page < max_pages:
        resp = places_request(api_key, body, field_mask)
        if stats is not None:
            stats["requests"] += 1
        for p in resp.get("places", []):
            yield p
        token = resp.get("nextPageToken")
        page += 1
        if not token:
            break
        body["pageToken"] = token
        time.sleep(float(os.environ.get("PAGE_DELAY","1.5")))  # le jeton met un court instant à devenir valide


# --------------------------------------------------------------------------- #
# Grille géographique (contourne la limite de 60 résultats par requête)
# --------------------------------------------------------------------------- #
def build_grid(lat: float, lng: float, radius_km: float, n: int) -> list[dict]:
    dlat = radius_km / 111.32
    dlng = radius_km / (111.32 * max(math.cos(math.radians(lat)), 0.01))
    lat0, lng0 = lat - dlat, lng - dlng
    step_lat, step_lng = 2 * dlat / n, 2 * dlng / n
    cells = []
    for i in range(n):
        for j in range(n):
            cells.append({
                "low": {"latitude": round(lat0 + i * step_lat, 6),
                        "longitude": round(lng0 + j * step_lng, 6)},
                "high": {"latitude": round(lat0 + (i + 1) * step_lat, 6),
                         "longitude": round(lng0 + (j + 1) * step_lng, 6)},
            })
    return cells


# --------------------------------------------------------------------------- #
# Enrichissement e-mail (sites publics des entreprises)
# --------------------------------------------------------------------------- #
def fetch(url: str, timeout: int = 10, max_bytes: int = 600_000) -> str:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            ctype = r.headers.get("Content-Type", "")
            if "html" not in ctype and "text" not in ctype:
                return ""
            return r.read(max_bytes).decode("utf-8", "replace")
    except Exception:
        return ""


def extract_emails(page: str) -> set[str]:
    page = html.unescape(page).replace("[at]", "@").replace("(at)", "@").replace(" [dot] ", ".")
    found = set()
    for m in EMAIL_RE.findall(page):
        m = m.strip(".").lower()
        if not EMAIL_JUNK.search(m):
            found.add(m)
    return found


def find_emails(website: str) -> list[str]:
    if not website:
        return []
    parsed = urllib.parse.urlparse(website)
    if not parsed.scheme:
        parsed = urllib.parse.urlparse("http://" + website)
    base = f"{parsed.scheme}://{parsed.netloc}"
    emails: set[str] = set()
    for path in CONTACT_PATHS:
        emails |= extract_emails(fetch(base + path if path else website))
        if emails and path:  # page contact trouvée : suffisant
            break
    domain = parsed.netloc.lower().removeprefix("www.")
    # Priorité aux adresses du même domaine que le site
    return sorted(emails, key=lambda e: (not e.endswith(domain), e))[:5]


# --------------------------------------------------------------------------- #
# Mise en forme
# --------------------------------------------------------------------------- #
# Préfixes mobiles par indicatif pays : un numéro fixe n'a pas de WhatsApp.
# Sénégal : 70/75/76/77/78 = mobile, 33 = fixe. Côte d'Ivoire : 01/05/07 = mobile, 27/25 = fixe.
MOBILE_PREFIX = {
    "221": re.compile(r"^2217[05678]"),
    "225": re.compile(r"^225(01|05|07)"),
    "223": re.compile(r"^223[6-9]"),
    "226": re.compile(r"^226[5-7]"),
    "224": re.compile(r"^2246"),
    "237": re.compile(r"^2376"),
    "33": re.compile(r"^33[67]"),
    "32": re.compile(r"^324"),
    "31": re.compile(r"^316"),
    "352": re.compile(r"^3526"),
}


def whatsapp_link(intl_phone: str) -> str:
    digits = re.sub(r"\D", "", intl_phone or "")
    if len(digits) < 8:
        return ""
    for cc in sorted(MOBILE_PREFIX, key=len, reverse=True):
        if digits.startswith(cc):
            if not MOBILE_PREFIX[cc].match(digits):
                return ""  # ligne fixe
            break
    return f"https://wa.me/{digits}"


def to_row(p: dict, query: str) -> dict:
    loc = p.get("location", {})
    phone = p.get("internationalPhoneNumber", "")
    return {
        "nom": p.get("displayName", {}).get("text", ""),
        "categorie": p.get("primaryTypeDisplayName", {}).get("text", "")
        or ", ".join(p.get("types", [])[:3]),
        "adresse": p.get("formattedAddress", ""),
        "telephone": phone,
        "telephone_local": p.get("nationalPhoneNumber", ""),
        "whatsapp": whatsapp_link(phone),
        "site_web": p.get("websiteUri", ""),
        "emails": "",
        "note": p.get("rating", ""),
        "nb_avis": p.get("userRatingCount", ""),
        "statut": p.get("businessStatus", ""),
        "lat": loc.get("latitude", ""),
        "lng": loc.get("longitude", ""),
        "google_maps": p.get("googleMapsUri", ""),
        "place_id": p.get("id", ""),
        "requete": query,
    }


def read_queries(args) -> list[str]:
    qs = list(args.query or [])
    if args.queries_file:
        with open(args.queries_file, encoding="utf-8") as fh:
            qs += [l.strip() for l in fh if l.strip() and not l.lstrip().startswith("#")]
    if not qs:
        raise SystemExit("Aucune requête : utilise -q \"...\" ou -f fichier.txt")
    return qs


# --------------------------------------------------------------------------- #
# Main
# --------------------------------------------------------------------------- #
def main(argv=None):
    ap = argparse.ArgumentParser(description="Leads B2B via l'API Google Places (New)")
    ap.add_argument("-q", "--query", action="append", help="Requête (répétable)")
    ap.add_argument("-f", "--queries-file", help="Fichier : une requête par ligne")
    ap.add_argument("-l", "--location", default="", help="Ville/pays ajouté à chaque requête")
    ap.add_argument("--region", default="", help="Code pays ISO (SN, CI, BE, NL, FR, LU…)")
    ap.add_argument("--lang", default="fr", help="Langue des résultats (défaut : fr)")
    ap.add_argument("--center", help="Centre de la grille 'lat,lng'")
    ap.add_argument("--radius-km", type=float, default=10.0, help="Demi-côté de la zone en km")
    ap.add_argument("--grid", type=int, default=1, help="Grille NxN (1 = pas de grille)")
    ap.add_argument("--pages", type=int, default=3, help="Pages par zone (1-3, 20 résultats/page)")
    ap.add_argument("--light", action="store_true",
                    help="Sans téléphone/site/note (tarif Pro, moins cher)")
    ap.add_argument("--emails", action="store_true", help="Chercher les e-mails sur les sites web")
    ap.add_argument("--require", choices=["phone", "website", "any"],
                    help="Garder seulement les fiches avec téléphone / site / l'un des deux")
    ap.add_argument("--min-reviews", type=int, default=0, help="Nb minimum d'avis Google")
    ap.add_argument("--keep-closed", action="store_true", help="Garder les établissements fermés")
    ap.add_argument("-o", "--out", default="leads.csv", help="Fichier CSV de sortie")
    ap.add_argument("--json", help="Export JSON brut en plus")
    ap.add_argument("--dry-run", action="store_true", help="Estimer le coût sans appeler l'API")
    args = ap.parse_args(argv)

    queries = read_queries(args)
    tier = "pro" if args.light else "enterprise"
    fields = FIELDS_PRO + ([] if args.light else FIELDS_ENTERPRISE)
    field_mask = ",".join(fields + ["nextPageToken"])

    cells = [None]
    if args.center:
        lat, lng = (float(x) for x in args.center.split(","))
        cells = build_grid(lat, lng, args.radius_km, max(args.grid, 1))

    pages = min(max(args.pages, 1), 3)
    max_req = len(queries) * len(cells) * pages
    max_cost = max_req * PRICE_PER_1000[tier] / 1000
    print(f"[PLAN] {len(queries)} requête(s) × {len(cells)} zone(s) × {pages} page(s) max "
          f"= {max_req} appels max | tarif {tier.upper()} ≈ {max_cost:.2f} $ max "
          f"(hors quota gratuit de {FREE_PER_MONTH[tier]} appels/mois)")
    if args.dry_run:
        return 0

    api_key = os.environ.get("GOOGLE_PLACES_API_KEY") or os.environ.get("GOOGLE_MAPS_API_KEY")
    if not api_key:
        raise SystemExit("Clé absente : export GOOGLE_PLACES_API_KEY=\"ta_clé\"")

    stats = {"requests": 0}
    seen: dict[str, dict] = {}
    raw = []
    for q in queries:
        text_query = f"{q} {args.location}".strip()
        before = len(seen)
        for cell in cells:
            for p in search(api_key, text_query, field_mask, args.lang, args.region,
                            cell, pages, stats):
                pid = p.get("id")
                if not pid or pid in seen:
                    continue
                if not args.keep_closed and p.get("businessStatus") in (
                        "CLOSED_PERMANENTLY", "CLOSED_TEMPORARILY"):
                    continue
                seen[pid] = to_row(p, q)
                raw.append(p)
        print(f"  • {text_query!r} → +{len(seen) - before} fiches (total {len(seen)})")

    rows = list(seen.values())
    if args.min_reviews:
        rows = [r for r in rows if (r["nb_avis"] or 0) >= args.min_reviews]
    if args.require == "phone":
        rows = [r for r in rows if r["telephone"]]
    elif args.require == "website":
        rows = [r for r in rows if r["site_web"]]
    elif args.require == "any":
        rows = [r for r in rows if r["telephone"] or r["site_web"]]

    if args.emails:
        targets = [r for r in rows if r["site_web"]]
        print(f"[E-MAILS] analyse de {len(targets)} site(s)…")
        for i, r in enumerate(targets, 1):
            r["emails"] = "; ".join(find_emails(r["site_web"]))
            if i % 10 == 0:
                print(f"  {i}/{len(targets)}")

    rows.sort(key=lambda r: (-(r["nb_avis"] or 0), r["nom"]))
    with open(args.out, "w", newline="", encoding="utf-8-sig") as fh:  # BOM = Excel OK
        w = csv.DictWriter(fh, fieldnames=CSV_COLUMNS, delimiter=";")
        w.writeheader()
        w.writerows(rows)
    if args.json:
        with open(args.json, "w", encoding="utf-8") as fh:
            json.dump(raw, fh, ensure_ascii=False, indent=2)

    cost = stats["requests"] * PRICE_PER_1000[tier] / 1000
    n_phone = sum(1 for r in rows if r["telephone"])
    n_web = sum(1 for r in rows if r["site_web"])
    n_mail = sum(1 for r in rows if r["emails"])
    print(f"[OK] {len(rows)} leads → {args.out} | tél : {n_phone} | site : {n_web} | "
          f"e-mail : {n_mail} | {stats['requests']} appels ≈ {cost:.2f} $ (avant quota gratuit)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
