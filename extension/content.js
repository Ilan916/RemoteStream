// Content script : navigation spatiale au "D-pad" + contrôle du lecteur vidéo.
(() => {
  // Une copie déjà active (liée à l'extension en cours) suffit ; une copie orpheline
  // (extension rechargée) n'a plus de chrome.runtime.id et est remplacée.
  if (window.__streamRemoteAlive && window.__streamRemoteAlive()) return;
  window.__streamRemoteAlive = () => !!chrome.runtime?.id;
  document.getElementById('stream-remote-ring')?.remove();

  const IS_TOP = window === window.top;
  const HOST = location.hostname;
  const SITE = serviceForHost(HOST); // services.js
  const SERVICE = STREAM_SERVICES[SITE] || {};

  // ================= Utilitaires DOM (avec shadow DOM ouverts) =================
  // Les racines shadow DOM (Disney+…) sont recherchées au plus toutes les 500 ms :
  // une action ou un relevé d'état enchaîne des dizaines de requêtes sur la même page.
  let shadowCache = null;
  let shadowAt = 0;
  function shadowRoots() {
    if (shadowCache && performance.now() - shadowAt < 500) return shadowCache;
    const roots = [];
    const walk = (root) => root.querySelectorAll('*').forEach((el) => {
      if (el.shadowRoot) {
        roots.push(el.shadowRoot);
        walk(el.shadowRoot);
      }
    });
    walk(document);
    shadowCache = roots;
    shadowAt = performance.now();
    return roots;
  }

  function deepQueryAll(selector) {
    const out = [...document.querySelectorAll(selector)];
    for (const root of shadowRoots()) root.querySelectorAll(selector).forEach((el) => out.push(el));
    return out;
  }

  function isVisible(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
    if (el.closest('[aria-hidden="true"], [inert]')) return false;
    return true;
  }

  // ================= Vidéo =================
  function getVideo() {
    const vids = deepQueryAll('video').filter((v) => v.readyState > 0 || v.src || v.currentSrc);
    if (!vids.length) return null;
    return vids.sort((a, b) => area(b) - area(a))[0];
  }
  const area = (el) => {
    const r = el.getBoundingClientRect();
    return r.width * r.height;
  };

  // Netflix refuse les modifications directes de currentTime (erreur M7375) :
  // on passe par son API interne via le script injecté dans le monde MAIN.
  function netflixCall(action, value) {
    window.postMessage({ source: 'stream-remote', action, value }, '*');
  }

  // Question au lecteur Netflix avec réponse (pistes audio / sous-titres), 2 s au plus
  let netflixReq = 0;
  function netflixAsk(action, value) {
    return new Promise((resolve) => {
      const reqId = `${Date.now()}-${++netflixReq}`;
      const onReply = (e) => {
        if (e.source !== window || !e.data || e.data.source !== 'stream-remote-reply' || e.data.reqId !== reqId) return;
        window.removeEventListener('message', onReply);
        clearTimeout(timer);
        resolve(e.data.result);
      };
      const timer = setTimeout(() => {
        window.removeEventListener('message', onReply);
        resolve({ error: 'timeout' });
      }, 2000);
      window.addEventListener('message', onReply);
      window.postMessage({ source: 'stream-remote', action, value, reqId }, '*');
    });
  }

  // ---------- Audio et sous-titres (Netflix seulement pour l'instant) ----------
  const sendTracks = (data) => chrome.runtime.sendMessage({ type: 'tracks', ...data }).catch(() => {});

  async function getTracks() {
    if (SITE !== 'netflix' || !playerMode(getVideo())) return sendTracks({ unsupported: true });
    const res = await netflixAsk('tracks');
    if (res.error) return sendTracks({ unsupported: true, reason: res.error });
    // Méthodes introuvables : on joint la description de l'API réelle (diagnostic)
    if (!res.audio || !res.subtitles) return sendTracks({ ...res, unsupported: true, api: await netflixAsk('inspect') });
    sendTracks(res);
  }

  async function setTrack(kind, id) {
    if (SITE !== 'netflix') return sendTracks({ unsupported: true });
    const res = await netflixAsk(kind === 'audio' ? 'setaudio' : 'setsubs', id);
    // Vérification : la piste demandée est-elle devenue active ?
    let after = null;
    for (let i = 0; i < 6 && res.ok; i++) {
      await new Promise((r) => setTimeout(r, 300));
      after = await netflixAsk('tracks');
      const list = kind === 'audio' ? after.audio : after.subtitles;
      if (list && list.some((t) => t.id === String(id) && t.active)) return sendTracks(after);
    }
    chrome.runtime.sendMessage({ type: 'error', code: 'track_refused' }).catch(() => {});
    if (after && !after.error) sendTracks(after);
    else getTracks();
  }

  // Sur Netflix, tout passe par l'API du lecteur (netflix-main.js)
  function playPause(v) {
    if (SITE === 'netflix') return netflixCall('playpause');
    if (v.paused) v.play().catch(() => clickFirst(PLAY_SELECTORS));
    else v.pause();
  }

  // Boutons ±10 s du lecteur du site (Disney+ ne laisse pas déplacer la vidéo au-delà
  // de ce qu'il a déjà chargé : il faut passer par ses propres commandes)
  const FWD_RE = /(avancer|avance rapide|fast.?forward|skip.?forward|forward|\+\s?10)/i;
  const BACK_RE = /(reculer|retour rapide|rewind|skip.?back|replay|-\s?10)/i;
  function playerButton(re) {
    return deepQueryAll('button, [role="button"]').find((b) => {
      const l = (b.getAttribute('aria-label') || b.getAttribute('title') || '').trim();
      return l && l.length < 50 && re.test(l);
    });
  }

  // Barre de progression du lecteur (role="slider") : position et durée réelles
  function playerSlider() {
    return deepQueryAll('[role="slider"]').find((s) => Number(s.getAttribute('aria-valuemax')) > 60 &&
      !/volume/i.test(s.getAttribute('aria-label') || ''));
  }

  function seek(v, delta) {
    if (SITE === 'netflix') return netflixCall('seek', delta);
    if (SITE === 'disney') {
      const btn = playerButton(delta > 0 ? FWD_RE : BACK_RE);
      if (btn) return activate(btn);
      // Sinon on déplace la vidéo, sans dépasser ce que Disney+ a déjà chargé
      // (au-delà, la vidéo se bloque). Les raccourcis ← / → ne marchent pas ici.
      const r = seekableRange(v);
      if (r) {
        v.currentTime = Math.max(r.start, Math.min(r.end - 0.5, v.currentTime + delta));
        return;
      }
    }
    const target = Math.max(0, Math.min((v.duration || Infinity) - 1, v.currentTime + delta));
    v.currentTime = target;
  }

  function seekableRange(v) {
    try {
      if (v.seekable && v.seekable.length) return { start: v.seekable.start(0), end: v.seekable.end(v.seekable.length - 1) };
    } catch {}
    return null;
  }

  // Touche simulée (Entrée, Échap, flèches) : bouton cliqué sans effet, raccourcis du lecteur…
  const KEY_CODES = { Enter: 13, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
  function pressKey(el, key) {
    const opts = { key, code: key, keyCode: KEY_CODES[key], which: KEY_CODES[key], bubbles: true, cancelable: true, composed: true };
    const types = key === 'Enter' ? ['keydown', 'keypress', 'keyup'] : ['keydown', 'keyup'];
    for (const type of types) el.dispatchEvent(new KeyboardEvent(type, opts));
  }
  // Raccourci envoyé au lecteur : élément actif, sinon la vidéo
  const pressPlayerKey = (key, v) =>
    pressKey(document.activeElement && document.activeElement !== document.body ? document.activeElement : v, key);

  // Volume relatif (flèches, boutons VOL) = volume absolu calculé depuis le volume actuel
  const setVolume = (v, delta) => setVolumeTo(v, Math.round((v.volume + delta) * 100) / 100);

  function setVolumeTo(v, value) {
    value = Math.max(0, Math.min(1, value));
    if (SITE === 'netflix') return netflixCall('setvolume', value);
    if (SITE === 'disney') {
      // Disney+ : uniquement par paliers de 10 % via ses raccourcis
      const steps = Math.round((value - v.volume) * 10);
      for (let i = 0; i < Math.abs(steps); i++) setTimeout(() => pressPlayerKey(steps > 0 ? 'ArrowUp' : 'ArrowDown', v), i * 60);
      return;
    }
    v.muted = false;
    v.volume = value;
  }

  function toggleMute(v) {
    if (SITE === 'netflix') return netflixCall('mute');
    v.muted = !v.muted;
  }

  // Mode lecteur : vidéo plein cadre ou page de lecture → les flèches pilotent la vidéo
  // Pages de lecture. Prime Video n'en a pas : son lecteur s'ouvre par-dessus la fiche
  // (et amazon.fr/gp/video/… contient « /video/ », d'où un test à part).
  const PLAYER_URL = SITE === 'prime' ? /^$/ : SITE === 'disney' ? /\/(video|play)(\/|$)/ : /\/(watch|play)(\/|$)/;
  const PRIME_PLAYER = '#dv-web-player, .webPlayerSDKContainer, .webPlayerContainer, [class*="atvwebplayersdk-overlays"]';
  function playerMode(v, modal) {
    if (!v) return false;
    // Sur une page de lecture, le lecteur lui-même peut se déclarer « dialog » (Disney+) :
    // on ne laisse une fenêtre prendre la main que hors page de lecture.
    if (!(IS_TOP && PLAYER_URL.test(location.pathname)) && (modal === undefined ? openModal() : modal)) return false;
    const vp = innerWidth * innerHeight;
    if (SITE === 'prime') return deepQueryAll(PRIME_PLAYER).some((el) => area(el) > vp * 0.6) && area(v) > vp * 0.5;
    return area(v) > vp * 0.8 || (IS_TOP && PLAYER_URL.test(location.pathname));
  }

  // Boutons du lecteur de ce site, par action (adapters.js) : partagés par les commandes
  // manuelles et Smart Skip. Le texte de secours ne sert qu'aux commandes manuelles.
  const ADAPTER = STREAM_ADAPTERS[SITE] || {};
  const SKIP_TEXT = /(passer|ignorer|skip|recap|récap|générique)/i;
  const NEXT_TEXT = /(épisode suivant|episode suivant|prochain épisode|next episode|play next|lire la suite)/i;
  const SKIP_FALLBACK = ['[class*="skipButton"]'];

  // Bouton visible d'une action. « loose » ignore la contrainte de libellé (commande manuelle :
  // « Passer » doit marcher même si on ne sait pas dire s'il s'agit d'une intro ou d'un récap).
  function actionButton(action, loose = false) {
    for (const entry of ADAPTER[action] || []) {
      const sel = typeof entry === 'string' ? entry : entry.sel;
      const text = !loose && typeof entry === 'object' ? entry.text : null;
      const el = deepQueryAll(sel).find((b) => isVisible(b) &&
        (!text || text.test(`${b.getAttribute('aria-label') || ''} ${b.innerText || ''}`)));
      if (el) return el;
    }
    return null;
  }

  // Bouton de lecture du lecteur, si play() est refusé par le navigateur
  const PLAY_SELECTORS = ['[data-uia="control-play-pause-play"]', '.atvwebplayersdk-playpause-button', '.play-button', '[data-testid="vilos-play_pause_button"]'];

  // Clique le premier bouton visible : sélecteurs connus d'abord, puis texte ou libellé
  function clickFirst(selectors, textRe) {
    for (const sel of selectors) {
      const el = deepQueryAll(sel).find(isVisible);
      if (el) return activate(el), true;
    }
    const el = textRe && deepQueryAll('button, [role="button"], a').find((b) =>
      isVisible(b) && textRe.test((b.getAttribute('aria-label') || b.innerText || '').trim()));
    if (el) return activate(el), true;
    return false;
  }

  // ================= Navigation spatiale =================
  const FOCUSABLE = [
    'a[href]', 'button', 'input:not([type="hidden"])', 'select', 'textarea',
    '[role="button"]', '[role="link"]', '[role="menuitem"]', '[role="tab"]', '[role="option"]',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');

  let current = null;
  let hideTimer = null;
  // Cadre de sélection aux couleurs de chaque service, épais et lumineux pour être vu du canapé
  const BRAND = SERVICE.brand || '#FFFFFF';
  const RING_PAD = 7; // écart entre la vignette et le cadre
  const ring = document.createElement('div');
  ring.id = 'stream-remote-ring';
  Object.assign(ring.style, {
    position: 'fixed', zIndex: 2147483647, pointerEvents: 'none', boxSizing: 'border-box',
    borderRadius: '12px', border: `6px solid ${BRAND}`,
    // liseré blanc intérieur + liseré sombre extérieur : lisible sur fond clair comme foncé
    boxShadow: `inset 0 0 0 2px rgba(255,255,255,.95), 0 0 0 2px rgba(0,0,0,.55), 0 0 32px 10px ${BRAND}B3`,
    transition: 'left .16s ease-out, top .16s ease-out, width .16s ease-out, height .16s ease-out',
    display: 'none',
  });
  // Pulsation douce du halo : attire l'œil sans gêner
  let pulse = null;
  function startPulse() {
    if (pulse || !ring.animate) return;
    pulse = ring.animate(
      [
        { boxShadow: `inset 0 0 0 2px rgba(255,255,255,.95), 0 0 0 2px rgba(0,0,0,.55), 0 0 22px 6px ${BRAND}99` },
        { boxShadow: `inset 0 0 0 2px rgba(255,255,255,.95), 0 0 0 2px rgba(0,0,0,.55), 0 0 44px 16px ${BRAND}E6` },
      ],
      { duration: 1100, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' }
    );
  }

  // Fiche / fenêtre ouverte (ex. fiche détail Netflix ?jbv=…) : on navigue dedans
  const MODAL_SEL = '[role="dialog"], [aria-modal="true"], .previewModal--container.detail-modal';
  // Aperçu qui s'ouvre au survol d'une vignette (Netflix « mini-modal », Prime « hover card »…)
  const HOVER_PREVIEW = '[class*="mini-modal"], [class*="bob-card"], [class*="hover-card" i], [class*="HoverCard"]';
  const inHoverPreview = (el) => !!el.closest(HOVER_PREVIEW);

  function closeHoverPreviews() {
    for (const p of deepQueryAll(HOVER_PREVIEW)) {
      for (const type of ['mouseout', 'mouseleave', 'pointerout', 'pointerleave']) {
        p.dispatchEvent(new MouseEvent(type, { bubbles: type.endsWith('out'), relatedTarget: document.body }));
      }
    }
  }

  function openModal() {
    return deepQueryAll(MODAL_SEL)
      .filter((m) => {
        if (inHoverPreview(m)) return false;
        const r = m.getBoundingClientRect();
        return r.width > 200 && r.height > 200 && getComputedStyle(m).display !== 'none';
      })
      .sort((a, b) => area(b) - area(a))[0] || null;
  }

  // Crunchyroll pose « Lecture / Watchlist / Crunchylist » par-dessus chaque vignette
  // (visibles au survol) : un seul arrêt par anime, la vignette elle-même.
  const sameTitle = (a, b) => a.length > 2 && b.length > 2 && a.slice(0, 12).toLowerCase() === b.slice(0, 12).toLowerCase();
  const CARD_ACTION = /^(lecture|lire|play|ajouter .*(watchlist|crunchylist|liste)|add .* to)\b/i;
  function dropCardOverlays(list) {
    const rects = list.map((el) => el.getBoundingClientRect());
    const labels = list.map(label);
    const vp = innerWidth * innerHeight;
    return list.filter((el, i) => {
      const r = rects[i];
      const a = r.width * r.height;
      // Seulement les boutons d'action connus, ou un doublon du titre de la vignette :
      // jamais une vignette elle-même
      const lbl = labels[i];
      const isAction = CARD_ACTION.test(lbl);
      return !rects.some((o, j) => {
        if (!isAction && !sameTitle(lbl, labels[j])) return false;
        if (j === i) return false;
        const oa = o.width * o.height;
        if (oa <= a * 2 || oa > vp * 0.4) return false; // l'autre doit être une vignette, nettement plus grande
        const w = Math.min(r.right, o.right) - Math.max(r.left, o.left);
        const h = Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top);
        return w > 0 && h > 0 && (w * h) / a > 0.8; // bouton posé à l'intérieur de la vignette
      });
    });
  }

  function candidates() {
    const modal = openModal();
    const all = deepQueryAll(FOCUSABLE).filter((el) => el !== ring && !isRowHandle(el) && !inHoverPreview(el) && isVisible(el) && !isArrow(el, 'left') && !isArrow(el, 'right') && (!modal || modal.contains(el)));
    // On garde l'élément le plus externe (une carte entière plutôt que son icône)
    const set = new Set(all);
    let list = all.filter((el) => {
      for (let p = el.parentElement; p; p = p.parentElement) if (set.has(p)) return false;
      return true;
    });
    if (SITE === 'crunchyroll') list = dropCardOverlays(list);
    return list;
  }

  const center = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

  function inViewport(r) {
    return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  }

  // Dans une fiche, on démarre sur le bouton de lecture plutôt que sur « Fermer »
  const PLAY_LABEL = /^(lecture|lire|play|reprendre|resume|regarder|watch|continuer)\b/i;
  const NOT_PLAY = /(bande[- ]annonce|trailer|aperçu|preview)/i;
  const isPlayButton = (el) => el.matches(PLAY_SEL) || !!el.querySelector(PLAY_SEL) ||
    (PLAY_LABEL.test(label(el)) && !NOT_PLAY.test(label(el)));
  const PLAY_SEL = '[data-uia="play-button"], [data-uia*="play-button"], [data-testid*="play-button" i]';

  function pickInitial(list) {
    const visible = list.filter((el) => inViewport(el.getBoundingClientRect()));
    // Dans une fiche (fenêtre ou page) : on démarre sur « Lecture / Regarder »
    const play = (openModal() ? list : visible).find(isPlayButton);
    if (play) return play;
    const pool = (visible.length ? visible : list).filter((el) => !/^(close|fermer)$/i.test(label(el)));
    if (!pool.length) return list[0];
    // Premier élément "de contenu" en haut à gauche, en évitant le header
    return pool
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .sort((a, b) => (a.r.top > 80) - (b.r.top > 80) || a.r.top - b.r.top || a.r.left - b.r.left)
      .map((o) => o.el)
      .find((el) => el.getBoundingClientRect().top > 80) || pool[0];
  }

  let lastHref = location.href;
  function move(dir) {
    closeHoverPreviews();
    const list = candidates();
    if (!list.length) return;
    if (location.href !== lastHref) {
      lastHref = location.href;
      current = null;
    }
    const modal = openModal();
    if (!current || !current.isConnected || !isVisible(current) || (modal && !modal.contains(current))) {
      return focusEl(pickInitial(list));
    }
    const cr = current.getBoundingClientRect();
    const c = center(cr);
    let best = null;
    let bestScore = Infinity;
    for (const el of list) {
      if (el === current || el.contains(current) || current.contains(el)) continue;
      const r = el.getBoundingClientRect();
      const p = center(r);
      let primary, ortho;
      switch (dir) {
        case 'right': primary = r.left - cr.right; ortho = Math.abs(p.y - c.y); if (p.x <= c.x + 2) continue; break;
        case 'left': primary = cr.left - r.right; ortho = Math.abs(p.y - c.y); if (p.x >= c.x - 2) continue; break;
        case 'down': primary = r.top - cr.bottom; ortho = Math.abs(p.x - c.x); if (p.y <= c.y + 2) continue; break;
        case 'up': primary = cr.top - r.bottom; ortho = Math.abs(p.x - c.x); if (p.y >= c.y - 2) continue; break;
      }
      // Chevauchement toléré (éléments qui se touchent / se recouvrent un peu)
      primary = Math.max(primary, -10);
      const score = primary + ortho * (dir === 'up' || dir === 'down' ? 0.6 : 2.5);
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    const horizontal = dir === 'left' || dir === 'right';
    if (best && horizontal && !mostlyVisible(best) && !scrollableX(best)) {
      // Carrousel animé (Netflix, Disney+…) : la vignette suivante existe mais reste
      // hors champ tant qu'on ne clique pas sur la flèche de la rangée.
      if (pageRow(dir, best)) return;
    }
    if (best) focusEl(best);
    else if (!horizontal) scrollBy({ top: (dir === 'down' ? 1 : -1) * innerHeight * 0.6, behavior: 'smooth' });
    else pageRow(dir);
  }

  // ---------- Carrousels ----------
  // Flèches de rangée : on les actionne nous-mêmes, elles ne doivent pas prendre la sélection
  function isRowHandle(el) {
    const al = el.getAttribute('aria-label') || '';
    if (/^(passer au numéro|aller au titre|go to (slide|item|title)|diapositive|afficher la diapositive|show slide)/i.test(al)) return true;
    if (/^\d+\s+(de|sur|of)\s+\d+\s+(éléments|items)/i.test(al)) return true; // conteneur de carrousel Disney+
    // Badges d'âge (« 12+ », « Tous publics ») : focusables mais sans action
    const txt = (al || el.innerText || '').trim();
    if (/^(\d{1,2}\s?\+|tous publics|TP|all ages|PG(-13)?|NR)$/i.test(txt)) return true;
    return /handle(Next|Prev)/.test(String(el.className)) ||
      /(plus de titres|titres précédents|more titles|previous titles)/i.test(el.getAttribute('aria-label') || '');
  }

  // Part de l'élément visible à l'écran, en tenant compte des conteneurs qui coupent leur contenu
  function mostlyVisible(el) {
    const r = el.getBoundingClientRect();
    let left = Math.max(r.left, 0);
    let right = Math.min(r.right, innerWidth);
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox === 'visible') continue;
      const pr = p.getBoundingClientRect();
      left = Math.max(left, pr.left);
      right = Math.min(right, pr.right);
    }
    return right - left >= r.width * 0.85;
  }

  // Rangée à défilement natif : scrollIntoView suffit à la faire glisser
  function scrollableX(el) {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if ((ox === 'auto' || ox === 'scroll') && p.scrollWidth > p.clientWidth + 4) return p;
    }
    return null;
  }

  const NEXT_RE = /(suivant|next|voir plus|plus de titres|see more|scroll right|droite|forward)/i;
  const PREV_RE = /(précédent|precedent|previous|prev|scroll left|gauche|back)/i;
  const ARROW_CLASS = { right: /handleNext|next|arrow-?right|right-?arrow|chevron-?right/i, left: /handlePrev|prev|arrow-?left|left-?arrow|chevron-?left/i };

  function isArrow(el, dir) {
    // Une flèche de rangée est un petit bouton : jamais un lien vers un titre,
    // jamais une vignette (Disney+ met « en voir plus » dans la description des vignettes).
    if (el.matches('a[href]') || el.querySelector('img, picture')) return false;
    const r = el.getBoundingClientRect();
    if (r.width > 160 || r.width < 8) return false;
    const lbl = (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('data-testid') || '').trim();
    const cls = String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className);
    if (lbl.length > 40) return false;
    return (dir === 'right' ? NEXT_RE : PREV_RE).test(lbl) || ARROW_CLASS[dir].test(cls);
  }

  // Cherche la flèche de la rangée en remontant depuis la vignette courante
  function findRowArrow(dir) {
    if (!current) return null;
    const cr = current.getBoundingClientRect();
    for (let p = current.parentElement, depth = 0; p && p !== document.body && depth < 12; p = p.parentElement, depth++) {
      const pr = p.getBoundingClientRect();
      if (pr.height > innerHeight * 0.9) break; // on est sorti de la rangée
      const arrow = [...p.querySelectorAll('button, [role="button"], span, div, a')].find((el) => {
        if (el.contains(current) || !isArrow(el, dir)) return false;
        const r = el.getBoundingClientRect();
        // même bande horizontale que la vignette, et du bon côté
        return r.height > 0 && r.bottom > cr.top - 20 && r.top < cr.bottom + 20 &&
          (dir === 'right' ? r.left >= cr.left : r.right <= cr.right);
      });
      if (arrow) return arrow;
    }
    return null;
  }

  // Fait défiler la rangée d'une page puis sélectionne la première vignette visible
  function pageRow(dir, target = null) {
    const arrow = findRowArrow(dir);
    if (!arrow) return false;
    const from = current;
    const before = current.getBoundingClientRect();
    const rowY = before.top + before.height / 2;
    // Survol de la flèche seulement : survoler la vignette ouvrirait l'aperçu Netflix
    arrow.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    activate(arrow);
    setTimeout(() => {
      // Le titre visé est maintenant à l'écran : c'est lui qu'on sélectionne
      if (target && target.isConnected && mostlyVisible(target)) return focusEl(target);
      const row = candidates().filter((el) => {
        if (el === from) return false; // ne jamais rester sur place
        const r = el.getBoundingClientRect();
        return Math.abs(r.top + r.height / 2 - rowY) < before.height / 2 && mostlyVisible(el) && !isArrow(el, 'left') && !isArrow(el, 'right');
      });
      if (!row.length) return;
      row.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      focusEl(dir === 'right' ? row[0] : row[row.length - 1]);
    }, 750);
    return true;
  }

  function focusEl(el) {
    current = el;
    if (!ring.isConnected) document.documentElement.appendChild(ring);
    try { el.focus({ preventScroll: true }); } catch {}
    el.scrollIntoView({ block: 'center', inline: scrollableX(el) ? 'center' : 'nearest', behavior: 'smooth' });
    showRing();
  }

  function showRing() {
    ring.style.display = 'block';
    startPulse();
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => (ring.style.display = 'none'), 8000);
    trackRing();
  }

  let rafId = null;
  function trackRing() {
    cancelAnimationFrame(rafId);
    const tick = () => {
      if (ring.style.display === 'none' || !current || !current.isConnected) {
        ring.style.display = 'none';
        return;
      }
      const r = current.getBoundingClientRect();
      Object.assign(ring.style, {
        left: `${r.left - RING_PAD}px`, top: `${r.top - RING_PAD}px`,
        width: `${r.width + RING_PAD * 2}px`, height: `${r.height + RING_PAD * 2}px`,
      });
      rafId = requestAnimationFrame(tick);
    };
    tick();
  }

  // Simule un vrai clic (certains sites écoutent pointerdown/mousedown)
  function activate(el) {
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  }

  // OK hors lecteur (dans le lecteur, le récepteur fait lecture/pause via playerMode())
  function ok() {
    if (!current || !current.isConnected) return move('down');
    if (/^(INPUT|TEXTAREA)$/.test(current.tagName)) return current.focus();
    const el = clickTarget(current);
    const before = location.href;
    const hadModal = !!openModal();
    rememberArtwork(current);
    activate(el);
    showRing();
    setTimeout(() => {
      const modal = openModal();
      if (location.href === before && !!modal === hadModal) {
        // Le clic simulé n'a rien donné : on tente Entrée (gérée au clavier par Netflix & co)
        pressKey(el, 'Enter');
      }
      focusAfterOpen(before);
    }, 500);
  }

  // Après ouverture d'un titre : sélection sur « Lecture / Reprendre » de la fiche ou de la nouvelle page
  function focusAfterOpen(before, tries = 6) {
    setTimeout(() => {
      if (playerMode(getVideo())) return; // la lecture a démarré directement
      const m = openModal();
      const moved = location.href !== before;
      if ((m && (!current || !m.contains(current))) || moved) {
        if (moved) lastHref = location.href;
        const list = candidates();
        const play = list.find((el) => isPlayButton(el) && (!m || m.contains(el)));
        if (play) {
          captureHero(m || document);
          focusEl(play);
          return watchOpened(play);
        }
        if (tries > 0) return focusAfterOpen(before, tries - 1); // page encore en chargement
        if (list.length) focusEl(pickInitial(list));
        watchOpened(null);
      } else if (tries > 0) {
        focusAfterOpen(before, tries - 1);
      }
    }, 600);
  }

  // Image du titre choisi, réutilisée pendant la lecture si le site n'en fournit pas (Netflix).
  // D'abord la vignette cliquée, puis la grande image d'aperçu une fois la fiche ouverte.
  function rememberArtwork(el) {
    const img = el && imageOf(el);
    if (img) sessionStorage.setItem('stream-remote-art', img);
    // Le nom aussi : dans le lecteur, Netflix ne l'affiche que lorsque ses commandes sont visibles
    // (pas celui d'un bouton « Lecture / Ép. suivant » : on garde le titre choisi avant)
    const name = el && !isPlayButton(el) && label(el);
    if (name) sessionStorage.setItem('stream-remote-title', name);
  }

  // Plus grande image visible d'une fiche (aperçu Netflix, bannière Prime…)
  function heroImage(scope) {
    let best = null;
    let bestArea = 0;
    for (const img of scope.querySelectorAll('img')) {
      const r = img.getBoundingClientRect();
      if (r.width < 240 || r.height < 120 || !inViewport(r)) continue;
      if (r.width * r.height > bestArea) {
        best = img;
        bestArea = r.width * r.height;
      }
    }
    return best ? best.currentSrc || best.src : '';
  }

  const ogImage = () => document.querySelector('meta[property="og:image"], meta[name="twitter:image"]')?.content || '';

  // Relevée deux fois : les grandes images arrivent souvent un peu après l'ouverture
  function captureHero(scope) {
    const take = () => {
      const src = heroImage(scope) || ogImage();
      if (src) sessionStorage.setItem('stream-remote-art', src);
    };
    take();
    setTimeout(take, 1500);
  }

  // Cadre de vignette (div) contenant le vrai lien : on clique le lien (Crunchyroll…)
  function clickTarget(el) {
    if (el.matches('a[href], button, input, [role="button"], [role="link"]')) return el;
    const links = [...el.querySelectorAll('a[href]')];
    if (!links.length) return el;
    return links.sort((a, b) => area(b) - area(a))[0];
  }

  function back() {
    if (document.fullscreenElement) return document.exitFullscreen().catch(() => {});
    current = null;
    ring.style.display = 'none';
    // Dans le lecteur, Retour quitte la lecture (même si le lecteur se déclare « dialog »)
    if (playerMode(getVideo())) return history.back();
    const modal = openModal();
    if (modal) {
      const close = modal.querySelector('[data-uia="previewModal-closebtn"], [aria-label*="fermer" i], [aria-label*="close" i]');
      if (close) return activate(close);
      return pressKey(document.activeElement || document.body, 'Escape');
    }
    history.back();
  }

  // ================= Recherche =================

  function setNativeValue(input, value) {
    const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // autoPick (recherche universelle) : { title, year, kind } du titre à ouvrir seul
  function search(q, autoPick = null) {
    // Mémorisé pour relever les résultats même si la page se recharge (Netflix, Prime, YouTube…)
    sessionStorage.setItem('stream-remote-results', JSON.stringify(autoPick ? { q, at: Date.now(), autoPick } : { q, at: Date.now() }));
    if (autoPick) startWatch(autoPick);
    else sessionStorage.removeItem(WATCH_KEY); // recherche manuelle : la recherche universelle s'arrête
    if (SITE === 'disney') return disneySearch(q, autoPick);
    if (SERVICE.search) {
      location.href = SERVICE.search + encodeURIComponent(q);
      return;
    }
    const before = cardSignature();
    // Champ de recherche déjà visible, sinon lien « Recherche » du menu
    if (!searchInput()) {
      const link = findSearchLink();
      if (link) {
        activate(link);
      } else {
        sessionStorage.removeItem('stream-remote-results');
        chrome.runtime.sendMessage({ type: 'error', code: 'search_unavailable' });
        return;
      }
    }
    fillSearch(q);
    collectResults(q, before, 14, null, autoPick);
  }

  // Disney+ : la page de recherche ignore « ?q= » et montre d'abord ses suggestions (Le Grinch,
  // Bluey…). On y va directement, on attend que les suggestions soient affichées et stables,
  // puis on tape : seules des vignettes différentes de ces suggestions partent vers le téléphone.
  function disneySearch(q, autoPick, reloaded = false) {
    if (!/\/browse\/search/.test(location.pathname)) {
      if (reloaded) {
        // Déjà rechargé une fois sans arriver sur la recherche : on n'insiste pas (pas de boucle)
        sessionStorage.removeItem('stream-remote-q');
        sessionStorage.removeItem('stream-remote-results');
        return chrome.runtime.sendMessage({ type: 'error', code: 'search_unavailable' }).catch(() => {});
      }
      const locale = (location.pathname.match(/^\/[a-z]{2}-[a-z]{2}(?=\/|$)/i) || [''])[0];
      sessionStorage.setItem('stream-remote-q', q);
      location.href = `${location.origin}${locale}/browse/search`;
      return;
    }
    const settle = (tries, last) => {
      const sig = cardSignature();
      if (!(searchInput() && sig && sig === last) && tries > 0) return setTimeout(() => settle(tries - 1, sig), 500);
      // Consommée seulement ici : une redirection (/browse/search → /fr-fr/browse/search) la garde
      sessionStorage.removeItem('stream-remote-q');
      fillSearch(q);
      collectResults(q, sig, 14, null, autoPick);
    };
    settle(12, null);
  }

  // ---------- Résultats de recherche envoyés au téléphone ----------
  let resultEls = [];

  function imageOf(el) {
    const img = el.querySelector('img');
    if (img && (img.currentSrc || img.src)) return img.currentSrc || img.src;
    for (const n of [el, ...el.querySelectorAll('*')].slice(0, 40)) {
      const bg = getComputedStyle(n).backgroundImage;
      const m = bg && bg.match(/url\(["']?([^"')]+)/);
      if (m) return m[1];
    }
    return '';
  }

  function resultCards() {
    const vh = innerHeight;
    return candidates()
      .filter((el) => {
        const r = el.getBoundingClientRect();
        // vignettes avec image, dans les deux premiers écrans, hors menu du haut
        return r.width >= 80 && r.height >= 60 && r.top > 70 && r.top < vh * 2.2 && !el.closest('header, nav') && imageOf(el);
      })
      .sort((a, b) => {
        const x = a.getBoundingClientRect();
        const y = b.getBoundingClientRect();
        return Math.round(x.top / 60) - Math.round(y.top / 60) || x.left - y.left;
      })
      .slice(0, 24);
  }

  // Empreinte des vignettes affichées : sert à savoir si la page a vraiment changé
  const signature = (cards) => cards.map(label).join('|');
  const cardSignature = () => signature(resultCards());

  // Attend des vignettes différentes de celles d'avant la recherche (« before », null après
  // un rechargement), stables sur deux relevés, puis les envoie au téléphone (titre + image)
  function collectResults(q, before = null, tries = 14, lastSig = null, autoPick = null) {
    const cards = resultCards();
    const sig = signature(cards);
    const changed = before === null || sig !== before;
    const stable = cards.length > 0 && changed && sig === lastSig;
    if (!stable && tries > 0) return setTimeout(() => collectResults(q, before, tries - 1, sig, autoPick), 700);
    sessionStorage.removeItem('stream-remote-results');
    resultEls = changed ? cards : [];
    // Recherche universelle : le bon titre est ouvert sans passer par le téléphone
    const auto = autoPick ? matchResult(resultEls, autoPick) : -1;
    if (auto >= 0) {
      reportWatch('on_title');
      return pickResult(auto);
    }
    chrome.runtime.sendMessage({
      type: 'results',
      q,
      items: resultEls.map((el, i) => ({ i, label: label(el) || 'Sans titre', img: imageOf(el) })),
    }).catch(() => {});
    if (autoPick) {
      updateWatch({ phase: 'choose' });
      reportWatch('choose_result');
    }
  }

  // Le téléphone a choisi un résultat : on le sélectionne et on l'ouvre
  function pickResult(i) {
    const el = resultEls[i];
    if (!el || !el.isConnected) return chrome.runtime.sendMessage({ type: 'error', code: 'result_missing' });
    // Recherche universelle en cours (choix automatique ou fait sur le téléphone) : la fiche
    // ouverte décidera de la lecture (focusAfterOpen → watchOpened)
    const w = watchState();
    if (w && (w.phase === 'search' || w.phase === 'choose')) updateWatch({ phase: 'opened' });
    const before = location.href;
    focusEl(el);
    rememberArtwork(el);
    activate(clickTarget(el));
    focusAfterOpen(before);
  }


  const SEARCH_INPUT = 'input[type="search"], input[name*="search" i], input[id*="search" i], input[placeholder]';
  const searchInput = () => {
    const all = deepQueryAll(SEARCH_INPUT).filter(isVisible);
    return all.find((i) => i.type === 'search' || /search|recherch/i.test(`${i.placeholder} ${i.name} ${i.id} ${i.getAttribute('aria-label')}`)) || all[0];
  };

  function findSearchLink() {
    return deepQueryAll('a[href], button, [role="link"], [role="button"]').find((el) =>
      /\/(search|explore)(\/|\?|$)/.test(el.getAttribute('href') || '') ||
      /^(recherche|rechercher|search)\b/i.test(label(el)));
  }

  function fillSearch(q, tries = 20) {
    const input = searchInput();
    if (!input) {
      if (tries > 0) setTimeout(() => fillSearch(q, tries - 1), 300);
      return;
    }
    input.focus();
    input.select();
    // Saisie « comme au clavier » : les champs React (Disney+) ignorent une simple valeur posée
    const typed = document.execCommand && document.execCommand('insertText', false, q);
    if (!typed || input.value !== q) setNativeValue(input, q);
    // Valider (certains sites ne cherchent qu'à l'appui sur Entrée)
    setTimeout(() => pressKey(input, 'Enter'), 300);
  }

  // ================= Recherche universelle (commande « watch ») =================
  // Suivi d'un titre demandé depuis le téléphone, gardé dans sessionStorage pour survivre aux
  // rechargements (page de recherche Netflix / Prime, fiche Prime, page de lecture…).
  // phase : search → (choose) → opened → shown. Jamais d'achat : seuls les titres inclus
  // dans l'abonnement ou gratuits sont lancés, et « playing » n'est envoyé qu'une fois la
  // vidéo réellement en lecture.
  const WATCH_KEY = 'stream-remote-watch';
  const WATCH_TTL = 3 * 60 * 1000;
  const PLAY_KINDS = ['abonnement', 'gratuit'];
  const PAID_KINDS = ['location', 'achat', 'abonnement_supplementaire'];
  const WATCH_END = ['playing', 'purchase_required', 'login_required', 'subscription_required'];
  const SUBSCRIBE_TEXT = /(s['’]abonner|choisir une offre|subscribe|choose a plan)/i;

  function watchState() {
    let w = null;
    try { w = JSON.parse(sessionStorage.getItem(WATCH_KEY)); } catch {}
    if (w && Date.now() - w.at < WATCH_TTL) return w;
    if (w) sessionStorage.removeItem(WATCH_KEY); // trop ancien : abandonné
    return null;
  }

  // Chaque étape repousse l'expiration (le choix sur le téléphone peut prendre du temps)
  function updateWatch(patch) {
    const w = watchState();
    if (w) sessionStorage.setItem(WATCH_KEY, JSON.stringify({ ...w, ...patch, at: Date.now() }));
  }

  function startWatch(autoPick) {
    sessionStorage.setItem(WATCH_KEY, JSON.stringify({
      title: String(autoPick.title || ''), year: autoPick.year || null, kind: String(autoPick.kind || ''),
      phase: 'search', sent: [], at: Date.now(),
    }));
    startWatchMonitor();
  }

  // Chaque état n'est envoyé qu'une fois ; un état final termine le suivi
  function reportWatch(state) {
    const w = watchState();
    if (!w || w.sent.includes(state)) return;
    if (WATCH_END.includes(state)) {
      sessionStorage.removeItem(WATCH_KEY);
      stopWatchMonitor();
    } else {
      updateWatch({ sent: [...w.sent, state] });
    }
    chrome.runtime.sendMessage({ type: 'watchStatus', state, service: SITE, title: w.title }).catch(() => {});
  }

  // Résultat correspondant au titre demandé (règles testées : lib/match-rules.js)
  const matchResult = (els, pick) => MatchRules.best(els.map(label), pick);

  // Fiche du titre ouverte (focusAfterOpen) : lecture si incluse, jamais de clic si payante
  function watchOpened(play) {
    const w = watchState();
    if (!w || w.phase !== 'opened') return;
    updateWatch({ phase: 'shown' });
    if (PAID_KINDS.includes(w.kind)) return reportWatch('purchase_required');
    if (play && PLAY_KINDS.includes(w.kind)) activate(play);
  }

  // Contrôles réguliers tant qu'un suivi est en cours : connexion, abonnement, lecture
  let watchTimer = null;
  function startWatchMonitor() {
    if (!IS_TOP || watchTimer) return;
    watchTimer = setInterval(watchCheck, 1000);
  }
  function stopWatchMonitor() {
    clearInterval(watchTimer);
    watchTimer = null;
  }

  function watchCheck() {
    if (!chrome.runtime?.id) return stopWatchMonitor(); // extension rechargée
    const w = watchState();
    if (!w) return stopWatchMonitor();
    if (/login|signin/i.test(location.href) || deepQueryAll('input[type="password"]').some(isVisible)) {
      return reportWatch('login_required');
    }
    const subscribe = deepQueryAll('button, [role="button"], h1, h2, h3, [role="heading"]').some((el) => {
      const txt = (el.getAttribute('aria-label') || el.innerText || '').trim();
      return txt.length < 60 && SUBSCRIBE_TEXT.test(txt) && isVisible(el);
    });
    if (subscribe) return reportWatch('subscription_required');
    // Lecture confirmée seulement après ouverture du titre (pas une bande-annonce d'accueil)
    const v = getVideo();
    if ((w.phase === 'opened' || w.phase === 'shown') && v && !v.paused && playerMode(v)) reportWatch('playing');
  }

  // Reprise (Fast Start) : la page du contenu vient d'être ouverte. Même suivi que la recherche
  // universelle (connexion, abonnement, lecture confirmée), titre déjà ouvert et inclus.
  function startResume(msg) {
    sessionStorage.setItem(WATCH_KEY, JSON.stringify({
      title: String(msg.title || ''), year: null, kind: 'abonnement', phase: 'opened', sent: [], at: Date.now(),
    }));
    startWatchMonitor();
    // Fiche plutôt que lecteur (Prime) : bouton de lecture (« Reprendre »)
    if (!playerMode(getVideo())) focusAfterOpen('', 10);
  }

  // Repositionnement si la plateforme est repartie du début (moins de 15 s lues)
  function resumeSeek(v, position) {
    // Disney+ n'avance que par sauts de 10 s : on laisse sa reprise native
    if (SITE === 'disney' || !v || !playerMode(v) || !(position > 0)) return;
    const { currentTime } = playback(v);
    if (currentTime > 15 || Math.abs(currentTime - position) < 10) return;
    seek(v, position - currentTime);
  }

  if (IS_TOP && watchState()) {
    startWatchMonitor();
    // Fiche ouverte par un rechargement complet (Prime) : on reprend la recherche du bouton de lecture
    if (watchState().phase === 'opened') setTimeout(() => focusAfterOpen('', 10), 1500);
  }

  // Lecteur en iframe (Crunchyroll) : il n'a pas accès au suivi de la page principale. Il signale
  // sa lecture et le script de fond ne la transmet que si une recherche universelle est en cours.
  if (!IS_TOP) {
    let framePlaying = false;
    document.addEventListener('playing', () => {
      if (framePlaying) return;
      setTimeout(() => {
        const v = getVideo();
        if (framePlaying || !chrome.runtime?.id || !v || v.paused || !playerMode(v)) return;
        framePlaying = true;
        chrome.runtime.sendMessage({ type: 'watchStatus', state: 'playing', service: SITE, title: '' }).catch(() => {});
      }, 500);
    }, true);
  }

  // Recherche lancée avant un rechargement de page : on la reprend ici (20 s maximum,
  // pour ne pas relever les vignettes d'une page visitée bien plus tard)
  if (IS_TOP) {
    let pending = null;
    try { pending = JSON.parse(sessionStorage.getItem('stream-remote-results')); } catch {}
    const disneyQ = SITE === 'disney' && sessionStorage.getItem('stream-remote-q');
    if (disneyQ) {
      // Disney+ arrivé sur sa page de recherche : saisie, puis relevé des résultats (pas de
      // nouveau rechargement depuis ici : reloaded = true)
      disneySearch(disneyQ, pending && pending.autoPick, true);
    } else if (pending && Date.now() - pending.at < 20000) {
      setTimeout(() => collectResults(pending.q, null, 14, null, pending.autoPick), 1500);
    } else if (pending) {
      sessionStorage.removeItem('stream-remote-results');
    }
  }

  // ================= Diagnostic (outil de dev : node send.js debug) =================
  // Désactivé par défaut : il décrit la page (champs, boutons) à la télécommande.
  // Pour l'activer, dans la console du service worker : chrome.storage.local.set({ debug: true })
  let debugEnabled = false;
  chrome.storage.local.get('debug').then(({ debug }) => (debugEnabled = !!debug)).catch(() => {});
  function debugReport() {
    if (!debugEnabled) return;
    const all = deepQueryAll(FOCUSABLE);
    const why = { tiny: 0, style: 0, ariaHidden: 0, ok: 0 };
    const hiders = new Map();
    for (const el of all) {
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) { why.tiny++; continue; }
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) { why.style++; continue; }
      const h = el.closest('[aria-hidden="true"], [inert]');
      if (h) {
        why.ariaHidden++;
        const k = `${h.tagName.toLowerCase()}#${h.id}.${String(h.className).slice(0, 60)}`;
        hiders.set(k, (hiders.get(k) || 0) + 1);
        continue;
      }
      why.ok++;
    }
    const cands = candidates();
    chrome.runtime.sendMessage({
      type: 'debug',
      total: all.length,
      why,
      hiders: [...hiders].slice(0, 5),
      candidates: cands.length,
      sample: cands
        .filter((el) => inViewport(el.getBoundingClientRect()))
        .sort((x, y) => { const a = x.getBoundingClientRect(), b = y.getBoundingClientRect(); return Math.round(a.top / 40) - Math.round(b.top / 40) || a.left - b.left; })
        .slice(0, 30).map((el) => {
        const r = el.getBoundingClientRect();
        return `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 30)} "${label(el).slice(0, 30)}" @${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;
      }),
      current: current ? `${current.tagName} "${label(current)}" connected=${current.isConnected}` : null,
      currentHTML: current ? current.outerHTML.slice(0, 500) : null,
      modal: (() => { const m = openModal(); return m ? `${m.tagName}.${String(m.className).slice(0, 60)} role=${m.getAttribute("role")}` : null; })(),
      ring: ring.style.display,
      viewport: `${innerWidth}x${innerHeight}`,
      iframes: deepQueryAll('iframe').map((f) => {
        const r = f.getBoundingClientRect();
        return `${(f.src || '(sans src)').slice(0, 90)} ${Math.round(r.width)}x${Math.round(r.height)}`;
      }),
      videos: deepQueryAll('video').length,
      inputs: deepQueryAll('input, textarea').map((i) =>
        `${i.type}|${i.placeholder || i.getAttribute('aria-label') || i.name || i.id}|val=${i.value.slice(0, 20)}|vis=${isVisible(i)}`).slice(0, 10),
      buttons: deepQueryAll('button, [role="button"], [role="slider"]')
        .map((b) => `${b.getAttribute('role') || b.tagName.toLowerCase()}:${(b.getAttribute('aria-label') || b.innerText || '').trim().slice(0, 40)}` +
          (b.getAttribute('aria-valuemax') ? ` [${b.getAttribute('aria-valuenow')}/${b.getAttribute('aria-valuemax')}]` : ''))
        .filter((x) => !/:$/.test(x))
        .slice(0, 60),
    });
  }

  // ================= Plein écran de la vidéo =================
  // Chrome refuse requestFullscreen() après un clic simulé : on repère le bouton plein écran
  // du lecteur et on demande au script de fond un VRAI clic à ses coordonnées (débogueur).
  // Pour sortir, aucun geste n'est exigé : document.exitFullscreen() suffit.
  const FULLSCREEN_TEXT = /(plein écran|plein-écran|full ?screen)/i;

  // Plus haut ancêtre de la vidéo qui a encore sa taille (à 15 % près) : le lecteur et ses commandes
  function playerContainer(v) {
    const vr = v.getBoundingClientRect();
    let best = v;
    for (let p = v.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const r = p.getBoundingClientRect();
      if (r.width > vr.width * 1.15 + 2 || r.height > vr.height * 1.15 + 2) break;
      best = p;
    }
    return best;
  }

  async function toggleVideoFullscreen() {
    if (document.fullscreenElement) return document.exitFullscreen().catch(() => {});
    const v = getVideo();
    if (!playerMode(v)) return chrome.runtime.sendMessage({ type: 'error', code: 'no_video' }).catch(() => {});
    // Le bouton n'est visible qu'avec les commandes du lecteur
    revealControls(v);
    await new Promise((r) => setTimeout(r, 400));
    const btn = actionButton('fullscreen', true) || deepQueryAll('button, [role="button"]').find((b) =>
      isVisible(b) && FULLSCREEN_TEXT.test(b.getAttribute('aria-label') || b.getAttribute('title') || ''));
    const res = btn
      ? await chrome.runtime.sendMessage({ type: 'trustedClick', ...centerOf(btn) })
      : await chrome.runtime.sendMessage({ type: 'trustedKey', key: 'f' }); // raccourci des lecteurs
    if (res && res.error) return chrome.runtime.sendMessage({ type: 'error', code: res.error, detail: res.detail }).catch(() => {});
    // Vérification : le site est-il vraiment passé en plein écran ? Sinon on libère le débogueur
    setTimeout(() => {
      if (document.fullscreenElement) return;
      chrome.runtime.sendMessage({ type: 'releaseDebugger' }).catch(() => {});
      chrome.runtime.sendMessage({ type: 'error', code: 'fullscreen_refused' }).catch(() => {});
    }, 1200);
  }

  // Fin du plein écran (télécommande, Échap, bouton du lecteur) : le débogueur peut se détacher
  if (IS_TOP) {
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && chrome.runtime?.id) chrome.runtime.sendMessage({ type: 'releaseDebugger' }).catch(() => {});
    });
  }

  const centerOf = (el) => {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  };

  // Fait apparaître les commandes du lecteur (Netflix, Prime, Disney+ masquent « Épisode
  // suivant » tant que la souris ne bouge pas)
  function revealControls(v) {
    const box = v ? playerContainer(v) : document.body;
    const r = (v || box).getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    for (const el of [v, box].filter(Boolean)) {
      el.dispatchEvent(new PointerEvent('pointermove', opts));
      el.dispatchEvent(new MouseEvent('mousemove', opts));
      el.dispatchEvent(new MouseEvent('mouseover', opts));
    }
  }

  // ================= Smart Skip =================
  // Exécution d'une action (manuelle ou automatique) : clic sur le bouton de la plateforme,
  // puis vérification de l'effet réel ; une seule nouvelle tentative si rien ne s'est passé.
  const actionBusy = new Set();          // action en cours de vérification
  const clickedButtons = new WeakSet();  // un bouton n'est jamais recliqué automatiquement
  const doneByEpisode = new Map();       // épisode → actions automatiques déjà faites

  const episodeKey = (v) => `${location.pathname}|${(v && v.currentSrc) || ''}`;
  const reportSkip = (action, source, ok) =>
    chrome.runtime.sendMessage({ type: 'skipEvent', action, source, ok }).catch(() => {});

  function verifyAction(action, el, before) {
    return new Promise((resolve) => {
      const started = performance.now();
      const check = () => {
        const v = getVideo();
        const gone = !el.isConnected || !isVisible(el);
        const moved = location.href !== before.href || (v && v.currentSrc !== before.src);
        let ok;
        if (action === 'intro' || action === 'recap') ok = gone && v && v.currentTime > before.t + 1;
        else if (action === 'continue') ok = gone && v && !v.paused;
        else ok = moved || (gone && v && !v.paused && v.currentTime < before.t); // credits / next
        if (ok) return resolve(true);
        if (performance.now() - started > 3000) return resolve(false);
        setTimeout(check, 250);
      };
      setTimeout(check, 250);
    });
  }

  async function runAction(action, source, el = actionButton(action, source === 'manual'), retry = true) {
    if (!el || actionBusy.has(action)) return false;
    const v = getVideo();
    const key = episodeKey(v);
    if (source === 'auto') {
      if (clickedButtons.has(el) || doneByEpisode.get(key)?.has(action)) return false;
      clickedButtons.add(el);
    }
    actionBusy.add(action);
    const before = { href: location.href, src: v && v.currentSrc, t: v ? v.currentTime : 0 };
    activate(el);
    const ok = await verifyAction(action, el, before);
    actionBusy.delete(action);
    if (!ok && retry && el.isConnected && isVisible(el)) return runAction(action, source, el, false);
    if (ok && source === 'auto') {
      if (!doneByEpisode.has(key)) doneByEpisode.set(key, new Set());
      doneByEpisode.get(key).add(action);
    }
    reportSkip(action, source, ok);
    return ok;
  }

  // Ce que « Passer » ferait maintenant : intro, récap, ou rien (tuile grisée sur le téléphone)
  function skipAvailable() {
    if (actionButton('intro')) return 'intro';
    if (actionButton('recap')) return 'recap';
    if (actionButton('intro', true) || actionButton('recap', true) || SKIP_FALLBACK.some((sel) => deepQueryAll(sel).some(isVisible))) return 'intro';
    return null;
  }

  // Commandes manuelles « Passer » et « Épisode suivant » : adaptateur d'abord, puis secours
  async function manualAction(actions, fallbackSelectors, textRe) {
    let action = actions.find((a) => actionButton(a, true));
    if (!action) {
      // Bouton caché avec les commandes du lecteur : on les fait apparaître, puis on recherche
      revealControls(getVideo());
      await new Promise((r) => setTimeout(r, 400));
      action = actions.find((a) => actionButton(a, true));
    }
    if (action) return runAction(action, 'manual');
    const ok = clickFirst(fallbackSelectors, textRe);
    reportSkip(actions[0], 'manual', ok);
    return ok;
  }

  // Préférences : lues dans chrome.storage, suivies en direct (sans téléphone)
  let skipPrefs = sanitizeSkipPrefs(null);
  const AUTO_ON_BUTTON = ['intro', 'recap', 'credits', 'continue']; // « next » : fin de vidéo
  let skipObserver = null;
  let skipPoll = null;
  let scanQueued = false;
  let endedVideo = null;

  chrome.storage.local.get('smartSkip').then(({ smartSkip }) => {
    skipPrefs = sanitizeSkipPrefs(smartSkip);
    updateSkipEngine();
  }).catch(() => {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.smartSkip) return;
    skipPrefs = sanitizeSkipPrefs(changes.smartSkip.newValue);
    updateSkipEngine();
  });

  // Moteur actif seulement si au moins une action est activée ET prise en charge ici
  function updateSkipEngine() {
    const active = SKIP_ACTIONS.some((a) => skipEnabled(skipPrefs, SITE, a));
    if (active && !skipPoll) {
      skipObserver = new MutationObserver(queueSkipScan);
      skipObserver.observe(document.documentElement, { childList: true, subtree: true });
      skipPoll = setInterval(skipScan, 2000); // boutons affichés sans changement du DOM
    } else if (!active && skipPoll) {
      skipObserver.disconnect();
      clearInterval(skipPoll);
      skipObserver = skipPoll = null;
    }
  }

  function queueSkipScan() {
    if (scanQueued) return;
    scanQueued = true;
    setTimeout(() => {
      scanQueued = false;
      skipScan();
    }, 400);
  }

  function skipScan() {
    if (!chrome.runtime?.id) return; // extension rechargée : copie orpheline
    const v = getVideo();
    if (!playerMode(v)) return;
    watchEnded(v);
    for (const action of AUTO_ON_BUTTON) {
      if (!skipEnabled(skipPrefs, SITE, action)) continue;
      const el = actionButton(action);
      if (el) runAction(action, 'auto', el);
    }
  }

  // Épisode suivant : seulement quand la vidéo est vraiment terminée (événement « ended »)
  function watchEnded(v) {
    if (v === endedVideo) return;
    endedVideo = v;
    v.addEventListener('ended', () => {
      if (skipEnabled(skipPrefs, SITE, 'next')) runAction('next', 'auto');
    });
  }

  // ================= Réception des commandes =================
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type !== 'remote') return;
    if (IS_TOP) sendResponse({ ok: true }); // confirme au background que le script est là
    const v = getVideo();
    const videoCmd = ['playpause', 'seek', 'volume', 'setvolume', 'mute'].includes(msg.cmd);

    const pm = playerMode(v);
    const navCmd = msg.cmd === 'nav' || msg.cmd === 'ok';

    // Dans une iframe (lecteur Crunchyroll) : commandes vidéo, et flèches/OK en mode lecteur
    if (!IS_TOP && !(v && (videoCmd || msg.cmd === 'skip' || msg.cmd === 'next' || msg.cmd === 'resumeSeek' || (navCmd && pm)))) return;
    // Dans la page principale, on laisse l'iframe gérer la vidéo si on n'en a pas
    if (IS_TOP && videoCmd && !v) return;
    if (IS_TOP && navCmd && !v && PLAYER_URL.test(location.pathname) && document.querySelector('iframe')) return;

    try {
      if (msg.cmd === 'nav' && pm) {
        // Télécommande de TV : ←/→ = ±10 s, ↑/↓ = volume
        if (msg.dir === 'left' || msg.dir === 'right') return void seek(v, msg.dir === 'right' ? 10 : -10);
        return void setVolume(v, msg.dir === 'up' ? 0.1 : -0.1);
      }
      if (msg.cmd === 'ok' && pm) return void playPause(v);

      switch (msg.cmd) {
        case 'debug': return void (IS_TOP && debugReport());
        case 'nav': return void move(msg.dir);
        case 'ok': return void ok();
        case 'back': return void back();
        case 'search': return void search(msg.q, msg.autoPick || null);
        case 'pick': return void pickResult(Number(msg.i));
        case 'skip': return void manualAction(['intro', 'recap'], SKIP_FALLBACK, SKIP_TEXT);
        case 'next': return void manualAction(['next', 'credits'], [], NEXT_TEXT);
        case 'setvolume': return void setVolumeTo(v, Number(msg.value));
        case 'playpause': return void playPause(v);
        case 'seek': return void seek(v, msg.delta || 10);
        case 'volume': return void setVolume(v, msg.delta || 0.1);
        case 'mute': return void toggleMute(v);
        case 'fullscreen': return void toggleVideoFullscreen();
        case 'resume': return void (IS_TOP && startResume(msg));
        case 'resumeSeek': return void resumeSeek(v, Number(msg.position));
        case 'getTracks': return void (IS_TOP && getTracks());
        case 'setTrack': return void (IS_TOP && setTrack(msg.kind === 'audio' ? 'audio' : 'subs', String(msg.id)));
      }
    } catch (err) {
      // Remonte l'erreur jusqu'au téléphone (et à send.js) au lieu d'échouer en silence
      chrome.runtime.sendMessage({ type: 'error', code: 'internal', detail: `${msg.cmd} : ${err.message}`, stack: String(err.stack).slice(0, 600) });
    }
  });

  // ================= Remontée d'état vers le téléphone =================
  // Image du programme : celle annoncée au système (mediaSession), sinon l'image de partage de la page
  function artwork() {
    const md = navigator.mediaSession && navigator.mediaSession.metadata;
    const arts = md && md.artwork ? [...md.artwork] : [];
    if (arts.length) {
      const size = (a) => Number(String(a.sizes || '0x0').split('x')[0]) || 0;
      return arts.sort((a, b) => size(b) - size(a))[0].src;
    }
    // L'aperçu retenu passe avant l'image de partage, souvent générique (logo du service)
    return sessionStorage.getItem('stream-remote-art') || ogImage();
  }

  // Vidéo en flux (Disney+…) : duration = Infinity, on lit la barre de progression du lecteur
  // Position et durée de lecture. Disney+ diffuse en flux (duration = Infinity) : on lit
  // la barre de progression de son lecteur, et on compte depuis le vrai début de la vidéo.
  function playback(v) {
    if (!v) return { currentTime: 0, duration: 0 };
    const sl = SITE === 'disney' && playerSlider();
    if (sl) return { currentTime: Number(sl.getAttribute('aria-valuenow')), duration: Number(sl.getAttribute('aria-valuemax')) };
    const r = SITE === 'disney' && seekableRange(v);
    return {
      currentTime: r ? Math.max(0, v.currentTime - r.start) : v.currentTime,
      duration: isFinite(v.duration) && v.duration > 0 ? v.duration : 0,
    };
  }

  function title() {
    // Lecteur Prime : « Série · S3, ép. 1 Titre de l'épisode »
    if (SITE === 'prime') {
      const t = deepQueryAll('.atvwebplayersdk-title-text').find((e) => e.innerText.trim());
      const sub = deepQueryAll('.atvwebplayersdk-subtitle-text').find((e) => e.innerText.trim());
      if (t) return [t.innerText, sub && sub.innerText].filter(Boolean).map((x) => x.trim().replace(/\s+/g, ' ')).join(' · ');
    }
    const md = navigator.mediaSession && navigator.mediaSession.metadata;
    if (md && md.title) return [md.title, md.artist].filter(Boolean).join(' — ');
    const sel = {
      netflix: '[data-uia="video-title"]',
      disney: '.title-field, [data-testid="title-field"]',
      crunchyroll: '[data-t="show-title-link"], .show-title-link, h1',
    }[SITE];
    const el = sel && deepQueryAll(sel)[0];
    if (el && el.innerText.trim()) {
      // "Titre · E1 · Nom de l'épisode" plutôt que du texte collé
      const parts = el.children.length ? [...el.children].map((c) => c.innerText.trim()).filter(Boolean) : [el.innerText.trim()];
      return parts.join(' · ').replace(/\s+/g, ' ');
    }
    const fromTab = document.title
      .replace(/^\s*(Netflix|Prime Video|Amazon\.\w+|Disney\+|Crunchyroll)\s*:\s*/i, '')
      .replace(/\s*[|–-]\s*(Netflix|Prime Video|Disney\+|Crunchyroll).*$/i, '');
    // Titre d'onglet générique (« Netflix ») : on reprend le nom du titre choisi
    const generic = !fromTab.trim() || /^(netflix|prime video|disney\+|crunchyroll)$/i.test(fromTab.trim());
    return generic ? sessionStorage.getItem('stream-remote-title') || fromTab : fromTab;
  }

  function label(el) {
    if (!el || !el.isConnected) return '';
    const txt = el.getAttribute('aria-label') || el.querySelector('[aria-label]')?.getAttribute('aria-label')
      || el.querySelector('img[alt]')?.alt || el.innerText || el.title || '';
    return txt.trim().replace(/\s+/g, ' ')
      // Disney+ & co : « Titre Classé 12+ Sortie : 2019… Sélectionnez… » → « Titre »
      // (pas de \b : en JS il ne reconnaît pas la fin d'un mot qui finit par « é »)
      .replace(/\s+(Classé|Rated|Sortie\s?:|Sélectionnez cette option|Select (this|to)|Ce badge indique|This badge)(?=[\s.:,]|$).*$/i, '')
      .replace(/\.\s+(Disponible en|Available in|Sous-titres|Subtitled)\b.*$/i, '')
      .slice(0, 80);
  }

  // Nombre de télécommandes connectées, tenu à jour par le script de fond
  let remotes = 0;
  chrome.runtime.sendMessage({ type: 'getRemotes' }).then((n) => (remotes = n || 0)).catch(() => {});
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'remotes') remotes = msg.count;
  });

  // ================= Suivi de visionnage (tracker.js) =================
  StreamTracker.start({ site: SITE, isTop: IS_TOP, getVideo, playerMode, playback, netflixAsk, deepQueryAll });

  let tick = 0;
  const statusTimer = setInterval(() => {
    if (!chrome.runtime?.id) return clearInterval(statusTimer); // extension rechargée
    if (!remotes) return; // personne ne regarde : aucun calcul
    tick++;
    const v = getVideo();
    if (!IS_TOP && !v) return; // les iframes sans vidéo restent silencieuses
    // Onglet masqué sans lecture en cours : un relevé toutes les 5 s suffit
    if (document.hidden && !(v && !v.paused) && tick % 5) return;
    const modal = openModal();
    const inPlayer = playerMode(v, modal);
    chrome.runtime.sendMessage({
      type: 'status',
      site: SITE,
      focused: ring.style.display !== 'none' ? label(current) : '',
      hasVideo: !!v,
      title: v ? title() : '',
      paused: v ? v.paused : true,
      ...playback(v),
      inPlayer,
      can: inPlayer ? { skip: skipAvailable(), tracks: SITE === 'netflix' } : null,
      artwork: IS_TOP || v ? artwork() : '',
      volume: v ? v.volume : 1,
      muted: v ? v.muted : false,
    }).catch(() => {});
  }, 1000);
})();
