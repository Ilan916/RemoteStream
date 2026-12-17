// Exécuté dans le monde "MAIN" de netflix.com pour piloter le lecteur via son API.
// Netflix garde son propre état : agir directement sur <video> (play, currentTime…)
// est annulé ou provoque une erreur, d'où ce passage obligé par l'API.
(() => {
  // Le script peut être injecté plusieurs fois (manifest + réinjection) : un seul écouteur.
  if (window.__streamRemoteMain) return;
  window.__streamRemoteMain = true;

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

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== 'stream-remote') return;
    const p = player();
    const v = document.querySelector('video');
    const { action, value } = e.data;

    if (!p) {
      // API indisponible (bande-annonce de l'accueil…) : on agit sur la vidéo
      if (!v) return;
      if (action === 'playpause') v.paused ? v.play().catch(() => {}) : v.pause();
      else if (action === 'seek') v.currentTime = clamp(v.currentTime + value, 0, v.duration || 0);
      else if (action === 'volume') { v.muted = false; v.volume = clamp(v.volume + value, 0, 1); }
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
      case 'volume':
        if (p.isMuted()) p.setMuted(false);
        p.setVolume(Math.round(clamp(p.getVolume() + value, 0, 1) * 100) / 100);
        break;
      case 'mute':
        p.setMuted(!p.isMuted());
        break;
      case 'setvolume':
        if (p.isMuted()) p.setMuted(false);
        p.setVolume(clamp(value, 0, 1));
        break;
    }
  });
})();
