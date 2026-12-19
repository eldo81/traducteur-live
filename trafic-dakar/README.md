# Trafic Dakar : bouchons en km/h + alertes avant départ

Deux briques :

1. **App web installable (PWA)** `index.html` : carte Google, ton trajet Matin (🏠→🏢) / Soir (🏢→🏠), 2 à 4 itinéraires classés du plus rapide au plus lent, chaque tronçon de ~2 km coloré selon sa vitesse réelle. Le mode **Zone 50 km** scanne 7 grands axes (A1, N1, VDN, Corniche, Seydina Limamou Laye, Niayes, Point E–Yoff) et affiche la couche trafic Google sur tout le cercle.
2. **Alertes Telegram** `check.mjs` + `.github/workflows/alertes-trafic.yml` : à 05:10 / 05:35 et 17:10 / 17:35 (heure de Dakar), envoie le meilleur itinéraire, les points noirs de ton habituel et un lien qui ouvre la navigation Google Maps.

## Code couleur

| Couleur | Axe rapide (vitesse normale ≥ 60 km/h) | Rue urbaine (vitesse normale < 60) |
|---|---|---|
| ⬛ Rouge sang | < 25 km/h | < 25 km/h et < 50 % de la normale |
| 🔴 Rouge | 25–50 km/h | < 60 % de la normale |
| 🟡 Jaune | ≥ 50 km/h mais < 80 % de la normale | 60–80 % |
| 🟢 Vert | ≥ 50 km/h et ≥ 80 % de la normale | ≥ 80 % |

Le seuil de 50 km/h brut mettrait toujours en rouge les rues limitées à 50 (Point E, Fann). Pour appliquer la règle km/h partout : `regles.strict: true` (ou la case dans ⚙︎).

## Comment la vitesse est mesurée

Google ne fournit pas de km/h par rue. L'app recalcule chaque itinéraire avec 10 points de passage posés sur le tracé, orientés dans le sens de la route pour ne pas basculer sur l'autre voie de l'A1. Google renvoie alors la durée avec trafic de chaque tronçon : distance ÷ durée = km/h réel. La résolution est d'environ 2 km. Une étiquette « mesure approximative » s'affiche si Google s'écarte de plus de 10 % du tracé.

## Mise en service (environ 30 min)

### 1. Google Cloud (carte bancaire obligatoire, coût réel ≈ 0 €)
1. https://console.cloud.google.com : crée un projet, puis Facturation : associe un compte.
2. « API et services » : active **Routes API** et **Maps JavaScript API**.
3. Identifiants : crée **2 clés** :
   - **Clé web** : restriction « Sites web » = l'URL où tu héberges l'app (ex. `https://tonpseudo.github.io/*`), APIs = Routes API + Maps JavaScript API.
   - **Clé serveur** (alertes) : restriction API = Routes API uniquement.
4. Quotas : plafonne Routes API à 300 requêtes/jour. C'est ton filet de sécurité contre une facture.

### 2. Bot Telegram
1. Dans Telegram : `@BotFather` → `/newbot` → note le **token**.
2. Envoie « salut » à ton bot, puis ouvre `https://api.telegram.org/bot<TOKEN>/getUpdates` : ton **chat_id** est dans `"chat":{"id":…}`.

### 3. Dépôt GitHub dédié
1. Mets le contenu de ce dossier à la **racine** d'un dépôt dédié (le workflow ne se déclenche qu'à la racine, sur la branche par défaut).
2. Settings → Secrets and variables → Actions → ajoute :
   - `GOOGLE_ROUTES_KEY` = clé serveur
   - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`
   - `DOMICILE`, `TRAVAIL` = coordonnées exactes `14.xxxxx,-17.xxxxx` (elles restent hors du code)
3. Actions → « Alertes trafic Dakar » → **Run workflow** pour tester tout de suite.

### 4. Héberger l'app
- Dépôt public : Settings → Pages → branche `main` / racine. URL : `https://<pseudo>.github.io/<depot>/`.
- Dépôt privé (recommandé) : Cloudflare Pages ou Netlify (gratuits), en connectant le dépôt.
- Sur Android : ouvre l'URL dans Chrome, menu ⋮, « Ajouter à l'écran d'accueil ». Dans ⚙︎ : colle la clé web, puis 📍 pour enregistrer domicile et travail par GPS.

### 5. Fixer l'itinéraire habituel
Par défaut, l'habituel est la route dont la description Google contient « péage » ou « A1 ». Pour le figer : dans l'app, touche **⭐ Mon habituel** sur la bonne carte. Les 3 points sont copiés : colle-les dans `config.js` → `trajets.matin.viaHabituel` (et `soir`) pour que les alertes utilisent le même tracé.

## Coûts (tarifs Google Maps Platform 2025, à vérifier dans la console)

| Usage | Appels / mois | Coût |
|---|---|---|
| Alertes : 4 passages/jour × ~5 appels | ~500 | 0 € (5 000 gratuits/mois, palier Pro) |
| App : 6 consultations/jour × ~5 appels | ~900 | 0 € |
| Zone 50 km : 2 scans/jour × 14 appels | ~850 | 0 € |
| Chargements de carte | ~250 | 0 € (10 000 gratuits) |

Au-delà : environ 10 $ / 1 000 appels Routes. L'actualisation auto (10 min) ne tourne que quand l'app est à l'écran.

## Limites
- **Données Google à Dakar** : bonnes sur A1, VDN, N1 et Corniche (beaucoup de téléphones Android), faibles sur les petites rues et les pistes de banlieue.
- **Cron GitHub** : retards possibles de 5 à 20 min aux heures pleines, d'où 2 passages par créneau. Pour une heure précise à la minute, il faut un planificateur dédié (n8n, cron sur un VPS).
- Le lien « Naviguer » d'un itinéraire alternatif ajoute 2 points de passage pour forcer Google Maps à le suivre.
- Les axes de `config.js` sont définis par des noms de lieux. Si Google trace un axe par une autre route, remplace les adresses par des coordonnées `"lat,lng"`.

## Tests
`node test.mjs` : tests hors ligne avec une fausse API Google (couleurs, découpe, alertes, message Telegram).
`GOOGLE_ROUTES_KEY=… node check.mjs --trajet=matin --dry` : vraie analyse, sans envoi Telegram.
