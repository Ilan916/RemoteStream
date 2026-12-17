const $ = (s) => document.querySelector(s);

function render(state) {
  $('#dot').className = 'dot' + (state.connected ? ' on' : '');
  $('#status').textContent = state.connected
    ? `Connecté au serveur · ${state.remotes} télécommande(s)`
    : `Déconnecté${state.error ? ` (${state.error})` : ''}`;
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
