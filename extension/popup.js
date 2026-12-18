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
