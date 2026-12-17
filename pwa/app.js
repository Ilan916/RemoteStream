// Télécommande PWA : envoie des commandes à l'extension Chrome via le serveur relais.
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];

  // Catalogue (mêmes identifiants que extension/services.js).
  // logo : fichier SVG (svgl.app / Simple Icons) ; sinon le nom est écrit dans la couleur du service.
  // kind : 'mark' = logo carré, 'word' = logo en longueur ; white : logo passé en blanc.
  const SERVICES = {
    netflix: { name: 'Netflix', logo: 'logos/netflix-icon.svg', kind: 'mark', bg: 'radial-gradient(circle at 50% 40%, #222, #0b0b0b 80%)', accent: '#E50914', featured: true },
    prime: { name: 'Prime Video', logo: 'logos/prime-video.svg', kind: 'word', white: true, bg: 'linear-gradient(145deg, #1a98ff, #0a6fd6)', accent: '#1A98FF', featured: true },
    disney: { name: 'Disney+', logo: 'logos/disneyplus.svg', kind: 'word', white: true, bg: 'radial-gradient(120% 120% at 30% 0%, #1f6bd6, #0d2a85 55%, #08155a)', accent: '#2F7BF5', featured: true },
    crunchyroll: { name: 'Crunchyroll', logo: 'logos/crunchyroll.svg', kind: 'mark', white: true, caption: 'Crunchyroll', bg: 'linear-gradient(145deg, #ff8c2b, #f05a0e)', accent: '#F47521', featured: true },
    youtube: { name: 'YouTube', logo: 'logos/youtube.svg', kind: 'mark', bg: '#0f0f0f', accent: '#FF0000' },
    max: { name: 'HBO Max', text: 'HBO max', bg: 'linear-gradient(145deg, #002be7, #6a2cf5)', accent: '#6A2CF5' },
    appletv: { name: 'Apple TV', logo: 'logos/apple.svg', kind: 'mark', caption: 'tv', bg: '#111', accent: '#F5F5F7' },
    hulu: { name: 'Hulu', logo: 'logos/hulu.svg', kind: 'word', bg: '#0b0c0f', accent: '#1CE783' },
    paramount: { name: 'Paramount+', text: 'Paramount+', bg: 'linear-gradient(145deg, #0064ff, #0033a0)', accent: '#0064FF' },
    canal: { name: 'Canal+', text: 'CANAL+', bg: '#000', accent: '#FFFFFF' },
    francetv: { name: 'france.tv', text: 'france.tv', bg: 'linear-gradient(145deg, #2f5bff, #1a2f9e)', accent: '#2F5BFF' },
    arte: { name: 'ARTE', text: 'ARTE', bg: '#fa481c', accent: '#FA481C' },
    tf1: { name: 'TF1+', text: 'TF1+', bg: 'linear-gradient(145deg, #0b5bff, #0036a8)', accent: '#0B5BFF' },
    m6: { name: 'M6+', text: 'M6+', bg: 'linear-gradient(145deg, #7b2ff7, #4a12b5)', accent: '#7B2FF7' },
    adn: { name: 'ADN', text: 'ADN', bg: 'linear-gradient(145deg, #1fa2ff, #0b5fb8)', accent: '#1FA2FF' },
    pluto: { name: 'Pluto TV', text: 'pluto tv', fg: '#fff200', bg: '#000', accent: '#FFF200' },
    rakuten: { name: 'Rakuten TV', text: 'Rakuten TV', bg: '#bf0000', accent: '#BF0000' },
    mubi: { name: 'MUBI', text: 'MUBI', bg: '#001489', accent: '#FFFFFF' },
    twitch: { name: 'Twitch', logo: 'logos/twitch.svg', kind: 'mark', bg: '#18181b', accent: '#9146FF' },
    dazn: { name: 'DAZN', text: 'DAZN', fg: '#f7ff1a', bg: '#0c161c', accent: '#F7FF1A' },
    peacock: { name: 'Peacock', text: 'Peacock', bg: '#000', accent: '#FFFFFF' },
    molotov: { name: 'Molotov', text: 'Molotov', bg: '#ff2e63', accent: '#FF2E63' },
  };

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
    if (ws && ws.readyState <= WebSocket.OPEN) return;
    const pin = localStorage.getItem('pin');
    if (!pin) return showPin();
    showApp();
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws?role=remote&pin=${encodeURIComponent(pin)}`);
    setDevice('off', 'Connexion…');

    ws.onopen = () => {
      retry = 0;
      setDevice('warn', 'Chrome non connecté');
    };
    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.type === 'host') {
        hostConnected = msg.connected;
        if (msg.name) setDeviceName(msg.name);
        setDevice(msg.connected ? 'on' : 'warn', msg.connected ? 'Connecté' : 'Chrome non connecté');
      } else if (msg.type === 'status') {
        last = msg;
        render(msg);
      } else if (msg.type === 'results') {
        renderResults(msg);
      } else if (msg.type === 'error') {
        toast(msg.message);
      }
    };
    ws.onclose = (e) => {
      if (e.code === 4001) {
        localStorage.removeItem('pin');
        return showPin('Code incorrect, réessaie.');
      }
      if (e.code === 4029) {
        // Trop d'essais : le serveur bloque ce téléphone quelques secondes
        localStorage.removeItem('pin');
        return showPin(`Trop d’essais. Réessaie dans ${e.reason || 30} s.`);
      }
      hostConnected = false;
      setDevice('off', 'Hors ligne');
      retryTimer = setTimeout(connect, Math.min(1000 * 2 ** retry++, 10000));
    };
  }

  function setDeviceName(name) {
    localStorage.setItem('deviceName', name);
    $$('.device-name').forEach((el) => (el.textContent = name));
  }
  function setDevice(state, text) {
    $$('.device-state').forEach((el) => el.classList.toggle('on', state === 'on'));
    $$('.device-state .dot, #remote-dot').forEach((d) => (d.className = 'dot ' + (state === 'off' ? '' : state)));
    $$('.device-state-text').forEach((el) => (el.textContent = text));
  }
  if (localStorage.getItem('deviceName')) setDeviceName(localStorage.getItem('deviceName'));

  function showPin(error = '') {
    $('#app').hidden = true;
    $('#pin-screen').hidden = false;
    $('#pin-error').hidden = !error;
    $('#pin-error').textContent = error;
    $('#pin-input').value = '';
    $('#pin-input').focus();
  }
  function showApp() {
    $('#pin-screen').hidden = true;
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
  function showTab(name) {
    $$('.view').forEach((v) => (v.hidden = v.dataset.view !== name));
    $$('.tabbar-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    localStorage.setItem('tab', name);
    scrollTo(0, 0);
  }
  $$('.tabbar-btn').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  showTab(localStorage.getItem('tab') || 'remote');

  // ---------- Envoi des commandes ----------
  function send(cmd, extra = {}) {
    if (navigator.vibrate) navigator.vibrate(10);
    if (!ws || ws.readyState !== WebSocket.OPEN) return toast('Pas de connexion à l’ordinateur');
    if (!hostConnected) return toast('Chrome n’est pas connecté sur l’ordinateur');
    ws.send(JSON.stringify({ type: 'cmd', cmd, ...extra }));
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
      toast('Choisis d’abord une application');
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

  // Curseur de volume : on n'envoie qu'une fois le geste posé
  const volume = $('#volume');
  let volDragging = false;
  let volTimer;
  const paintVolume = () => volume.style.setProperty('--vol', `${volume.value}%`);
  volume.addEventListener('input', () => {
    volDragging = true;
    paintVolume();
    clearTimeout(volTimer);
    volTimer = setTimeout(() => send('setvolume', { value: Number(volume.value) / 100 }), 120);
  });
  volume.addEventListener('change', () => setTimeout(() => (volDragging = false), 1500));
  paintVolume();

  // ---------- Applications et recherche ----------
  let searchService = null;
  let pendingService = null;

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
      toast('Choisis d’abord une application');
      return showTab('apps');
    }
    searchService = service;
    $('#search-title').textContent = `Rechercher sur ${SERVICES[service].name}`;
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
    $('#results-title').textContent = `Résultats pour « ${q} »`;
    $('#results-state').textContent = 'Recherche sur l’ordinateur…';
    $('#results-state').hidden = false;
    $('#results').replaceChildren();
  }

  // Résultats relevés par l'extension sur la page de recherche
  function renderResults(msg) {
    if ($('#sheet-search').hidden) return;
    const box = $('#results');
    box.replaceChildren();
    $('#results-state').hidden = !!msg.items.length;
    $('#results-state').textContent = 'Aucun résultat lisible : choisis avec les flèches de la télécommande.';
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
        toast(`Ouverture de « ${it.label} »`);
      });
      box.append(b);
    }
  }

  $('#search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch($('#search-input').value);
  });

  // ---------- Panneaux ----------
  function openSheet(name) {
    closeSheet();
    $('#sheet-backdrop').hidden = false;
    $(`#sheet-${name}`).hidden = false;
    if (name === 'search') setTimeout(() => $('#search-input').focus(), 250);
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
    document.documentElement.style.setProperty('--accent', svc ? svc.accent : '#E50914');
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
    if (s.inPlayer && !wasInPlayer) showTab('play');
    else if (!s.inPlayer && wasInPlayer && localStorage.getItem('tab') === 'play') showTab('remote');
    wasInPlayer = !!s.inPlayer;

    // Titre
    let title, sub;
    if (s.hasVideo && s.title) [title, sub] = splitTitle(s.title);
    else if (s.focused) [title, sub] = [s.focused, `Sélection · ${svc ? svc.name : ''}`];
    else if (svc) [title, sub] = [svc.name, 'Navigation dans le catalogue'];
    else [title, sub] = ['Rien en lecture', 'Choisis un programme depuis l’onglet Apps ou la télécommande.'];
    $('#now-title').textContent = title;
    $('#now-sub').textContent = sub || (svc ? svc.name : '');

    // Image du programme
    const art = (s.hasVideo && s.artwork) || ''; // pas d'image d'un ancien titre pendant la navigation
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

    // Lecture / pause
    const icon = s.hasVideo && !s.paused ? '#i-pause' : '#i-play';
    $$('.play-ic use').forEach((u) => u.setAttribute('href', icon));

    // Volume
    if (s.hasVideo && !volDragging) {
      volume.value = Math.round((s.muted ? 0 : s.volume) * 100);
      paintVolume();
    }
    $('#vol-icon use').setAttribute('href', s.muted || s.volume === 0 ? '#i-mute' : '#i-vol-low');
  }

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
      ok.textContent = 'C’est fait : la télécommande est déjà installée sur ton écran d’accueil.';
      $('#install-lead').after(ok);
      $('#install-state').textContent = 'Déjà installée';
    }
  })();

  // Première visite dans le navigateur du téléphone : on propose l'installation
  if (!standalone && detectOS() && !localStorage.getItem('helpSeen')) {
    localStorage.setItem('helpSeen', '1');
    setTimeout(() => !$('#app').hidden && openSheet('install'), 700);
  }

  // Service worker (uniquement en contexte sécurisé : https ou localhost)
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  // Reconnexion rapide au retour dans l'app
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') connect(); // sans effet si déjà connecté
  });

  connect();
})();
