// Exécuté dans le monde "MAIN" de netflix.com pour piloter le lecteur via son API.
// Netflix garde son propre état : agir directement sur <video> (play, currentTime…)
// est annulé ou provoque une erreur, d'où ce passage obligé par l'API.
// Les actions avec « reqId » attendent une réponse (message « stream-remote-reply »).
(() => {
  // Une nouvelle version (extension mise à jour, réinjection) remplace l'écouteur précédent
  if (window.__streamRemoteMainHandler) window.removeEventListener('message', window.__streamRemoteMainHandler);

  function player() {
    try {
      const vp = window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
      const ids = vp.getAllPlayerSessionIds();
      const id = ids.find((s) => s.startsWith('watch')) || ids[0];
      return id ? vp.getVideoPlayerBySessionId(id) : null;
    } catch {
      return null;
    }
  }

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // ---------- Pistes audio et sous-titres ----------
  // Premier nom de méthode présent sur le lecteur parmi plusieurs candidats
  const method = (p, names) => names.find((n) => typeof p[n] === 'function');
  const AUDIO_LIST = ['getAudioTrackList', 'getAudioTracks'];
  const AUDIO_GET = ['getAudioTrack'];
  const AUDIO_SET = ['setAudioTrack'];
  const SUBS_LIST = ['getTimedTextTrackList', 'getTextTrackList', 'getTimedTextTracks'];
  const SUBS_GET = ['getTimedTextTrack', 'getTextTrack'];
  const SUBS_SET = ['setTimedTextTrack', 'setTextTrack'];

  const trackId = (t) => String(t.trackId ?? t.id ?? t.bcp47 ?? t.language ?? '');
  const isNone = (t) => !!(t.isNoneTrack || t.isNone || /^(off|none|désactivés?)$/i.test(t.displayName || ''));

  const isForced = (t) => !!(t.isForcedNarrative || t.isForced);

  function listTracks(p, listNames, getNames, subtitles) {
    const list = method(p, listNames);
    if (!list) return null;
    const tracks = p[list]() || [];
    const get = method(p, getNames);
    const active = get ? p[get]() : null;
    const out = tracks
      .filter((t) => !isForced(t)) // sous-titres forcés : pas un choix à part entière
      .map((t) => ({
        id: subtitles && isNone(t) ? 'none' : trackId(t),
        label: (subtitles && isNone(t)) ? 'Désactivés' : t.displayName || t.languageDescription || t.label || t.bcp47 || t.language || '?',
        active: !!active && trackId(active) === trackId(t),
      }));
    // Netflix n'a pas toujours de piste « Désactivés » (ex. audio français : seuls les sous-titres
    // forcés, pour les passages en langue étrangère) : on l'ajoute, active si rien d'autre ne l'est
    if (subtitles && !out.some((t) => t.id === 'none')) {
      out.unshift({ id: 'none', label: 'Désactivés', active: !out.some((t) => t.active) });
    }
    return out;
  }

  function tracks(p) {
    return {
      audio: listTracks(p, AUDIO_LIST, AUDIO_GET, false),
      subtitles: listTracks(p, SUBS_LIST, SUBS_GET, true),
    };
  }

  function setTrack(p, listNames, setNames, id, subtitles) {
    const list = method(p, listNames);
    const set = method(p, setNames);
    if (!list || !set) return false;
    const all = p[list]();
    // « Désactivés » : vraie piste vide, sinon le sous-titre forcé (passages traduits seulement)
    const target = subtitles && id === 'none'
      ? all.find(isNone) || all.find(isForced)
      : all.find((t) => trackId(t) === id);
    if (!target) return false;
    p[set](target);
    return true;
  }

  // Description de l'API réelle (méthodes et champs d'une piste) : sert à relever les noms
  function inspect(p) {
    const proto = Object.getPrototypeOf(p) || {};
    const methods = [...new Set([...Object.keys(p), ...Object.getOwnPropertyNames(proto)])]
      .filter((k) => /audio|text|track|subtitle|caption/i.test(k));
    const sample = (names) => {
      const m = method(p, names);
      const t = m && (p[m]() || [])[0];
      return t ? Object.fromEntries(Object.entries(t).filter(([, v]) => typeof v !== 'object' || v === null).slice(0, 20)) : null;
    };
    return { methods, audioSample: sample(AUDIO_LIST), subsSample: sample(SUBS_LIST) };
  }

  // ---------- Métadonnées du titre en cours (suivi de visionnage) ----------
  // Série : titre de la série, saison et épisode (numéros « seq ») ; film : son titre.
  // Structure interne non documentée : on essaie plusieurs chemins, sinon on décrit ce qu'on a trouvé.
  function meta(p) {
    const app = window.netflix.appContext.state.playerApp;
    const id = Number((typeof p.getMovieId === 'function' && p.getMovieId()) || (location.pathname.match(/\/watch\/(\d+)/) || [])[1]);
    let md = null;
    try {
      md = app.getAPI().getVideoMetadataByVideoId(id);
    } catch {}
    if (!md) {
      try {
        md = app.getState().videoPlayer.videoMetadata[id];
      } catch {}
    }
    let video = null;
    for (const get of [(m) => m._metadata.video, (m) => m.getMetadata()._metadata.video, (m) => m.getVideo()._video,
      (m) => m._video._video, (m) => m._video, (m) => m.video]) {
      try {
        video = get(md);
      } catch {}
      if (video && video.title) break;
      video = null;
    }
    if (!video) {
      // Description de ce qui a été trouvé, pour relever les bons noms
      const keys = (o) => (o && typeof o === 'object' ? [...new Set([...Object.keys(o), ...Object.getOwnPropertyNames(Object.getPrototypeOf(o) || {})])].slice(0, 40) : typeof o);
      return { videoId: id, probe: { md: keys(md), meta: keys(md && md._metadata), api: keys(app.getAPI()).filter((k) => /meta|video/i.test(k)) } };
    }
    if (video.type === 'movie') return { videoId: id, title: String(video.title), mediaType: 'movie' };
    if (video.type !== 'show') return { videoId: id, title: String(video.title) };
    const out = { videoId: id, seriesTitle: String(video.title), mediaType: 'episode' };
    for (const s of video.seasons || []) {
      for (const e of s.episodes || []) {
        if (Number(e.id ?? e.episodeId) === id) {
          out.season = s.seq;
          out.episode = e.seq;
          if (e.title) out.title = String(e.title);
        }
      }
    }
    return out;
  }

  const reply = (reqId, result) => window.postMessage({ source: 'stream-remote-reply', reqId, result }, '*');

  function onMessage(e) {
    if (e.source !== window || !e.data || e.data.source !== 'stream-remote') return;
    const p = player();
    const v = document.querySelector('video');
    const { action, value, reqId } = e.data;

    // Questions (réponse attendue)
    if (reqId) {
      if (!p) return reply(reqId, { error: 'no_player' });
      try {
        if (action === 'tracks') return reply(reqId, tracks(p));
        if (action === 'inspect') return reply(reqId, inspect(p));
        if (action === 'meta') return reply(reqId, meta(p));
        if (action === 'setaudio') return reply(reqId, { ok: setTrack(p, AUDIO_LIST, AUDIO_SET, String(value), false) });
        if (action === 'setsubs') return reply(reqId, { ok: setTrack(p, SUBS_LIST, SUBS_SET, String(value), true) });
      } catch (err) {
        return reply(reqId, { error: String(err && err.message) });
      }
      return reply(reqId, { error: 'unknown_action' });
    }

    if (!p) {
      // API indisponible (bande-annonce de l'accueil…) : on agit sur la vidéo
      if (!v) return;
      if (action === 'playpause') v.paused ? v.play().catch(() => {}) : v.pause();
      else if (action === 'seek') v.currentTime = clamp(v.currentTime + value, 0, v.duration || 0);
      else if (action === 'mute') v.muted = !v.muted;
      else if (action === 'setvolume') { v.muted = false; v.volume = clamp(value, 0, 1); }
      return;
    }

    switch (action) {
      case 'playpause':
        p.isPaused() ? p.play() : p.pause();
        break;
      case 'seek':
        p.seek(clamp(p.getCurrentTime() + value * 1000, 0, p.getDuration() - 1000));
        break;
      case 'mute':
        p.setMuted(!p.isMuted());
        break;
      case 'setvolume':
        if (p.isMuted()) p.setMuted(false);
        p.setVolume(clamp(value, 0, 1));
        break;
    }
  }

  window.__streamRemoteMainHandler = onMessage;
  window.addEventListener('message', onMessage);
})();
