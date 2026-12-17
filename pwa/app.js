// Télécommande PWA : envoie des commandes à l'extension via le serveur relais.
(() => {
  const $ = (s) => document.querySelector(s);
  const pinScreen = $('#pin-screen');
  const remote = $('#remote');
  const dot = $('#dot');
  const statusText = $('#status-text');

  // PIN : depuis l'URL (?pin=1234, QR code) ou stocké
  const params = new URLSearchParams(location.search);
  if (params.get('pin')) {
    localStorage.setItem('pin', params.get('pin'));
    history.replaceState(null, '', location.pathname);
  }

  let ws;
  let retry = 0;
  let hostConnected = false;

  function setStatus(state, text) {
    dot.className = 'dot ' + state;
    statusText.textContent = text;
  }

  function connect() {
    const pin = localStorage.getItem('pin');
    if (!pin) return showPin();
    showRemote();
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws?role=remote&pin=${encodeURIComponent(pin)}`);
    setStatus('', 'Connexion au serveur…');

    ws.onopen = () => {
      retry = 0;
      setStatus('warn', 'Serveur OK — en attente de l’extension Chrome');
    };
    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.type === 'host') {
        hostConnected = msg.connected;
        setStatus(msg.connected ? 'on' : 'warn',
          msg.connected ? 'Connecté à Chrome' : 'Extension Chrome non connectée');
      } else if (msg.type === 'status') {
        renderStatus(msg);
      } else if (msg.type === 'error') {
        toast(msg.message);
      }
    };
    ws.onclose = (e) => {
      if (e.code === 4001) {
        localStorage.removeItem('pin');
        showPin(true);
        return;
      }
      setStatus('', 'Déconnecté — nouvelle tentative…');
      setTimeout(connect, Math.min(1000 * 2 ** retry++, 10000));
    };
  }

  function showPin(error = false) {
    remote.hidden = true;
    pinScreen.hidden = false;
    $('#pin-error').hidden = !error;
    $('#pin-input').focus();
  }
  function showRemote() {
    pinScreen.hidden = true;
    remote.hidden = false;
  }

  $('#pin-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const pin = $('#pin-input').value.trim();
    if (!/^\d{4}$/.test(pin)) return;
    localStorage.setItem('pin', pin);
    connect();
  });

  // ---------- Envoi des commandes ----------
  function send(cmd, extra = {}) {
    if (navigator.vibrate) navigator.vibrate(12);
    if (!ws || ws.readyState !== WebSocket.OPEN) return toast('Pas connecté');
    if (!hostConnected) return toast('Extension Chrome non connectée');
    ws.send(JSON.stringify({ type: 'cmd', cmd, ...extra }));
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.closest('#pin-form') || b.closest('#search-form')) return;
    if (b.dataset.nav) send('nav', { dir: b.dataset.nav });
    else if (b.dataset.open) send('open', { service: b.dataset.open });
    else if (b.dataset.cmd) {
      const extra = b.dataset.delta ? { delta: Number(b.dataset.delta) } : {};
      send(b.dataset.cmd, extra);
    }
  });

  // Glisser sur le pad = direction, tap = OK géré par les boutons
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
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 30) return; // simple tap → bouton
    e.preventDefault(); // évite le click du bouton sous le doigt
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    send('nav', { dir });
    pad.classList.add('flash');
    setTimeout(() => pad.classList.remove('flash'), 150);
  });

  $('#search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('#search-input').value.trim();
    if (!q) return;
    send('search', { q });
    $('#search-input').blur();
  });

  // ---------- Affichage de l'état ----------
  const fmt = (s) => {
    if (!isFinite(s) || s < 0) return '0:00';
    s = Math.floor(s);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  };
  function renderStatus(s) {
    const label = { netflix: 'Netflix', prime: 'Prime Video', disney: 'Disney+', crunchyroll: 'Crunchyroll' }[s.site] || '';
    $('#now-title').textContent = s.focused ? `Sélection : ${s.focused}`
      : s.title || (s.hasVideo ? 'Lecture' : label ? `${label} — navigation` : 'Rien en lecture');
    $('#t-cur').textContent = fmt(s.currentTime);
    $('#t-dur').textContent = fmt(s.duration);
    $('#progress-bar').style.width = s.duration ? `${(s.currentTime / s.duration) * 100}%` : '0';
    $('#play-btn').textContent = s.hasVideo ? (s.paused ? '▶' : '❚❚') : '⏯';
  }

  let toastTimer;
  function toast(text) {
    const prev = statusText.textContent;
    statusText.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (statusText.textContent = prev), 1800);
  }

  // Service worker (uniquement en contexte sécurisé : https ou localhost)
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  // Reconnexion rapide au retour dans l'app
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && (!ws || ws.readyState > 1)) connect();
  });

  connect();
})();
