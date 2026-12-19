// Tests hors-ligne : node test.mjs  (simule Google Routes API, aucune clé requise)
import assert from 'node:assert/strict';
import CONFIG from './config.js';
import { classer, decoderPolyline, encoderPolyline, pointsDeCoupe, cumul, analyserTrajet, analyserAxe,
  evaluerAlerte, formaterMessage, pointsNoirs, lienGoogleMaps, versWaypoint } from './core.js';

// 1. Couleurs
assert.equal(classer(18, 90), 'sang');
assert.equal(classer(40, 90), 'rouge');
assert.equal(classer(60, 90), 'jaune');
assert.equal(classer(85, 90), 'vert');
assert.equal(classer(38, 42), 'vert', 'rue urbaine fluide');
assert.equal(classer(38, 42, { strict: true }), 'rouge', 'mode strict');
assert.equal(classer(10, 40), 'sang');
assert.equal(classer(NaN, 40), 'inconnu');

// 2. Polyline aller-retour + découpe
const trace = Array.from({ length: 60 }, (_, i) => [14.795 - i * 0.0017, -17.335 - i * 0.0021]); // Malika → Point E approx.
const enc = encoderPolyline(trace);
const dec = decoderPolyline(enc);
assert.ok(dec.every((p, i) => Math.abs(p[0] - trace[i][0]) < 1e-5 && Math.abs(p[1] - trace[i][1]) < 1e-5));
const c = cumul(dec);
const coupe = pointsDeCoupe(dec, 10, c);
assert.equal(coupe.length, 9);
assert.ok(coupe.every((p) => p.cap > 200 && p.cap < 250), 'cap sud-ouest');
assert.deepEqual(versWaypoint('14.69,-17.46'), { location: { latLng: { latitude: 14.69, longitude: -17.46 } } });
assert.deepEqual(versWaypoint({ adresse: 'Corniche Ouest, Dakar', via: true }), { address: 'Corniche Ouest, Dakar', via: true });

// 3. Fausse API : route A1 (habituel) bouchonnée au milieu, route sans péage plus rapide
const totalKm = c.at(-1) / 1000;
const decalee = trace.map(([a, b]) => [a + 0.01, b]);
let appels = 0;
const fauxFetch = async (url, { body, headers }) => {
  appels++;
  assert.ok(headers['X-Goog-FieldMask'].includes('routes.legs.duration'));
  const q = JSON.parse(body);
  const route = (pts, desc, minutesTrafic, minutesLibre) => ({
    description: desc, distanceMeters: Math.round(cumul(pts).at(-1)), duration: `${minutesTrafic * 60}s`,
    staticDuration: `${minutesLibre * 60}s`, polyline: { encodedPolyline: encoderPolyline(pts) }, routeLabels: ['DEFAULT_ROUTE'],
  });
  if (q.intermediates?.some((w) => w.location?.heading !== undefined)) { // appel de découpe
    const n = q.intermediates.length + 1, dM = (totalKm * 1000) / n;
    return { ok: true, json: async () => ({ routes: [{ legs: Array.from({ length: n }, (_, i) => {
      const kmh = i >= 4 && i <= 5 ? 15 : i === 6 ? 40 : 80; // km 9-14 bloqué, puis bouchon
      return { distanceMeters: dM, duration: `${Math.round(dM / (kmh / 3.6))}s`, staticDuration: `${Math.round(dM / (85 / 3.6))}s`,
        polyline: { encodedPolyline: encoderPolyline([[0, 0], [0.001, 0.001]]) },
        steps: [{ distanceMeters: dM, navigationInstruction: { instructions: 'Continuer sur Autoroute à péage Dakar-Diamniadio' } }] };
    }) }] }) };
  }
  if (q.routeModifiers?.avoidTolls) return { ok: true, json: async () => ({ routes: [route(decalee, 'N1 et VDN', 41, 35)] }) };
  return { ok: true, json: async () => ({ routes: [route(trace, 'Autoroute à péage A1', 58, 30)] }) };
};

const t = CONFIG.trajets.matin;
const trajet = { ...t, origine: CONFIG.domicile.adresse, destination: CONFIG.travail.adresse };
const analyses = await analyserTrajet({ cle: 'TEST', trajet, regles: CONFIG.regles, fetchFn: fauxFetch });
assert.equal(analyses.length, 2);
assert.equal(analyses[0].description, 'N1 et VDN', 'le plus rapide en premier');
const hab = analyses.find((a) => a.habituel);
assert.equal(hab.description, 'Autoroute à péage A1');
assert.ok(hab.kmPar.sang > 3, 'km bloqués détectés');
const noirs = pointsNoirs(hab);
assert.equal(noirs[0].classe, 'sang');
assert.ok(noirs[0].kmh < 25);
const alerte = evaluerAlerte(analyses, { ...CONFIG.regles, dureeHabituelleMin: t.dureeHabituelleMin });
assert.equal(alerte.declenchee, true);
assert.equal(alerte.raisons.length, 3);
assert.ok(lienGoogleMaps(trajet.origine, trajet.destination, analyses[0]).includes('waypoints='));
const msg = formaterMessage(trajet, analyses, alerte, new Date('2026-12-21T05:35:00Z'));
assert.ok(msg.includes('ALERTE') && msg.includes('⬛'));
console.log(msg.replace(/<[^>]+>/g, ''));
console.log('\nAppels API simulés pour un trajet :', appels);

const axe = await analyserAxe({ cle: 'TEST', axe: CONFIG.axes[0], sens: 'entrant', fetchFn: fauxFetch });
assert.equal(axe.sens, 'vers Dakar');
console.log('\n✅ Tous les tests passent');
