const $ = (s) => document.querySelector(s);
const msg = (key, subs) => chrome.i18n.getMessage(key, subs);

// Textes dans _locales/<langue>/messages.json, langue choisie par Chrome
document.documentElement.lang = chrome.i18n.getUILanguage();
document.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = msg(el.dataset.i18n)));
document.querySelectorAll('[data-i18n-html]').forEach((el) => (el.innerHTML = msg(el.dataset.i18nHtml)));
document.querySelectorAll('[data-i18n-alt]').forEach((el) => (el.alt = msg(el.dataset.i18nAlt)));

function render(state) {
  $('#dot').className = 'dot' + (state.connected ? ' on' : '');
  $('#status').textContent = state.connected
    ? msg('connected', [String(state.remotes)])
    : `${msg('disconnected')}${state.error ? ` (${state.error})` : ''}`;
  $('#pair').hidden = !state.connected;
  $('#help').hidden = state.connected;
  if (state.pin) $('#pin').textContent = state.pin;
  if (state.connected && !$('#qr').src) {
    // ws://localhost:8787/ws → http://localhost:8787/qr.svg (servi uniquement en local)
    chrome.storage.local.get('server').then(({ server }) => {
      const http = (server || 'ws://localhost:8787/ws').replace(/^ws/, 'http').replace(/\/ws\/?$/, '');
      $('#qr').src = `${http}/qr.svg?t=${Date.now()}`;
    });
  }
  $('#urls').innerHTML = '';
  for (const u of state.urls || []) {
    const a = document.createElement('a');
    a.href = u;
    a.target = '_blank';
    a.textContent = u;
    $('#urls').append(a, document.createElement('br'));
  }
}

chrome.runtime.sendMessage({ type: 'getState' }, (s) => s && render(s));
chrome.runtime.onMessage.addListener((m) => m.type === 'state' && render(m.state));

chrome.storage.local.get('server').then(({ server }) => ($('#server').value = server || ''));
$('#save').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'setServer', server: $('#server').value.trim() || undefined });
});

// ---------- Compte : association de cette extension (code d'appairage) ----------
let cloudTimer = null;
const http = async () => {
  const { server } = await chrome.storage.local.get('server');
  return (server || 'ws://localhost:8787/ws').replace(/^ws/, 'http').replace(/\/ws\/?$/, '');
};
async function renderCloud() {
  const s = await chrome.runtime.sendMessage({ type: 'cloudState' }).catch(() => null);
  if (!s || !s.available) return;
  $('#cloud').hidden = false;
  $('#guest-title').hidden = false;
  $('#cloud-error').hidden = !s.error;
  $('#cloud-error').textContent = s.error ? msg('cloudError') : '';
  $('#cloud-paired').hidden = !s.paired;
  $('#cloud-code').hidden = s.paired || !s.code;
  if (s.paired) {
    $('#cloud-name').textContent = msg('cloudPaired', [s.name]);
    return;
  }
  if (!s.code) return;
  const formatted = `${s.code.slice(0, 4)}-${s.code.slice(4)}`;
  if ($('#cloud-code-value').textContent !== formatted) {
    $('#cloud-code-value').textContent = formatted;
    // QR code : celui du serveur local s'il tourne (adresse de la PWA), sinon dessiné ici avec
    // le lien de l'appli (playremo://pair?code=…), lu par l'appareil photo ou le scanner de l'appli
    const img = $('#cloud-qr');
    img.onload = () => (img.hidden = false);
    img.onerror = () => {
      img.onerror = () => (img.hidden = true);
      img.src = appQr(s.code);
    };
    img.src = `${await http()}/qr-pair.svg?code=${s.code}`;
  }
  $('#cloud-expiry').textContent = msg('cloudExpiry', [String(Math.max(1, Math.round((s.expiresAt - Date.now()) / 60000)))]);
}
// QR code du lien d'appairage de l'appli (bibliothèque vendor/qrcode.js)
function appQr(code) {
  const qr = qrcode(0, 'M');
  qr.addData(`playremo://pair?code=${code}`);
  qr.make();
  return qr.createDataURL(6, 2);
}
renderCloud();
// Le temps de saisir le code sur le téléphone : l'état est relu toutes les 3 s
cloudTimer = setInterval(renderCloud, 3000);
$('#cloud-unpair').addEventListener('click', async () => {
  $('#cloud-unpair').disabled = true;
  await chrome.runtime.sendMessage({ type: 'cloudUnpair' }).catch(() => {});
  $('#cloud-unpair').disabled = false;
  renderCloud();
});
