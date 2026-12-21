// Télécommande PWA : envoie des commandes à l'extension Chrome via le serveur relais.
(async () => {
  await I18n.init();
  await Auth.init(); // session de compte éventuelle (retour de Google ou d'un lien e-mail compris)
  const t = I18n.t;
  const tn = I18n.tn;
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];

  // Catalogue unique (pwa/services.json), aussi utilisé pour générer celui de l'extension.
  // logo : fichier SVG (svgl.app / Simple Icons) ; sinon le nom est écrit dans la couleur du service.
  // kind : 'mark' = logo carré, 'word' = logo en longueur ; white : logo passé en blanc.
  let SERVICES = {};

  // Vignette d'un service (logo ou nom écrit) : taille 'lg' (tuile), 'md' (fenêtre) ou 'sm' (liste / en-tête)
  function badge(id, size) {
    const s = SERVICES[id];
    const el = document.createElement('span');
    el.className = `badge ${size}`;
    el.style.background = s.bg;
    if (s.logo) {
      const img = document.createElement('img');
      img.src = s.logo;
      img.alt = '';
      img.className = `${s.kind}${s.white ? ' white' : ''}`;
      el.append(img);
      if (s.caption && size !== 'sm') {
        const c = document.createElement('span');
        c.className = 'badge-caption';
        c.textContent = s.caption;
        el.append(c);
      }
    } else {
      const t = document.createElement('span');
      t.className = 'badge-text';
      t.textContent = s.text;
      t.style.color = s.fg || '#fff';
      // Noms longs (Paramount+, Rakuten TV…) : texte plus petit dans les petites vignettes
      if (size !== 'lg' && s.text.length > 7) t.style.fontSize = size === 'md' ? '8px' : '10px';
      el.append(t);
    }
    return el;
  }

  // Tuiles mises en avant + liste complète
  function buildApps() {
    for (const [id, s] of Object.entries(SERVICES)) {
      if (s.featured) {
        const tile = document.createElement('button');
        tile.className = 'app-tile';
        tile.dataset.service = id;
        tile.setAttribute('aria-label', s.name);
        tile.append(badge(id, 'lg'));
        $('#featured-apps').append(tile);
      }
      const row = document.createElement('button');
      row.className = 'list-row';
      row.dataset.service = id;
      row.append(badge(id, 'sm'));
      const name = document.createElement('span');
      name.className = 'row-main';
      name.innerHTML = '<strong></strong>';
      name.firstChild.textContent = s.name;
      row.append(name);
      row.insertAdjacentHTML('beforeend', '<svg class="ic chevron"><use href="#i-right"/></svg>');
      $('#all-apps').append(row);
    }
  }

  fetch('services.json')
    .then((r) => r.json())
    .then((catalog) => {
      SERVICES = catalog;
      buildApps();
      buildCatalogSettings();
      if (pendingService || last.site) showBrand(pendingService || last.site);
    })
    .catch(() => toast(t('apps.catalogMissing')));

  $('#apps-filter').addEventListener('input', () => {
    const q = $('#apps-filter').value.trim().toLowerCase();
    $$('#all-apps .list-row').forEach((r) => (r.hidden = q && !SERVICES[r.dataset.service].name.toLowerCase().includes(q)));
  });
  $('#apps-filter-form').addEventListener('submit', (e) => e.preventDefault());

  // ---------- PIN (depuis le QR code ?pin=1234, ou mémorisé) ----------
  const params = new URLSearchParams(location.search);
  if (params.get('pin')) {
    localStorage.setItem('pin', params.get('pin'));
    history.replaceState(null, '', location.pathname);
  }

  let ws;
  let retry = 0;
  let retryTimer = null;
  let hostConnected = false;
  let last = {}; // dernier état reçu de l'extension

  // ---------- Connexion ----------
  function connect() {
    // Une seule connexion à la fois : le retour dans l'appli et le délai de reconnexion
    // pouvaient chacun en ouvrir une (rendus en double, connexions qui s'accumulent)
    clearTimeout(retryTimer);
    if (Auth.user) return connectCloud();
    if (ws && ws.readyState <= WebSocket.OPEN) return showApp(); // déjà connecté : on réaffiche l'appli (retour de l'écran de compte)
    const pin = localStorage.getItem('pin');
    if (!pin) return showPin();
    showApp();
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws?role=remote&pin=${encodeURIComponent(pin)}`);
    setDevice('off', 'device.connecting');

    ws.onopen = () => {
      retry = 0;
      setDevice('warn', 'device.chromeOff');
    };
    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.type === 'host') {
        // Chrome vient de se connecter : on récupère les réglages Smart Skip
        if (msg.connected && !hostConnected) requestHostState();
        hostConnected = msg.connected;
        if (msg.name) setDeviceName(msg.name);
        setDevice(msg.connected ? 'on' : 'warn', msg.connected ? 'device.connected' : 'device.chromeOff');
        paintTrackPref();
      } else {
        handleHostMessage(msg);
      }
    };
    ws.onclose = (e) => {
      if (e.code === 4001) {
        localStorage.removeItem('pin');
        return showPin(t('pin.wrongCode'));
      }
      if (e.code === 4029) {
        // Trop d'essais : le serveur bloque ce téléphone quelques secondes
        localStorage.removeItem('pin');
        return showPin(t('pin.tooMany', { seconds: e.reason || 30 }));
      }
      hostConnected = false;
      paintTrackPref();
      setDevice('off', 'device.offline');
      retryTimer = setTimeout(connect, Math.min(1000 * 2 ** retry++, 10000));
    };
  }

  function extError(msg) {
    if (!msg.code) return msg.message || t('errors.ext.internal');
    const text = t(`errors.ext.${msg.code}`);
    return msg.code === 'internal' && msg.detail ? `${text} (${msg.detail})` : text;
  }

  function setDeviceName(name) {
    localStorage.setItem('deviceName', name);
    $$('.device-name').forEach((el) => (el.textContent = name));
  }
  // key : clé de traduction de l'état (device.connected…), gardée pour changer de langue
  let deviceState = ['off', 'device.connecting'];
  function setDevice(state, key) {
    deviceState = [state, key];
    const text = t(key);
    $$('.device-state').forEach((el) => el.classList.toggle('on', state === 'on'));
    $$('.device-state .dot, #remote-dot').forEach((d) => (d.className = 'dot ' + (state === 'off' ? '' : state)));
    $$('.device-state-text').forEach((el) => (el.textContent = text));
  }
  if (localStorage.getItem('deviceName')) setDeviceName(localStorage.getItem('deviceName'));

  function showPin(error = '') {
    $('#app').hidden = true;
    $('#auth-screen').hidden = true;
    $('#pin-screen').hidden = false;
    $('#pin-error').hidden = !error;
    $('#pin-error').textContent = error;
    $('#pin-input').value = '';
    $('#pin-input').focus();
  }
  function showApp() {
    $('#pin-screen').hidden = true;
    $('#auth-screen').hidden = true;
    $('#app').hidden = false;
  }

  $('#pin-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const pin = $('#pin-input').value.trim();
    if (!/^\d{6}$/.test(pin)) return;
    localStorage.setItem('pin', pin);
    connect();
  });

  $('#change-pin').addEventListener('click', () => {
    localStorage.removeItem('pin');
    clearTimeout(retryTimer);
    if (ws) {
      ws.onclose = null;
      ws.close();
      ws = null;
    }
    showPin();
  });

  // ---------- Onglets ----------
  // Pages rattachées à un onglet (l'onglet reste allumé dans la barre)
  const PARENT_TAB = { smartskip: 'settings', searchsettings: 'settings', history: 'home', devices: 'settings', 'profile-edit': 'settings', privacy: 'settings' };

  function showTab(name) {
    $$('.view').forEach((v) => (v.hidden = v.dataset.view !== name));
    const tab = PARENT_TAB[name] || name;
    $$('.tabbar-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    // Différé : au démarrage, showTab() est appelée avant la déclaration des variables Smart Skip
    if (name === 'smartskip') queueMicrotask(openSmartSkip);
    if (name === 'search') queueMicrotask(enterSearch);
    if (name === 'searchsettings') queueMicrotask(buildCatalogSettings);
    if (name === 'home') queueMicrotask(loadHome);
    if (name === 'history') queueMicrotask(() => loadHistory(true));
    if (name === 'devices') queueMicrotask(loadDevices);
    if (name === 'profile-edit') queueMicrotask(openProfileEdit);
    if (name === 'privacy') queueMicrotask(openPrivacy);
    localStorage.setItem('tab', name);
    scrollTo(0, 0);
  }
  $$('.tabbar-btn').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  showTab(localStorage.getItem('tab') || 'home');

  // ---------- Envoi des commandes ----------
  // Messages de l'extension : relais local (Wi-Fi) ou canal de l'appareil (compte)
  function handleHostMessage(msg) {
    if (msg.type === 'trackPref') {
      trackPrefEnabled = !!msg.enabled;
      paintTrackPref();
      if (!$('[data-view="home"]').hidden) renderHome();
    } else if (msg.type === 'status') {
      last = msg;
      render(msg);
    } else if (msg.type === 'results') {
      lastResults = { msg, at: Date.now() };
      renderResults(msg);
    } else if (msg.type === 'watchStatus') {
      watchStatus(msg);
    } else if (msg.type === 'skipPrefs') {
      skip = { prefs: msg.prefs, support: msg.support };
      localStorage.setItem('skipPrefs', JSON.stringify(skip));
      renderSkip();
    } else if (msg.type === 'skipEvent') {
      skipToast(msg);
    } else if (msg.type === 'tracks') {
      onTracks(msg);
    } else if (msg.type === 'error') {
      toast(extError(msg));
    }
  }
  // Envoi sans retour visuel (demandes d'état) : canal du compte, sinon relais local
  function rawSend(obj) {
    if (CloudRemote.active) return CloudRemote.send(obj);
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
    return true;
  }
  function requestHostState() {
    rawSend({ type: 'cmd', cmd: 'getSkipPrefs' });
    rawSend({ type: 'cmd', cmd: 'getTrackPref' });
  }

  function send(cmd, extra = {}) {
    if (navigator.vibrate) navigator.vibrate(10);
    if (CloudRemote.active) {
      if (!CloudRemote.connected) return toast(t('conn.noChrome'));
      if (CloudRemote.control !== 'mine') return toast(t('control.takeFirst'));
      return CloudRemote.send({ ...extra, type: 'cmd', cmd });
    }
    if (!ws || ws.readyState !== WebSocket.OPEN) return toast(t('conn.noServer'));
    if (!hostConnected) return toast(t('conn.noChrome'));
    // type et cmd en dernier : un champ de la commande ne doit jamais les écraser
    ws.send(JSON.stringify({ ...extra, type: 'cmd', cmd }));
    return true;
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.goto) return showTab(b.dataset.goto);
    if (b.dataset.sheet) return openSheet(b.dataset.sheet);
    if (b.hasAttribute('data-close')) return closeSheet();
    if (b.dataset.service) return openService(b.dataset.service);
    if (b.dataset.action === 'search') return openSearch();
    if (b.dataset.nav) return send('nav', { dir: b.dataset.nav });
    if (b.dataset.cmd === 'home') {
      // Accueil du service en cours ; sans service connu, on propose d'en choisir un
      const cur = SERVICES[last.site] ? last.site : pendingService;
      if (cur) return send('open', { service: cur });
      toast(t('apps.chooseFirst'));
      return showTab('apps');
    }
    if (b.dataset.cmd) send(b.dataset.cmd, b.dataset.delta ? { delta: Number(b.dataset.delta) } : {});
  });

  // Glisser sur le pavé = direction (un simple tap reste géré par les boutons)
  const pad = $('#pad');
  let start = null;
  pad.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    start = { x: t.clientX, y: t.clientY };
  }, { passive: true });
  pad.addEventListener('touchend', (e) => {
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    start = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 30) return;
    e.preventDefault();
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    send('nav', { dir });
    pad.classList.add('flash');
    setTimeout(() => pad.classList.remove('flash'), 150);
  });

  // ---------- Audio et sous-titres (Netflix) ----------
  // L'extension répond à getTracks / setTrack par un message `tracks` :
  // { audio: [{ id, label, active }], subtitles: [...], unsupported? } ; la piste « Désactivés » a l'id `none`.
  let tracks = null; // dernière liste reçue (null = inconnue)
  let tracksUnsupported = false;
  let tracksLoading = false;
  let tracksRetry; // renvoi de getTracks si la confirmation d'un choix n'arrive pas
  let tracksAvail = false;
  const TRACKS_OFF = () => t('tracks.unavailable');
  const tracksAvailable = () => !!(last.inPlayer && last.can && last.can.tracks);

  // Demande silencieuse (sans vibration ni message) : remplit le résumé en arrière-plan
  function askTracks() {
    if (!hostConnected || (!CloudRemote.active && (!ws || ws.readyState !== WebSocket.OPEN))) return;
    rawSend({ type: 'cmd', cmd: 'getTracks' });
  }
  // « Désactivés » en tête des sous-titres
  const subsList = (t) => {
    const l = t.subtitles || [];
    return [...l.filter((x) => x.id === 'none'), ...l.filter((x) => x.id !== 'none')];
  };

  function tracksSummary() {
    if (!tracksAvailable() || tracksUnsupported) return TRACKS_OFF();
    if (!tracks) return t('tracks.summaryEmpty');
    const a = (tracks.audio || []).find((x) => x.active);
    const st = (tracks.subtitles || []).find((x) => x.active);
    const subs = !st || st.id === 'none' ? t('tracks.subsOff') : t('tracks.subsOn', { label: st.label });
    return a ? `${a.label} · ${subs}` : subs;
  }
  function paintTracksRow() {
    $('#tracks-row').disabled = !tracksAvailable();
    $('#tracks-summary').textContent = tracksSummary();
  }

  function trackRow(kind, t) {
    const b = document.createElement('button');
    b.className = 'list-row' + (t.active ? ' active' : '');
    b.setAttribute('aria-pressed', String(!!t.active));
    b.innerHTML = '<span class="row-main"><strong></strong></span><svg class="ic track-check" aria-hidden="true"><use href="#i-check"/></svg>';
    b.querySelector('strong').textContent = t.label;
    b.addEventListener('click', () => chooseTrack(kind, t));
    return b;
  }
  function renderTracksSheet() {
    if ($('#sheet-tracks').hidden) return;
    const msg = !tracksAvailable() || tracksUnsupported ? TRACKS_OFF() : tracksLoading || !tracks ? t('common.loading') : '';
    $('#tracks-state').hidden = !msg;
    $('#tracks-state').textContent = msg;
    $('#tracks-lists').hidden = !!msg;
    if (msg) return;
    $('#tracks-audio').replaceChildren(...(tracks.audio || []).map((t) => trackRow('audio', t)));
    $('#tracks-subs').replaceChildren(...subsList(tracks).map((t) => trackRow('subs', t)));
  }

  function chooseTrack(kind, t) {
    if (t.active || !tracks) return;
    if (!send('setTrack', { kind, id: t.id })) return;
    // Affichage optimiste : la coche bouge tout de suite, le prochain `tracks` fait foi
    const key = kind === 'audio' ? 'audio' : 'subtitles';
    tracks = { ...tracks, [key]: (tracks[key] || []).map((x) => ({ ...x, active: x === t })) };
    renderTracksSheet();
    paintTracksRow();
    clearTimeout(tracksRetry);
    tracksRetry = setTimeout(askTracks, 3000);
  }

  function onTracks(msg) {
    clearTimeout(tracksRetry);
    tracksLoading = false;
    tracksUnsupported = !!msg.unsupported;
    tracks = msg.unsupported ? null : { audio: msg.audio || [], subtitles: msg.subtitles || [] };
    paintTracksRow();
    renderTracksSheet();
  }

  $('#tracks-row').addEventListener('click', () => {
    if (!tracksAvailable()) return;
    tracksLoading = true;
    openSheet('tracks', false);
    renderTracksSheet();
    send('getTracks');
  });

  // ---------- Applications et recherche ----------
  let searchService = null;
  let pendingService = null;
  let lastResults = null; // derniers résultats relevés sur l'ordinateur (pour « Choisis le bon titre »)

  function openService(service) {
    send('open', { service });
    closeSheet();
    $('#apps-filter').value = '';
    $$('#all-apps .list-row').forEach((r) => (r.hidden = false));
    pendingService = service; // affiché tout de suite, avant le premier état de l'onglet
    showBrand(service);
    showTab('remote');
  }

  // Loupe de la télécommande : recherche sur le service en cours
  function openSearch() {
    const service = SERVICES[last.site] ? last.site : pendingService;
    if (!service) {
      toast(t('apps.chooseFirst'));
      return showTab('apps');
    }
    searchService = service;
    $('#search-title').textContent = t('contextSearch.titleOn', { service: SERVICES[service].name });
    $('#search-logo').replaceChildren(badge(service, 'md'));
    $('#search-input').value = '';
    $('#results-wrap').hidden = true;
    renderRecent();
    openSheet('search');
  }

  const recentKey = () => `recent:${searchService}`;
  const getRecent = () => {
    try {
      const list = JSON.parse(localStorage.getItem(recentKey()) || '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return []; // valeur abîmée : on repart d'une liste vide plutôt que de planter
    }
  };

  function renderRecent() {
    const list = getRecent();
    $('#recent-wrap').hidden = !list.length;
    $('#recent').innerHTML = '';
    for (const q of list) {
      const chip = document.createElement('button');
      chip.className = 'chip';
      chip.innerHTML = '<svg class="ic"><use href="#i-clock"/></svg>';
      chip.append(q);
      chip.addEventListener('click', () => runSearch(q));
      $('#recent').append(chip);
    }
  }

  function runSearch(q) {
    q = q.trim();
    if (!q) return;
    send('search', { q });
    const list = [q, ...getRecent().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8);
    localStorage.setItem(recentKey(), JSON.stringify(list));
    $('#search-input').value = q;
    $('#search-input').blur();
    $('#recent-wrap').hidden = true;
    $('#results-wrap').hidden = false;
    $('#results-title').textContent = t('contextSearch.resultsFor', { q });
    $('#results-state').textContent = t('contextSearch.searching');
    $('#results-state').hidden = false;
    $('#results').replaceChildren();
  }

  // Résultats relevés par l'extension sur la page de recherche
  function renderResults(msg) {
    if ($('#sheet-search').hidden) return;
    const box = $('#results');
    box.replaceChildren();
    $('#results-state').hidden = !!msg.items.length;
    $('#results-state').textContent = t('contextSearch.noReadable');
    for (const it of msg.items) {
      const b = document.createElement('button');
      b.className = 'result';
      const img = document.createElement('img');
      img.src = it.img;
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.onerror = () => img.replaceWith(Object.assign(document.createElement('span'), { className: 'result-ph' }));
      const t = document.createElement('span');
      t.textContent = it.label;
      b.append(img, t);
      b.addEventListener('click', () => {
        send('pick', { i: it.i });
        closeSheet();
        showTab('remote');
        toast(t('contextSearch.opening', { title: it.label }));
      });
      box.append(b);
    }
  }

  $('#search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch($('#search-input').value);
  });

  // ---------- Panneaux ----------
  function openSheet(name, focus = true) {
    closeSheet();
    $('#sheet-backdrop').hidden = false;
    $(`#sheet-${name}`).hidden = false;
    if (name === 'search' && focus) setTimeout(() => $('#search-input').focus(), 250);
  }
  function closeSheet() {
    $('#sheet-backdrop').hidden = true;
    $$('.sheet').forEach((s) => (s.hidden = true));
  }
  $('#sheet-backdrop').addEventListener('click', closeSheet);

  // ---------- Affichage de l'état ----------
  const fmt = (s) => {
    if (!isFinite(s) || s < 0) return '0:00';
    s = Math.floor(s);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  };

  // « Série · E1 · Épisode » ou « E1 - Épisode — Série » → titre + sous-titre
  function splitTitle(t) {
    if (!t) return ['', ''];
    if (t.includes(' — ')) {
      const [ep, ...series] = t.split(' — ');
      return [series.join(' — '), ep];
    }
    const [head, ...rest] = t.split(' · ');
    return [head, rest.join(' · ')];
  }

  let lastLogo = '';
  let lastArt = '';
  let wasInPlayer = false;

  // Logo du service en cours (télécommande, carte de lecture, tuile active)
  function showBrand(id) {
    if (id === lastLogo) return;
    lastLogo = id;
    const svc = SERVICES[id];
    document.documentElement.style.setProperty('--accent', svc ? svc.color : '#9C51FB');
    $('#remote-brand').replaceChildren(...(svc ? [badge(id, 'sm')] : []));
    $('#now-logo').replaceChildren(...(svc ? [badge(id, 'sm')] : []));
    $('#now-logo').hidden = !svc;
    $$('.app-tile').forEach((t) => t.classList.toggle('active', t.dataset.service === id));
  }

  function render(s) {
    const svc = SERVICES[s.site];
    if (svc) {
      pendingService = null;
      showBrand(s.site);
    }

    // Une vidéo démarre dans le lecteur : on passe sur « Lecture » ; on revient à la télécommande en sortant
    const enteredPlayer = s.inPlayer && !wasInPlayer;
    if (enteredPlayer) showTab('play');
    else if (!s.inPlayer && wasInPlayer && localStorage.getItem('tab') === 'play') showTab('remote');
    wasInPlayer = !!s.inPlayer;

    // Titre
    let title, sub;
    if (s.hasVideo && s.title) [title, sub] = splitTitle(s.title);
    else if (s.focused) [title, sub] = [s.focused, t('play.selection', { service: svc ? svc.name : '' })];
    else if (svc) [title, sub] = [svc.name, t('play.browsing')];
    else [title, sub] = [t('play.rien_en_lecture'), t('play.choisis_un_programme_depuis')];
    $('#now-title').textContent = title;
    $('#now-sub').textContent = sub || (svc ? svc.name : '');

    // Image du programme
    // Seulement dans le lecteur : sur l'accueil, la bande-annonce de la bannière compte aussi
    // comme une vidéo, et l'image retenue serait celle d'un ancien titre
    const art = (s.inPlayer && s.artwork) || '';
    if (art !== lastArt) {
      lastArt = art;
      const img = $('#now-art');
      img.hidden = !art;
      if (art) {
        img.onerror = () => (img.hidden = true);
        img.src = art;
      }
    }

    // Progression (durée inconnue sur Disney+ : position seule)
    const known = s.hasVideo && s.duration > 0;
    $('#progress').classList.toggle('unknown', !known);
    const pct = known ? Math.min(100, (s.currentTime / s.duration) * 100) : 0;
    $('#progress-fill').style.width = `${pct}%`;
    $('#progress-thumb').style.left = `${pct}%`;
    $('#t-cur').textContent = s.hasVideo ? fmt(s.currentTime) : '0:00';
    $('#t-dur').textContent = known ? fmt(s.duration) : '';

    // Tuile « Passer » : active seulement s'il y a une intro ou un récap à passer
    const canSkip = s.inPlayer && s.can && s.can.skip;
    $('#tile-skip').disabled = !canSkip;
    $('#tile-skip-label').innerHTML = t(canSkip === 'recap' ? 'play.skipRecap' : 'play.passer_l_intro');
    // Mention AUTO : Smart Skip s'en occupe sur ce service
    $('#tile-skip .tile-auto').hidden = !skipEffective(s.site, canSkip || 'intro');
    $('#tile-next .tile-auto').hidden = !(skipEffective(s.site, 'next') || skipEffective(s.site, 'credits'));

    // Lecture / pause
    const icon = s.hasVideo && !s.paused ? '#i-pause' : '#i-play';
    $$('.play-ic use').forEach((u) => u.setAttribute('href', icon));

    // Audio et sous-titres : une demande à l'entrée dans le lecteur pour remplir le résumé
    if (enteredPlayer) {
      tracks = null;
      tracksUnsupported = false;
      askTracks();
    }
    paintTracksRow();
    const avail = tracksAvailable();
    if (avail !== tracksAvail) {
      tracksAvail = avail;
      renderTracksSheet();
    }
  }

  // ---------- Smart Skip ----------
  // Les réglages font foi dans l'extension (chrome.storage) ; le téléphone en garde une
  // copie pour s'afficher tout de suite, et envoie l'objet complet à chaque bascule.
  // Textes dans pwa/i18n (skip.items.<clé>.title / sub / done)
  const SKIP_ITEMS = [
    { key: 'intro', icon: 'i-next' },
    { key: 'recap', icon: 'i-rewind' },
    { key: 'credits', icon: 'i-film' },
    { key: 'next', icon: 'i-play' },
    { key: 'continue', icon: 'i-loop' },
    { key: 'previews', icon: 'i-ff' },
  ];
  const skipText = (it, field) => t(`skip.items.${it.key}.${field}`);
  const SKIP_DEFAULT = {
    prefs: { enabled: true, general: { intro: true, recap: true, credits: false, next: false, continue: false, previews: false }, platforms: {} },
    support: null, // inconnu tant que Chrome n'a pas répondu
  };
  let skip = SKIP_DEFAULT;
  try {
    skip = JSON.parse(localStorage.getItem('skipPrefs')) || SKIP_DEFAULT;
  } catch {}
  let skipPlatform = 'all';

  const platformName = (id) => (SERVICES[id] ? SERVICES[id].name : id);
  // Prise en charge : une plateforme précise, ou au moins une plateforme en mode « Toutes »
  function skipSupported(key, platform) {
    if (!skip.support) return key !== 'previews';
    if (platform === 'all') return Object.values(skip.support).some((list) => list.includes(key));
    return (skip.support[platform] || []).includes(key);
  }

  // Même règle que skipEnabled() de l'extension : activé, pris en charge, surcharge sinon général
  function skipEffective(site, key) {
    const { prefs, support } = skip;
    if (!prefs.enabled || !support || !(support[site] || []).includes(key)) return false;
    const over = prefs.platforms[site] || {};
    return key in over ? over[key] : !!prefs.general[key];
  }

  function openSmartSkip() {
    // Présélection du service en cours s'il a des automatisations
    const cur = last.site || pendingService;
    skipPlatform = $(`#skip-platform option[value="${cur}"]`) ? cur : 'all';
    $('#skip-platform').value = skipPlatform;
    renderSkip();
  }

  function renderSkip() {
    const { prefs } = skip;
    const over = skipPlatform === 'all' ? {} : prefs.platforms[skipPlatform] || {};
    const activeCount = SKIP_ITEMS.filter((it) => prefs.general[it.key] && skipSupported(it.key, 'all')).length;

    $('#skip-summary').textContent = prefs.enabled ? tn('skip.summaryOn', activeCount) : t('skip.summaryOff');
    $('#skip-enabled').checked = prefs.enabled;
    $('#skip-hero-state').textContent = prefs.enabled ? t('skip.heroOn') : t('skip.heroOff');
    $('#skip-list').classList.toggle('disabled', !prefs.enabled);
    $('#skip-reset').hidden = !Object.keys(over).length;

    $('#skip-list').replaceChildren(...SKIP_ITEMS.map((it) => {
      const supported = skipSupported(it.key, skipPlatform);
      const value = it.key in over ? over[it.key] : prefs.general[it.key];
      const row = document.createElement('label');
      row.className = 'list-row' + (supported ? '' : ' off');
      row.innerHTML = `<span class="row-ic"><svg class="ic"><use href="#${it.icon}"/></svg></span>
        <span class="row-main"><strong></strong><span class="muted"></span></span>
        <span class="switch"><input type="checkbox" /><span></span></span>`;
      row.querySelector('strong').textContent = skipText(it, 'title');
      if (it.key in over) row.querySelector('strong').append(Object.assign(document.createElement('span'), { className: 'tag-custom', textContent: t('skip.custom') }));
      row.querySelector('.muted').textContent = supported ? skipText(it, 'sub')
        : skipPlatform === 'all' ? t('skip.notYet') : t('skip.notOn', { service: platformName(skipPlatform) });
      const input = row.querySelector('input');
      input.checked = supported && value;
      input.disabled = !supported || !prefs.enabled;
      input.setAttribute('aria-label', skipText(it, 'title'));
      input.addEventListener('change', () => updateSkip((p) => {
        if (skipPlatform === 'all') p.general[it.key] = input.checked;
        else p.platforms[skipPlatform] = { ...p.platforms[skipPlatform], [it.key]: input.checked };
      }));
      return row;
    }));
  }

  // Modification : affichage immédiat, puis envoi à l'extension (qui rediffuse à tous)
  function updateSkip(change) {
    // Compte : enregistré dans le compte (l'extension l'applique d'elle-même), même ordinateur éteint
    if (Auth.user) {
      const prefs = JSON.parse(JSON.stringify(skip.prefs));
      change(prefs);
      skip = { ...skip, prefs };
      localStorage.setItem('skipPrefs', JSON.stringify(skip));
      renderSkip();
      saveSetting('smart_skip', prefs);
      return;
    }
    if (!ws || ws.readyState !== WebSocket.OPEN || !hostConnected) {
      toast(t('skip.notSaved'));
      return renderSkip(); // on remet l'affichage dans l'état réel
    }
    const prefs = JSON.parse(JSON.stringify(skip.prefs));
    change(prefs);
    skip = { ...skip, prefs };
    localStorage.setItem('skipPrefs', JSON.stringify(skip));
    renderSkip();
    send('setSkipPrefs', { prefs });
  }

  $('#skip-enabled').addEventListener('change', (e) => updateSkip((p) => (p.enabled = e.target.checked)));
  $('#skip-platform').addEventListener('change', (e) => {
    skipPlatform = e.target.value;
    renderSkip();
  });
  $('#skip-reset').addEventListener('click', () => updateSkip((p) => delete p.platforms[skipPlatform]));
  renderSkip();

  // Compte rendu d'une action : succès automatique, ou bouton manuel introuvable
  function skipToast({ action, source, ok }) {
    const it = SKIP_ITEMS.find((x) => x.key === action);
    if (source === 'auto' && ok && it) toast(t('skip.autoDone', { action: skipText(it, 'done') }));
    else if (source === 'manual' && !ok) toast(action === 'next' ? t('skip.noNext') : t('skip.noButton'));
  }

  // ---------- Recherche universelle : où regarder un film ou une série ----------
  // Le serveur interroge TMDB (données JustWatch) ; le téléphone affiche les plateformes
  // puis envoie « watch » à l'extension, qui ouvre la plateforme et va sur le titre.
  // Pays proposés ; leur nom vient d'Intl.DisplayNames dans la langue de l'appli
  const COUNTRIES = ['FR', 'BE', 'CH', 'LU', 'CA', 'US', 'GB', 'IE', 'DE', 'AT', 'ES', 'IT', 'PT', 'NL', 'AU', 'JP', 'BR', 'MX'];
  // Types d'offre ; libellés dans pwa/i18n (offers.<code>.short / long)
  const KINDS = ['abonnement', 'gratuit', 'abonnement_supplementaire', 'location', 'achat'];
  // Erreurs du catalogue et états de « watch » : textes dans pwa/i18n (catalog.errors, watch)
  const CATALOG_ERRORS = ['no_key', 'quota', 'rate_limited', 'timeout', 'provider_down', 'offline', 'auth'];
  const WATCH_STATES = ['opening', 'on_title', 'playing', 'login_required', 'subscription_required', 'purchase_required', 'choose_result', 'failed'];
  const catalogError = (code) => [t(`catalog.errors.${code}.title`), t(`catalog.errors.${code}.text`)];

  const readList = (key) => {
    try {
      const list = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  };
  // Pays par défaut : celui de la langue du téléphone (fr-BE → BE), sinon la France
  function defaultRegion() {
    const m = /[-_]([A-Za-z]{2})(?:$|[-_])/.exec(navigator.language || '');
    return m ? m[1].toUpperCase() : 'FR';
  }
  const region = () => localStorage.getItem('catalogRegion') || defaultRegion();
  function countryName(code) {
    try {
      return new Intl.DisplayNames([I18n.lang], { type: 'region' }).of(code);
    } catch {
      return code;
    }
  }
  const myPlatforms = () => readList('myPlatforms');
  const isMine = (service) => !!service && myPlatforms().includes(service);
  const supported = (service) => !!service && !!SERVICES[service];

  // Appel à l'API du serveur ; toute erreur devient { code } (no_key, quota, offline…)
  async function catalogApi(path, signal) {
    let res;
    try {
      // Mode compte : la session remplace le code PIN pour la recherche universelle
      const headers = { 'X-Pin': localStorage.getItem('pin') || '' };
      if (Auth.session) headers.Authorization = `Bearer ${Auth.session.access_token}`;
      res = await fetch(path, { headers, signal, cache: 'no-store' });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      throw Object.assign(new Error('network'), { code: navigator.onLine === false ? 'offline' : 'provider_down' });
    }
    let body = null;
    try {
      body = await res.json();
    } catch {}
    if (!res.ok || !body || body.error) {
      const code = body && CATALOG_ERRORS.includes(body.error) ? body.error
        : res.status === 401 || res.status === 403 ? 'auth'
        : res.status === 429 ? 'rate_limited'
        : 'provider_down'; // 404 compris : l'API n'existe pas encore sur ce serveur
      throw Object.assign(new Error(code), { code });
    }
    return body;
  }

  // --- Éléments d'affichage ---
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const icon = (id, cls = '') => {
    const s = el('span');
    s.innerHTML = `<svg class="ic ${cls}"><use href="#${id}"/></svg>`;
    return s.firstChild;
  };

  function posterEl(src, cls) {
    const ph = el('span', `${cls} u-ph`);
    ph.append(icon('i-film'));
    if (!src) return ph;
    const img = el('img', cls);
    img.src = src;
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => img.replaceWith(ph);
    return img;
  }

  // Bloc d'état (vide, erreur…) avec bouton facultatif
  function uShow(iconId, title, text, action, tone = '') {
    const box = $('#u-state');
    box.className = `u-state ${tone}`;
    box.replaceChildren(icon(iconId), el('strong', '', title), el('span', 'muted', text));
    if (action) {
      const b = el('button', 'u-retry', action[0]);
      b.type = 'button';
      b.addEventListener('click', action[1]);
      box.append(b);
    }
    box.hidden = false;
  }
  function uError(code, retry) {
    const [title, text] = catalogError(CATALOG_ERRORS.includes(code) ? code : 'provider_down');
    uShow('i-info', title, text, retry && [t('common.retry'), retry], 'warn');
  }

  // --- État de la recherche ---
  let uSeq = 0; // numéro de la dernière requête : les réponses plus anciennes sont ignorées
  let uCtrl = null; // annule la requête en cours
  let uTimer = null; // attente de 500 ms après la frappe
  let uQuery = '';
  let uLastType = null;
  let uResults = [];
  let uFilter = 'all';
  let uStatus = null; // null = jamais vérifié, 'ok', ou un code d'erreur
  const provCache = new Map(); // 'movie:1' → plateformes ; null = échec, à redemander
  const keyOf = (r) => `${r.type}:${r.id}`;
  const typeFor = (f) => (f === 'movie' || f === 'tv' ? f : 'all');

  function cancelSearch() {
    clearTimeout(uTimer);
    uTimer = null;
    uSeq++;
    if (uCtrl) uCtrl.abort();
    uCtrl = null;
  }

  async function checkCatalog() {
    try {
      const s = await catalogApi('/api/catalog/status');
      uStatus = !s.tmdb ? 'no_key' : s.quotaLeft === 0 ? 'quota' : 'ok';
    } catch (e) {
      uStatus = e.code || 'provider_down';
    }
    if (!$('#u-input').value.trim()) uIdle();
  }

  function enterSearch() {
    if (uStatus !== 'ok') checkCatalog();
    if (!$('#u-input').value.trim() && $('#u-detail').hidden) uIdle();
  }

  // Champ vide (ou trop court) : recherches récentes, ou message d'accueil / d'erreur
  function uIdle() {
    $('#u-results').replaceChildren();
    const empty = !$('#u-input').value.trim();
    const recent = readList('catalogRecent');
    $('#u-recent-wrap').hidden = !(empty && recent.length);
    if (empty && recent.length) renderURecent(recent);
    if (empty && uStatus && uStatus !== 'ok') uError(uStatus, () => { uStatus = null; checkCatalog(); });
    else if (empty && !recent.length) uShow('i-search', t('catalog.introTitle'), t('catalog.introText'));
    else if (!empty) uShow('i-search', t('catalog.minTitle'), t('catalog.minText'));
    else $('#u-state').hidden = true;
  }

  function renderURecent(list) {
    $('#u-recent').replaceChildren(...list.map((q) => {
      const chip = el('button', 'chip');
      chip.type = 'button';
      chip.append(icon('i-clock'), q);
      chip.addEventListener('click', () => {
        $('#u-input').value = q;
        $('#u-clear').hidden = false;
        uSearch(q);
      });
      return chip;
    }));
  }
  function saveURecent(q) {
    const list = [q, ...readList('catalogRecent').filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8);
    localStorage.setItem('catalogRecent', JSON.stringify(list));
  }

  function uSkeleton() {
    $('#u-state').hidden = true;
    $('#u-recent-wrap').hidden = true;
    $('#u-results').replaceChildren(...Array.from({ length: 4 }, () => {
      const row = el('div', 'list-row u-row');
      row.setAttribute('aria-hidden', 'true');
      row.innerHTML = '<span class="u-poster skel"></span><span class="row-main"><span class="skel line"></span><span class="skel line short"></span><span class="u-prov"><span class="skel"></span><span class="skel"></span></span></span>';
      return row;
    }));
  }

  async function uSearch(q) {
    cancelSearch();
    const ctrl = (uCtrl = new AbortController());
    const seq = uSeq;
    const type = typeFor(uFilter);
    uQuery = q;
    uSkeleton();
    try {
      const params = new URLSearchParams({ q, type, region: region(), lang: I18n.locale });
      const data = await catalogApi(`/api/catalog/search?${params}`, ctrl.signal);
      if (seq !== uSeq) return; // une recherche plus récente a pris le relais
      uResults = Array.isArray(data.results) ? data.results.filter((r) => r && r.id != null) : [];
      uLastType = type;
      uStatus = 'ok';
      if (uResults.length) saveURecent(q);
      renderUResults();
      loadProviders(seq, ctrl.signal);
    } catch (e) {
      if (e.name === 'AbortError' || seq !== uSeq) return;
      uResults = [];
      uLastType = null;
      $('#u-results').replaceChildren();
      uError(e.code, () => uSearch(q));
    }
  }

  // Plateformes des résultats affichés, par lots de 8, avec un squelette en attendant
  async function loadProviders(seq, signal) {
    const reg = region();
    const keys = uResults.map(keyOf).filter((k) => provCache.get(k) == null);
    for (let i = 0; i < keys.length; i += 8) {
      const chunk = keys.slice(i, i + 8);
      let data = null;
      try {
        const params = new URLSearchParams({ ids: chunk.join(','), region: reg });
        data = await catalogApi(`/api/catalog/providers?${params}`, signal);
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
      if (seq !== uSeq || reg !== region()) return;
      const got = (data && data.providers) || {};
      for (const k of chunk) provCache.set(k, data ? (Array.isArray(got[k]) ? got[k] : []) : null);
      if (uFilter === 'mine') renderUResults();
      else chunk.forEach((k) => {
        const cell = $(`#u-results [data-key="${CSS.escape(k)}"] .u-prov`);
        if (cell) fillProviders(cell, k);
      });
    }
  }

  // Une plateforme par service (ou par nom s'il n'est pas pris en charge), les miennes en premier
  function uniqueProviders(list) {
    const seen = new Set();
    return list.filter((p) => {
      const k = p && (p.service || p.name);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  const rank = (p) => (isMine(p.service) ? 0 : supported(p.service) ? 1 : 2);

  function fillProviders(cell, key) {
    const list = provCache.get(key);
    if (list === undefined) {
      cell.innerHTML = '<span class="skel"></span><span class="skel"></span>';
      return;
    }
    if (list === null) return cell.replaceChildren(); // échec : on n'affiche rien
    const all = uniqueProviders(list);
    if (!all.length) return cell.replaceChildren(el('span', 'u-none', t('catalog.nowhere')));
    const shown = all.filter((p) => supported(p.service)).sort((a, b) => rank(a) - rank(b)).slice(0, 3);
    cell.replaceChildren(...shown.map((p) => badge(p.service, 'sm')));
    const more = all.length - shown.length;
    if (more > 0) cell.append(el('span', 'u-more', shown.length ? `+${more}` : tn('catalog.unsupportedCount', more)));
  }

  function resultRow(r) {
    const b = el('button', 'list-row u-row');
    b.type = 'button';
    b.dataset.key = keyOf(r);
    const main = el('span', 'row-main');
    const prov = el('span', 'u-prov');
    main.append(
      el('strong', '', r.title || t('common.untitled')),
      el('span', 'muted', [r.year, r.type === 'tv' ? t('common.series') : t('common.movie')].filter(Boolean).join(' · ')),
      prov,
    );
    b.append(posterEl(r.poster, 'u-poster'), main, icon('i-right', 'chevron'));
    fillProviders(prov, keyOf(r));
    b.addEventListener('click', () => openDetail(r));
    return b;
  }

  function renderUResults() {
    const box = $('#u-results');
    $('#u-state').hidden = true;
    $('#u-recent-wrap').hidden = true;
    let list = uResults;
    if (uFilter === 'mine') {
      if (!myPlatforms().length) {
        box.replaceChildren();
        return uShow('i-settings', t('catalog.noPlatformsTitle'), t('catalog.noPlatformsText'), [t('catalog.choosePlatforms'), () => showTab('searchsettings')]);
      }
      // En attendant les plateformes, le résultat reste affiché (avec son squelette)
      list = uResults.filter((r) => {
        const p = provCache.get(keyOf(r));
        return p === undefined || (p && p.some((x) => isMine(x.service)));
      });
    }
    if (!list.length) {
      box.replaceChildren();
      return uFilter === 'mine' && uResults.length
        ? uShow('i-search', t('catalog.notMineTitle'), t('catalog.notMineText', { q: uQuery }))
        : uShow('i-search', t('catalog.noResultTitle'), t('catalog.noResultText', { q: uQuery }));
    }
    box.replaceChildren(...list.map(resultRow));
  }

  function uInput() {
    const q = $('#u-input').value.trim();
    $('#u-clear').hidden = !$('#u-input').value;
    cancelSearch(); // la requête précédente n'a plus lieu d'être
    if (q.length < 2) {
      uQuery = '';
      uResults = [];
      uLastType = null;
      return uIdle();
    }
    uSkeleton();
    uTimer = setTimeout(() => uSearch(q), 500);
  }

  $('#u-input').addEventListener('input', uInput);
  $('#u-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('#u-input').value.trim();
    $('#u-input').blur();
    if (q.length >= 2) uSearch(q);
  });
  $('#u-clear').addEventListener('click', () => {
    $('#u-input').value = '';
    uInput();
    $('#u-input').focus();
  });
  $('#u-recent-clear').addEventListener('click', () => {
    localStorage.removeItem('catalogRecent');
    uIdle();
  });
  $$('.u-filter').forEach((b) => b.addEventListener('click', () => {
    uFilter = b.dataset.ufilter;
    $$('.u-filter').forEach((x) => {
      x.classList.toggle('active', x === b);
      x.setAttribute('aria-pressed', String(x === b));
    });
    const q = $('#u-input').value.trim();
    if (q.length < 2) return;
    // Même requête déjà chargée (« Tout » ↔ « Mes plateformes ») : simple tri local
    if (!uTimer && q === uQuery && typeFor(uFilter) === uLastType) {
      renderUResults();
      loadProviders(uSeq, uCtrl && uCtrl.signal);
    } else uSearch(q);
  }));

  // --- Fiche d'un titre (chargée à l'ouverture seulement) ---
  let dCtrl = null;
  let listScroll = 0;

  const runtimeText = (min) => (min >= 60 ? t('catalog.runtimeHours', { h: Math.floor(min / 60), m: min % 60 ? String(min % 60).padStart(2, '0') : '' }).trim() : t('catalog.runtimeMinutes', { m: min }));

  async function openDetail(r) {
    if (dCtrl) dCtrl.abort();
    const ctrl = (dCtrl = new AbortController());
    $('#u-input').blur();
    listScroll = scrollY;
    $('#u-list-page').hidden = true;
    $('#u-detail').hidden = false;
    renderDetail(r, true);
    scrollTo(0, 0);
    try {
      const params = new URLSearchParams({ region: region(), lang: I18n.locale });
      const t = await catalogApi(`/api/catalog/title/${encodeURIComponent(r.type)}/${encodeURIComponent(r.id)}?${params}`, ctrl.signal);
      if (ctrl !== dCtrl) return;
      renderDetail({ ...r, ...t }, false);
    } catch (e) {
      if (e.name === 'AbortError' || ctrl !== dCtrl) return;
      const [title, text] = catalogError(CATALOG_ERRORS.includes(e.code) ? e.code : 'provider_down');
      const box = el('div', 'u-state warn');
      const retry = el('button', 'u-retry', t('common.retry'));
      retry.type = 'button';
      retry.addEventListener('click', () => openDetail(r));
      box.append(icon('i-info'), el('strong', '', title), el('span', 'muted', text), retry);
      $('#u-watch').replaceChildren(box);
    }
  }

  function closeDetail() {
    if (dCtrl) dCtrl.abort();
    dCtrl = null;
    $('#u-detail').hidden = true;
    $('#u-list-page').hidden = false;
    scrollTo(0, listScroll);
  }
  $('#u-back').addEventListener('click', closeDetail);

  // Casting (8 rôles) et réalisation / création : affichés seulement s'ils existent
  function castSection(r) {
    const out = [];
    if (Array.isArray(r.directors) && r.directors.length) {
      out.push(el('p', 'u-people', I18n.t(r.type === 'tv' ? 'catalog.createdBy' : 'catalog.directedBy', { names: r.directors.join(', ') })));
    }
    if (!Array.isArray(r.cast) || !r.cast.length) return out;
    const row = el('div', 'h-row u-cast');
    row.append(...r.cast.map((p) => {
      const card = el('div', 'u-person');
      const ph = el('span', 'u-face u-ph');
      ph.append(icon('i-user'));
      let face = ph;
      if (p.photo) {
        face = el('img', 'u-face');
        face.src = p.photo;
        face.alt = '';
        face.loading = 'lazy';
        face.referrerPolicy = 'no-referrer';
        face.onerror = () => face.replaceWith(ph);
      }
      card.append(face, el('strong', '', p.name), el('span', 'muted', p.role));
      return card;
    }));
    out.push(el('h3', 'caps-label', I18n.t('catalog.cast')), row);
    return out;
  }
  function renderDetail(t, loading) {
    const body = $('#u-detail-body');
    const hero = el('div', 'u-hero');
    if (t.backdrop) hero.append(posterEl(t.backdrop, 'u-hero-img'));
    else if (t.poster) {
      // Seulement l'affiche : en entier, sur un fond flou de la même image
      const blur = posterEl(t.poster, 'u-hero-img u-blur');
      blur.setAttribute('aria-hidden', 'true');
      hero.append(blur, posterEl(t.poster, 'u-hero-img u-contain'));
    } else {
      const ph = el('span', 'u-hero-img u-ph');
      ph.append(icon('i-film'));
      hero.append(ph);
    }
    if (loading && !t.backdrop) hero.classList.add('skel');

    const meta = [t.year];
    if (Array.isArray(t.genres) && t.genres.length) meta.push(t.genres.slice(0, 3).join(', '));
    if (t.type === 'tv' && t.seasons > 0) meta.push(tn('catalog.seasons', t.seasons));
    else if (t.type !== 'tv' && t.runtime > 0) meta.push(runtimeText(t.runtime));
    if (meta.length === 1 && !loading) meta.push(t.type === 'tv' ? I18n.t('common.series') : I18n.t('common.movie'));

    const watch = el('div');
    watch.id = 'u-watch';
    const parts = [hero, el('h1', 'u-dtitle', t.title || I18n.t('common.untitled')), el('p', 'u-meta', meta.filter(Boolean).join(' · '))];
    if (loading) {
      parts.push(el('p', 'u-overview'));
      parts.at(-1).innerHTML = '<span class="skel line"></span><span class="skel line"></span><span class="skel line short"></span>';
      watch.innerHTML = `<h3 class="caps-label">${I18n.t('catalog.watchOn')}</h3>` + '<div class="list"><div class="list-row"><span class="skel badge-skel"></span><span class="row-main"><span class="skel line"></span></span></div><div class="list-row"><span class="skel badge-skel"></span><span class="row-main"><span class="skel line"></span></span></div></div>';
    } else {
      if (t.overview) parts.push(el('p', 'u-overview', t.overview));
      parts.push(...castSection(t));
      renderWatch(watch, t);
    }
    body.replaceChildren(...parts, watch);
  }

  function renderWatch(box, t) {
    const provs = uniqueByKind(Array.isArray(t.providers) ? t.providers : []);
    box.append(el('h3', 'caps-label', I18n.t('catalog.watchOn')));
    if (!provs.length) {
      const s = el('div', 'u-state');
      s.append(icon('i-monitor'), el('strong', '', I18n.t('catalog.nowhere')), el('span', 'muted', I18n.t('catalog.nowhereText', { country: countryName(region()) })));
      return box.append(s);
    }
    for (const kind of [...KINDS, 'autre']) {
      const [label, sub] = [I18n.t(`offers.${kind}.short`), I18n.t(`offers.${kind}.long`)];
      const items = provs
        .filter((p) => (kind === 'autre' ? !KINDS.includes(p.kind) : p.kind === kind))
        .sort((a, b) => rank(a) - rank(b));
      if (!items.length) continue;
      const list = el('div', 'list');
      list.append(...items.map((p) => providerRow(p, t, sub)));
      box.append(el('h4', 'u-kind', label), list);
    }
  }
  function uniqueByKind(list) {
    const seen = new Set();
    return list.filter((p) => {
      if (!p) return false;
      const k = `${p.kind}|${p.service || p.name}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  function providerRow(p, t, sub) {
    const ok = supported(p.service);
    const row = el(ok ? 'button' : 'div', `list-row u-prow${ok ? '' : ' off'}`);
    if (ok) {
      row.type = 'button';
      row.append(badge(p.service, 'sm'));
    } else {
      const logo = el('span', 'badge sm u-plogo');
      if (p.logo) {
        const img = el('img');
        img.src = p.logo;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.onerror = () => img.replaceWith(el('span', 'badge-text', (p.name || '?').slice(0, 2)));
        logo.append(img);
      } else logo.append(el('span', 'badge-text', (p.name || '?').slice(0, 2)));
      row.append(logo);
    }
    const main = el('span', 'row-main');
    const name = el('strong', '', ok ? SERVICES[p.service].name : p.name || I18n.t('catalog.platform'));
    if (isMine(p.service)) name.append(el('span', 'tag-custom', I18n.t('catalog.selected')));
    main.append(name, el('span', 'muted', ok ? sub : I18n.t('catalog.unsupported')));
    row.append(main);
    if (ok) {
      const go = el('span', 'u-go');
      go.append(icon('i-play'));
      row.append(go);
      row.setAttribute('aria-label', I18n.t('catalog.watchOnService', { service: SERVICES[p.service].name }));
      row.addEventListener('click', () => watchOn(p.service, t, p.kind));
    }
    return row;
  }

  function watchOn(service, t, kind) {
    if (!send('watch', { service, title: t.title, year: t.year, kind, mediaType: t.type })) return;
    pendingService = service;
    showBrand(service);
    showTab('remote');
    toast(I18n.t('catalog.opening', { title: t.title, service: SERVICES[service].name }));
  }

  // Suivi envoyé par l'extension pendant l'ouverture du titre
  function watchStatus(msg) {
    if (!WATCH_STATES.includes(msg.state)) return;
    toast(t(`watch.${msg.state}`));
    if (msg.state === 'choose_result') openChooser(msg);
  }

  // Plusieurs titres possibles : fenêtre de choix de la recherche contextuelle
  function openChooser(msg) {
    const service = supported(msg.service) ? msg.service : SERVICES[last.site] ? last.site : pendingService;
    searchService = service;
    $('#search-title').textContent = t('watch.choose_result');
    $('#search-logo').replaceChildren(...(supported(service) ? [badge(service, 'md')] : []));
    $('#search-input').value = msg.title || '';
    $('#recent-wrap').hidden = true;
    $('#results-wrap').hidden = false;
    $('#results-title').textContent = msg.title ? t('contextSearch.resultsFor', { q: msg.title }) : t('contextSearch.results');
    $('#results-state').textContent = t('contextSearch.searching');
    $('#results-state').hidden = false;
    $('#results').replaceChildren();
    openSheet('search', false);
    // Les résultats ont pu arriver juste avant ce message
    if (lastResults && Date.now() - lastResults.at < 15000) renderResults(lastResults.msg);
  }

  // --- Réglages : pays et plateformes ---
  function updateCatalogSummary() {
    const n = myPlatforms().length;
    $('#catalog-summary').textContent = `${countryName(region())} · ${n ? tn('catalog.platformCount', n) : t('catalog.noneChosen')}`;
  }

  function buildCatalogSettings() {
    const sel = $('#u-region');
    const cur = region();
    const codes = [...COUNTRIES];
    if (!codes.includes(cur)) codes.push(cur);
    sel.replaceChildren(...codes.map((c) => new Option(countryName(c), c)));
    sel.value = cur;

    const mine = myPlatforms();
    $('#u-platforms').replaceChildren(...Object.keys(SERVICES).map((id) => {
      const row = el('label', 'list-row');
      const main = el('span', 'row-main');
      main.append(el('strong', '', SERVICES[id].name));
      const sw = el('span', 'switch');
      sw.innerHTML = '<input type="checkbox" /><span></span>';
      const input = sw.firstChild;
      input.checked = mine.includes(id);
      input.setAttribute('aria-label', SERVICES[id].name);
      input.addEventListener('change', () => {
        const list = myPlatforms().filter((x) => x !== id && SERVICES[x]);
        if (input.checked) list.push(id);
        localStorage.setItem('myPlatforms', JSON.stringify(list));
        pushAppSettings();
        updateCatalogSummary();
      });
      row.append(badge(id, 'sm'), main, sw);
      return row;
    }));
    updateCatalogSummary();
  }

  $('#u-region').addEventListener('change', (e) => {
    localStorage.setItem('catalogRegion', e.target.value);
    pushAppSettings();
    provCache.clear(); // les plateformes dépendent du pays
    updateCatalogSummary();
    if (uQuery) uSearch(uQuery);
  });
  updateCatalogSummary();

  let toastTimer;
  function toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2200);
  }

  // ---------- Installation sur l'écran d'accueil ----------
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  function detectOS() {
    const ua = navigator.userAgent;
    if (/Android/.test(ua)) return /SamsungBrowser/.test(ua) ? 'android-samsung' : 'android-chrome';
    // iPadOS se présente comme un Mac : on le reconnaît à son écran tactile
    const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    if (ios) return /CriOS/.test(ua) ? 'ios-chrome' : 'ios-safari';
    return null;
  }

  (() => {
    const os = detectOS();
    const mine = os && $(`.os[data-os="${os}"]`);
    if (mine) {
      mine.classList.add('mine');
      $('#install-lead').after(mine);
    }
    if (standalone) {
      const ok = document.createElement('p');
      ok.className = 'installed';
      ok.textContent = t('install.done');
      $('#install-lead').after(ok);
      $('#install-state').textContent = t('install.already');
    }
  })();

  // ---------- Accueil : reprise (Fast Start) et bibliothèque ----------
  // Les données restent sur l'ordinateur (server/data/library.json) ; lues via /api/library avec le PIN.
  let library = null; // dernière réponse de GET /api/library
  let libraryLoading = null;
  let trackPrefEnabled = null; // réglage de l'extension, inconnu tant que Chrome n'a pas répondu

  async function libraryApi(path, method = 'GET', body) {
    let res;
    try {
      res = await fetch(`/api/library${path}`, {
        method,
        cache: 'no-store',
        headers: { 'X-Pin': localStorage.getItem('pin') || '', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw Object.assign(new Error('network'), { code: navigator.onLine === false ? 'offline' : 'provider_down' });
    }
    let data = null;
    try {
      data = await res.json();
    } catch {}
    if (!res.ok || !data || data.error) {
      const code = res.status === 401 ? 'auth' : res.status === 429 ? 'rate_limited' : 'provider_down';
      throw Object.assign(new Error(code), { code });
    }
    return data;
  }
  function loadLibrary() {
    if (!libraryLoading) {
      libraryLoading = (Auth.user ? cloudLibrary() : libraryApi('')).then((d) => (library = d)).finally(() => (libraryLoading = null));
    }
    return libraryLoading;
  }

  const platformLabel = (id) => (SERVICES[id] ? SERVICES[id].name : id || '');
  function episodeLabel(e) {
    if (e.episode == null) return '';
    return e.season != null ? t('home.seasonEpisode', { s: e.season, e: e.episode }) : t('home.episodeOnly', { e: e.episode });
  }
  const mainTitle = (e) => e.seriesTitle || e.title || t('common.untitled');
  const progressOf = (e) => (e.duration > 0 && e.position != null ? Math.min(1, e.position / e.duration) : 0);
  const dateText = (ms) => new Intl.DateTimeFormat(I18n.locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(ms);
  function agoText(ms) {
    const s = (ms - Date.now()) / 1000;
    const rtf = new Intl.RelativeTimeFormat(I18n.locale, { numeric: 'auto' });
    for (const [unit, size] of [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) {
      if (Math.abs(s) >= size) return rtf.format(Math.round(s / size), unit);
    }
    return t('home.justNow');
  }
  function progressBar(cls, e) {
    const p = progressOf(e);
    if (!p) return null;
    const bar = el('span', cls);
    const fill = el('span');
    fill.style.width = `${Math.max(2, Math.round(p * 100))}%`;
    bar.append(fill);
    return bar;
  }

  // Reprise : le téléphone n'envoie que l'identifiant, le serveur fournit le lien enregistré
  function resume(e) {
    const extra = { contentId: e.contentId, platform: e.platform, link: e.link, position: e.position, duration: e.duration, title: mainTitle(e) };
    if (send('resume', extra)) toast(t('home.resuming', { title: mainTitle(e) }));
  }
  // Libellés d'épisode : court (« S2 · E4 ») sous les affiches, long sur la carte principale
  function episodeLong(e) {
    if (e.episode == null) return e.type === 'movie' ? t('common.movie') : '';
    return e.season != null ? t('home.seasonEpisodeLong', { s: e.season, e: e.episode }) : t('home.episodeLong', { e: e.episode });
  }
  // Temps restant si la durée est connue, sinon date du dernier visionnage
  function remainingText(e) {
    if (!(e.duration > 0) || e.position == null) return agoText(e.lastWatchedAt);
    const min = Math.max(1, Math.round((e.duration - e.position) / 60));
    return min >= 60
      ? t('home.remainingHours', { h: Math.floor(min / 60), m: String(min % 60).padStart(2, '0') })
      : tn('home.remainingMin', min);
  }

  // Carte principale : le dernier contenu regardé, en grand, aux couleurs de sa plateforme
  function heroCard(e) {
    const svc = SERVICES[e.platform];
    const b = el('button', 'h-hero');
    b.type = 'button';
    b.style.setProperty('--brand', (svc && svc.color) || '#4da3ff');
    const art = el('span', 'h-hero-art');
    if (e.backdrop) art.append(posterEl(e.backdrop, 'h-hero-img'));
    else if (!e.poster) art.append(posterEl(null, 'h-hero-img'));
    else {
      // Sans image large : l'affiche en entier, sur un fond flou de la même image
      const blur = posterEl(e.poster, 'h-hero-img u-blur');
      blur.setAttribute('aria-hidden', 'true');
      art.append(blur, posterEl(e.poster, 'h-hero-img u-contain'));
    }
    const top = el('span', 'h-hero-top');
    top.append(el('strong', '', mainTitle(e)), el('span', 'h-hero-brand', svc ? svc.name : ''));
    const body = el('span', 'h-hero-body');
    body.append(top);
    const sub = episodeLong(e);
    if (sub) body.append(el('span', 'h-hero-sub', sub));
    const bar = progressBar('h-hero-bar', e);
    if (bar) body.append(bar);
    const foot = el('span', 'h-hero-foot');
    const play = el('span', 'h-hero-play');
    play.append(icon('i-play'));
    foot.append(el('span', 'muted', remainingText(e)), play);
    body.append(foot);
    b.append(art, body);
    b.setAttribute('aria-label', t('home.resumeAria', { title: [mainTitle(e), sub].filter(Boolean).join(', ') }));
    b.addEventListener('click', () => resume(e));
    return b;
  }

  // Autres contenus en cours : affiches, titre et épisode
  function resumeCard(e) {
    const b = el('button', 'h-card');
    b.type = 'button';
    const art = el('span', 'h-art');
    art.append(posterEl(e.poster, 'u-poster'));
    b.append(art, el('strong', '', mainTitle(e)), el('span', 'muted', episodeLabel(e) || platformLabel(e.platform)));
    b.setAttribute('aria-label', t('home.resumeAria', { title: [mainTitle(e), episodeLabel(e)].filter(Boolean).join(' ') }));
    b.addEventListener('click', () => resume(e));
    return b;
  }
  function libraryRow(e, sub, onClick) {
    const row = el(onClick ? 'button' : 'div', 'list-row');
    if (onClick) {
      row.type = 'button';
      row.addEventListener('click', onClick);
    }
    const main = el('span', 'row-main');
    main.append(el('strong', '', mainTitle(e)), el('span', 'muted', sub));
    row.append(posterEl(e.poster, 'u-poster'), main);
    if (onClick) row.append(icon('i-right', 'chevron'));
    return row;
  }
  function homeState(iconId, title, text, action, tone = '') {
    const box = el('div', `u-state ${tone}`);
    box.append(icon(iconId), el('strong', '', title), el('span', 'muted', text));
    if (action) {
      const b = el('button', 'u-retry', action[0]);
      b.type = 'button';
      b.addEventListener('click', action[1]);
      box.append(b);
    }
    return box;
  }

  async function loadHome() {
    if (!library) $('#home-body').replaceChildren(el('p', 'home-since', t('common.loading')));
    try {
      await loadLibrary();
    } catch (e) {
      const [title, text] = e.code === 'auth' ? catalogError('auth') : [t('home.errorTitle'), t('home.errorText')];
      $('#home-body').replaceChildren(homeState('i-info', title, text, [t('common.retry'), loadHome], 'warn'));
      return;
    }
    renderHome();
  }

  function renderHome() {
    if (!library) return;
    const parts = [];
    if (trackPrefEnabled === false) parts.push(el('p', 'hint', t('home.disabledNote')));
    const [first, ...others] = library.resume;
    if (first) parts.push(el('h3', 'section-label', t('home.resume')), heroCard(first));
    if (others.length) {
      const row = el('div', 'h-row');
      row.append(...others.map(resumeCard));
      parts.push(el('h3', 'section-label', t('home.inProgress')), row);
    }
    if (!first) parts.push(homeState('i-clock', t('home.emptyTitle'), t('home.emptyText')));
    $('#home-body').replaceChildren(...parts);
  }

  // ----- Historique complet : paginé, suppression d'un élément ou de tout -----
  let historyNext = null;
  async function loadHistory(reset) {
    const list = $('#history-list');
    const state = $('#history-state');
    if (reset) {
      list.replaceChildren();
      historyNext = null;
    }
    let data;
    try {
      data = Auth.user ? await cloudHistory() : await libraryApi(`/history?limit=30${historyNext ? `&before=${historyNext}` : ''}`);
    } catch {
      state.replaceChildren(icon('i-info'), el('strong', '', t('home.errorTitle')), el('span', 'muted', t('home.errorText')));
      state.className = 'u-state warn';
      state.hidden = false;
      return;
    }
    if (reset) {
      // Rien d'avant l'installation : date de début du suivi en tête de page
      loadLibrary().then((L) => ($('#history-since').textContent = t('home.since', { date: dateText(L.trackingSince) }))).catch(() => {});
    }
    list.append(...data.entries.map(historyRow));
    historyNext = data.next;
    paintHistory();
  }
  function paintHistory() {
    const list = $('#history-list');
    const state = $('#history-state');
    const empty = !list.children.length;
    list.hidden = empty;
    $('#history-clear').hidden = empty;
    $('#history-more').hidden = !historyNext;
    state.hidden = !empty;
    if (empty) {
      state.className = 'u-state';
      state.replaceChildren(icon('i-clock'), el('strong', '', t('home.historyEmpty')), el('span', 'muted', t('home.emptyText')));
    }
  }
  function historyRow(e) {
    const sub = [episodeLabel(e), platformLabel(e.platform), agoText(e.lastWatchedAt)].filter(Boolean).join(' · ');
    const row = libraryRow(e, e.status === 'completed' ? `${sub} · ${t('home.completed')}` : sub, null);
    const bar = progressBar('row-progress', e);
    if (bar && e.status !== 'completed') row.querySelector('.row-main').append(bar);
    // Toucher la ligne relance le contenu ; la croix le retire de l'historique
    row.classList.add('history-row');
    row.querySelector('.row-main').addEventListener('click', () => resume(e));
    const del = el('button', 'row-del');
    del.type = 'button';
    del.setAttribute('aria-label', t('home.delete'));
    del.append(icon('i-close'));
    del.addEventListener('click', async () => {
      try {
        if (Auth.user) {
          const { error } = await Auth.client.rpc('delete_watch_entry', { p_content_id: e.contentId });
          if (error) throw error;
        } else await libraryApi(`/entries/${encodeURIComponent(e.contentId)}`, 'DELETE');
        row.remove();
        library = null;
        paintHistory();
        toast(t('home.deleted'));
      } catch {
        toast(t('home.error'));
      }
    });
    row.append(del);
    return row;
  }
  $('#history-more').addEventListener('click', () => loadHistory(false));
  $('#history-clear').addEventListener('click', async () => {
    if (!confirm(t('home.clearConfirm'))) return;
    try {
      if (Auth.user) {
        const { error } = await Auth.client.rpc('clear_watch_history');
        if (error) throw error;
      } else await libraryApi('/history', 'DELETE');
      library = null;
      await loadHistory(true);
      toast(t('home.cleared'));
    } catch {
      toast(t('home.error'));
    }
  });
  $('#settings-history').addEventListener('click', () => showTab('history'));

  // ----- Réglage « Enregistrer l'historique » (fait foi dans l'extension) -----
  function paintTrackPref() {
    const box = $('#track-pref');
    box.checked = trackPrefEnabled !== false;
    // Compte : réglage du compte, modifiable même ordinateur éteint ; sans compte : réglage de l'extension
    box.disabled = Auth.user ? trackPrefEnabled === null : !hostConnected || trackPrefEnabled === null;
  }
  $('#track-pref').addEventListener('change', async (e) => {
    if (!Auth.user) {
      if (!send('setTrackPref', { enabled: e.target.checked })) paintTrackPref();
      return;
    }
    const enabled = e.target.checked;
    if (!(await saveSetting('track_history', enabled))) return paintTrackPref();
    trackPrefEnabled = enabled;
    paintTrackPref();
    if (!$('[data-view="home"]').hidden) renderHome();
  });

  // ---------- Compte (connexion, mode invité) ----------
  // Sans compte : « Essayer sans compte » garde le fonctionnement actuel (code PIN, Wi-Fi).
  function showAuth(step = 'welcome') {
    $('#app').hidden = true;
    $('#pin-screen').hidden = true;
    $('#auth-screen').hidden = false;
    $$('[data-auth-step]').forEach((el) => (el.hidden = el.dataset.authStep !== step));
    $$('[data-auth-provider]').forEach((b) => (b.hidden = !Auth.hasProvider(b.dataset.authProvider)));
    $$('.auth-error').forEach((el) => (el.hidden = true));
    if (step === 'email') setTimeout(() => $('#auth-email').focus(), 50);
  }
  function authFail(id, e) {
    const el = $(id);
    el.textContent = t(`auth.errors.${(e && e.code) || 'unknown'}`);
    el.hidden = false;
  }
  // Bouton occupé pendant une requête (pas de double envoi)
  async function busy(btn, fn) {
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      await fn();
    } finally {
      btn.disabled = false;
    }
  }
  function leaveAuth() {
    $('#auth-screen').hidden = true;
    paintAccount();
    connect();
    openPendingPair();
  }
  function startApp() {
    if (Auth.recovery) return showAuth('reset');
    if (Auth.user) registerController();
    if (!Auth.available || Auth.user || localStorage.getItem('guest') === '1') {
      paintAccount();
      connect();
      return openPendingPair();
    }
    showAuth();
  }

  function paintAccount() {
    const user = Auth.user;
    $('#account-card').hidden = !Auth.available;
    $('#profile-head').hidden = !user;
    ['#account-signout', '#account-devices', '#account-platforms', '#account-privacy', '#account-plan'].forEach((id) => ($(id).hidden = !user));
    $('#account-signin').hidden = !!user;
    $('#settings-title').textContent = t(user ? 'profile.title' : 'settings.reglages');
    if (!user) return;
    paintPlan();
    const meta = user.user_metadata || {};
    paintIdentity((profile && profile.display_name) || meta.full_name || meta.name || (user.email || '').split('@')[0]);
    loadProfile();
  }


  Auth.onChange((event) => {
    if (event === 'PASSWORD_RECOVERY') return showAuth('reset');
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
      // Autre propriétaire des données : bibliothèque rechargée (compte ↔ ordinateur)
      library = null;
      enrichAsked = false;
      if (!$('[data-view="home"]').hidden) queueMicrotask(loadHome);
    }
    if (event === 'SIGNED_IN') registerController();
    if (event === 'SIGNED_IN' && !$('#auth-screen').hidden && !Auth.recovery) {
      localStorage.removeItem('guest');
      leaveAuth();
    } else if (event === 'SIGNED_OUT') {
      CloudRemote.stop();
      // Appareil partagé : rien du compte ne reste sur le téléphone
      library = null;
      profile = null;
      avatarUrl = null;
      entitlement = null;
      ['cloudLibraryCache', 'targetDeviceId'].forEach((k) => localStorage.removeItem(k));
      Object.keys(localStorage).filter((k) => k.startsWith('lease:')).forEach((k) => localStorage.removeItem(k));
      paintAccount();
      showAuth();
    } else {
      paintAccount();
    }
  });

  $$('[data-auth-go]').forEach((b) => b.addEventListener('click', () => showAuth(b.dataset.authGo)));
  $$('[data-auth-provider]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
    try {
      await Auth.signInWithProvider(b.dataset.authProvider); // la page part chez Google, puis revient
    } catch (e) {
      authFail('#auth-welcome-error', e);
    }
  })));
  $('#auth-guest').addEventListener('click', () => {
    localStorage.setItem('guest', '1');
    leaveAuth();
  });
  $('#auth-eye').addEventListener('click', (e) => {
    const input = $('#auth-password');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    e.currentTarget.setAttribute('aria-pressed', String(show));
  });

  const credentials = () => ({ email: $('#auth-email').value.trim(), password: $('#auth-password').value });
  const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  $('#auth-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const { email, password } = credentials();
    if (!validEmail(email)) return authFail('#auth-error', { code: 'email_address_invalid' });
    if (!password) return authFail('#auth-error', { code: 'missing_password' });
    busy($('#auth-signin'), async () => {
      try {
        await Auth.signIn(email, password); // la suite passe par Auth.onChange (SIGNED_IN)
      } catch (err) {
        authFail('#auth-error', err);
      }
    });
  });
  $('#auth-signup').addEventListener('click', (e) => {
    const { email, password } = credentials();
    if (!validEmail(email)) return authFail('#auth-error', { code: 'email_address_invalid' });
    if (password.length < 8) return authFail('#auth-error', { code: 'weak_password' });
    busy(e.currentTarget, async () => {
      try {
        const data = await Auth.signUp(email, password);
        // Adresse déjà utilisée : Supabase répond comme pour une nouvelle (pas d'indice pour un tiers)
        if (!data.session) {
          $('#auth-sent-text').textContent = t('auth.sentConfirm', { email });
          showAuth('sent');
        }
      } catch (err) {
        authFail('#auth-error', err);
      }
    });
  });
  $('#auth-forgot').addEventListener('click', (e) => {
    const { email } = credentials();
    if (!validEmail(email)) return authFail('#auth-error', { code: 'email_for_reset' });
    busy(e.currentTarget, async () => {
      try {
        await Auth.resetPassword(email);
        $('#auth-sent-text').textContent = t('auth.sentReset', { email });
        showAuth('sent');
      } catch (err) {
        authFail('#auth-error', err);
      }
    });
  });
  $('#auth-reset-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const password = $('#auth-new-password').value;
    if (password.length < 8) return authFail('#auth-reset-error', { code: 'weak_password' });
    busy(e.submitter || e.currentTarget.querySelector('button'), async () => {
      try {
        await Auth.updatePassword(password);
        Auth.clearRecovery();
        toast(t('auth.passwordSaved'));
        leaveAuth();
      } catch (err) {
        authFail('#auth-reset-error', err);
      }
    });
  });
  $('#account-signin').addEventListener('click', () => showAuth());
  $('#account-signout').addEventListener('click', (e) => busy(e.currentTarget, async () => {
    try {
      await Auth.signOut();
    } catch {
      toast(t('auth.errors.network'));
    }
  }));

  // ---------- Compte : bibliothèque et réglages synchronisés ----------
  // Bibliothèque : lue dans le compte (watch_entries), mise en forme comme en local (LibraryView).
  // Dernière version gardée sur le téléphone pour l'affichage hors ligne (effacée à la déconnexion).
  async function cloudLibrary() {
    try {
      const [{ data: rows, error }, { data: prof }] = await Promise.all([
        Auth.client.from('watch_entries').select('*').is('deleted_at', null).order('last_watched_at', { ascending: false }).limit(500),
        Auth.client.from('profiles').select('created_at').maybeSingle(),
      ]);
      if (error) throw error;
      const entries = rows.map(LibraryView.fromRow);
      localStorage.setItem('cloudLibraryCache', JSON.stringify({ uid: Auth.user.id, entries, since: prof && prof.created_at }));
      maybeEnrich(entries);
      return LibraryView.build(entries, prof && prof.created_at);
    } catch {
      const cached = JSON.parse(localStorage.getItem('cloudLibraryCache') || 'null');
      if (cached && cached.uid === Auth.user.id) return LibraryView.build(cached.entries, cached.since);
      throw Object.assign(new Error('provider_down'), { code: 'provider_down' });
    }
  }
  async function cloudHistory() {
    let q = Auth.client.from('watch_entries').select('*').is('deleted_at', null).order('last_watched_at', { ascending: false }).limit(30);
    if (historyNext) q = q.lt('last_watched_at', new Date(historyNext).toISOString());
    const { data, error } = await q;
    if (error) throw error;
    const entries = data.map(LibraryView.fromRow);
    return { entries, next: entries.length === 30 ? entries[29].lastWatchedAt : null };
  }
  // Affiches et images larges (TMDB) : complétées côté serveur pour les contenus qui n'en ont pas
  let enrichAsked = false;
  function maybeEnrich(entries) {
    if (enrichAsked || !entries.some((e) => !e.tmdb && (e.title || e.seriesTitle))) return;
    enrichAsked = true;
    Auth.client.functions.invoke('enrich', { body: {} }).then(({ data }) => {
      if (!data || !data.updated) return;
      library = null;
      if (!$('[data-view="home"]').hidden) loadHome();
    }).catch(() => {});
  }

  // Migration : l'historique de cet ordinateur (mode invité) peut être importé dans le compte,
  // une seule fois et seulement avec l'accord de l'utilisateur. Il faut le code PIN déjà enregistré.
  let importData = null;
  async function offerImport() {
    const pin = localStorage.getItem('pin');
    const declined = `importDeclined:${Auth.user.id}`;
    if (!pin || localStorage.getItem(declined)) return;
    const { data: prof } = await Auth.client.from('profiles').select('local_import_at').maybeSingle();
    if (!prof || prof.local_import_at) return;
    const res = await fetch('/api/library/export', { headers: { 'X-Pin': pin }, cache: 'no-store' });
    if (!res.ok) return;
    importData = await res.json();
    if (!importData.entries || !importData.entries.length) return;
    $('#import-text').textContent = tn('sync.importText', importData.entries.length);
    openSheet('import');
  }
  $('#import-yes').addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const { data, error } = await Auth.client.rpc('import_local_library', { p_entries: importData.entries, p_watchlist: importData.watchlist || [] });
    if (error) return toast(t('home.error'));
    closeSheet();
    toast(tn('sync.imported', data || 0));
    library = null;
    enrichAsked = false;
    if (!$('[data-view="home"]').hidden) loadHome();
  }));
  $('#import-no').addEventListener('click', () => {
    localStorage.setItem(`importDeclined:${Auth.user.id}`, '1');
    closeSheet();
  });

  // Réglages du compte (dernière écriture gagnante, clé par clé)
  async function saveSetting(key, value) {
    if (!Auth.user) return false;
    const { error } = await Auth.client.from('user_settings').upsert({
      user_id: Auth.user.id, key, value, updated_at: new Date().toISOString(), device_id: localStorage.getItem('controllerId') || null,
    }, { onConflict: 'user_id,key' });
    if (error) toast(t('home.error'));
    return !error;
  }
  let appSettingsTimer = null;
  function pushAppSettings() {
    if (!Auth.user) return;
    clearTimeout(appSettingsTimer);
    appSettingsTimer = setTimeout(() => {
      saveSetting('app', { lang: I18n.preference, catalogRegion: localStorage.getItem('catalogRegion') || null, myPlatforms: myPlatforms() });
      Auth.client.from('profiles').update({
        language: I18n.lang, catalog_region: region(), favorite_platforms: myPlatforms(), updated_at: new Date().toISOString(),
      }).eq('user_id', Auth.user.id).then(() => {});
    }, 800);
  }
  // À la connexion : le compte fait foi ; sans réglage enregistré, ceux du téléphone y sont copiés
  async function pullSettings() {
    const { data, error } = await Auth.client.from('user_settings').select('key, value');
    if (error) return;
    const byKey = Object.fromEntries((data || []).map((r) => [r.key, r.value]));
    if (byKey.smart_skip && typeof byKey.smart_skip === 'object') {
      skip = { ...skip, prefs: byKey.smart_skip };
      localStorage.setItem('skipPrefs', JSON.stringify(skip));
      renderSkip();
    } else if (skip.prefs) saveSetting('smart_skip', skip.prefs);
    trackPrefEnabled = byKey.track_history !== false;
    paintTrackPref();
    const app = byKey.app;
    if (app && typeof app === 'object') {
      if (Array.isArray(app.myPlatforms)) localStorage.setItem('myPlatforms', JSON.stringify(app.myPlatforms));
      if (typeof app.catalogRegion === 'string') localStorage.setItem('catalogRegion', app.catalogRegion);
      updateCatalogSummary();
      if (app.lang && app.lang !== I18n.preference) await I18n.setLanguage(app.lang);
    } else pushAppSettings();
  }

  // ---------- Mode compte : pilotage par le canal de l'appareil ----------
  // L'appareil piloté est choisi dans Mes appareils (ou le seul associé). Hors du Wi-Fi, ça marche
  // aussi : pas de code PIN, pas de relais local.
  async function pickTarget() {
    const saved = localStorage.getItem('targetDeviceId');
    const { data } = await Auth.client.from('devices').select('id, name').eq('role', 'target').is('revoked_at', null).order('created_at');
    const list = data || [];
    const target = list.find((d) => d.id === saved) || (list.length === 1 ? list[0] : null);
    if (target) localStorage.setItem('targetDeviceId', target.id);
    return target;
  }
  let cloudStarting = null;
  function connectCloud() {
    showApp();
    if (ws) {
      ws.onclose = null; // plus de relais local en mode compte
      ws.close();
      ws = null;
    }
    if (CloudRemote.active || cloudStarting) return;
    cloudStarting = (async () => {
      await controllerReady;
      const target = await pickTarget();
      const controllerId = localStorage.getItem('controllerId');
      if (!target || !controllerId) {
        hostConnected = false;
        setDeviceName(t('control.noDevice'));
        setDevice('warn', 'control.pairFirst');
        return;
      }
      setDeviceName(target.name);
      setDevice('off', 'device.connecting');
      await CloudRemote.start(target, controllerId, {
        onMessage: handleHostMessage,
        onState: cloudState,
        onLost: (name) => toast(t('control.lost', { name: name || t('control.another') })),
      });
    })().catch(() => {
      setDevice('off', 'device.offline');
    }).finally(() => (cloudStarting = null));
  }
  function cloudState({ connected, control, holderName }) {
    const was = hostConnected;
    hostConnected = connected;
    setDevice(connected ? 'on' : 'warn', connected ? 'device.connected' : 'device.chromeOff');
    paintTrackPref();
    if (connected && !was && control === 'mine') requestHostState();
    // Bandeau : contrôlé par une autre télécommande, reprise uniquement sur demande
    const banner = $('#control-banner');
    banner.hidden = control === 'mine';
    $('#control-text').textContent = control === 'other' ? t('control.byOther', { name: holderName || t('control.another') }) : t('control.free');
  }
  $('#control-take').addEventListener('click', (e) => busy(e.currentTarget, async () => {
    try {
      await CloudRemote.takeControl();
      requestHostState();
      toast(t('control.taken'));
    } catch {
      toast(t('home.error'));
    }
  }));
  // Choix de l'appareil à piloter (Mes appareils)
  async function controlDevice(d) {
    localStorage.setItem('targetDeviceId', d.id);
    CloudRemote.stop();
    connectCloud();
    await cloudStarting;
    if (CloudRemote.control !== 'mine') {
      try {
        await CloudRemote.takeControl(); // choix explicite de l'utilisateur : il prend le contrôle
      } catch {}
    }
    toast(t('control.nowControlling', { name: d.name }));
  }

  // ---------- Mon profil (compte) ----------
  // Profil privé par défaut : nom affiché, photo facultative (bucket privé, lien signé temporaire),
  // genres préférés. Chiffres calculés depuis la bibliothèque du compte.
  let profile = null;
  let avatarUrl = null;
  const GENRES = [28, 12, 16, 35, 80, 99, 18, 10751, 14, 36, 27, 10402, 9648, 10749, 878, 53, 10752, 37];
  const initials = (name) => name.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
  function paintAvatar(el, name) {
    el.textContent = avatarUrl ? '' : initials(name);
    el.style.backgroundImage = avatarUrl ? `url("${avatarUrl}")` : '';
  }
  function paintIdentity(name) {
    $('#account-name').textContent = name;
    paintAvatar($('#account-avatar'), name);
    paintAvatar($('#edit-avatar'), name);
  }
  let profileLoading = null;
  function loadProfile() {
    if (!Auth.user || profileLoading) return profileLoading;
    profileLoading = (async () => {
      const { data } = await Auth.client.from('profiles').select('display_name, avatar_path, favorite_genres').maybeSingle();
      if (!data) return;
      profile = data;
      avatarUrl = null;
      if (data.avatar_path) {
        const { data: signed } = await Auth.client.storage.from('avatars').createSignedUrl(data.avatar_path, 3600);
        avatarUrl = signed ? signed.signedUrl : null;
      }
      paintIdentity(data.display_name || (Auth.user.email || '').split('@')[0]);
      const L = await loadLibrary().catch(() => null);
      if (L) {
        $('#stat-movies').textContent = L.moviesWatched.length;
        $('#stat-series').textContent = L.seriesInProgress.length + L.seriesCompleted.length;
        $('#stat-progress').textContent = L.resume.length;
      }
    })().finally(() => (profileLoading = null));
    return profileLoading;
  }

  // Modifier le profil
  let pickedGenres = new Set();
  async function openProfileEdit() {
    if (!Auth.user) return showTab('settings');
    await loadProfile();
    $('#profile-name').value = (profile && profile.display_name) || '';
    $('#profile-email').textContent = Auth.user.email || '';
    $('#photo-remove').hidden = !(profile && profile.avatar_path);
    $('#profile-error').hidden = true;
    pickedGenres = new Set((profile && profile.favorite_genres) || []);
    const genreName = new Map(); // noms localisés depuis les dictionnaires (profile.genreNames.<id>)
    $('#genre-chips').replaceChildren(...GENRES.map((id) => {
      const b = el('button', `chip${pickedGenres.has(id) ? ' on' : ''}`, t(`profile.genreNames.${id}`));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(pickedGenres.has(id)));
      b.addEventListener('click', () => {
        if (pickedGenres.has(id)) pickedGenres.delete(id);
        else pickedGenres.add(id);
        b.classList.toggle('on', pickedGenres.has(id));
        b.setAttribute('aria-pressed', String(pickedGenres.has(id)));
      });
      genreName.set(id, b);
      return b;
    }));
  }
  $('#profile-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#profile-name').value.trim();
    if (!name) {
      $('#profile-error').textContent = t('profile.nameRequired');
      $('#profile-error').hidden = false;
      return;
    }
    busy($('#profile-save'), async () => {
      const { error } = await Auth.client.from('profiles')
        .update({ display_name: name.slice(0, 40), favorite_genres: [...pickedGenres], updated_at: new Date().toISOString() })
        .eq('user_id', Auth.user.id);
      if (error) return toast(t('home.error'));
      profile = { ...profile, display_name: name, favorite_genres: [...pickedGenres] };
      paintIdentity(name);
      toast(t('profile.saved'));
      showTab('settings');
    });
  });
  // Photo : réduite à 256 px sur le téléphone avant l'envoi (WebP), stockée dans un dossier privé
  function shrinkImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const c = document.createElement('canvas');
        c.width = c.height = size;
        const side = Math.min(img.width, img.height);
        c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
        URL.revokeObjectURL(img.src);
        c.toBlob((b) => (b ? resolve(b) : reject(new Error('image'))), 'image/webp', 0.85);
      };
      img.onerror = () => reject(new Error('image'));
      img.src = URL.createObjectURL(file);
    });
  }
  $('#photo-input').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const blob = await shrinkImage(file);
      const path = `${Auth.user.id}/avatar.webp`;
      const { error } = await Auth.client.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/webp' });
      if (error) throw error;
      await Auth.client.from('profiles').update({ avatar_path: path, updated_at: new Date().toISOString() }).eq('user_id', Auth.user.id);
      await loadProfile();
      $('#photo-remove').hidden = false;
      toast(t('profile.photoSaved'));
    } catch {
      toast(t('profile.photoError'));
    }
  });
  $('#photo-remove').addEventListener('click', (e) => busy(e.currentTarget, async () => {
    await Auth.client.storage.from('avatars').remove([`${Auth.user.id}/avatar.webp`]);
    await Auth.client.from('profiles').update({ avatar_path: null, updated_at: new Date().toISOString() }).eq('user_id', Auth.user.id);
    await loadProfile();
    $('#photo-remove').hidden = true;
  }));

  // ---------- Confidentialité ----------
  function openPrivacy() {
    if (!Auth.user) return showTab('settings');
    $('#privacy-track').checked = trackPrefEnabled !== false;
  }
  $('#privacy-track').addEventListener('change', async (e) => {
    const enabled = e.target.checked;
    if (!(await saveSetting('track_history', enabled))) {
      e.target.checked = !enabled;
      return;
    }
    trackPrefEnabled = enabled;
    paintTrackPref();
    toast(t(enabled ? 'privacy.trackOn' : 'privacy.trackOff'));
  });
  // Suppression du compte : confirmation tapée, puis Edge Function (sessions, appareils, données)
  $('#delete-account').addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const word = t('privacy.deleteWord');
    const typed = prompt(t('privacy.deleteConfirm', { word }));
    if (typed === null) return;
    if (typed.trim().toUpperCase() !== word.toUpperCase()) return toast(t('privacy.deleteMismatch'));
    const { data, error } = await Auth.client.functions.invoke('delete-account', { body: {} });
    if (error) {
      const body = error.context && (await error.context.json().catch(() => null));
      // Connexion trop ancienne : on demande de se reconnecter avant de supprimer
      if (body && body.error === 'reauth_required') {
        toast(t('privacy.reauth'));
        await Auth.signOut().catch(() => {});
        return;
      }
      return toast(t('home.error'));
    }
    if (data && data.ok) {
      localStorage.removeItem('controllerId');
      await Auth.client.auth.signOut({ scope: 'local' }).catch(() => {});
      toast(t('privacy.deleted'));
    }
  }));

  // ---------- Mes appareils (compte) ----------
  // Ce téléphone est enregistré comme télécommande du compte ; les ordinateurs (extensions)
  // sont associés par un code d'appairage de 10 minutes, saisi ici ou scanné (#pair=CODE).
  const KIND_ICON = { browser_extension: 'i-monitor', pwa: 'i-phone', ios_phone: 'i-phone', android_phone: 'i-phone',
    android_tv: 'i-monitor', tizen_tv: 'i-monitor', webos_tv: 'i-monitor', apple_tv: 'i-monitor', apple_watch: 'i-clock', wear_os: 'i-clock' };
  let devicesCache = [];
  let deviceOpen = null;

  let controllerReady = Promise.resolve();
  function registerController() {
    controllerReady = registerControllerNow().catch(() => {});
    return controllerReady;
  }
  async function registerControllerNow() {
    if (!Auth.user) return;
    pullSettings().catch(() => {});
    offerImport().catch(() => {});
    const os = detectOS() || '';
    const name = os.startsWith('ios') ? 'iPhone' : os.startsWith('android') ? 'Android' : t('devices.browser');
    const { data, error } = await Auth.client.rpc('register_controller', {
      p_device_id: localStorage.getItem('controllerId') || null, p_kind: 'pwa', p_name: name,
    });
    if (error || !data) return;
    localStorage.setItem('controllerId', data);
    // Premier téléphone du compte : il devient le téléphone principal (modifiable dans Mes appareils)
    await loadEntitlement();
    if (entitlement && !entitlement.primary_controller_device_id) {
      await Auth.client.rpc('set_primary_controller', { p_device: data });
      await loadEntitlement();
    }
  }
  // Droits d'accès (indépendants de l'authentification) : formule et téléphone principal.
  // En bêta, tout compte actif a accès à tout ; aucun paiement, aucun identifiant matériel.
  let entitlement = null;
  async function loadEntitlement() {
    const { data } = await Auth.client.from('entitlements').select('plan, status, primary_controller_device_id, valid_until').maybeSingle();
    entitlement = data || null;
    paintPlan();
  }
  function paintPlan() {
    const el = $('#account-plan-text');
    if (!entitlement) return (el.textContent = '');
    el.textContent = entitlement.status !== 'active' ? t('profile.planInactive') : t(`profile.plans.${entitlement.plan}`);
  }

  const deviceError = (e) => t(`devices.errors.${['invalid_code', 'rate_limited', 'too_many_screens', 'no_access', 'account_required'].find((c) => e && String(e.message).includes(c)) || 'unknown'}`);

  async function loadDevices() {
    const list = $('#devices-list');
    const state = $('#devices-state');
    if (!Auth.user) return showTab('settings');
    await controllerReady; // ce téléphone apparaît dans la liste dès la première ouverture
    if (!entitlement) await loadEntitlement();
    const { data, error } = await Auth.client.from('devices')
      .select('id, name, kind, role, last_seen_at, created_at').is('revoked_at', null).order('created_at');
    if (error) {
      state.className = 'u-state warn';
      state.replaceChildren(icon('i-info'), el('strong', '', t('home.errorTitle')), el('span', 'muted', t('auth.errors.network')));
      state.hidden = false;
      return;
    }
    state.hidden = true;
    devicesCache = data;
    list.hidden = !data.length;
    list.replaceChildren(...data.map(deviceRow));
    const pending = sessionStorage.getItem('pairCode');
    if (pending) {
      sessionStorage.removeItem('pairCode');
      $('#pair-code').value = pending;
      $('#pair-code').focus();
    }
  }
  function deviceRow(d) {
    const mine = d.id === localStorage.getItem('controllerId');
    const b = el('button', 'list-row');
    b.type = 'button';
    const ic = el('span', 'row-ic');
    ic.append(icon(KIND_ICON[d.kind] || 'i-monitor'));
    const main = el('span', 'row-main');
    const name = el('strong', '', d.name);
    if (mine) name.append(el('span', 'device-tag', t('devices.thisPhone')));
    if (entitlement && entitlement.primary_controller_device_id === d.id) name.append(el('span', 'device-tag', t('devices.primary')));
    const seen = d.last_seen_at ? t('devices.seen', { ago: agoText(Date.parse(d.last_seen_at)) }) : t('devices.added', { ago: agoText(Date.parse(d.created_at)) });
    main.append(name, el('span', 'muted', `${t(`devices.kinds.${d.kind}`)} · ${seen}`));
    b.append(ic, main, icon('i-right', 'chevron'));
    b.addEventListener('click', () => openDevice(d, mine));
    return b;
  }
  function openDevice(d, mine) {
    deviceOpen = d;
    $('#device-title').textContent = d.name;
    $('#device-name').value = d.name;
    // Ce téléphone ne se retire pas lui-même (il serait réenregistré aussitôt) : déconnexion à la place
    $('#device-remove').hidden = mine;
    $('#device-remove-hint').hidden = mine;
    $('#device-primary').hidden = d.role !== 'controller' || !!(entitlement && entitlement.primary_controller_device_id === d.id);
    $('#device-control').hidden = d.role !== 'target' || (CloudRemote.target && CloudRemote.target.id === d.id && CloudRemote.control === 'mine');
    openSheet('device');
  }
  $('#device-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#device-name').value.trim().slice(0, 40);
    if (!name || !deviceOpen) return;
    const { error } = await Auth.client.from('devices').update({ name }).eq('id', deviceOpen.id);
    if (error) return toast(t('home.error'));
    closeSheet();
    toast(t('devices.renamed'));
    loadDevices();
  });
  $('#device-primary').addEventListener('click', (e) => busy(e.currentTarget, async () => {
    if (!deviceOpen) return;
    const { error } = await Auth.client.rpc('set_primary_controller', { p_device: deviceOpen.id });
    if (error) return toast(t('home.error'));
    await loadEntitlement();
    closeSheet();
    toast(t('devices.primarySet', { name: deviceOpen.name }));
    loadDevices();
  }));
  $('#device-control').addEventListener('click', () => {
    if (!deviceOpen) return;
    closeSheet();
    controlDevice(deviceOpen).then(() => loadDevices());
  });
  $('#device-remove').addEventListener('click', (e) => busy(e.currentTarget, async () => {
    if (!deviceOpen || !confirm(t('devices.removeConfirm', { name: deviceOpen.name }))) return;
    const { error } = await Auth.client.functions.invoke('revoke-device', { body: { deviceId: deviceOpen.id } });
    if (error) return toast(t('home.error'));
    if (localStorage.getItem('targetDeviceId') === deviceOpen.id) {
      localStorage.removeItem('targetDeviceId');
      CloudRemote.stop();
      connectCloud();
    }
    closeSheet();
    toast(t('devices.removed'));
    loadDevices();
  }));
  const normCode = (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, '');
  $('#pair-code').addEventListener('input', (e) => {
    const c = normCode(e.target.value).slice(0, 8);
    e.target.value = c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
  });
  $('#pair-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = normCode($('#pair-code').value);
    $('#pair-error').hidden = true;
    if (code.length !== 8) {
      $('#pair-error').textContent = t('devices.errors.invalid_code');
      $('#pair-error').hidden = false;
      return;
    }
    busy($('#pair-submit'), async () => {
      const { error } = await Auth.client.rpc('claim_pairing_code', { p_code: code, p_name: null });
      if (error) {
        $('#pair-error').textContent = deviceError(error);
        $('#pair-error').hidden = false;
        return;
      }
      $('#pair-code').value = '';
      toast(t('devices.paired'));
      loadDevices();
    });
  });
  // QR code de l'extension : http://…/#pair=CODE ; après connexion si besoin
  if (/^#pair=[A-Za-z0-9-]{8,9}$/.test(location.hash)) {
    sessionStorage.setItem('pairCode', normCode(location.hash.slice(6)));
    history.replaceState(null, '', location.pathname + location.search);
  }
  function openPendingPair() {
    if (Auth.user && sessionStorage.getItem('pairCode')) showTab('devices');
  }

  // ---------- Langue ----------
  function buildLanguageSetting() {
    const sel = $('#lang-select');
    sel.replaceChildren(new Option(t('settings.langue_systeme'), 'system'), ...I18n.languages.map((l) => new Option(l.name, l.code)));
    sel.value = I18n.preference;
    const cur = I18n.languages.find((l) => l.code === I18n.lang);
    $('#lang-summary').textContent = I18n.preference === 'system' ? t('settings.langue_auto', { name: cur ? cur.name : I18n.lang }) : cur ? cur.name : '';
  }
  $('#lang-select').addEventListener('change', (e) => I18n.setLanguage(e.target.value).then(pushAppSettings));
  buildLanguageSetting();

  // Changement de langue sans rechargement : I18n.apply a retraduit le HTML, on refait les textes calculés
  I18n.onChange(() => {
    buildLanguageSetting();
    paintAccount();
    setDevice(...deviceState);
    if (localStorage.getItem('deviceName')) setDeviceName(localStorage.getItem('deviceName'));
    if (last.site || last.inPlayer) render(last);
    renderSkip();
    paintTracksRow();
    updateCatalogSummary();
    buildCatalogSettings();
    if (uResults.length && !$('#u-results').hidden) renderUResults();
    if (!$('[data-view="home"]').hidden) renderHome();
    if (!$('[data-view="history"]').hidden) loadHistory(true);
    else if (!uQuery) uIdle();
    if (standalone) {
      $('.installed').textContent = t('install.done');
      $('#install-state').textContent = t('install.already');
    }
  });

  // Première visite dans le navigateur du téléphone : on propose l'installation
  if (!standalone && detectOS() && !localStorage.getItem('helpSeen')) {
    localStorage.setItem('helpSeen', '1');
    setTimeout(() => !$('#app').hidden && openSheet('install'), 700);
  }

  // Service worker (uniquement en contexte sécurisé : https ou localhost)
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  // Reconnexion rapide au retour dans l'app
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && $('#auth-screen').hidden) connect(); // sans effet si déjà connecté
  });

  startApp();
})();
