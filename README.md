# Traducteur Live — interprète vocal multilingue

Application web (PWA) d'interprétation simultanée pour les appels WhatsApp, Zoom, Teams ou Meet. Elle tourne sur un **2ᵉ appareil** posé à côté du haut-parleur du téléphone d'appel : Android empêche une app de capter l'audio d'un appel en cours sur le même téléphone.

Moteur : **OpenAI Realtime API en WebRTC** (audio → audio en direct, sans serveur intermédiaire). Code HTML/CSS/JS vanilla, aucun build.

| Mode | Ce que l'app fait |
|---|---|
| **Écoute** (EN → FR) | Capte l'interlocuteur et affiche les sous-titres français en gros. Lecture vocale FR en option (pour des écouteurs). |
| **Parle** (FR → EN) | Vous parlez français, l'app **prononce** la traduction anglaise à voix haute ; le téléphone d'appel la transmet. |
| **Auto** | Détecte la langue de chaque phrase et traduit dans l'autre sens. L'anglais est toujours prononcé ; le français seulement si l'option « Lire la traduction française » est activée. |
| **Anti-écho** | Le micro est coupé pendant que l'app parle (half-duplex), pour qu'elle ne retraduise pas sa propre voix. |


## Nouveautés v1.8 — ce qui manque à Transync AI et aux traducteurs d'appels grand public

| Point faible courant | Réponse de Traducteur Live |
|---|---|
| Abonnement mensuel et minutes plafonnées | Paiement à l'usage sur votre propre clé OpenAI, sans abonnement ni quota de minutes. Le compteur `in · out · min` suit la session. |
| Noms propres, produits et jargon mal traduits | **Glossaire personnel** (Réglages) : `terme = traduction` impose une traduction, un nom seul est conservé tel quel. Il est injecté dans les consignes de l'interprète et dans la transcription. Le vocabulaire commercial (Incoterms, L/C, BL, FCFA…) est intégré d'office. |
| L'interlocuteur entend votre langue puis la traduction (mode haut-parleur) | **Taper au lieu de parler** : saisissez la phrase dans la barre au-dessus des modes ; seule la traduction est prononcée. Recommandé pour les prix, quantités et références : zéro erreur de reconnaissance vocale. |
| Réponses lentes pour les phrases répétitives | **Phrases rapides ⚡** : un appui suffit (annonce de l'interprète, « répétez plus lentement », « envoyez l'offre par e-mail »…). Liste personnalisable dans les Réglages. |
| Compte rendu générique, rien d'exploitable | **Compte rendu IA** orienté affaires : résumé, chiffres et conditions (prix, Incoterms, délais, paiement), décisions, actions qui/quoi/quand, risques, **incohérences de chiffres entre l'original et la traduction**, plus un e-mail de suivi rédigé dans la langue de l'interlocuteur. |
| Données d'appel stockées sur les serveurs de l'éditeur | Aucun serveur intermédiaire : l'audio va directement à OpenAI, et l'historique reste dans votre navigateur. |
| EN ⇄ FR seulement (version précédente) | **12 langues** combinables : français, anglais, espagnol, portugais, allemand, néerlandais, italien, arabe, chinois mandarin, russe, turc, japonais. Le changement s'applique à chaud, même en cours d'appel. |

**Compte rendu** : bouton *Compte rendu IA* dans la barre de l'historique → *Générer*. Par défaut, seul le dernier appel est résumé (échanges espacés de moins de 20 min) ; cochez *Tout l'historique* pour tout inclure. Le modèle (par défaut `gpt-5-mini`) se règle dans les Réglages ; s'il est refusé, l'app essaie `gpt-4.1-mini` puis `gpt-4o-mini`. Coût : quelques centimes par compte rendu.

**Limites à connaître**
- La qualité dépend du modèle OpenAI pour chaque langue : excellente en anglais, espagnol, portugais, allemand, néerlandais et italien ; bonne en arabe standard, chinois et russe ; les dialectes (darija, wolof) ne sont pas pris en charge de façon fiable.
- En mode Auto, la langue de chaque phrase est devinée parmi les deux langues de la paire. Avec deux langues proches (espagnol/portugais), préférez les modes Écoute et Parle.
- L'extension Chrome (`extension/`) reste en anglais ⇄ français.

---

### v1.9.3 — Réglage automatique
- Bouton **⚡ Réglage automatique** : choisit et enregistre les 4 périphériques (casque Bluetooth « Hands-Free » en priorité, jamais un câble ni « Voice Changer »).
- **Branchement à chaud** : le casque Bluetooth est adopté dès qu'il se connecte, même pendant une traduction (relance automatique).
- **Profils WhatsApp Desktop / Teams / Meet / Zoom** : affiche les noms exacts des câbles à régler une seule fois dans l'application d'appel.

## 1. Activer GitHub Pages

1. Sur GitHub, ouvrez le dépôt `traducteur-live` → **Settings** → **Pages**.
2. **Source** : *Deploy from a branch*.
3. **Branch** : `main`, dossier **`/ (root)`** → **Save**.
4. Après 1 à 2 minutes, l'URL apparaît en haut de la page :
   `https://eldo81.github.io/traducteur-live/`

Le HTTPS est obligatoire pour le micro : GitHub Pages le fournit d'office.

> Dépôt privé : GitHub Pages sur un dépôt privé exige un compte GitHub Pro, Team ou Enterprise, et le site publié reste public. Sinon, passez le dépôt en public. Aucun secret n'est dans le code : la clé API reste uniquement dans votre navigateur.

## 2. Créer la clé API OpenAI et plafonner le budget

1. Allez sur **platform.openai.com** → connectez-vous.
2. **Settings → Billing** : ajoutez un moyen de paiement et créditez le compte (ex. 10 $). Mettez **Auto recharge sur OFF**. C'est le **seul vrai plafond** : la dépense ne peut pas dépasser le crédit prépayé.
3. Créez un **projet dédié** (*Projects → Create project*, ex. « traducteur »).
4. Dans ce projet, **Limits** : fixez un budget mensuel (ex. 20 $) et un seuil d'alerte e-mail (ex. 10 $). Ces budgets servent d'alertes ou de limites souples et peuvent réagir avec retard : ne comptez pas uniquement sur eux. Si l'option existe, n'autorisez que les modèles `gpt-realtime-*` et `gpt-*transcribe`.
5. **API keys → Create new secret key**, choisissez ce projet. *Permissions* : le plus simple est **All**. En **Restricted**, activez au minimum *Models : Read* et l'accès en écriture aux capacités de modèle / Realtime (les intitulés changent selon les versions de la console). Le bouton « Tester la clé » appelle `/models` : il échoue sans *Models : Read*, même si la traduction fonctionnerait.
6. Copiez la clé (`sk-proj-…`). Elle ne s'affiche qu'une fois.

**Coûts indicatifs** (estimations, à vérifier sur la page *Pricing* d'OpenAI) :

| Modèle | Ordre de grandeur |
|---|---|
| `gpt-realtime-2` (par défaut) | ~0,05 à 0,15 $ par minute d'appel traduit |
| `gpt-realtime-2.1-mini` | Plusieurs fois moins cher, un peu moins précis sur les termes techniques |
| Mode Écoute sans voix | Nettement moins cher (sortie en texte seul) |

Base de calcul approximative : l'audio est facturé environ 600 tokens par minute en entrée et environ 1 200 tokens par minute en sortie.

> `gpt-realtime` et `gpt-realtime-mini` (2025) sont **obsolètes** : OpenAI les arrête le 20/01/2027. Les anciens modèles de transcription (`gpt-4o-*-transcribe`, `whisper-1`) s'arrêtent le 26/02/2027. L'app utilise par défaut leurs remplaçants, `gpt-realtime-2` et `gpt-live-transcribe`.

Le compteur de tokens en haut de l'historique (`in · out · min`) suit la consommation de la session. L'app ne garde que les 10 derniers éléments de contexte côté serveur, ce qui empêche le coût par phrase de grimper sur un long appel.

**Sécurité de la clé** : elle est stockée dans le `localStorage` du navigateur et n'est envoyée qu'à `api.openai.com`. Ne prêtez pas l'appareil déverrouillé. En cas de perte de l'appareil, révoquez la clé sur platform.openai.com → API keys.

## 3. Installer l'app sur le téléphone (Android)

1. Sur le 2ᵉ appareil, ouvrez **Chrome** → `https://eldo81.github.io/traducteur-live/`.
2. Menu **⋮** → **Installer l'application** (ou « Ajouter à l'écran d'accueil »).
3. Lancez l'app depuis l'icône **EN/FR**.
4. Au premier lancement, l'écran **Réglages** s'ouvre : collez la clé API, cliquez sur **Tester la clé** puis **Enregistrer**.
5. À la première pression sur un mode, autorisez l'accès au **micro**. Si le micro reste bloqué dans l'app installée, vérifiez aussi Paramètres Android → Applications → Chrome → Autorisations → Micro.
6. Le 2ᵉ appareil a besoin de données mobiles ou de Wi-Fi pendant tout l'appel. Une coupure de plus de 5 s déclenche une reconnexion automatique.

Sur iPhone ou iPad : Safari → Partager → *Sur l'écran d'accueil*. Sur PC : Chrome ou Edge, icône d'installation dans la barre d'adresse.

## 4. Mode d'emploi pendant un appel

**Installation physique**
- Téléphone d'appel : **haut-parleur activé**, volume aux ¾.
- Appareil traducteur posé **à 10–30 cm** du haut-parleur, micro tourné vers lui.
- Pièce calme. Évitez la ventilation et les bruits de clavier.

**Pendant l'appel**
1. Votre interlocuteur parle anglais → appuyez sur **Écoute** et lisez les sous-titres français.
2. Pour répondre → appuyez sur **Parle**, dites une phrase en français, puis **faites une pause d'environ une demi-seconde**. L'app la prononce en anglais ; le téléphone d'appel la transmet. Le micro de l'app est coupé pendant qu'elle parle (voyant rouge).
   ⚠️ Votre interlocuteur entend d'abord votre phrase en français, puis la version anglaise, car le téléphone d'appel capte les deux. Prévenez-le en début d'appel : *« I'm using a live interpreter, you'll hear French first, then English. »*
3. Pour une conversation fluide sans toucher l'écran → **Auto**.
4. Le passage d'un mode à l'autre est instantané, sans reconnexion.
5. Fin d'appel → **Stop** (coupe le micro, la connexion et la facturation), puis **Exporter .txt** pour archiver l'échange.

**Conseils pour réduire la latence et les erreurs**
- Phrases courtes, une idée par phrase. Marquez une pause nette entre deux phrases.
- Annoncez les chiffres clairement : « deux cent mille dollars, FOB Dakar ».
- Si l'app coupe vos phrases trop tôt : Réglages → Réactivité → **Standard** ou **Sémantique**.
- Si l'app retraduit sa propre voix : éloignez un peu l'appareil, baissez le volume de l'app et vérifiez que l'option **Anti-écho** est cochée. Un filtre supprime aussi automatiquement toute « traduction » qui répète ce que l'app vient de dire.
- Avec des **écouteurs** sur l'appareil traducteur : cochez « Lire la traduction française » et décochez **Anti-écho** pour ne plus couper le micro.
- Le modèle par défaut est `gpt-realtime-2`, pour la meilleure qualité. Si OpenAI refuse le modèle choisi, l'app bascule seule sur le suivant disponible. Pour les appels courants, `gpt-realtime-2.1-mini` coûte bien moins cher.

**Indicateurs**
- Pastille verte : connecté. Jaune clignotante : connexion en cours. Rouge : erreur (le message s'affiche en bas).
- Icône micro : jauge verte = niveau capté, rouge = micro coupé (l'app parle).
- L'écran reste allumé tant qu'un mode est actif (Wake Lock).

## 4 bis. Mode Écouteurs + PC (discret, pour les appels d'affaires)

L'appel (WhatsApp Desktop, Zoom, Teams, Meet) et le traducteur tournent sur le **même PC**, dans Chrome ou Edge. Deux câbles audio virtuels gratuits relient les deux. Le résultat :
- vous entendez la traduction française dans vos écouteurs Bluetooth, avec si vous voulez la voix originale en fond ;
- votre interlocuteur n'entend **que l'anglais**, jamais votre français ;
- les deux sens fonctionnent en même temps, sans haut-parleur ni écho.

Activation : Réglages → **Sortie audio → Écouteurs + PC** → *Détecter les périphériques audio* → choisissez les 4 périphériques → Enregistrer. Guide complet d'installation des câbles (VB-CABLE sous Windows, BlackHole sur Mac) : [casque.html](casque.html), accessible aussi depuis les Réglages.

Ce mode ne fonctionne pas sur téléphone : Chrome sur Android ne permet pas de choisir la sortie audio.

## 4 ter. Extension Chrome pour Meet, Teams et Zoom (sans câble)

Si vous ne pouvez rien installer d'autre sur le PC, l'extension **Interprète Live** fait tout dans le navigateur. Elle remplace le micro de Meet par la traduction anglaise, et traduit la voix de l'interlocuteur en français dans vos écouteurs. Pas de pilote, pas de droits administrateur.

Installation et mode d'emploi : [extension.html](extension.html). Téléchargement : [interprete-live-extension.zip](interprete-live-extension.zip). Code source dans `extension/` ; après une modification, lancez `python3 extension/build.py` pour régénérer `main.js` et le zip.


## 4 quater. Oreillettes Bluetooth de traduction (JM19, etc.) — face à face, Android

Pour une rencontre en personne : fournisseur, client, salon, voyage. Les oreillettes JM19 vendues avec l'app *TransKit* sont des oreillettes Bluetooth standard : la traduction se fait dans l'application du téléphone, pas dans les oreillettes. Traducteur Live les utilise donc **sans rien modifier**. Elles restent 100 % fonctionnelles avec TransKit. Il suffit de ne pas lancer les deux applications en même temps, car elles se disputeraient le micro.

Activation : Réglages → **Sortie audio → Oreillettes Bluetooth** → Enregistrer → **Auto**.

| Disposition | Fonctionnement | Coût |
|---|---|---|
| **Je porte les oreillettes** (par défaut) | Vous entendez la traduction dans votre langue. L'interlocuteur lit la traduction de vos phrases **à l'écran, affichée à l'envers** pour qu'il la lise en face de vous. | ≈ 1 session audio + 1 session texte |
| **Une oreillette chacun** | Gauche pour vous, droite pour lui (ou l'inverse). Chacun entend uniquement sa langue. | ≈ 2 sessions audio |

- **Micro** : posez le téléphone à plat entre vous deux et choisissez son micro. Le micro d'une oreillette capte mal la personne d'en face, et Android passe alors souvent les oreillettes en son mono : les deux langues arrivent dans les deux oreilles.
- **Test gauche / droite** : 2 bips graves dans votre oreillette, puis 2 aigus dans l'autre. Si tout sonne des deux côtés, Android est en mono : changez de micro.
- **Commandes tactiles** : 1 appui = pause, 2 appuis = « Pouvez-vous répéter plus lentement ? » prononcé traduit (2ᵉ phrase rapide), 3 appuis = Stop. Selon le modèle, la correspondance peut varier : le bouton *Test des appuis* affiche la commande reçue. Elles ne fonctionnent que si l'écran de Traducteur Live est ouvert.
- Ce mode ne traduit **pas** les appels WhatsApp passés sur le même téléphone, car Android réserve le micro à l'appel. Pour les appels, voir le mode Écouteurs + PC (§ 4 bis).

## 5. Réglages disponibles

| Réglage | Effet |
|---|---|
| Clé API | Stockée localement, testable (liste les modèles realtime accessibles). |
| Modèle | `gpt-realtime-2` (par défaut), `gpt-realtime-2.1-mini`, `gpt-realtime-2.1`, `gpt-realtime-1.5`, les modèles obsolètes, ou un nom personnalisé. Appliqué à la prochaine connexion. |
| Voix | Par défaut `cedar`, une voix d'homme grave. Le genre est indiqué dans la liste. Un changement pendant une session reconnecte l'app automatiquement. |
| Accent | **Africain francophone, Sénégal** (par défaut), africain anglophone (Nigeria / Ghana) ou neutre. C'est une consigne donnée au modèle : l'accent est crédible mais pas parfait, et le contenu traduit ne change pas. |
| Vitesse | Débit de la voix (0,8 à 1,4). |
| Taille du texte | 18 à 64 px pour les sous-titres. |
| Réactivité | Durée de silence qui déclenche la traduction d'un segment : 350 ms, 600 ms ou détection sémantique. |
| Transcription | Affiche le texte original : `gpt-live-transcribe` (temps réel, par défaut), `gpt-transcribe` (plus précis) ou désactivée. Les deux premiers reçoivent une liste de termes commerciaux (Incoterms, L/C, BL, FCFA…) pour mieux les reconnaître. |
| Lecture FR | Lit à voix haute la traduction française (Écoute et Auto). |
| Anti-écho | Coupe le micro pendant que l'app parle. |
| Ma langue / Interlocuteur | Paire de langues parmi 12. Appliquée à chaud. |
| Glossaire personnel | Une ligne par terme : `terme = traduction` ou nom à garder tel quel (80 lignes max). |
| Phrases rapides | Une phrase par ligne, dans votre langue. Vide = liste par défaut. |
| Modèle du compte rendu | `gpt-5-mini` par défaut, avec repli automatique. |

## 6. Structure du dépôt

```
index.html      Interface (3 modes, Stop, historique, réglages)
style.css       Thème sombre, mobile d'abord
app.js          Moteur : WebRTC Realtime, modes, anti-écho, historique, export, Wake Lock
headset.js      Moteur à deux canaux : mode Écouteurs + PC et mode Oreillettes Bluetooth (face à face)
buttons.js      Commandes tactiles des oreillettes (Media Session)
casque.html     Guide d'installation des câbles audio virtuels
sw.js           Service worker (cache de l'interface ; l'API n'est jamais mise en cache)
manifest.json   Manifeste PWA (installable)
icons/          Icônes de l'application
.nojekyll       Désactive le traitement Jekyll de GitHub Pages
```

Après une modification du code, incrémentez `VERSION` dans `sw.js` (actuellement `tl-v1.9.4`) pour que les appareils déjà installés récupèrent la nouvelle version.

## 7. Dépannage

| Symptôme | Solution |
|---|---|
| « Clé API refusée (401) » | Clé erronée ou révoquée, ou permissions *Restricted* trop limitées → passez la clé sur *All*. |
| « HTTP 404 / model not found » | Le modèle choisi n'est pas accessible avec votre compte. Testez la clé pour voir la liste, ou choisissez `gpt-realtime`. |
| « Quota ou budget atteint (429) » | Si le message parle de `insufficient_quota` : le crédit ou le budget est épuisé → Billing / Limits. Sinon, c'est une limite de débit : attendez quelques secondes et relancez. |
| Pas de son en mode Parle | Volume média de l'appareil traducteur, mode silencieux, ou Bluetooth connecté ailleurs. |
| Le micro ne démarre pas | Autorisez le micro : Chrome → ⋮ → Paramètres → Paramètres des sites → Micro. |
| L'app traduit dans la mauvaise langue | En Écoute ou Parle, la langue est forcée. La transcription de la phrase d'origine peut alors être erronée, mais pas la traduction. En Auto, parlez une phrase complète avant de faire une pause. |
| Aucune traduction pendant un appel | 1) Le traducteur doit tourner sur un **2ᵉ appareil** : sur le téléphone de l'appel, Android réserve le micro à WhatsApp. 2) Posez le 2ᵉ appareil **à 10–30 cm** du téléphone d'appel, volume média au maximum. 3) Regardez l'historique : s'il se remplit, la traduction fonctionne et c'est le téléphone d'appel qui ne capte pas la voix ; s'il reste vide, le micro du traducteur n'entend pas la source. |
| Source sans pause (TV, conférence) | L'app force une traduction toutes les 6 s de parole continue. Pour regarder un programme en anglais, utilisez **Écoute**, qui affiche des sous-titres sans couper le micro. |
| L'écran s'éteint | Le Wake Lock exige que l'app reste au premier plan. Sinon, augmentez la mise en veille Android. |

## Technique (résumé)

1. `getUserMedia` avec annulation d'écho, réduction de bruit et contrôle de gain du navigateur, plus la réduction de bruit `far_field` d'OpenAI.
2. `POST /v1/realtime/client_secrets` (clé API) → clé éphémère avec la configuration de session (instructions d'interprète, VAD, transcription, voix).
3. `RTCPeerConnection` + data channel `oai-events`. L'offre SDP part vers `POST /v1/realtime/calls` (clé éphémère). En secours, envoi multipart `sdp` + `session` avec la clé API.
4. VAD serveur avec `silence_duration_ms` de 350 ms par défaut : chaque segment court est traduit sans attendre la fin des longues phrases.
5. Anti-écho : les événements WebRTC `output_audio_buffer.started` / `stopped` coupent puis rétablissent la piste micro (`track.enabled`), avec une traîne de 600 ms et une sécurité de 2 min. Un filtre logiciel supprime en plus toute réponse qui reprend à 80 % ou plus les mots d'une phrase prononcée dans les 20 dernières secondes.
7. Garde-fou « rien à traduire » : si le modèle commence sa réponse par le marqueur `·`, l'app l'annule et coupe le son, pour que ce marqueur ne soit jamais prononcé.
8. Modèles `gpt-realtime-2.x` : effort de raisonnement réglé sur `minimal` pour limiter la latence. Si l'API refuse ce réglage, l'app relance la connexion sans lui.
6. En mode Écoute sans voix, la sortie est en texte seul (`output_modalities: ["text"]`) : c'est plus rapide et moins cher.

---

## Radar B2B — application de prospection B2B (`/prospect/`)

Deuxième app du dépôt, indépendante du traducteur. Vous tapez des **mots-clés** + une **zone**, l'app trouve des entreprises cibles avec coordonnées, les range dans un pipeline et rédige vos messages.

**URL** : `https://eldo81.github.io/traducteur-live/prospect/` → Chrome Android → menu ⋮ → **Installer l'application**.

| Onglet | Fonction |
|---|---|
| **Rechercher** | Mots-clés (plusieurs séparés par virgule), zone, cible (acheteurs, fournisseurs, distributeurs, partenaires, donneurs d'ordre publics), 10/20/30 résultats. Liens directs Google Maps, LinkedIn, Kompass, Europages, Go Africa Online, Alibaba. |
| **Leads** | Fiches avec score 0-100, décideur, e-mail, téléphone. Boutons Appeler, WhatsApp, E-mail, Message IA (e-mail + WhatsApp + relance J+4), LinkedIn, source. Statuts : Nouveau → Contacté → A répondu → RDV/devis → Client / Perdu. Favoris, notes, filtres, export CSV (Excel, séparateur `;`). |
| **Veilles** | Recherches enregistrées, relance en 1 tap : les entreprises déjà connues sont exclues, seuls les nouveaux leads s'ajoutent. |
| **Réglages** | Clé OpenAI (reprise automatiquement du Traducteur si déjà saisie), modèle, profil expéditeur et offre (utilisés pour les messages), sauvegarde/restauration JSON. |

**Sources** :
- **IA + recherche web** : OpenAI Responses API avec l'outil `web_search`. Consigne stricte : aucun contact inventé, URL source obligatoire. 30 à 120 s par recherche. Coût indicatif avec `gpt-5-mini` : quelques centimes par recherche (à vérifier sur la page Pricing d'OpenAI).
- **OpenStreetMap** : gratuit, sans clé ; couvre surtout les établissements physiques (boutiques, usines, entrepôts), rarement les e-mails.

**Limites** : données stockées sur le téléphone uniquement (exportez le CSV ou la sauvegarde JSON). Vérifiez toujours un contact via le lien « Source » avant un envoi important. Pas de scraping LinkedIn (interdit par leurs CGU) : l'app ouvre la recherche LinkedIn pré-remplie.

**APK installable / Play Store** : sur pwabuilder.com, collez l'URL ci-dessus → *Package for stores* → Android. Vous obtenez un APK/AAB signé qui enveloppe la PWA (Trusted Web Activity).
