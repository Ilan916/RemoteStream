// Télécommande PWA : envoie des commandes à l'extension Chrome via le serveur relais.
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];

  const SERVICES = {
    netflix: { name: 'Netflix', logo: 'logos/netflix-icon.svg', white: false, accent: '#E50914' },
    prime: { name: 'Prime Video', logo: 'logos/prime-video.svg', white: true, accent: '#1A98FF' },
    disney: { name: 'Disney+', logo: 'logos/disneyplus.svg', white: true, accent: '#2F7BF5' },
    crunchyroll: { name: 'Crunchyroll', logo: 'logos/crunchyroll.svg', white: true, accent: '#F47521' },
  };

  // ---------- PIN (depuis le QR code ?pin=1234, ou mémorisé) ----------
  const params = new URLSearchParams(location.search);
  if (params.get('pin')) {
    localStorage.setItem('pin', params.get('pin'));
    history.replaceState(null, '', location.pathname);
  }

  let ws;
  let retry = 0;
  let hostConnected = false;
  let last = {}; // dernier état reçu de l'extension

  // ---------- Connexion ----------
  function connect() {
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
      } else if (msg.type === 'error') {
        toast(msg.message);
      }
    };
    ws.onclose = (e) => {
      if (e.code === 4001) {
        localStorage.removeItem('pin');
        return showPin(true);
      }
      hostConnected = false;
      setDevice('off', 'Hors ligne');
      setTimeout(connect, Math.min(1000 * 2 ** retry++, 10000));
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

  function showPin(error = false) {
    $('#app').hidden = true;
    $('#pin-screen').hidden = false;
    $('#pin-error').hidden = !error;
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
    if (!/^\d{4}$/.test(pin)) return;
    localStorage.setItem('pin', pin);
    connect();
  });

  $('#change-pin').addEventListener('click', () => {
    localStorage.removeItem('pin');
    if (ws) {
      ws.onclose = null;
      ws.close();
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
    if (b.dataset.nav) return send('nav', { dir: b.dataset.nav });
    if (b.dataset.cmd === 'home') {
      // Accueil du service en cours ; sans service connu, on propose d'en choisir un
      if (SERVICES[last.site]) return send('open', { service: last.site });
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

  function openService(service) {
    send('open', { service });
    searchService = service;
    const s = SERVICES[service];
    $('#search-title').textContent = `Rechercher sur ${s.name}`;
    $('#search-logo').className = `sheet-logo ${service}`;
    $('#search-logo').innerHTML = `<img src="${s.logo}" alt="">`;
    $('#search-input').value = '';
    renderRecent();
    openSheet('search');
  }

  const recentKey = () => `recent:${searchService}`;
  const getRecent = () => JSON.parse(localStorage.getItem(recentKey()) || '[]');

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
    $('#search-input').blur();
    closeSheet();
    toast(`Recherche « ${q} » envoyée`);
    showTab('remote'); // on enchaîne avec les flèches pour choisir un résultat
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
  function render(s) {
    const svc = SERVICES[s.site];
    document.documentElement.style.setProperty('--accent', svc ? svc.accent : '#E50914');

    // Logo du service (télécommande et carte de lecture)
    const logoKey = svc ? s.site : '';
    if (logoKey !== lastLogo) {
      lastLogo = logoKey;
      $('#remote-brand').innerHTML = svc ? `<img src="${svc.logo}" alt="${svc.name}" class="${svc.white ? 'white' : ''}">` : '';
      const nl = $('#now-logo');
      nl.hidden = !svc;
      if (svc) {
        nl.src = svc.logo;
        nl.className = 'now-logo' + (svc.white ? ' white' : '');
      }
      $$('.app-tile').forEach((t) => t.classList.toggle('active', t.dataset.service === s.site));
    }

    // Titre
    let title, sub;
    if (s.hasVideo && s.title) [title, sub] = splitTitle(s.title);
    else if (s.focused) [title, sub] = [s.focused, `Sélection · ${svc ? svc.name : ''}`];
    else if (svc) [title, sub] = [svc.name, 'Navigation dans le catalogue'];
    else [title, sub] = ['Rien en lecture', 'Choisis un programme depuis l’onglet Apps ou la télécommande.'];
    $('#now-title').textContent = title;
    $('#now-sub').textContent = sub || (svc ? svc.name : '');

    // Image du programme
    const art = s.artwork || '';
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
    if (document.visibilityState === 'visible' && (!ws || ws.readyState > 1)) connect();
  });

  connect();
})();
