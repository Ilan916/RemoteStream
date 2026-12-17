// Télécommande PWA : envoie des commandes à l'extension Chrome via le serveur relais.
(() => {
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
      if (pendingService || last.site) showBrand(pendingService || last.site);
    })
    .catch(() => toast('Catalogue des applications introuvable'));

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
        // Chrome vient de se connecter : on récupère les réglages Smart Skip
        if (msg.connected && !hostConnected) ws.send(JSON.stringify({ type: 'cmd', cmd: 'getSkipPrefs' }));
        hostConnected = msg.connected;
        if (msg.name) setDeviceName(msg.name);
        setDevice(msg.connected ? 'on' : 'warn', msg.connected ? 'Connecté' : 'Chrome non connecté');
      } else if (msg.type === 'status') {
        last = msg;
        render(msg);
      } else if (msg.type === 'results') {
        renderResults(msg);
      } else if (msg.type === 'skipPrefs') {
        skip = { prefs: msg.prefs, support: msg.support };
        localStorage.setItem('skipPrefs', JSON.stringify(skip));
        renderSkip();
      } else if (msg.type === 'skipEvent') {
        skipToast(msg);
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
  // Pages rattachées à un onglet (l'onglet reste allumé dans la barre)
  const PARENT_TAB = { smartskip: 'settings' };

  function showTab(name) {
    $$('.view').forEach((v) => (v.hidden = v.dataset.view !== name));
    const tab = PARENT_TAB[name] || name;
    $$('.tabbar-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    // Différé : au démarrage, showTab() est appelée avant la déclaration des variables Smart Skip
    if (name === 'smartskip') queueMicrotask(openSmartSkip);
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
    document.documentElement.style.setProperty('--accent', svc ? svc.color : '#E50914');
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
    $('#tile-skip-label').innerHTML = canSkip === 'recap' ? 'Passer<br>le récap' : 'Passer<br>l’intro';
    // Mention AUTO : Smart Skip s'en occupe sur ce service
    $('#tile-skip .tile-auto').hidden = !skipEffective(s.site, canSkip || 'intro');
    $('#tile-next .tile-auto').hidden = !(skipEffective(s.site, 'next') || skipEffective(s.site, 'credits'));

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

  // ---------- Smart Skip ----------
  // Les réglages font foi dans l'extension (chrome.storage) ; le téléphone en garde une
  // copie pour s'afficher tout de suite, et envoie l'objet complet à chaque bascule.
  const SKIP_ITEMS = [
    { key: 'intro', icon: 'i-next', title: 'Passer les introductions', sub: 'Ignorer automatiquement les génériques de début', done: 'Intro passée' },
    { key: 'recap', icon: 'i-rewind', title: 'Passer les récapitulatifs', sub: 'Ignorer les résumés des épisodes précédents', done: 'Récap passé' },
    { key: 'credits', icon: 'i-film', title: 'Passer les génériques de fin', sub: 'Ignorer les crédits lorsque possible', done: 'Générique passé' },
    { key: 'next', icon: 'i-play', title: 'Épisode suivant', sub: 'Enchaîner automatiquement les épisodes', done: 'Épisode suivant' },
    { key: 'continue', icon: 'i-loop', title: 'Lecture continue', sub: 'Confirmer la poursuite du visionnage', done: 'Lecture poursuivie' },
    { key: 'previews', icon: 'i-ff', title: 'Passer les aperçus', sub: 'Ignorer les extraits du prochain épisode', done: 'Aperçu passé' },
  ];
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

    $('#skip-summary').textContent = prefs.enabled ? `Activé · ${activeCount} automatisation${activeCount > 1 ? 's' : ''}` : 'Désactivé';
    $('#skip-enabled').checked = prefs.enabled;
    $('#skip-hero-state').textContent = prefs.enabled ? 'Automatisations actives' : 'Automatisations désactivées';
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
      row.querySelector('strong').textContent = it.title;
      if (it.key in over) row.querySelector('strong').insertAdjacentHTML('beforeend', '<span class="tag-custom">Personnalisé</span>');
      row.querySelector('.muted').textContent = supported ? it.sub
        : skipPlatform === 'all' ? 'Pas encore disponible' : `Non disponible sur ${platformName(skipPlatform)}`;
      const input = row.querySelector('input');
      input.checked = supported && value;
      input.disabled = !supported || !prefs.enabled;
      input.setAttribute('aria-label', it.title);
      input.addEventListener('change', () => updateSkip((p) => {
        if (skipPlatform === 'all') p.general[it.key] = input.checked;
        else p.platforms[skipPlatform] = { ...p.platforms[skipPlatform], [it.key]: input.checked };
      }));
      return row;
    }));
  }

  // Modification : affichage immédiat, puis envoi à l'extension (qui rediffuse à tous)
  function updateSkip(change) {
    if (!ws || ws.readyState !== WebSocket.OPEN || !hostConnected) {
      toast('Chrome n’est pas connecté : réglage non enregistré');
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
    if (source === 'auto' && ok && it) toast(`${it.done} automatiquement`);
    else if (source === 'manual' && !ok) toast(action === 'next' ? 'Aucun épisode suivant trouvé' : 'Aucun bouton à l’écran');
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
