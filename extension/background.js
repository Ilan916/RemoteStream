// Service worker de l'extension : garde une connexion WebSocket vers le serveur
// relais et route les commandes de la télécommande vers l'onglet de streaming.

const DEFAULT_SERVER = 'ws://localhost:8787/ws';

importScripts('services.js', 'adapters.js'); // STREAM_SERVICES, STREAM_URL_PATTERNS, Smart Skip

const SITES = Object.fromEntries(Object.entries(STREAM_SERVICES).map(([id, s]) => [id, s.url]));
const URL_PATTERNS = STREAM_URL_PATTERNS;

let ws = null;
let state = { connected: false, remotes: 0, pin: null, urls: [], error: null };
let keepAlive = null;
// Serveur arrêté : Chrome note chaque connexion refusée dans « Erreurs ».
// On espace donc les tentatives (3 s → 30 s) au lieu de réessayer en boucle.
const RETRY_MIN = 3000;
const RETRY_MAX = 30000;
let retryDelay = RETRY_MIN;
// Onglet piloté : le seul dont l'état est envoyé au téléphone (sinon plusieurs onglets
// de streaming ouverts faisaient alterner l'affichage chaque seconde)
let targetTabId = null;
const lastVideoAt = {};

// ---------- Connexion WebSocket ----------
async function serverUrl() {
  const { server } = await chrome.storage.local.get('server');
  return server || DEFAULT_SERVER;
}

let connecting = false;
async function connect() {
  // Plusieurs déclencheurs (démarrage, installation, alarme) peuvent arriver en même
  // temps : sans ce verrou on ouvrait deux sockets et chaque commande partait en double.
  if (connecting) return;
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  connecting = true;
  let sock;
  try {
    sock = new WebSocket(`${await serverUrl()}?role=host`);
  } catch (e) {
    setState({ connected: false, error: String(e) });
    return;
  } finally {
    connecting = false;
  }
  ws = sock;

  ws.onopen = () => {
    retryDelay = RETRY_MIN;
    setState({ connected: true, error: null });
    // Un message toutes les 20 s maintient le service worker MV3 éveillé.
    clearInterval(keepAlive);
    keepAlive = setInterval(() => send({ type: 'ping' }), 20000);
  };
  ws.onmessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    if (msg.type === 'info') setState({ pin: msg.pin, urls: msg.urls, remotes: msg.remotes });
    else if (msg.type === 'remotes') {
      // Un téléphone de plus : il reçoit tout de suite les réglages Smart Skip
      if (msg.count > state.remotes) sendSkipPrefs();
      setState({ remotes: msg.count });
    }
    else if (msg.type === 'cmd') handleCommand(msg).catch((err) => send({ type: 'error', message: err.message }));
  };
  ws.onclose = (e) => {
    if (ws !== sock) return; // ancienne socket remplacée
    clearInterval(keepAlive);
    setState({
      connected: false,
      remotes: 0,
      // 1006 = connexion refusée ou coupée : le serveur n'est pas lancé
      error: e.reason || (e.code === 1006 ? 'serveur non lancé' : 'serveur injoignable'),
    });
    ws = null;
    setTimeout(connect, retryDelay);
    retryDelay = Math.min(retryDelay * 2, RETRY_MAX);
  };
  ws.onerror = () => {};
}

function send(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

function setState(patch) {
  const before = state.remotes;
  state = { ...state, ...patch };
  // Les onglets ne relèvent leur état que si un téléphone est connecté
  if (state.remotes !== before) broadcastRemotes();
  chrome.action.setBadgeText({ text: state.connected ? (state.remotes ? '●' : '') : '!' });
  chrome.action.setBadgeBackgroundColor({ color: state.connected ? '#2ecc71' : '#e74c3c' });
  chrome.runtime.sendMessage({ type: 'state', state }).catch(() => {});
}

async function broadcastRemotes() {
  for (const tab of await chrome.tabs.query({ url: URL_PATTERNS })) {
    chrome.tabs.sendMessage(tab.id, { type: 'remotes', count: state.remotes }).catch(() => {});
  }
}

// ---------- Choix de l'onglet cible ----------
async function findTargetTab() {
  const tabs = await chrome.tabs.query({ url: URL_PATTERNS });
  if (!tabs.length) return null;
  const [focusedWin] = await chrome.windows.getAll({ windowTypes: ['normal'] }).then((ws) => ws.filter((w) => w.focused));
  return (
    tabs.find((t) => t.active && focusedWin && t.windowId === focusedWin.id) ||
    tabs.find((t) => t.active) ||
    tabs.find((t) => t.audible) ||
    tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0]
  );
}

async function refreshTarget() {
  const tab = await findTargetTab();
  targetTabId = tab ? tab.id : null;
  return tab;
}

// ---------- Commandes ----------
// ---------- Smart Skip : préférences (chrome.storage fait foi, lu aussi par les onglets) ----------
async function getSkipPrefs() {
  const { smartSkip } = await chrome.storage.local.get('smartSkip');
  return sanitizeSkipPrefs(smartSkip);
}
async function sendSkipPrefs() {
  send({ type: 'skipPrefs', prefs: await getSkipPrefs(), support: skipSupport() });
}
// Toute modification (téléphone ou autre) est rediffusée aux téléphones
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.smartSkip) sendSkipPrefs();
});

async function handleCommand(msg) {
  if (msg.cmd === 'getSkipPrefs') return sendSkipPrefs();
  if (msg.cmd === 'setSkipPrefs') return chrome.storage.local.set({ smartSkip: sanitizeSkipPrefs(msg.prefs) });
  if (msg.cmd === 'open') return openService(msg.service);

  const tab = await refreshTarget();
  if (!tab) {
    send({ type: 'error', message: 'Aucun onglet de streaming ouvert' });
    return;
  }

  // S'assurer que l'onglet est au premier plan (lecture, focus clavier…)
  if (!tab.active) await chrome.tabs.update(tab.id, { active: true });

  // `type` en dernier : le message du téléphone a type 'cmd', qui écrasait 'remote'
  const payload = { ...msg, type: 'remote' };
  try {
    await chrome.tabs.sendMessage(tab.id, payload);
  } catch {
    // Content script absent (onglet ouvert avant l'installation ou la mise à jour) → on l'injecte
    try {
      await injectInto(tab);
      await chrome.tabs.sendMessage(tab.id, payload);
    } catch (err) {
      send({ type: 'error', message: `Onglet ${tab.url} : ${err.message}` });
    }
  }
}

async function injectInto(tab) {
  await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['services.js', 'adapters.js', 'content.js'] });
  if (/netflix\.com/.test(tab.url || '')) {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['netflix-main.js'], world: 'MAIN' });
  }
}

// Après installation / mise à jour, les onglets déjà ouverts n'ont pas le script : on l'injecte.
async function injectAll() {
  for (const tab of await chrome.tabs.query({ url: URL_PATTERNS })) {
    injectInto(tab).catch(() => {});
  }
}

async function openService(service) {
  const url = SITES[service];
  if (!url) return;
  const tab = await findTargetTab();
  if (tab) {
    targetTabId = tab.id;
    await chrome.tabs.update(tab.id, { url, active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    const t = await chrome.tabs.create({ url, active: true });
    targetTabId = t.id;
    await chrome.windows.update(t.windowId, { focused: true });
  }
}

// Vrai clic ou vraie touche dans un onglet, par le protocole de débogage de Chrome.
// Sert au plein écran : Chrome refuse requestFullscreen() après un clic simulé.
// On reste attaché tant que la vidéo est en plein écran : se détacher retire la barre
// « débogage » de Chrome, et ce changement d'interface fait sortir du plein écran.
// La page demande le détachement (releaseDebugger) quand le plein écran se termine.
const debuggerTabs = new Set();

async function withDebugger(tabId, run) {
  const target = { tabId };
  if (!debuggerTabs.has(tabId)) {
    try {
      await chrome.debugger.attach(target, '1.3');
    } catch {
      // Peut-être encore attaché par nous (script de fond redémarré entre-temps) : on réessaie
      await chrome.debugger.detach(target).catch(() => {});
      try {
        await chrome.debugger.attach(target, '1.3');
      } catch {
        // Ex. : outils de développement ouverts sur cet onglet
        return { error: 'Plein écran impossible : ferme les outils de développement de l’onglet' };
      }
    }
    debuggerTabs.add(tabId);
  }
  try {
    await run((method, params) => chrome.debugger.sendCommand(target, method, params));
    return { ok: true };
  } catch (e) {
    releaseDebugger(tabId);
    return { error: `Plein écran impossible : ${e.message}` };
  }
}

// Toujours tenté : après un redémarrage du script de fond, debuggerTabs est vide alors
// que l'onglet peut encore être attaché
function releaseDebugger(tabId) {
  debuggerTabs.delete(tabId);
  chrome.debugger.detach({ tabId }).catch(() => {});
}

// Détaché par Chrome (barre fermée par l'utilisateur, onglet fermé…) : on oublie l'onglet
chrome.debugger.onDetach.addListener((source) => debuggerTabs.delete(source.tabId));

const trustedClick = (tabId, x, y) => withDebugger(tabId, async (cmd) => {
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
});

const trustedKey = (tabId, key) => withDebugger(tabId, async (cmd) => {
  const code = `Key${key.toUpperCase()}`;
  await cmd('Input.dispatchKeyEvent', { type: 'keyDown', key, code, text: key, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0) });
  await cmd('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0) });
});

// ---------- Messages des content scripts et du popup ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'debug' || msg.type === 'error' || msg.type === 'results' || msg.type === 'skipEvent') {
    send(msg);
  } else if (msg.type === 'status' && sender.tab) {
    if (targetTabId === null) refreshTarget();
    if (sender.tab.id !== targetTabId) return;
    // Lecteur dans une iframe : on ignore la page parente sans vidéo du même onglet
    if (msg.hasVideo) lastVideoAt[sender.tab.id] = Date.now();
    else if (Date.now() - (lastVideoAt[sender.tab.id] || 0) < 3000) return;
    send(msg);
  } else if ((msg.type === 'trustedClick' || msg.type === 'trustedKey') && sender.tab && sender.frameId === 0) {
    // Seulement le cadre principal d'un onglet de streaming (là où tourne notre script de page)
    const run = msg.type === 'trustedClick'
      ? trustedClick(sender.tab.id, Number(msg.x), Number(msg.y))
      : trustedKey(sender.tab.id, String(msg.key).slice(0, 1));
    run.then(sendResponse);
    return true; // réponse asynchrone
  } else if (msg.type === 'releaseDebugger' && sender.tab) {
    releaseDebugger(sender.tab.id);
  } else if (msg.type === 'getRemotes') {
    sendResponse(state.remotes);
  } else if (msg.type === 'getState') {
    connect();
    sendResponse(state);
  } else if (msg.type === 'setServer') {
    chrome.storage.local.set({ server: msg.server }).then(() => {
      if (ws) ws.close();
      else connect();
    });
  }
});

// L'onglet cible suit l'onglet que l'utilisateur affiche ; on oublie les onglets fermés
chrome.tabs.onActivated.addListener(() => refreshTarget());
chrome.tabs.onRemoved.addListener((tabId) => {
  delete lastVideoAt[tabId];
  if (tabId === targetTabId) refreshTarget();
});

// ---------- Démarrage / reconnexion ----------
chrome.runtime.onStartup.addListener(connect);
chrome.runtime.onInstalled.addListener(() => {
  connect();
  injectAll();
});
chrome.alarms.create('reconnect', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((a) => a.name === 'reconnect' && connect());
connect();
