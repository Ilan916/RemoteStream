// Suivi de visionnage (Playback Tracker) : relève ce qui est regardé et envoie au script de
// fond des événements significatifs (début, pause, reprise, progression, fin, fermeture).
// Indépendant du téléphone : tourne même sans télécommande connectée.
// Désactivable (chrome.storage « trackHistory » = false) : alors plus rien n'est relevé.
// Les règles pures sont dans lib/tracker-rules.js ; les outils de page viennent de content.js.
// « var » : le fichier peut être injecté deux fois dans la même page (réinjection).

var StreamTracker = {
  // deps : { site, isTop, getVideo, playerMode, playback, netflixAsk, deepQueryAll }
  start(deps) {
    const R = TrackerRules;
    const { site, isTop, getVideo, playerMode, playback, netflixAsk, deepQueryAll } = deps;
    if (!R.SITES.includes(site)) return;

    const SAMPLE_MS = 5000;
    const alive = () => !!chrome.runtime?.id;
    let enabled = true;
    chrome.storage.local.get('trackHistory').then(({ trackHistory }) => (enabled = trackHistory !== false)).catch(() => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.trackHistory) enabled = changes.trackHistory.newValue !== false;
    });

    function videoSample() {
      const v = getVideo();
      if (!v || !playerMode(v)) return null;
      const pb = playback(v);
      return { position: pb.currentTime, duration: pb.duration, paused: v.paused, ended: v.ended };
    }

    // ----- Lecteur dans une iframe (Crunchyroll) : on transmet la position à la page principale,
    // seule à connaître le titre et l'adresse de l'épisode.
    if (!isTop) {
      const timer = setInterval(() => {
        if (!alive()) return clearInterval(timer);
        if (!enabled) return;
        const s = videoSample();
        if (s) chrome.runtime.sendMessage({ type: 'trackFrame', sample: s }).catch(() => {});
      }, SAMPLE_MS);
      return;
    }

    let frame = null; // dernier échantillon reçu d'une iframe
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg.type === 'trackFrame' && msg.sample) frame = { ...msg.sample, at: Date.now() };
    });
    const sample = () => videoSample() || (frame && Date.now() - frame.at < SAMPLE_MS * 2.5 ? frame : null);

    // ----- Métadonnées par plateforme (seulement ce qui est affiché ou fourni par le lecteur)
    // textContent : les lecteurs masquent leurs commandes (et le titre) pendant la lecture,
    // innerText est alors vide
    const textOf = (e) => (e.innerText || e.textContent || '').trim().replace(/\s+/g, ' ');
    const text = (sel) => {
      const el = deepQueryAll(sel).find((e) => textOf(e));
      return el ? textOf(el) : '';
    };
    async function readMeta() {
      if (site === 'netflix') {
        const m = await netflixAsk('meta');
        if (m && !m.error && (m.title || m.seriesTitle)) return m;
        const el = deepQueryAll('[data-uia="video-title"]')[0];
        if (!el) return {};
        const parts = [...el.children].map(textOf).filter(Boolean);
        return parts.length ? R.fromParts(parts[0], parts.slice(1).join(' ')) : R.fromParts(textOf(el), '');
      }
      if (site === 'prime') return R.fromParts(text('.atvwebplayersdk-title-text'), text('.atvwebplayersdk-subtitle-text'));
      if (site === 'disney') return R.fromParts(text('.title-field, [data-testid="title-field"]'), text('.subtitle-field, [data-testid="subtitle-field"]'));
      if (site === 'crunchyroll') return R.fromParts(text('[data-t="show-title-link"], .show-title-link'), text('h1'));
      return {};
    }

    // ----- Envoi
    let cur = null; // { contentId, link, meta, st, last }
    function emit(c, kind, s) {
      const m = c.meta || {};
      const event = {
        contentId: c.contentId,
        platform: site,
        kind,
        title: m.title || undefined,
        seriesTitle: m.seriesTitle || undefined,
        season: Number.isInteger(m.season) ? m.season : undefined,
        episode: Number.isInteger(m.episode) ? m.episode : undefined,
        mediaType: m.mediaType || undefined,
        position: Math.round(s.position),
        duration: s.duration > 0 ? Math.round(s.duration) : undefined,
        status: kind === 'ended' ? 'completed' : undefined,
        link: c.link,
        at: Date.now(),
      };
      R.sent(c.st, kind, { ...s, now: Date.now() });
      chrome.runtime.sendMessage({ type: 'track', event }).catch(() => {});
    }
    function finish(c) {
      if (c && c.last && R.needsFinal(c.st, c.last)) emit(c, 'close', c.last);
    }

    let lastTick = Date.now();
    let busy = false;
    async function tick() {
      if (!alive()) return clearInterval(timer);
      const now = Date.now();
      const elapsed = Math.min(now - lastTick, SAMPLE_MS * 2) / 1000;
      lastTick = now;
      if (!enabled) {
        cur = null;
        return;
      }
      const s = sample();
      const id = s && R.pageId(site, location.href);
      if (!id) {
        finish(cur);
        cur = null;
        return;
      }
      if (busy) return;
      busy = true;
      try {
        // Netflix : une adresse par épisode, métadonnées relues seulement au changement.
        // Ailleurs (DOM, peu coûteux), relues à chaque fois : Prime enchaîne les épisodes sans changer d'adresse.
        const samePage = cur && cur.pageId === id;
        const meta = site === 'netflix' && samePage && (cur.meta.title || cur.meta.seriesTitle) ? cur.meta : await readMeta();
        const contentId = R.contentId(site, id, meta);
        if (!cur || cur.contentId !== contentId) {
          finish(cur);
          cur = { contentId, pageId: id, link: R.linkFor(site, location.href), meta, st: R.initial(), last: null };
        } else if (meta.title || meta.seriesTitle) cur.meta = meta;

        if (!s.paused && !s.ended) cur.st.watched += elapsed;
        // Sans titre, l'entrée ne servirait à rien : on attend de le connaître pour enregistrer
        if (!cur.st.started && !cur.meta.title && !cur.meta.seriesTitle) {
          cur.last = s;
          return;
        }
        const kind = R.decide(cur.st, { ...s, now });
        if (kind) emit(cur, kind, s);
        cur.last = s;
      } finally {
        busy = false;
      }
    }
    const timer = setInterval(tick, SAMPLE_MS);

    // Onglet masqué : position à jour tout de suite ; fermeture ou départ : dernier point
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && cur && cur.last && enabled && cur.st.started && Math.abs(cur.last.position - cur.st.lastPos) >= 10) {
        emit(cur, 'progress', cur.last);
      }
    });
    addEventListener('pagehide', () => {
      if (!enabled || !alive()) return;
      const s = sample();
      if (cur && s) cur.last = s;
      finish(cur);
      cur = null;
    });
  },
};
