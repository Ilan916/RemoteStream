// Content script : navigation spatiale au "D-pad" + contrôle du lecteur vidéo.
(() => {
  // Une copie déjà active (liée à l'extension en cours) suffit ; une copie orpheline
  // (extension rechargée) n'a plus de chrome.runtime.id et est remplacée.
  if (window.__streamRemoteAlive && window.__streamRemoteAlive()) return;
  window.__streamRemoteAlive = () => !!chrome.runtime?.id;
  document.getElementById('stream-remote-ring')?.remove();

  const IS_TOP = window === window.top;
  const HOST = location.hostname;
  const SITE = HOST.includes('netflix') ? 'netflix'
    : HOST.includes('primevideo') || HOST.includes('amazon') ? 'prime'
    : HOST.includes('disneyplus') ? 'disney'
    : HOST.includes('crunchyroll') ? 'crunchyroll' : 'other';

  // ================= Utilitaires DOM (avec shadow DOM ouverts) =================
  function deepQueryAll(selector, root = document, out = []) {
    root.querySelectorAll(selector).forEach((el) => out.push(el));
    root.querySelectorAll('*').forEach((el) => {
      if (el.shadowRoot) deepQueryAll(selector, el.shadowRoot, out);
    });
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

  // Sur Netflix, tout passe par l'API du lecteur (netflix-main.js)
  function playPause(v) {
    if (SITE === 'netflix') return netflixCall('playpause');
    if (v.paused) v.play().catch(() => clickPlayerButton('play'));
    else v.pause();
  }

  function seek(v, delta) {
    if (SITE === 'netflix') return netflixCall('seek', delta);
    const target = Math.max(0, Math.min((v.duration || Infinity) - 1, v.currentTime + delta));
    v.currentTime = target;
  }

  function setVolume(v, delta) {
    if (SITE === 'netflix') return netflixCall('volume', delta);
    v.muted = false;
    v.volume = Math.max(0, Math.min(1, Math.round((v.volume + delta) * 100) / 100));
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
  function playerMode(v) {
    if (!v || openModal()) return false;
    const vp = innerWidth * innerHeight;
    if (SITE === 'prime') return deepQueryAll(PRIME_PLAYER).some((el) => area(el) > vp * 0.6) && area(v) > vp * 0.5;
    return area(v) > vp * 0.8 || (IS_TOP && PLAYER_URL.test(location.pathname));
  }

  // Boutons spécifiques à chaque plateforme
  const SKIP_SELECTORS = [
    // Netflix
    '[data-uia="player-skip-intro"]', '[data-uia="player-skip-recap"]', '[data-uia="player-skip-preplay"]',
    '[data-uia="next-episode-seamless-button"]', '[data-uia="next-episode-seamless-button-draining"]',
    '[data-uia="watch-credits-seamless-button"] ~ button',
    // Prime Video
    '.atvwebplayersdk-skipelement-button', '.atvwebplayersdk-nextupcard-button',
    // Disney+
    '.skip__button', '[data-testid="skip-intro-button"]', '[data-testid="skip-recap-button"]',
    '[data-testid="up-next-play-button"]', '[data-gv2elementkey="playNext"]',
    // Crunchyroll
    '[data-testid="skipIntroText"]', '[data-testid="skipButton"]', '[class*="skipButton"]',
  ];
  const SKIP_TEXT = /(passer|ignorer|skip|épisode suivant|episode suivant|next episode|prochain épisode|recap|générique)/i;

  function clickSkip() {
    for (const sel of SKIP_SELECTORS) {
      const el = deepQueryAll(sel).find(isVisible);
      if (el) return activate(el), true;
    }
    const el = deepQueryAll('button, [role="button"], a').find(
      (b) => isVisible(b) && SKIP_TEXT.test((b.innerText || b.getAttribute('aria-label') || '').trim())
    );
    if (el) return activate(el), true;
    return false;
  }

  function clickPlayerButton(kind) {
    const map = {
      play: ['[data-uia="control-play-pause-play"]', '.atvwebplayersdk-playpause-button', '.play-button', '[data-testid="vilos-play_pause_button"]'],
    };
    for (const sel of map[kind] || []) {
      const el = deepQueryAll(sel)[0];
      if (el) return activate(el);
    }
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
  const BRAND = {
    netflix: '#E50914',
    prime: '#1A98FF',
    disney: '#0BA5FF',
    crunchyroll: '#F47521',
    other: '#FFFFFF',
  }[SITE];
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

  function candidates() {
    const modal = openModal();
    const all = deepQueryAll(FOCUSABLE).filter((el) => el !== ring && !isRowHandle(el) && !inHoverPreview(el) && isVisible(el) && (!modal || modal.contains(el)));
    // On garde l'élément le plus externe (une carte entière plutôt que son icône)
    const set = new Set(all);
    return all.filter((el) => {
      for (let p = el.parentElement; p; p = p.parentElement) if (set.has(p)) return false;
      return true;
    });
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

  let lastNav = '';
  let lastHref = location.href;
  function move(dir) {
    closeHoverPreviews();
    lastNav = 'focus';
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
    if (/^(passer au numéro|aller au titre|go to (slide|item|title)|diapositive)/i.test(el.getAttribute('aria-label') || '')) return true;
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
    const lbl = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('data-testid') || '';
    const cls = String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className);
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
    lastNav = 'page';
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

  function ok() {
    // Pendant la lecture sans sélection : OK = lecture/pause
    const v = getVideo();
    if ((!current || ring.style.display === 'none') && v && area(v) > innerWidth * innerHeight * 0.5) {
      return playPause(v);
    }
    if (!current || !current.isConnected) return move('down');
    if (/^(INPUT|TEXTAREA)$/.test(current.tagName)) return current.focus();
    const el = current;
    const before = location.href;
    const hadModal = !!openModal();
    activate(el);
    showRing();
    setTimeout(() => {
      const modal = openModal();
      if (location.href === before && !!modal === hadModal) {
        // Le clic simulé n'a rien donné : on tente Entrée (gérée au clavier par Netflix & co)
        pressKey(el, 'Enter');
      }
      // Une fiche vient de s'ouvrir : on place la sélection dedans
      setTimeout(() => {
        const m = openModal();
        if (m && (!current || !m.contains(current))) {
          const list = candidates();
          if (list.length) focusEl(pickInitial(list));
        }
      }, 600);
    }, 500);
  }

  function pressKey(el, key) {
    const code = key === 'Escape' ? 'Escape' : 'Enter';
    const keyCode = key === 'Escape' ? 27 : 13;
    for (const type of ['keydown', 'keypress', 'keyup']) {
      el.dispatchEvent(new KeyboardEvent(type, { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true, composed: true }));
    }
  }

  function back() {
    if (document.fullscreenElement) return document.exitFullscreen().catch(() => {});
    const modal = openModal();
    current = null;
    ring.style.display = 'none';
    if (modal) {
      const close = modal.querySelector('[data-uia="previewModal-closebtn"], [aria-label*="fermer" i], [aria-label*="close" i]');
      if (close) return activate(close);
      return pressKey(document.activeElement || document.body, 'Escape');
    }
    history.back();
  }

  // ================= Recherche =================
  const SEARCH_URLS = {
    netflix: (q) => `https://www.netflix.com/search?q=${encodeURIComponent(q)}`,
    prime: (q) => `https://www.primevideo.com/search/?phrase=${encodeURIComponent(q)}`,
    crunchyroll: (q) => `https://www.crunchyroll.com/search?q=${encodeURIComponent(q)}`,
  };

  function setNativeValue(input, value) {
    const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function search(q) {
    if (SEARCH_URLS[SITE]) {
      location.href = SEARCH_URLS[SITE](q);
      return;
    }
    // Disney+ : on ouvre la page de recherche puis on remplit le champ
    if (SITE === 'disney' && !location.pathname.includes('/search')) {
      sessionStorage.setItem('stream-remote-q', q);
      location.href = 'https://www.disneyplus.com/search';
      return;
    }
    fillSearch(q);
  }

  function fillSearch(q, tries = 20) {
    const input = deepQueryAll('input[type="search"], input[name*="search" i], input[id*="search" i], input[placeholder]').find(isVisible);
    if (!input) {
      if (tries > 0) setTimeout(() => fillSearch(q, tries - 1), 300);
      return;
    }
    input.focus();
    setNativeValue(input, q);
  }

  if (IS_TOP && SITE === 'disney') {
    const pending = sessionStorage.getItem('stream-remote-q');
    if (pending) {
      sessionStorage.removeItem('stream-remote-q');
      fillSearch(pending);
    }
  }

  // ================= Diagnostic (outil de dev : node send.js debug) =================
  function debugReport() {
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
      sample: cands.slice(0, 8).map((el) => {
        const r = el.getBoundingClientRect();
        return `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 30)} "${label(el).slice(0, 30)}" @${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;
      }),
      current: current ? `${current.tagName} "${label(current)}" connected=${current.isConnected}` : null,
      currentHTML: current ? current.outerHTML.slice(0, 500) : null,
      modal: (() => { const m = openModal(); return m ? `${m.tagName}.${String(m.className).slice(0, 60)} role=${m.getAttribute("role")}` : null; })(),
      ring: ring.style.display,
      viewport: `${innerWidth}x${innerHeight}`,
    });
  }

  // ================= Réception des commandes =================
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type !== 'remote') return;
    if (IS_TOP) sendResponse({ ok: true }); // confirme au background que le script est là
    const v = getVideo();
    const videoCmd = ['playpause', 'seek', 'volume', 'mute'].includes(msg.cmd);

    const pm = playerMode(v);
    const navCmd = msg.cmd === 'nav' || msg.cmd === 'ok';

    // Dans une iframe (lecteur Crunchyroll) : commandes vidéo, et flèches/OK en mode lecteur
    if (!IS_TOP && !(v && (videoCmd || msg.cmd === 'skip' || (navCmd && pm)))) return;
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
        case 'search': return void search(msg.q);
        case 'skip': return void clickSkip();
        case 'playpause': return void playPause(v);
        case 'seek': return void seek(v, msg.delta || 10);
        case 'volume': return void setVolume(v, msg.delta || 0.1);
        case 'mute': return void toggleMute(v);
      }
    } catch (err) {
      // Remonte l'erreur jusqu'au téléphone (et à send.js) au lieu d'échouer en silence
      chrome.runtime.sendMessage({ type: 'error', message: `${msg.cmd} : ${err.message}`, stack: String(err.stack).slice(0, 600) });
    }
  });

  // ================= Remontée d'état vers le téléphone =================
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
      prime: '.atvwebplayersdk-title-text',
      disney: '.title-field, [data-testid="title-field"]',
      crunchyroll: '[data-t="show-title-link"], .show-title-link, h1',
    }[SITE];
    const el = sel && deepQueryAll(sel)[0];
    if (el && el.innerText.trim()) {
      // "Titre · E1 · Nom de l'épisode" plutôt que du texte collé
      const parts = el.children.length ? [...el.children].map((c) => c.innerText.trim()).filter(Boolean) : [el.innerText.trim()];
      return parts.join(' · ').replace(/\s+/g, ' ');
    }
    return document.title
      .replace(/^\s*(Netflix|Prime Video|Amazon\.\w+|Disney\+|Crunchyroll)\s*:\s*/i, '')
      .replace(/\s*[|–-]\s*(Netflix|Prime Video|Disney\+|Crunchyroll).*$/i, '');
  }

  function label(el) {
    if (!el || !el.isConnected) return '';
    const txt = el.getAttribute('aria-label') || el.querySelector('[aria-label]')?.getAttribute('aria-label')
      || el.querySelector('img[alt]')?.alt || el.innerText || el.title || '';
    return txt.trim().replace(/\s+/g, ' ').slice(0, 80);
  }

  const statusTimer = setInterval(() => {
    if (!chrome.runtime?.id) return clearInterval(statusTimer); // extension rechargée
    const v = getVideo();
    if (!IS_TOP && !v) return; // les iframes sans vidéo restent silencieuses
    chrome.runtime.sendMessage({
      type: 'status',
      site: SITE,
      url: IS_TOP ? location.pathname + location.search.slice(0, 40) : undefined,
      modal: IS_TOP ? !!openModal() : undefined,
      focused: ring.style.display !== 'none' ? label(current) : '',
      focusedVisible: current && current.isConnected ? mostlyVisible(current) : undefined,
      lastNav,
      hasVideo: !!v,
      title: v ? title() : '',
      paused: v ? v.paused : true,
      currentTime: v ? v.currentTime : 0,
      duration: v && isFinite(v.duration) ? v.duration : 0,
      volume: v ? v.volume : 1,
      muted: v ? v.muted : false,
    }).catch(() => {});
  }, 1000);
})();
