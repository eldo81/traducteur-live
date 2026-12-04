/* =====================================================================
 * Traducteur Live — commandes tactiles des oreillettes Bluetooth
 *
 * Les oreillettes (JM19 et la plupart des modèles TWS) envoient des
 * commandes « lecteur multimédia » standard (AVRCP) au téléphone. Chrome
 * les transmet à la page via l'API Media Session, à condition qu'elle
 * possède une lecture en cours : on joue donc une boucle quasi silencieuse.
 *
 *   1 appui   (lecture/pause)  → pause / reprise de la traduction
 *   2 appuis  (piste suivante) → « Pouvez-vous répéter plus lentement ? »
 *   3 appuis  (piste précéd.)  → Stop
 *
 * La correspondance exacte appuis → commande dépend du modèle
 * d'oreillettes : le test des Réglages affiche la commande reçue.
 * ===================================================================== */
'use strict';

const Buttons = (() => {
  let keepAlive = null;
  let wavUrl = '';
  let testing = false;

  const supported = () => 'mediaSession' in navigator;

  /** WAV de 10 s, bruit très faible (inaudible) : un fichier 100 % muet est ignoré par Android. */
  function silentWav() {
    if (wavUrl) return wavUrl;
    const rate = 8000, n = rate * 10;
    const buf = new ArrayBuffer(44 + n * 2);
    const v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, (i % 2) ? 1 : -1, true);
    wavUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
    return wavUrl;
  }

  function setHandler(action, fn) {
    try { navigator.mediaSession.setActionHandler(action, fn); } catch { /* action non gérée par ce navigateur */ }
  }

  function onCommand(name) {
    if (testing) { toast('Commande reçue : « ' + name + ' » ✅'); return true; }
    return false;
  }

  function enable() {
    if (!supported() || !S.settings.budsButtons) return;
    if (!keepAlive) {
      keepAlive = new Audio(silentWav());
      keepAlive.loop = true;
    }
    keepAlive.play().catch(() => {});
    navigator.mediaSession.metadata = new MediaMetadata({
      title: 'Traducteur Live — traduction en cours',
      artist: '1 appui : pause · 2 : répéter · 3 : stop',
      artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
    });
    navigator.mediaSession.playbackState = 'playing';
    setHandler('pause', () => {
      if (onCommand('lecture/pause')) return;
      Headset.setPaused(true);
      keepAlive.pause();
      navigator.mediaSession.playbackState = 'paused';
    });
    setHandler('play', () => {
      if (onCommand('lecture/pause')) return;
      Headset.setPaused(false);
      keepAlive.play().catch(() => {});
      navigator.mediaSession.playbackState = 'playing';
    });
    setHandler('nexttrack', () => {
      if (onCommand('piste suivante')) return;
      const p = quickPhrases();
      speakTyped(p[1] || p[0]);
    });
    setHandler('previoustrack', () => {
      if (onCommand('piste précédente')) return;
      stopAll();
    });
  }

  function disable() {
    if (testing) return;
    if (keepAlive) { keepAlive.pause(); }
    if (!supported()) return;
    ['play', 'pause', 'nexttrack', 'previoustrack'].forEach((a) => setHandler(a, null));
    navigator.mediaSession.playbackState = 'none';
  }

  /** Test sans traduction : affiche la commande reçue à chaque appui, pendant 20 s. */
  function test() {
    if (!supported()) return toast('Ce navigateur ne reçoit pas les commandes des oreillettes.', true);
    if (S.mode) return toast('Arrêtez la traduction (Stop) avant le test.', true);
    testing = true;
    const prev = S.settings.budsButtons;
    S.settings.budsButtons = true;
    enable();
    S.settings.budsButtons = prev;
    toast('Touchez votre oreillette 1, 2 puis 3 fois (20 s)…');
    setTimeout(() => { testing = false; disable(); toast('Test des commandes terminé.'); }, 20000);
  }

  return { enable, disable, test, supported };
})();
