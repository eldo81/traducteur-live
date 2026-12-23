/* =====================================================================
 * Traducteur Live — Mode Écouteurs + PC (discret, sans haut-parleur)
 *
 * Deux canaux Realtime indépendants qui tournent en même temps :
 *   • canal ÉCOUTE : son de l'appel (câble virtuel) → traduction FR → vos écouteurs
 *   • canal PARLE  : votre micro → traduction EN → câble virtuel → l'appel
 * L'interlocuteur n'entend que l'anglais. Pas de haut-parleur, donc pas d'écho :
 * le micro n'est jamais coupé et les deux sens peuvent parler en même temps.
 *
 * Nécessite Chrome / Edge sur ordinateur (choix de la sortie audio : setSinkId).
 * S'appuie sur les fonctions communes d'app.js (session, historique, rendu).
 * ===================================================================== */
'use strict';

const Headset = (() => {
  const channels = {};      // 'listen' | 'speak' → canal actif
  let monitorEl = null;     // voix originale de l'interlocuteur en fond
  let meterCtx = null, meterRaf = 0;

  /** Mode Oreillettes Bluetooth (JM19…) : même moteur à deux canaux, version Android / face à face. */
  const buds = () => S.settings.output === 'buds';
  /** Oreillettes en « partagé » : une oreillette chacun (gauche/droite) ; sinon tout pour moi + écran retourné. */
  const budsShared = () => buds() && S.settings.budsLayout === 'shared';
  let budsCtx = null;        // AudioContext de répartition gauche / droite
  let paused = false;        // pause commandée depuis les oreillettes

  const supported = () => buds()
    ? !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext))
    : typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype &&
      !!(navigator.mediaDevices && navigator.mediaDevices.enumerateDevices);

  /* ---------------------------------------------------------------
   * Périphériques audio
   * ------------------------------------------------------------- */
  async function listDevices(unlock) {
    if (unlock) {
      // Les noms des périphériques ne sont visibles qu'après une autorisation micro
      const tmp = await navigator.mediaDevices.getUserMedia({ audio: true });
      tmp.getTracks().forEach((t) => t.stop());
    }
    const all = await navigator.mediaDevices.enumerateDevices();
    return {
      inputs: all.filter((d) => d.kind === 'audioinput'),
      outputs: all.filter((d) => d.kind === 'audiooutput'),
    };
  }

  /* ---------------------------------------------------------------
   * Réglage automatique : chaque liste prend le meilleur périphérique
   * (casque Bluetooth d'abord, jamais un câble ni un « voice changer »).
   * ------------------------------------------------------------- */
  const isVirtual = (l) => /cable|blackhole|voicemeeter|virtual|loopback|voice ?changer|vb-audio/i.test(l);
  const isBt = (l) => /hands-?free|bluetooth|\bbt[-\s]?\d|airpods|buds|jabra|bose|sony wh|headset|oreillette/i.test(l);
  const isWiredHead = (l) => /casque|headphone|écouteurs|ecouteurs|headset/i.test(l);
  const SCORE = {
    callIn: (l) => (/^cable output/i.test(l) ? 3 : /blackhole 2ch/i.test(l) ? 3 : 0),
    callOut: (l) => (/hi-?fi cable input/i.test(l) ? 3 : /cable-a input/i.test(l) ? 3 : /blackhole 16ch/i.test(l) ? 3 : 0),
    mic: (l) => (isVirtual(l) ? 0 : isBt(l) && /hands-?free/i.test(l) ? 4 : isBt(l) ? 3 : /usb/i.test(l) ? 2.5 : isWiredHead(l) ? 2 : 1),
    ear: (l) => (isVirtual(l) ? 0 : isBt(l) && /hands-?free/i.test(l) ? 4 : isBt(l) || /casque/i.test(l) ? 3 : isWiredHead(l) ? 2.5 : /haut-parleur|speaker/i.test(l) ? 0.5 : 1),
  };
  function best(devices, scorer) {
    let top = null, sc = 0;
    devices.forEach((dv) => {
      if (!dv.label || dv.deviceId === 'default' || dv.deviceId === 'communications') return;
      const v = scorer(dv.label);
      if (v > sc) { sc = v; top = dv; }
    });
    return top;
  }

  /** Remplit les 4 listes des Réglages ; `force` = choisit le meilleur même si un choix est déjà enregistré. */
  async function populate(unlock, force) {
    const info = document.getElementById('hsSupport');
    if (!supported()) {
      info.textContent = '⚠️ Ce navigateur ne permet pas de choisir la sortie audio. Utilisez Chrome ou Edge sur un ordinateur.';
      return;
    }
    let d;
    try { d = await listDevices(unlock); }
    catch (e) { info.textContent = '❌ Accès au micro refusé : ' + e.message; return; }
    const named = d.inputs.concat(d.outputs).some((x) => x.label);
    info.textContent = named
      ? `${d.inputs.length} entrée(s), ${d.outputs.length} sortie(s) détectée(s).`
      : 'Touchez « Détecter les périphériques audio » pour afficher leurs noms.';

    const s = S.settings;
    fill('setHsCallIn', d.inputs, force ? '' : s.hsCallIn, SCORE.callIn);
    fill('setHsMicIn', d.inputs, force ? '' : s.hsMicIn, SCORE.mic);
    fill('setHsEarOut', d.outputs, force ? '' : s.hsEarOut, SCORE.ear);
    fill('setHsCallOut', d.outputs, force ? '' : s.hsCallOut, SCORE.callOut);
    if (named) checkWiring(d);
    renderProfileHelp();
    return d;
  }

  /** Bouton « Réglage automatique » : détecte, choisit et enregistre les 4 périphériques. */
  async function autoSetup() {
    const d = await populate(true, true);
    if (!d) return;
    const v = (id) => document.getElementById(id);
    const lab = (id) => { const o = v(id).selectedOptions[0]; return o ? o.textContent : '—'; };
    Object.assign(S.settings, {
      hsCallIn: v('setHsCallIn').value, hsMicIn: v('setHsMicIn').value,
      hsEarOut: v('setHsEarOut').value, hsCallOut: v('setHsCallOut').value,
    });
    saveSettings();
    const bt = isBt(lab('setHsMicIn')) || isBt(lab('setHsEarOut'));
    toast((bt ? '🎧 Casque Bluetooth trouvé. ' : '⚠️ Aucun casque Bluetooth connecté : micro et sortie du PC choisis. ') +
      'Réglages enregistrés : ' + lab('setHsMicIn') + ' / ' + lab('setHsEarOut'), !bt);
  }

  /**
   * Casque branché ou débranché pendant que l'app est ouverte : on bascule seul
   * sur le casque s'il est meilleur que le choix actuel (ou si celui-ci a disparu).
   */
  async function onDeviceChange() {
    if (S.settings.output !== 'headset') return;
    let d;
    try { d = await listDevices(false); } catch { return; }
    if (!d.inputs.some((x) => x.label)) return; // pas encore d'autorisation micro : noms invisibles
    const s = S.settings;
    const label = (list, id) => (list.find((x) => x.deviceId === id) || {}).label || '';
    const changes = {};
    const mic = best(d.inputs, SCORE.mic), ear = best(d.outputs, SCORE.ear);
    const curMic = label(d.inputs, s.hsMicIn), curEar = label(d.outputs, s.hsEarOut);
    if (mic && mic.deviceId !== s.hsMicIn && (!curMic || SCORE.mic(mic.label) > SCORE.mic(curMic))) changes.hsMicIn = mic.deviceId;
    if (ear && ear.deviceId !== s.hsEarOut && (!curEar || SCORE.ear(ear.label) > SCORE.ear(curEar))) changes.hsEarOut = ear.deviceId;
    if (!Object.keys(changes).length) return;
    Object.assign(S.settings, changes);
    saveSettings();
    const name = (changes.hsEarOut && label(d.outputs, changes.hsEarOut)) || (changes.hsMicIn && label(d.inputs, changes.hsMicIn));
    toast('🎧 Nouveau périphérique : « ' + name + ' » choisi automatiquement.');
    if (document.getElementById('settings').open) populate(false);
    // Traduction en cours : on relance pour basculer sur le casque
    if (isActive() && S.mode) { const m = S.mode; stopAll(); const g = S.gen; setTimeout(() => { if (g === S.gen && !S.mode) startMode(m); }, 400); }
  }
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    let t = 0;
    navigator.mediaDevices.addEventListener('devicechange', () => { clearTimeout(t); t = setTimeout(onDeviceChange, 1200); });
  }

  /* ---------------------------------------------------------------
   * Profils d'appel : réglages à faire UNE fois dans l'application d'appel
   * (elle les mémorise ensuite), avec les noms exacts des câbles détectés.
   * ------------------------------------------------------------- */
  const PROFILES = {
    whatsapp: {
      name: 'WhatsApp Desktop',
      where: 'Pendant l\'appel : bouton « … » (Plus d\'options) → Microphone et Haut-parleur.',
      sticky: 'Pour que ce soit automatique à chaque appel : clic droit sur 🔊 (barre des tâches) → Paramètres du son → Mélangeur de volume → ligne WhatsApp : Périphérique de sortie = {SPK}, Périphérique d\'entrée = {MIC}. Windows le retient.',
    },
    teams: {
      name: 'Microsoft Teams',
      where: 'Teams → … (en haut) → Paramètres → Appareils → Haut-parleur et Micro. Teams le retient pour tous les appels.',
      sticky: 'Choisissez les câbles par leur nom, jamais « Par défaut » : Teams bascule tout seul sur un casque Bluetooth qui se connecte (l\'interlocuteur entendrait alors votre français). Revérifiez après chaque connexion du casque. Suppression du bruit = Faible (sinon Teams coupe la voix traduite). Windows : Panneau de configuration → Son → onglet Communications → « Ne rien faire » (sinon Windows baisse le volume de la traduction). Le plus fiable : Teams dans Chrome (teams.microsoft.com) avec l\'extension, sans câble.',
    },
    meet: {
      name: 'Google Meet (Chrome)',
      where: 'Pendant la réunion : ⋮ → Paramètres → Audio → Micro et Haut-parleurs. Chrome le retient pour Meet.',
      sticky: 'Plus simple encore pour Meet : l\'extension Interprète Live, sans câble ni réglage (lien en haut de ces Réglages).',
    },
    zoom: {
      name: 'Zoom',
      where: 'Zoom → Paramètres → Audio → Haut-parleur et Micro. Zoom le retient.',
      sticky: 'Décochez « Régler automatiquement le volume du micro » et mettez « Suppression du bruit de fond » sur Faible.',
    },
  };
  function renderProfileHelp() {
    const box = document.getElementById('hsProfileHelp');
    const sel = document.getElementById('setHsProfile');
    if (!box || !sel) return;
    const p = PROFILES[sel.value] || PROFILES.whatsapp;
    const lab = (id) => { const o = document.getElementById(id).selectedOptions[0]; return o ? o.textContent : ''; };
    const callOut = lab('setHsCallOut'), callIn = lab('setHsCallIn');
    const MIC = callOut ? callOut.replace(/input/i, 'Output') : 'Hi-Fi Cable Output';
    const SPK = callIn ? callIn.replace(/output/i, 'Input') : 'CABLE Input';
    box.innerHTML = '';
    const add = (tag, txt) => { const e = document.createElement(tag); e.textContent = txt; box.appendChild(e); return e; };
    add('b', 'Dans ' + p.name + ' (une seule fois) :');
    const ul = document.createElement('ul');
    [['Microphone', MIC], ['Haut-parleur', SPK]].forEach(([k, val]) => {
      const li = document.createElement('li');
      li.append(k + ' = ');
      const c = document.createElement('code'); c.textContent = val; li.appendChild(c);
      ul.appendChild(li);
    });
    box.appendChild(ul);
    add('small', p.where);
    add('small', p.sticky.replace('{SPK}', SPK).replace('{MIC}', MIC));
  }

  /** Alertes de câblage les plus fréquentes (2ᵉ câble absent, sorties identiques…). */
  function checkWiring(d) {
    const warn = [];
    const v = (id) => document.getElementById(id);
    const label = (id) => { const o = v(id).selectedOptions[0]; return o ? o.textContent : ''; };
    if (!d.outputs.some((x) => /cable-a input|hi-?fi cable input|blackhole 16ch/i.test(x.label))) {
      warn.push('2ᵉ câble introuvable (« Hi-Fi Cable Input » ou « CABLE-A Input »). Windows : installez Hi-Fi Cable (gratuit, vb-audio.com/Cable) ; Mac : BlackHole 16ch. Puis redémarrez.');
    }
    if (v('setHsCallOut').value && v('setHsCallOut').value === v('setHsEarOut').value) {
      warn.push('« Mes écouteurs » et « Vers l\'appel » sont identiques : l\'interlocuteur entendrait le français.');
    }
    if (/cable|blackhole/i.test(label('setHsMicIn'))) warn.push('« Mon micro » est un câble virtuel : choisissez le micro du PC.');
    if (/cable|blackhole/i.test(label('setHsEarOut'))) warn.push('« Mes écouteurs » est un câble virtuel : choisissez votre casque.');
    if (/voice ?changer/i.test(label('setHsMicIn') + label('setHsEarOut'))) warn.push('« Voice Changer » sélectionné : il déformerait la voix. Choisissez le casque ou le micro du PC.');
    if (/haut-parleur|speaker/i.test(label('setHsEarOut'))) warn.push('« Mes écouteurs » = haut-parleurs du PC : le micro captera la traduction française et la renverra. Connectez le casque (Bluetooth du téléphone coupé), puis « Réglage automatique ».');
    if (label('setHsCallOut') && !/cable|blackhole|voicemeeter|virtual/i.test(label('setHsCallOut'))) warn.push('« Vers l\'appel » n\'est pas un câble virtuel : l\'anglais n\'arrivera pas dans Meet.');
    const box = document.getElementById('hsWarn');
    box.textContent = warn.length ? '⚠️ ' + warn.join('\n⚠️ ') : '✅ Câblage cohérent.';
    box.className = 'hs-warn' + (warn.length ? ' bad' : ' ok');
  }

  /* ---------------------------------------------------------------
   * Tests sans appel : bip sur une sortie, niveaux des deux entrées
   * ------------------------------------------------------------- */
  async function testOutput(selId) {
    const id = document.getElementById(selId).value;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const dest = ctx.createMediaStreamDestination();
    [0, 0.5].forEach((t) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = selId === 'setHsCallOut' ? 660 : 880;
      g.gain.value = 0.25;
      o.connect(g).connect(dest);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.3);
    });
    const a = new Audio();
    try { if (id) await a.setSinkId(id); } catch (e) { toast('Sortie introuvable : ' + e.message, true); ctx.close(); return; }
    a.srcObject = dest.stream;
    a.play().catch(() => {});
    setTimeout(() => { a.srcObject = null; ctx.close(); }, 1500);
    toast(selId === 'setHsCallOut'
      ? 'Bip envoyé « Vers l\'appel » : votre interlocuteur (ou votre téléphone dans la réunion) doit l\'entendre.'
      : 'Bip envoyé dans vos écouteurs.');
  }

  let inputTest = null;
  async function testInputs() {
    if (inputTest) return;
    const ids = { call: document.getElementById('setHsCallIn').value, mic: document.getElementById('setHsMicIn').value };
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume().catch(() => {});
    const streams = [];
    const bars = {};
    try {
      for (const k of ['call', 'mic']) {
        const st = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: ids[k] }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        streams.push(st);
        const an = ctx.createAnalyser(); an.fftSize = 512;
        ctx.createMediaStreamSource(st).connect(an);
        bars[k] = an;
      }
    } catch (e) { toast('Entrée inaccessible : ' + e.message, true); streams.forEach((x) => x.getTracks().forEach((t) => t.stop())); ctx.close(); return; }
    document.getElementById('hsMeters').hidden = false;
    const buf = new Uint8Array(512);
    const level = (an) => { an.getByteTimeDomainData(buf); let s2 = 0; for (let i = 0; i < buf.length; i++) { const x = (buf[i] - 128) / 128; s2 += x * x; } return Math.min(100, Math.sqrt(s2 / buf.length) * 400); };
    let raf = 0;
    const tick = () => {
      document.getElementById('hsLvlCall').style.width = level(bars.call) + '%';
      document.getElementById('hsLvlMic').style.width = level(bars.mic) + '%';
      raf = requestAnimationFrame(tick);
    };
    tick();
    inputTest = setTimeout(() => {
      cancelAnimationFrame(raf);
      streams.forEach((x) => x.getTracks().forEach((t) => t.stop()));
      ctx.close();
      document.getElementById('hsMeters').hidden = true;
      inputTest = null;
    }, 20000);
  }

  function fill(id, devices, saved, guess) {
    const sel = document.getElementById(id);
    sel.innerHTML = '';
    devices.forEach((dv, i) => {
      const o = document.createElement('option');
      o.value = dv.deviceId;
      o.textContent = dv.label || (dv.deviceId === 'default' ? 'Par défaut' : `Périphérique ${i + 1}`);
      sel.appendChild(o);
    });
    if (saved && devices.some((dv) => dv.deviceId === saved)) sel.value = saved;
    else {
      const g = best(devices, (l) => Number(guess(l)) || 0);
      if (g) sel.value = g.deviceId;
    }
  }

  /* ---------------------------------------------------------------
   * Démarrage / arrêt selon le mode choisi
   *   Auto = les deux canaux · Écoute = canal écoute · Parle = canal parle
   * ------------------------------------------------------------- */
  async function start(mode) {
    if (!supported()) {
      toast(buds() ? 'Ce navigateur ne gère pas l’audio nécessaire : utilisez Chrome à jour.' : 'Mode Écouteurs : utilisez Chrome ou Edge sur ordinateur (Réglages → Sortie audio).', true);
      return;
    }
    const s = S.settings;
    if (!buds() && (!s.hsCallIn || !s.hsMicIn || !s.hsCallOut || !s.hsEarOut)) {
      openSettings();
      toast('Choisissez les périphériques du mode Écouteurs, puis Enregistrer.', true);
      return;
    }
    if (!getKey()) { openSettings(); toast('Saisissez votre clé API OpenAI.', true); return; }

    const want = mode === 'auto' ? ['listen', 'speak'] : [mode];
    S.mode = mode;
    renderModeButtons();
    el.stop.disabled = false;
    el.liveDir.textContent = buds()
      ? (mode === 'auto' ? 'Oreillettes — face à face, deux sens' : dirLabel(mode) + ' (oreillettes)')
      : mode === 'auto' ? 'Écouteurs — deux sens simultanés' : (mode === 'listen' ? dirLabel('listen') + ' (écouteurs)' : dirLabel('speak') + ' (vers l’appel)');
    if (buds()) {
      // Créé pendant le geste (appui sur le bouton) : sinon Android le laisse muet
      if (!budsCtx) budsCtx = new (window.AudioContext || window.webkitAudioContext)();
      budsCtx.resume().catch(() => {});
      paused = false;
      Buttons.enable();
    }

    // Ferme les canaux qui ne servent plus, ouvre ceux qui manquent
    Object.keys(channels).forEach((k) => { if (!want.includes(k)) closeChannel(k); });
    setStatus('connecting', 'Écouteurs — connexion…');
    try {
      for (const dir of want) {
        if (S.mode !== mode) return;                 // mode changé ou Stop pendant la connexion
        await (channels[dir] ? channels[dir].ready : openChannel(dir));
      }
      if (S.mode !== mode) return;
      await startMonitor();
      startMeter();
      await requestWakeLock();
      if (S.mode !== mode) return;
      if (!S.usage.startedAt) S.usage.startedAt = Date.now();
      setStatus('on', (buds() ? 'Oreillettes — ' : 'Écouteurs — ') + labelMode(mode) + (want.length === 2 ? ' (2 sens)' : ''));
    } catch (err) {
      if (err.aborted) return;
      console.error(err);
      toast(err.message || String(err), true);
      stopAll(true);
    }
  }

  function stop() {
    Object.keys(channels).forEach(closeChannel);
    stopMonitor();
    stopMeter();
    Buttons.disable();
    paused = false;
    if (budsCtx) { budsCtx.close().catch(() => {}); budsCtx = null; }
  }

  /** Pause / reprise depuis les oreillettes : micro coupé sur les deux canaux, connexion gardée. */
  function setPaused(on) {
    paused = !!on;
    Object.values(channels).forEach((ch) => { if (ch.stream) ch.stream.getAudioTracks().forEach((t) => { t.enabled = !paused; }); });
    el.mic.classList.toggle('muted', paused);
    if (S.mode) setStatus(paused ? 'connecting' : 'on', paused ? 'Oreillettes — en pause (toucher l’oreillette pour reprendre)' : 'Oreillettes — ' + labelMode(S.mode));
  }
  function stopMonitor() {
    if (monitorEl) { monitorEl.srcObject = null; monitorEl.remove(); monitorEl = null; }
  }

  const isActive = () => Object.keys(channels).length > 0;

  /* ---------------------------------------------------------------
   * Un canal = une session Realtime avec son entrée et sa sortie
   * ------------------------------------------------------------- */
  function openChannel(dir) {
    const ch = {
      dir, pc: null, dc: null, stream: null, audio: null, ready: null, node: null,
      entries: new Map(), respToEntry: new Map(), pending: [], serverItems: [],
      silenced: new Set(), typed: [], gen: S.gen,
    };
    channels[dir] = ch;
    // Promesse partagée : un second démarrage attend ce canal au lieu de le dupliquer
    ch.ready = connectChannel(ch).catch((e) => {
      if (channels[dir] === ch) closeChannel(dir); else releaseChannel(ch);
      throw e;
    });
    return ch.ready;
  }

  async function connectChannel(ch) {
    const s = S.settings, dir = ch.dir;
    const alive = () => {
      if (channels[dir] === ch && ch.gen === S.gen) return;
      throw Object.assign(new Error('aborted'), { aborted: true });
    };

    // Entrée : son de l'appel (numérique, pas de traitement) ou votre micro (traité)
    const fromCall = dir === 'listen' && !buds();
    const deviceId = buds() ? (s.budsMic ? { ideal: s.budsMic } : undefined) : { exact: fromCall ? s.hsCallIn : s.hsMicIn };
    ch.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId } : {}),
        echoCancellation: !fromCall, noiseSuppression: !fromCall, autoGainControl: !fromCall, channelCount: 1,
      },
    });
    if (paused) ch.stream.getAudioTracks().forEach((t) => { t.enabled = false; });
    try { alive(); } catch (e) { ch.stream.getTracks().forEach((t) => t.stop()); throw e; }

    // Sortie : vos écouteurs (FR) ou le câble vers l'appel (EN)
    ch.audio = new Audio();
    ch.audio.autoplay = true;
    const sink = buds() ? '' : fromCall ? s.hsEarOut : s.hsCallOut;
    if (sink) { try { await ch.audio.setSinkId(sink); } catch (e) { console.warn('setSinkId', e); toast('Sortie audio introuvable : vérifiez les Réglages.', true); } }
    alive();

    const pc = new RTCPeerConnection();
    ch.pc = pc;
    pc.ontrack = (e) => {
      ch.audio.srcObject = e.streams[0];
      if (buds()) routeBuds(ch, e.streams[0]);
      ch.audio.play().catch(() => {});
    };
    pc.addTrack(ch.stream.getAudioTracks()[0], ch.stream);
    pc.onconnectionstatechange = () => {
      if (channels[dir] !== ch) return;
      if (pc.connectionState === 'failed') {
        toast('Écouteurs : canal « ' + labelMode(dir) + ' » perdu — reconnexion…', true);
        closeChannel(dir);
        const g = S.gen;
        setTimeout(() => {
          if (g !== S.gen || !(S.mode === 'auto' || S.mode === dir) || channels[dir]) return;
          openChannel(dir)
            .then(async () => { await startMonitor(); startMeter(); })
            .catch((e) => { if (!e.aborted) toast(e.message, true); });
        }, 800);
      }
    };
    const dc = pc.createDataChannel('oai-events');
    ch.dc = dc;
    dc.onmessage = (e) => { try { onEvent(ch, JSON.parse(e.data)); } catch (err) { console.warn(err); } };
    const dcOpen = new Promise((res) => { dc.onopen = res; });

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    alive();

    const session = channelSession(dir);
    let ek;
    try { ek = await createClientSecret(getKey(), session); }
    catch (err) {
      if (err.status === 400 && /reasoning/i.test(err.message) && session.reasoning) {
        REASONING_REJECTED = true;
        ek = await createClientSecret(getKey(), channelSession(dir));
      } else throw err;
    }
    alive();
    const answer = await postSdp(offer.sdp, ek);
    alive();
    await pc.setRemoteDescription({ type: 'answer', sdp: answer });
    await Promise.race([dcOpen, new Promise((_, rej) => setTimeout(() => rej(new Error('Délai dépassé (canal ' + dir + ').')), 10000))]);
    alive();
  }

  /** Session d'un canal : direction fixe, pas d'anti-écho nécessaire. */
  function channelSession(dir) {
    const base = buildSession(dir);
    const s = S.settings;
    if (buds()) {
      // Téléphone posé entre les deux personnes : micro « lointain » pour les deux canaux
      base.audio.input.noise_reduction = { type: s.budsMic && /bluetooth|headset|casque|oreill/i.test(s.budsMicLabel || '') ? 'near_field' : 'far_field' };
      if (dir === 'listen') {
        base.output_modalities = ['audio'];
        base.instructions = baseInstructions() + '\n' + modeInstructions('listen') + '\nThe listener hears you in an earbud.';
      } else {
        // Partagé : l'interlocuteur entend dans son oreillette ; sinon il lit l'écran retourné
        base.output_modalities = budsShared() ? ['audio'] : ['text'];
        base.instructions = baseInstructions() + '\n' + modeInstructions('speak') +
          '\nThe listener hears you in an earbud.' + (budsShared() ? (ACCENTS[s.accent] || '') : '');
      }
      return base;
    }
    if (dir === 'listen') {
      base.output_modalities = s.hsHearFr ? ['audio'] : ['text'];
      base.instructions = baseInstructions() + '\n' + modeInstructions('listen');
      delete base.audio.input.noise_reduction; // signal numérique propre venant du câble : pas de filtrage
    } else {
      base.output_modalities = ['audio'];
      base.instructions = baseInstructions() + '\n' + modeInstructions('speak') +
        '\nThe listener hears you through a phone or video call.' + (ACCENTS[s.accent] || '');
      base.audio.input.noise_reduction = { type: 'near_field' }; // micro proche de la bouche
    }
    return base;
  }

  function closeChannel(dir) {
    const ch = channels[dir];
    if (!ch) return;
    delete channels[dir];
    if (dir === 'listen') stopMonitor();
    releaseChannel(ch);
  }
  function releaseChannel(ch) {
    try { ch.dc && ch.dc.close(); } catch {}
    try { ch.pc && ch.pc.close(); } catch {}
    if (ch.stream) ch.stream.getTracks().forEach((t) => t.stop());
    if (ch.node) { try { ch.node.disconnect(); } catch {} ch.node = null; }
    if (ch.audio) { ch.audio.srcObject = null; }
  }

  const sendTo = (ch, obj) => { if (ch.dc && ch.dc.readyState === 'open') ch.dc.send(JSON.stringify(obj)); };

  /* ---------------------------------------------------------------
   * Événements d'un canal → historique commun
   * ------------------------------------------------------------- */
  function entryOf(ch, itemId) {
    let e = ch.entries.get(itemId);
    if (!e) {
      e = { id: ch.dir[0] + '_' + itemId, t: Date.now(), mode: ch.dir, src: '', dst: '', dir: dirOf(ch.dir === 'listen' ? 'in' : 'out') };
      ch.entries.set(itemId, e);
    }
    return e;
  }
  const entryForResp = (ch, rid) => { const it = ch.respToEntry.get(rid); return it ? ch.entries.get(it) : null; };

  function dropResp(ch, rid, e) {
    e.suppressed = true;
    sendTo(ch, { type: 'response.cancel', response_id: rid });
    sendTo(ch, { type: 'output_audio_buffer.clear' });
    removeEntryDom(e);
  }

  function onEvent(ch, ev) {
    switch (ev.type) {
      case 'input_audio_buffer.committed':
        ch.pending.push(ev.item_id);
        entryOf(ch, ev.item_id);
        break;

      case 'conversation.item.added':
      case 'conversation.item.created':
        if (ev.item && ev.item.id && !ch.serverItems.includes(ev.item.id)) {
          ch.serverItems.push(ev.item.id);
          while (ch.serverItems.length > MAX_CONTEXT_ITEMS) {
            const id = ch.serverItems.shift();
            sendTo(ch, { type: 'conversation.item.delete', item_id: id, event_id: 'del_' + id.slice(-20) });
          }
        }
        break;

      case 'conversation.item.input_audio_transcription.delta':
      case 'conversation.item.input_audio_transcription.completed': {
        if (ch.silenced.has(ev.item_id)) break;
        const e = entryOf(ch, ev.item_id);
        e.src = ev.type.endsWith('completed') ? (ev.transcript || e.src || '').trim() : e.src + (ev.delta || '');
        if (e.suppressed) break;
        if (ev.type.endsWith('completed') && e.dst && isJunkOutput(e, true)) {
          // Transcription arrivée après la réponse : la « traduction » était une simple copie
          e.suppressed = true;
          removeEntryDom(e);
          const i = S.history.findIndex((h) => h.id === e.id);
          if (i >= 0) { S.history.splice(i, 1); saveHistory(); el.histCount.textContent = '(' + S.history.length + ')'; }
          break;
        }
        if (e.dst && !isSilent(e.dst)) { renderEntry(e); if (ev.type.endsWith('completed')) persistEntry(e); }
        break;
      }

      case 'response.created': {
        const rid = ev.response && ev.response.id;
        if (isTypedResponse(ev.response)) {
          const itemId = 'typed_' + rid;
          ch.respToEntry.set(rid, itemId);
          const e = entryOf(ch, itemId);
          e.src = ch.typed.shift() || ''; e.dst = '';
          break;
        }
        const itemId = ch.pending.shift() || ('r_' + rid);
        ch.respToEntry.set(rid, itemId);
        entryOf(ch, itemId).dst = '';
        break;
      }

      case 'response.output_text.delta':
      case 'response.output_audio_transcript.delta': {
        const e = entryForResp(ch, ev.response_id);
        if (!e || e.suppressed) break;
        e.dst += ev.delta || '';
        if (e.dst.trim().startsWith(SILENT_MARK) || isJunkOutput(e, false)) {
          // Rien à traduire ou réponse parasite : on annule et on vide le son déjà parti
          dropResp(ch, ev.response_id, e);
          break;
        }
        renderLive(e); renderEntry(e);
        break;
      }

      case 'response.output_text.done':
      case 'response.output_audio_transcript.done': {
        const e = entryForResp(ch, ev.response_id);
        if (!e || e.suppressed) break;
        e.dst = (ev.text || ev.transcript || e.dst || '').trim();
        if (isJunkOutput(e, true)) { dropResp(ch, ev.response_id, e); break; }
        renderLive(e); renderEntry(e);
        break;
      }

      case 'response.done': {
        const r = ev.response || {};
        if (r.usage) { S.usage.input += r.usage.input_tokens || 0; S.usage.output += r.usage.output_tokens || 0; renderUsage(); }
        const e = entryForResp(ch, r.id);
        ch.respToEntry.delete(r.id);
        if (!e) break;
        const itemId = [...ch.entries].find(([, v]) => v === e);
        if (e.suppressed || isSilent(e.dst)) {
          removeEntryDom(e);
          if (itemId) { ch.silenced.add(itemId[0]); ch.entries.delete(itemId[0]); }
        } else { persistEntry(e); renderEntry(e); }
        break;
      }

      case 'error': {
        const er = ev.error || {};
        if ((er.event_id || '').startsWith('del_')) break;
        if (er.code === 'response_cancel_not_active' || /no active response/i.test(er.message || '')) break;
        toast('OpenAI (' + labelMode(ch.dir) + ') : ' + (er.message || 'erreur'), true);
        break;
      }
    }
  }

  /* ---------------------------------------------------------------
   * Voix originale en fond (volume 20 %) dans les écouteurs
   * ------------------------------------------------------------- */
  async function startMonitor() {
    if (buds()) return; // face à face : la voix originale s'entend directement
    const ch = channels.listen;
    if (!S.settings.hsMonitor || !ch || !ch.stream || monitorEl || !S.settings.hsEarOut) return;
    const m = new Audio();
    m.volume = 0.2;
    monitorEl = m;
    // Sortie écouteurs fixée AVANT la lecture : la voix originale ne doit jamais partir ailleurs
    try { await m.setSinkId(S.settings.hsEarOut); } catch { stopMonitor(); return; }
    if (monitorEl !== m) return;
    m.srcObject = ch.stream;
    m.play().catch(() => {});
  }

  /* ---------------------------------------------------------------
   * Jauge : niveau du son de l'appel et de votre micro (le plus fort)
   * ------------------------------------------------------------- */
  function startMeter() {
    stopMeter();
    try {
      meterCtx = new (window.AudioContext || window.webkitAudioContext)();
      meterCtx.resume().catch(() => {});
      const names = Object.keys(channels);
      const analysers = names.map((k) => {
        const a = meterCtx.createAnalyser(); a.fftSize = 512;
        meterCtx.createMediaStreamSource(channels[k].stream).connect(a);
        return a;
      });
      const buf = new Uint8Array(512);
      el.mic.classList.add('active');
      // Garde-fou : je parle mais « Son de l'appel » reste muet → l'appli d'appel
      // joue l'interlocuteur directement dans le casque au lieu de CABLE Input.
      const watch = { start: performance.now(), callHeard: false, micTalk: 0, warned: false };
      const tick = () => {
        let peak = 0;
        analysers.forEach((a, i) => {
          a.getByteTimeDomainData(buf);
          let sum = 0; for (let j = 0; j < buf.length; j++) { const v = (buf[j] - 128) / 128; sum += v * v; }
          const rms = Math.sqrt(sum / buf.length);
          peak = Math.max(peak, rms);
          if (names[i] === 'listen' && rms > 0.01) watch.callHeard = true;
          if (names[i] === 'speak' && rms > 0.03) watch.micTalk++;
        });
        if (!buds() && !watch.warned && !watch.callHeard && watch.micTalk > 240 && performance.now() - watch.start > 30000) {
          watch.warned = true;
          const p = (PROFILES[S.settings.hsProfile] || PROFILES.whatsapp).name;
          const msg = '🔇 Aucun son de l\'appel reçu depuis 30 s. Si vous entendez l\'interlocuteur en anglais sans traduction : dans ' + p + ', Haut-parleur = « CABLE Input » (pas le casque, pas « Par défaut »).';
          toast(msg, true);
        }
        el.micLevel.style.width = Math.min(100, peak * 400) + '%';
        meterRaf = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) { console.warn('Jauge écouteurs', e); }
  }
  function stopMeter() {
    cancelAnimationFrame(meterRaf);
    if (meterCtx) meterCtx.close().catch(() => {});
    meterCtx = null;
    el.mic.classList.remove('active');
    el.micLevel.style.width = '0';
  }

  /** Phrase tapée : traduite et envoyée uniquement vers l'appel (canal Parle). */
  function sendTyped(text) {
    const ch = channels.speak;
    if (!ch || !ch.dc || ch.dc.readyState !== 'open') return false;
    ch.typed.push(text);
    const req = typedRequest(text);
    if (buds() && !budsShared()) req.response.output_modalities = ['text']; // lu à l'écran par l'interlocuteur
    sendTo(ch, req);
    return true;
  }

  /* ---------------------------------------------------------------
   * Oreillettes : répartition gauche / droite
   *   partagé : ma langue dans MON oreillette, la sienne dans l'autre
   *   solo    : ma langue dans les deux oreillettes
   * Chrome exige que le flux WebRTC soit aussi branché sur un <audio>
   * (muet) pour que l'AudioContext reçoive le son.
   * ------------------------------------------------------------- */
  function routeBuds(ch, stream) {
    ch.audio.muted = true;
    try {
      if (!budsCtx) budsCtx = new (window.AudioContext || window.webkitAudioContext)();
      budsCtx.resume().catch(() => {});
      if (ch.node) { try { ch.node.disconnect(); } catch {} }
      const src = budsCtx.createMediaStreamSource(stream);
      const mine = S.settings.budsSide === 'right' ? 1 : -1;
      const pan = budsShared() ? (ch.dir === 'listen' ? mine : -mine) : 0;
      const p = budsCtx.createStereoPanner();
      p.pan.value = pan;
      src.connect(p).connect(budsCtx.destination);
      ch.node = src;
    } catch (e) {
      // Repli : lecture directe (les deux oreillettes entendent tout)
      console.warn('Répartition oreillettes indisponible', e);
      ch.audio.muted = false;
    }
  }

  /** Test : bip grave dans MON oreillette, puis bip aigu dans celle de l'interlocuteur. */
  function testBuds() {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume().catch(() => {});
    const mine = (document.getElementById('setBudsSide').value === 'right') ? 1 : -1;
    [[0, mine, 440], [0.35, mine, 440], [1.1, -mine, 880], [1.45, -mine, 880]].forEach(([t, pan, f]) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
      o.frequency.value = f; g.gain.value = 0.25; p.pan.value = pan;
      o.connect(g).connect(p).connect(ctx.destination);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.25);
    });
    setTimeout(() => ctx.close().catch(() => {}), 2500);
    toast('2 bips graves dans VOTRE oreillette, puis 2 bips aigus dans l’autre. Si tout sonne des deux côtés, Android est passé en son mono : choisissez « Micro du téléphone » dans Micro.', false);
  }

  /** Liste des micros pour le mode Oreillettes (micro du téléphone conseillé). */
  async function populateBuds(unlock) {
    const sel = document.getElementById('setBudsMic');
    let d;
    try { d = await listDevices(unlock); } catch (e) { toast('Accès au micro refusé : ' + e.message, true); return; }
    sel.innerHTML = '';
    const def = document.createElement('option');
    def.value = ''; def.textContent = 'Par défaut (choix d’Android)';
    sel.appendChild(def);
    d.inputs.filter((x) => x.deviceId && x.deviceId !== 'default').forEach((x, i) => {
      const o = document.createElement('option');
      o.value = x.deviceId; o.textContent = x.label || ('Micro ' + (i + 1));
      sel.appendChild(o);
    });
    if (S.settings.budsMic && [...sel.options].some((o) => o.value === S.settings.budsMic)) sel.value = S.settings.budsMic;
    if (!d.inputs.some((x) => x.label)) toast('Touchez « Détecter les micros » pour afficher leurs noms.');
  }

  return { autoSetup, renderProfileHelp, supported, populate, start, stop, isActive, testOutput, testInputs, sendTyped, setPaused, isPaused: () => paused, testBuds, populateBuds, buds, _channels: channels, _onEvent: onEvent };
})();
