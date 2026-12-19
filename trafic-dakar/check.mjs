#!/usr/bin/env node
// Alerte trafic avant départ → Telegram.
// Usage : node check.mjs [--trajet=matin|soir] [--dry]
// Variables : GOOGLE_ROUTES_KEY (obligatoire), TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID,
//             DOMICILE, TRAVAIL (optionnel : "lat,lng" précis, prioritaire sur config.js)
import CONFIG from './config.js';
import { analyserTrajet, evaluerAlerte, formaterMessage } from './core.js';

const args = process.argv.slice(2);
const dry = args.includes('--dry');
// Dakar = UTC+0 toute l'année : avant midi = trajet du matin
const mode = (args.find((a) => a.startsWith('--trajet=')) || '').split('=')[1] || (new Date().getUTCHours() < 12 ? 'matin' : 'soir');
const { GOOGLE_ROUTES_KEY: cle, TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chatId } = process.env;

if (!cle) { console.error('GOOGLE_ROUTES_KEY manquante'); process.exit(1); }
const t = CONFIG.trajets[mode];
if (!t) { console.error(`Trajet inconnu : ${mode}`); process.exit(1); }

const lieux = {
  domicile: process.env.DOMICILE || CONFIG.domicile.adresse,
  travail: process.env.TRAVAIL || CONFIG.travail.adresse,
};
const trajet = { ...t, origine: lieux[t.de], destination: lieux[t.vers] };

const analyses = await analyserTrajet({ cle, trajet, regles: CONFIG.regles });
if (!analyses.length) { console.error('Aucun itinéraire renvoyé par Google'); process.exit(1); }

const alerte = evaluerAlerte(analyses, { ...CONFIG.regles, dureeHabituelleMin: t.dureeHabituelleMin });
const message = formaterMessage(trajet, analyses, alerte);
console.log(message.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));

if (!alerte.declenchee && !CONFIG.regles.envoyerSiRAS) process.exit(0);
if (dry || !token || !chatId) { console.log(dry ? '(--dry : rien envoyé)' : '(Telegram non configuré : rien envoyé)'); process.exit(0); }

const rep = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ chat_id: chatId, text: message, parse_mode: 'HTML', disable_web_page_preview: true, disable_notification: !alerte.declenchee }),
});
if (!rep.ok) { console.error('Telegram :', rep.status, await rep.text()); process.exit(1); }
console.log('Message Telegram envoyé.');
