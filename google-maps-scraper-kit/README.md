# Google Maps Lead Kit (API Places officielle)

Extraction de leads B2B depuis Google Maps via l'**API Places (New)** de Google, sans scraping. Ça reste légal, stable et sans CAPTCHA.
Sortie : CSV compatible Excel/Google Sheets (séparateur `;`), avec téléphone, lien WhatsApp, site web, e-mails, note et nombre d'avis.

Python 3.9+ suffit, aucune installation.

---

## 1. Créer la clé API (10 min, une seule fois)

1. https://console.cloud.google.com → créer un projet (ex. `leads-b2b`).
2. **Facturation** → associer une carte bancaire (obligatoire, même pour le quota gratuit).
3. **API et services → Bibliothèque** → activer **Places API (New)**.
4. **Identifiants → Créer → Clé API**.
5. Restreindre la clé : *Restrictions d'API* → **Places API (New)** uniquement.
6. **Budgets et alertes** → budget de 20 $/mois avec alertes à 50/90/100 %. C'est ce qui protège contre une facture surprise.

```bash
export GOOGLE_PLACES_API_KEY="AIza...ta_clé"        # macOS / Linux
setx GOOGLE_PLACES_API_KEY "AIza...ta_clé"          # Windows (rouvrir le terminal)
```

---

## 2. Utilisation

```bash
# Estimer le coût avant de lancer (aucun appel)
python gmaps_leads.py -f requetes/afrique_import_export.txt -l "Dakar" --dry-run

# Une requête
python gmaps_leads.py -q "importateur riz" -l "Dakar, Sénégal" --region SN -o riz_dakar.csv

# Un lot de requêtes + e-mails + seulement les fiches joignables
python gmaps_leads.py -f requetes/afrique_import_export.txt -l "Dakar" --region SN \
  --emails --require any -o dakar_import.csv

# Abidjan
python gmaps_leads.py -f requetes/afrique_import_export.txt -l "Abidjan" --region CI --emails -o abidjan.csv

# Benelux : sourcing fournisseurs / exportateurs
python gmaps_leads.py -f requetes/benelux_france_sourcing.txt -l "Anvers" --region BE --emails -o anvers.csv
python gmaps_leads.py -f requetes/benelux_france_sourcing.txt -l "Rotterdam" --region NL --lang en -o rotterdam.csv

# Couverture exhaustive d'une ville : grille 3x3 (au-delà de la limite de 60 résultats)
python gmaps_leads.py -q "transitaire" --center 14.6928,-17.4467 --radius-km 15 --grid 3 \
  --region SN -o transitaires_dakar.csv
```

### Options

| Option | Effet |
|---|---|
| `-q "..."` | Requête (répétable) |
| `-f fichier.txt` | Une requête par ligne (`#` = commentaire) |
| `-l "Ville"` | Ajouté à chaque requête |
| `--region SN` | Code pays ISO : SN, CI, ML, BF, GN, CM, BE, NL, LU, FR… |
| `--lang fr` | Langue des résultats |
| `--center lat,lng --radius-km 15 --grid 3` | Découpe la zone en 9 cases, jusqu'à 60 résultats par case |
| `--pages 1..3` | 20 résultats par page (3 max, imposé par Google) |
| `--light` | Sans téléphone, site ni note : tarif Pro, moins cher, pour un simple repérage |
| `--emails` | Visite le site public de chaque entreprise (accueil + page contact) et extrait les e-mails |
| `--require phone/website/any` | Écarte les fiches sans moyen de contact |
| `--min-reviews 5` | Écarte les fiches fantômes (moins de 5 avis) |
| `--keep-closed` | Garde les établissements fermés (exclus par défaut) |
| `--json brut.json` | Export brut de l'API |
| `--dry-run` | Affiche le nombre d'appels et le coût maximum, sans rien appeler |

### Colonnes du CSV
`nom ; categorie ; adresse ; telephone ; telephone_local ; whatsapp ; site_web ; emails ; note ; nb_avis ; statut ; lat ; lng ; google_maps ; place_id ; requete`

Les doublons sont supprimés (par `place_id`) et le tri se fait par nombre d'avis décroissant : les acteurs les plus établis arrivent en tête.

---

## 3. Coûts réels (grille Google en vigueur depuis mars 2025, à vérifier sur la page tarifs Places)

Google facture **par appel** (1 appel = jusqu'à 20 fiches), pas par fiche.

| Mode | Prix / 1 000 appels | Gratuit / mois | Fiches gratuites / mois |
|---|---|---|---|
| Complet (tél., site, note) | ≈ 35 $ | 1 000 appels | jusqu'à ~20 000 |
| `--light` | ≈ 32 $ | 5 000 appels | jusqu'à ~100 000 |

Exemple : les 18 requêtes du fichier Afrique sur Dakar font 54 appels au maximum, soit environ 1 000 fiches brutes et **0 $** dans le quota gratuit (1,89 $ au-delà).
L'enrichissement e-mail (`--emails`) ne coûte rien côté Google.

---

## 4. Ce qu'il faut savoir (sans filtre)

- **E-mails** : Google n'en fournit aucun. `--emails` les récupère sur les sites publics. Compte 20 à 40 % de fiches avec e-mail en Afrique de l'Ouest (beaucoup de PME n'ont pas de site) et 50 à 70 % au Benelux.
- **En Afrique, le canal qui convertit est WhatsApp.** La colonne `whatsapp` donne un lien `wa.me` prêt à cliquer, uniquement pour les mobiles (Sénégal : 70/75/76/77/78 ; les fixes en 33 sont exclus).
- **Qualité** : Google Maps contient des fiches obsolètes. Combine `--require any` et `--min-reviews 3` pour du B2B sérieux.
- **Limite Google** : 60 résultats maximum par requête et par zone. Pour couvrir une ville entière, utilise `--grid`.
- **RGPD (Benelux, France)** : la prospection B2B est permise sur des adresses professionnelles, à condition de donner l'origine des données et un lien de désinscription dès le premier message. N'importe pas d'e-mails nominatifs (`prenom.nom@`) dans un outil d'envoi de masse sans base légale.
- **Stockage** : les conditions Google limitent la conservation des données Places (sauf le `place_id`) à un usage opérationnel. Exploite les fiches, qualifie-les et intègre-les à ton CRM après un premier contact. Ne revends pas la base brute.

---

## 5. Enchaînement recommandé

1. `--dry-run` pour vérifier le coût.
2. Extraction avec `--require any --min-reviews 3 --emails`.
3. Import du CSV dans Google Sheets (Fichier → Importer → séparateur `;`).
4. Qualification manuelle des 50 premiers (tri par `nb_avis`).
5. Séquence : WhatsApp en J0, e-mail en J+2, appel en J+5.
