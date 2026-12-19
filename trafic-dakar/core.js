// core.js — logique partagée (navigateur + Node 18+). Aucune dépendance.
// Principe : Google Routes API donne la durée "avec trafic" d'un trajet. On redemande le même trajet
// découpé en tronçons de ~2 km (points de passage posés sur le tracé, avec le cap de la route pour
// rester sur la bonne voie), ce qui donne une vitesse réelle en km/h par tronçon → couleur.

export const COULEURS = { sang: '#7f0000', rouge: '#e53935', jaune: '#fbc02d', vert: '#2e7d32', inconnu: '#9e9e9e' };
export const EMOJI = { sang: '⬛', rouge: '🔴', jaune: '🟡', vert: '🟢', inconnu: '⚪' };
export const LIBELLES = { sang: 'Bloqué < 25 km/h', rouge: 'Bouchon < 50 km/h', jaune: 'Ralenti', vert: 'Fluide', inconnu: 'Sans donnée' };

export const secondes = (d) => parseFloat(d) || 0;
export const minutes = (s) => Math.round(s / 60);

// ---------- Classement couleur ----------
// Axes rapides (vitesse libre ≥ 60 km/h : A1, VDN, N1, Corniche…) : règle km/h stricte
//   < 25 km/h rouge sang · < 50 km/h rouge · ≥ 50 mais < 80 % de la vitesse normale jaune · sinon vert.
// Rues urbaines (vitesse libre < 60, ex. Point E limité à 50) : la règle km/h les mettrait toujours
// en rouge, on juge donc par rapport à leur vitesse normale (désactivable avec strict: true).
export function classer(kmh, kmhLibre, { strict = false } = {}) {
  if (!Number.isFinite(kmh) || kmh <= 0) return 'inconnu';
  const ratio = kmhLibre > 0 ? kmh / kmhLibre : 1;
  if (strict || !(kmhLibre < 60)) {
    if (kmh < 25) return 'sang';
    if (kmh < 50) return 'rouge';
    return ratio < 0.8 ? 'jaune' : 'vert';
  }
  if (kmh < 25 && ratio < 0.5) return 'sang';
  if (ratio < 0.6) return 'rouge';
  if (ratio < 0.8) return 'jaune';
  return 'vert';
}

export const GRAVITE = { sang: 3, rouge: 1.5, jaune: 0.5, vert: 0, inconnu: 0 };
export const gravite = (a) => Object.entries(a.kmPar || {}).reduce((s, [c, km]) => s + (GRAVITE[c] || 0) * km, 0);

// ---------- Géométrie ----------
export function decoderPolyline(str = '') {
  let i = 0, lat = 0, lng = 0;
  const out = [];
  while (i < str.length) {
    for (let k = 0; k < 2; k++) {
      let b, shift = 0, res = 0;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const d = res & 1 ? ~(res >> 1) : res >> 1;
      if (k === 0) lat += d; else lng += d;
    }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

export function encoderPolyline(points) {
  let pLat = 0, pLng = 0, out = '';
  const enc = (v) => {
    v = v < 0 ? ~(v << 1) : v << 1;
    let s = '';
    while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; }
    return s + String.fromCharCode(v + 63);
  };
  for (const [la, ln] of points) {
    const a = Math.round(la * 1e5), b = Math.round(ln * 1e5);
    out += enc(a - pLat) + enc(b - pLng);
    pLat = a; pLng = b;
  }
  return out;
}

const rad = (x) => (x * Math.PI) / 180;
export function distance(a, b) {
  const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
export function cap(a, b) {
  const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
  const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
export function cumul(pts) {
  const c = [0];
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + distance(pts[i - 1], pts[i]));
  return c;
}
export function pointALaFraction(pts, f, c = cumul(pts)) {
  const cible = c[c.length - 1] * f;
  let i = 0;
  while (i < c.length - 2 && c[i + 1] < cible) i++;
  const lg = c[i + 1] - c[i] || 1;
  const t = Math.min(1, Math.max(0, (cible - c[i]) / lg));
  let j = i + 1;
  while (j < pts.length - 1 && c[j] - c[i] < 30) j++; // cap mesuré sur ≥ 30 m
  return {
    lat: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
    lng: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t,
    cap: cap(pts[i], pts[j]),
  };
}
export const pointsDeCoupe = (pts, n, c = cumul(pts)) =>
  Array.from({ length: n - 1 }, (_, k) => pointALaFraction(pts, (k + 1) / n, c));

// ---------- Google Routes API ----------
const URL_ROUTES = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const MASQUE = [
  'routes.duration', 'routes.staticDuration', 'routes.distanceMeters', 'routes.description',
  'routes.routeLabels', 'routes.polyline.encodedPolyline',
  'routes.legs.duration', 'routes.legs.staticDuration', 'routes.legs.distanceMeters',
  'routes.legs.polyline.encodedPolyline', 'routes.legs.steps.distanceMeters',
  'routes.legs.steps.navigationInstruction.instructions',
].join(',');
const RE_COORD = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/;

export function versWaypoint(x) {
  let w;
  if (typeof x === 'string') {
    const m = x.match(RE_COORD);
    w = m ? { location: { latLng: { latitude: +m[1], longitude: +m[2] } } } : { address: x };
  } else if (x.adresse) {
    w = versWaypoint(x.adresse);
  } else {
    w = { location: { latLng: { latitude: x.lat, longitude: x.lng } } };
    if (Number.isFinite(x.cap)) w.location.heading = Math.round(x.cap) % 360;
  }
  if (x.via) w.via = true;
  return w;
}

export async function calculerRoutes({ cle, origine, destination, intermediaires = [], alternatives = false, eviterPeages = false, fetchFn = globalThis.fetch }) {
  const corps = {
    origin: versWaypoint(origine),
    destination: versWaypoint(destination),
    travelMode: 'DRIVE',
    routingPreference: 'TRAFFIC_AWARE',
    computeAlternativeRoutes: alternatives && intermediaires.length === 0,
    languageCode: 'fr',
    regionCode: 'sn',
    units: 'METRIC',
  };
  if (intermediaires.length) corps.intermediates = intermediaires.map(versWaypoint);
  if (eviterPeages) corps.routeModifiers = { avoidTolls: true };
  const rep = await fetchFn(URL_ROUTES, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': cle, 'X-Goog-FieldMask': MASQUE },
    body: JSON.stringify(corps),
  });
  const json = await rep.json().catch(() => ({}));
  if (!rep.ok) throw new Error(`Routes API ${rep.status} : ${json?.error?.message || 'erreur inconnue'}`);
  return json.routes || [];
}

function libelleLeg(leg) {
  const steps = (leg.steps || []).filter((s) => s.navigationInstruction?.instructions);
  if (!steps.length) return '';
  const s = steps.reduce((a, b) => ((b.distanceMeters || 0) > (a.distanceMeters || 0) ? b : a));
  const txt = s.navigationInstruction.instructions.split('\n')[0].trim();
  const m = txt.match(/\b(?:sur|par|vers|direction)\s+(.+)$/i);
  return (m ? m[1] : txt).slice(0, 60);
}

function segmentDepuis(leg, debutKm, regles) {
  const dKm = (leg.distanceMeters || 0) / 1000;
  const t = secondes(leg.duration);
  const t0 = secondes(leg.staticDuration) || t;
  const kmh = t > 0 ? dKm / (t / 3600) : NaN;
  const kmhLibre = t0 > 0 ? dKm / (t0 / 3600) : NaN;
  return {
    debutKm, finKm: debutKm + dKm, distanceKm: dKm, duree: t, kmh, kmhLibre,
    classe: dKm < 0.05 ? 'inconnu' : classer(kmh, kmhLibre, regles),
    points: decoderPolyline(leg.polyline?.encodedPolyline || ''),
    libelle: libelleLeg(leg),
  };
}

export function kmParClasse(segments) {
  const r = {};
  for (const s of segments) r[s.classe] = (r[s.classe] || 0) + s.distanceKm;
  return r;
}

// Découpe une route en tronçons et mesure la vitesse de chacun (1 appel API).
export async function analyserRoute({ cle, route, regles = {}, fetchFn }) {
  const pts = decoderPolyline(route.polyline?.encodedPolyline || '');
  const distM = route.distanceMeters || 0;
  const n = Math.max(2, Math.min(11, Math.round(distM / ((regles.longueurSegmentKm || 2) * 1000))));
  let segments = [], ecart = null;
  if (pts.length >= 2 && distM > 1500) {
    const c = cumul(pts);
    const depart = { lat: pts[0][0], lng: pts[0][1], cap: pointALaFraction(pts, 0, c).cap };
    const arrivee = { lat: pts.at(-1)[0], lng: pts.at(-1)[1] };
    const [r] = await calculerRoutes({ cle, origine: depart, destination: arrivee, intermediaires: pointsDeCoupe(pts, n, c), fetchFn });
    if (r?.legs?.length) {
      let km = 0;
      segments = r.legs.map((leg) => { const s = segmentDepuis(leg, km, regles); km = s.finKm; return s; });
      ecart = Math.abs(km * 1000 - distM) / distM;
    }
  }
  if (!segments.length) segments = [segmentDepuis({ ...route, steps: [] }, 0, regles)];
  return {
    description: route.description || '',
    duree: secondes(route.duration),
    dureeLibre: secondes(route.staticDuration),
    distanceKm: distM / 1000,
    points: pts,
    segments,
    kmPar: kmParClasse(segments),
    ecartSegmentation: ecart, // > 0.1 = découpage approximatif (Google a dévié)
    labels: route.routeLabels || [],
  };
}

function memeRoute(a, b) {
  if (Math.abs(a.distanceMeters - b.distanceMeters) > 0.015 * a.distanceMeters) return false;
  const pa = decoderPolyline(a.polyline?.encodedPolyline), pb = decoderPolyline(b.polyline?.encodedPolyline);
  if (pa.length < 2 || pb.length < 2) return true;
  return [0.33, 0.66].every((f) => {
    const x = pointALaFraction(pa, f), y = pointALaFraction(pb, f);
    return distance([x.lat, x.lng], [y.lat, y.lng]) < 400;
  });
}

// Trajet complet : alternatives Google + variante sans péage + habituel, chacun découpé en tronçons.
// ≈ 5 à 7 appels API par analyse.
export async function analyserTrajet({ cle, trajet, regles = {}, fetchFn }) {
  const base = { cle, origine: trajet.origine, destination: trajet.destination, fetchFn };
  const [alt, sansPeage, habit] = await Promise.all([
    calculerRoutes({ ...base, alternatives: true }),
    calculerRoutes({ ...base, eviterPeages: true }).catch(() => []),
    trajet.viaHabituel?.length
      ? calculerRoutes({ ...base, intermediaires: trajet.viaHabituel.map((p) => ({ ...p, via: true })) }).catch(() => [])
      : Promise.resolve([]),
  ]);
  const candidats = [];
  const ajouter = (r, tag) => {
    if (!r) return;
    const c = candidats.find((x) => memeRoute(x.route, r));
    if (c) c.tags.push(tag); else candidats.push({ route: r, tags: [tag] });
  };
  ajouter(habit[0], 'habituel');
  alt.forEach((r, i) => ajouter(r, i === 0 ? 'google' : 'alternative'));
  sansPeage.forEach((r) => ajouter(r, 'sans-peage'));
  if (!candidats.length) return [];
  if (!candidats.some((c) => c.tags.includes('habituel'))) {
    const re = trajet.motCleHabituel ? new RegExp(trajet.motCleHabituel, 'i') : null;
    (candidats.find((c) => re && re.test(c.route.description || '')) || candidats[0]).tags.push('habituel');
  }
  candidats.sort((a, b) => b.tags.includes('habituel') - a.tags.includes('habituel'));
  const analyses = await Promise.all(candidats.slice(0, 4).map(async (c) => {
    const a = await analyserRoute({ cle, route: c.route, regles, fetchFn });
    a.tags = c.tags;
    a.habituel = c.tags.includes('habituel');
    a.nom = (a.description ? `via ${a.description}` : 'Itinéraire') + (c.tags.includes('sans-peage') && !/péage/i.test(a.description) ? ' (sans péage)' : '');
    return a;
  }));
  return analyses.sort((a, b) => a.duree - b.duree);
}

// Axe de la zone : sens "entrant" (vers Dakar) ou "sortant".
export async function analyserAxe({ cle, axe, sens = 'sortant', regles = {}, fetchFn }) {
  const entrant = sens === 'entrant';
  const via = (axe.via || []).map((a) => ({ adresse: a, via: true }));
  const [r] = await calculerRoutes({
    cle, fetchFn, eviterPeages: !!axe.eviterPeages,
    origine: entrant ? axe.peripherie : axe.centre,
    destination: entrant ? axe.centre : axe.peripherie,
    intermediaires: entrant ? via.reverse() : via,
  });
  if (!r) throw new Error(`Aucun tracé pour ${axe.nom}`);
  const a = await analyserRoute({ cle, route: r, regles, fetchFn });
  a.nom = axe.nom;
  a.sens = entrant ? 'vers Dakar' : 'sortie de Dakar';
  return a;
}

// Tronçons rouges / rouge sang fusionnés quand ils se suivent, du pire au moins grave.
export function pointsNoirs(a) {
  const out = [];
  for (const s of a.segments) {
    if (s.classe !== 'sang' && s.classe !== 'rouge') continue;
    const prev = out.at(-1);
    if (prev && Math.abs(prev.finKm - s.debutKm) < 0.01) {
      const d = prev.distanceKm + s.distanceKm, t = prev.duree + s.duree;
      Object.assign(prev, {
        finKm: s.finKm, distanceKm: d, duree: t, kmh: d / (t / 3600),
        classe: prev.classe === 'sang' || s.classe === 'sang' ? 'sang' : 'rouge',
        libelle: prev.libelle || s.libelle,
      });
    } else out.push({ ...s, points: undefined });
  }
  return out.sort((x, y) => GRAVITE[y.classe] * y.distanceKm - GRAVITE[x.classe] * x.distanceKm);
}

export function evaluerAlerte(analyses, { dureeHabituelleMin = 0, seuilRetardMin = 10, seuilGainMin = 7, kmSangMax = 1 } = {}) {
  const hab = analyses.find((a) => a.habituel) || analyses[0];
  const meilleur = analyses[0];
  const raisons = [];
  const retardMin = dureeHabituelleMin ? minutes(hab.duree) - dureeHabituelleMin : 0;
  if (dureeHabituelleMin && retardMin >= seuilRetardMin) raisons.push(`+${retardMin} min sur ton itinéraire habituel`);
  const kmSang = hab.kmPar.sang || 0;
  if (kmSang >= kmSangMax) raisons.push(`${kmSang.toFixed(1)} km bloqués (< 25 km/h) sur l'habituel`);
  const gainMin = minutes(hab.duree - meilleur.duree);
  if (meilleur !== hab && gainMin >= seuilGainMin) raisons.push(`${meilleur.nom} fait gagner ${gainMin} min`);
  return { declenchee: raisons.length > 0, raisons, habituel: hab, meilleur, retardMin, gainMin };
}

const coord = (x) => (typeof x === 'string' ? x : `${x.lat},${x.lng}`);
export function lienGoogleMaps(origine, destination, analyse) {
  const u = new URL('https://www.google.com/maps/dir/');
  u.searchParams.set('api', '1');
  u.searchParams.set('origin', coord(origine));
  u.searchParams.set('destination', coord(destination));
  u.searchParams.set('travelmode', 'driving');
  if (analyse && !analyse.tags?.includes('google') && analyse.points?.length > 2) {
    const c = cumul(analyse.points);
    u.searchParams.set('waypoints', [0.33, 0.66].map((f) => {
      const p = pointALaFraction(analyse.points, f, c);
      return `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
    }).join('|'));
  }
  return u.toString();
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const bandeau = (a) => a.segments.map((s) => EMOJI[s.classe]).join('');

// Message Telegram (parse_mode HTML)
export function formaterMessage(trajet, analyses, alerte, maintenant = new Date()) {
  const h = maintenant.toISOString().slice(11, 16);
  const { habituel: hab, meilleur } = alerte;
  const L = [];
  L.push(`🚦 <b>${esc(trajet.libelle || 'Trajet')}</b> — ${h} (départ ${esc(trajet.heureDepart || '')})`);
  L.push(alerte.declenchee ? `⚠️ <b>ALERTE</b> : ${esc(alerte.raisons.join(' · '))}` : '✅ RAS : trafic normal sur ton itinéraire habituel');
  L.push('');
  L.push(`<b>Habituel</b> ${esc(hab.nom)} : <b>${minutes(hab.duree)} min</b> (normal ${trajet.dureeHabituelleMin} · fluide ${minutes(hab.dureeLibre)})`);
  L.push(bandeau(hab));
  const noirs = pointsNoirs(hab).slice(0, 3);
  for (const p of noirs) L.push(`${EMOJI[p.classe]} km ${p.debutKm.toFixed(0)}–${p.finKm.toFixed(0)}${p.libelle ? ' · ' + esc(p.libelle) : ''} : ${Math.round(p.kmh)} km/h`);
  if (meilleur !== hab) {
    L.push('');
    L.push(`🏁 <b>Meilleur</b> ${esc(meilleur.nom)} : <b>${minutes(meilleur.duree)} min</b> (${alerte.gainMin > 0 ? '−' + alerte.gainMin : '±0'} min)`);
    L.push(bandeau(meilleur));
  }
  const autres = analyses.filter((a) => a !== hab && a !== meilleur);
  if (autres.length) {
    L.push('');
    for (const a of autres) L.push(`• ${esc(a.nom)} : ${minutes(a.duree)} min ${bandeau(a)}`);
  }
  L.push('');
  L.push(`👉 <a href="${esc(lienGoogleMaps(trajet.origine, trajet.destination, meilleur))}">Lancer le meilleur itinéraire dans Google Maps</a>`);
  L.push('⬛ &lt;25 km/h · 🔴 &lt;50 km/h · 🟡 ralenti · 🟢 fluide');
  return L.join('\n');
}
