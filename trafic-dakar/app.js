import CONFIG from './config.js';
import {
  COULEURS, EMOJI, analyserTrajet, analyserAxe, evaluerAlerte, lienGoogleMaps,
  minutes, pointsNoirs, pointALaFraction, cumul, gravite,
} from './core.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CLE_LS = 'traficDakar.reglages.v1';

const R = (() => {
  const d = {
    cle: '', domicile: CONFIG.domicile.adresse, travail: CONFIG.travail.adresse,
    dureeMatin: CONFIG.trajets.matin.dureeHabituelleMin, dureeSoir: CONFIG.trajets.soir.dureeHabituelleMin,
    strict: CONFIG.regles.strict, autoRefresh: true,
    viaMatin: CONFIG.trajets.matin.viaHabituel, viaSoir: CONFIG.trajets.soir.viaHabituel,
  };
  try { return { ...d, ...JSON.parse(localStorage.getItem(CLE_LS) || '{}') }; } catch { return d; }
})();
const sauver = () => localStorage.setItem(CLE_LS, JSON.stringify(R));

let carte, coucheTrafic, cercle, traces = [], marqueurs = [];
let mode = new Date().getHours() >= 12 ? 'soir' : 'matin';
let vue = 'trajet', dernier = null, selection = 0, enCours = false, derniereMaj = 0;

const regles = () => ({ ...CONFIG.regles, strict: !!R.strict });
function trajetCourant() {
  const t = CONFIG.trajets[mode];
  const lieux = { domicile: R.domicile, travail: R.travail };
  return {
    ...t, origine: lieux[t.de], destination: lieux[t.vers],
    dureeHabituelleMin: +(mode === 'matin' ? R.dureeMatin : R.dureeSoir),
    viaHabituel: mode === 'matin' ? R.viaMatin : R.viaSoir,
  };
}

function statut(txt, err = false) { const s = $('#statut'); s.textContent = txt; s.className = err ? 'err' : ''; }
const heure = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

// ---------- Carte ----------
function chargerGoogleMaps() {
  return new Promise((ok, ko) => {
    if (window.google?.maps) return ok();
    window.__initCarte = ok;
    window.gm_authFailure = () => statut('Clé Google refusée : vérifie la clé et ses restrictions (⚙︎)', true);
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(R.cle)}&v=weekly&callback=__initCarte&language=fr&region=SN`;
    s.async = true;
    s.onerror = () => ko(new Error('Google Maps ne charge pas (réseau ou clé)'));
    document.head.appendChild(s);
  });
}
async function initCarte() {
  await chargerGoogleMaps();
  carte = new google.maps.Map($('#carte'), {
    center: CONFIG.zone.centre, zoom: 11, disableDefaultUI: true, zoomControl: true,
    gestureHandling: 'greedy', clickableIcons: false,
  });
  coucheTrafic = new google.maps.TrafficLayer();
}
function effacer() {
  [...traces, ...marqueurs].forEach((t) => t.setMap(null));
  traces = []; marqueurs = [];
  cercle?.setMap(null);
  coucheTrafic?.setMap(null);
}
function tracer(a, principal) {
  for (const s of a.segments) {
    if (s.points.length < 2) continue;
    const path = s.points.map(([lat, lng]) => ({ lat, lng }));
    if (principal) traces.push(new google.maps.Polyline({ map: carte, path, strokeColor: '#fff', strokeWeight: 11, strokeOpacity: 0.9, zIndex: 9 }));
    traces.push(new google.maps.Polyline({
      map: carte, path, strokeColor: COULEURS[s.classe], zIndex: principal ? 10 : 1,
      strokeWeight: principal ? 7 : 4, strokeOpacity: principal ? 1 : 0.5,
    }));
  }
}
function cadrer(points) {
  const b = new google.maps.LatLngBounds();
  points.forEach(([lat, lng]) => b.extend({ lat, lng }));
  if (!b.isEmpty()) carte.fitBounds(b, { top: 90, bottom: Math.round(window.innerHeight * 0.46), left: 24, right: 24 });
}

// ---------- Mode trajet ----------
async function rafraichirTrajet() {
  vue = 'trajet';
  statut(`Analyse ${mode === 'matin' ? 'du matin' : 'du soir'}…`);
  const trajet = trajetCourant();
  const analyses = await analyserTrajet({ cle: R.cle, trajet, regles: regles() });
  if (!analyses.length) throw new Error('Aucun itinéraire trouvé : vérifie domicile / travail (⚙︎)');
  const alerte = evaluerAlerte(analyses, { ...regles(), dureeHabituelleMin: trajet.dureeHabituelleMin });
  dernier = { trajet, analyses, alerte };
  selection = 0;
  dessinerTrajet();
  cadrer(analyses.flatMap((a) => a.points));
  statut(`${trajet.libelle} · mis à jour à ${heure()}`);
}
function dessinerTrajet() {
  const { trajet, analyses, alerte } = dernier;
  effacer();
  analyses.forEach((a, i) => i !== selection && tracer(a, false));
  tracer(analyses[selection], true);
  const p = analyses[0].points;
  [[p[0], 'A'], [p.at(-1), 'B']].forEach(([pt, label]) => pt && marqueurs.push(new google.maps.Marker({ map: carte, position: { lat: pt[0], lng: pt[1] }, label })));

  const ban = alerte.declenchee
    ? `<div class="alerte on">⚠️ ${alerte.raisons.map(esc).join('<br>⚠️ ')}</div>`
    : `<div class="alerte off">✅ Trafic normal sur ton itinéraire habituel</div>`;
  $('#contenu').innerHTML = ban + analyses.map((a, i) => {
    const delta = minutes(a.duree) - trajet.dureeHabituelleMin;
    const noirs = pointsNoirs(a).slice(0, 3).map((n) =>
      `<li>${EMOJI[n.classe]} km ${n.debutKm.toFixed(0)}–${n.finKm.toFixed(0)}${n.libelle ? ' · ' + esc(n.libelle) : ''} : <b>${Math.round(n.kmh)} km/h</b></li>`).join('');
    const tags = [i === 0 ? '🏁 le plus rapide' : '', a.habituel ? '⭐ habituel' : '', a.tags.includes('sans-peage') ? 'sans péage' : '',
      a.ecartSegmentation > 0.1 ? 'mesure approximative' : ''].filter(Boolean).map((t) => `<span>${t}</span>`).join('');
    return `<div class="carte ${i === selection ? 'sel' : ''}" data-i="${i}">
      <div class="ligne"><div class="nom">${esc(a.nom)}</div><div class="duree">${minutes(a.duree)} min</div></div>
      <div class="ligne"><div class="tags">${tags}</div>
        <div class="delta ${delta > 0 ? 'plus' : 'moins'}">${delta > 0 ? '+' : ''}${delta} min vs ton normal · ${a.distanceKm.toFixed(1)} km</div></div>
      <div class="barre">${a.segments.map((s) => `<span style="flex:${s.distanceKm.toFixed(2)};background:${COULEURS[s.classe]}"></span>`).join('')}</div>
      ${noirs ? `<ul>${noirs}</ul>` : ''}
      <div class="actions">
        <a class="go" target="_blank" rel="noopener" href="${esc(lienGoogleMaps(trajet.origine, trajet.destination, a))}">▶ Naviguer</a>
        <button class="hab" data-hab="${i}">⭐ Mon habituel</button>
      </div></div>`;
  }).join('');
}

function definirHabituel(i) {
  const a = dernier.analyses[i];
  const c = cumul(a.points);
  const via = [0.25, 0.5, 0.75].map((f) => {
    const p = pointALaFraction(a.points, f, c);
    return { lat: +p.lat.toFixed(5), lng: +p.lng.toFixed(5) };
  });
  R[mode === 'matin' ? 'viaMatin' : 'viaSoir'] = via;
  sauver();
  const json = JSON.stringify(via);
  navigator.clipboard?.writeText(json).catch(() => {});
  alert(`⭐ Itinéraire habituel du ${mode} enregistré.\n\nPour les alertes Telegram, colle dans config.js → trajets.${mode}.viaHabituel :\n${json}\n(copié dans le presse-papiers)`);
  rafraichir();
}

// ---------- Mode zone 50 km ----------
async function rafraichirZone() {
  vue = 'zone';
  const sens = mode === 'matin' ? 'entrant' : 'sortant';
  statut(`Scan de ${CONFIG.axes.length} axes (${sens === 'entrant' ? 'vers Dakar' : 'sortie de Dakar'})…`);
  effacer();
  coucheTrafic.setMap(carte); // trafic Google en fond sur toute la zone
  cercle = new google.maps.Circle({
    map: carte, center: CONFIG.zone.centre, radius: CONFIG.zone.rayonKm * 1000,
    strokeColor: '#1565c0', strokeWeight: 2, fillOpacity: 0.03, clickable: false,
  });
  carte.fitBounds(cercle.getBounds(), { top: 90, bottom: Math.round(window.innerHeight * 0.46), left: 0, right: 0 });
  const res = await Promise.allSettled(CONFIG.axes.map((axe) => analyserAxe({ cle: R.cle, axe, sens, regles: regles() })));
  const axes = res.filter((r) => r.status === 'fulfilled').map((r) => r.value).sort((x, y) => gravite(y) - gravite(x));
  const echecs = res.filter((r) => r.status === 'rejected');
  axes.forEach((a) => tracer(a, true));
  $('#contenu').innerHTML = (axes.length && gravite(axes[0]) > 0
    ? `<div class="alerte on">🚨 Pire axe : ${esc(axes[0].nom)}</div>`
    : `<div class="alerte off">✅ Aucun gros bouchon sur les axes surveillés</div>`) +
    axes.map((a) => {
      const noirs = pointsNoirs(a).slice(0, 2).map((n) =>
        `<li>${EMOJI[n.classe]} km ${n.debutKm.toFixed(0)}–${n.finKm.toFixed(0)}${n.libelle ? ' · ' + esc(n.libelle) : ''} : <b>${Math.round(n.kmh)} km/h</b></li>`).join('');
      return `<div class="carte"><div class="ligne"><div class="nom">${esc(a.nom)}</div><div class="duree">${minutes(a.duree)} min</div></div>
        <div class="tags"><span>${a.sens}</span><span>${a.distanceKm.toFixed(1)} km</span><span>fluide : ${minutes(a.dureeLibre)} min</span></div>
        <div class="barre">${a.segments.map((s) => `<span style="flex:${s.distanceKm.toFixed(2)};background:${COULEURS[s.classe]}"></span>`).join('')}</div>
        ${noirs ? `<ul>${noirs}</ul>` : ''}</div>`;
    }).join('') +
    (echecs.length ? `<p class="petit">${echecs.length} axe(s) non calculé(s) : ${esc(echecs[0].reason?.message)}</p>` : '');
  statut(`Zone 50 km · ${axes.length} axes · ${heure()}`);
}

// ---------- Contrôles ----------
async function rafraichir() {
  if (enCours || !R.cle) return;
  enCours = true;
  $('#bMatin').classList.toggle('actif', vue === 'trajet' && mode === 'matin');
  $('#bSoir').classList.toggle('actif', vue === 'trajet' && mode === 'soir');
  $('#bZone').classList.toggle('actif', vue === 'zone');
  try {
    if (!carte) await initCarte();
    await (vue === 'zone' ? rafraichirZone() : rafraichirTrajet());
    derniereMaj = Date.now();
  } catch (e) {
    statut(e.message, true);
  } finally { enCours = false; }
}

$('#bMatin').onclick = () => { mode = 'matin'; vue = 'trajet'; rafraichir(); };
$('#bSoir').onclick = () => { mode = 'soir'; vue = 'trajet'; rafraichir(); };
$('#bZone').onclick = () => { vue = 'zone'; rafraichir(); };
$('#bMaj').onclick = () => rafraichir();
$('#contenu').addEventListener('click', (e) => {
  const hab = e.target.closest('[data-hab]');
  if (hab) return definirHabituel(+hab.dataset.hab);
  if (e.target.closest('a')) return;
  const c = e.target.closest('.carte[data-i]');
  if (c && dernier && vue === 'trajet') { selection = +c.dataset.i; dessinerTrajet(); }
});

const dlg = $('#dlg'), form = $('#formReglages');
function ouvrirReglages() {
  for (const k of ['cle', 'domicile', 'travail', 'dureeMatin', 'dureeSoir']) form.elements[k].value = R[k] ?? '';
  form.elements.strict.checked = !!R.strict;
  form.elements.autoRefresh.checked = !!R.autoRefresh;
  dlg.showModal();
}
$('#bReglages').onclick = ouvrirReglages;
form.querySelectorAll('[data-gps]').forEach((b) => b.onclick = () => {
  navigator.geolocation.getCurrentPosition(
    (p) => { form.elements[b.dataset.gps].value = `${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}`; },
    (e) => alert('GPS indisponible : ' + e.message), { enableHighAccuracy: true, timeout: 15000 });
});
form.addEventListener('submit', () => {
  const ancienneCle = R.cle;
  for (const k of ['cle', 'domicile', 'travail']) R[k] = form.elements[k].value.trim();
  R.dureeMatin = +form.elements.dureeMatin.value || R.dureeMatin;
  R.dureeSoir = +form.elements.dureeSoir.value || R.dureeSoir;
  R.strict = form.elements.strict.checked;
  R.autoRefresh = form.elements.autoRefresh.checked;
  sauver();
  if (ancienneCle && ancienneCle !== R.cle) return location.reload();
  rafraichir();
});

setInterval(() => { if (R.autoRefresh && document.visibilityState === 'visible') rafraichir(); }, 10 * 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - derniereMaj > 5 * 60 * 1000) rafraichir();
});

if (!R.cle) { statut('Entre ta clé API Google dans ⚙︎ pour démarrer'); ouvrirReglages(); }
else rafraichir();
