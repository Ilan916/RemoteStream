// Outil de test : envoie une commande comme le ferait le téléphone.
// Usage : node send.js nav down | ok | playpause | seek 10 | volume -0.1 | search "stranger things"
import fs from 'node:fs';
import WebSocket from 'ws';

// PIN : variable PIN, sinon celui du serveur (server/.pin)
const PIN = process.env.PIN || fs.readFileSync(new URL('.pin', import.meta.url), 'utf8').trim();

const [cmd, arg] = process.argv.slice(2);
const PORT = process.env.PORT || 8787;
const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?role=remote&pin=${PIN}`);

const msg = { type: 'cmd', cmd };
if (cmd === 'nav') msg.dir = arg;
else if (cmd === 'open') msg.service = arg;
else if (cmd === 'search') msg.q = arg;
else if (arg !== undefined) msg.delta = Number(arg);

ws.on('message', (d) => {
  const m = JSON.parse(d);
  if (m.type === 'host' && !m.connected) {
    console.log('Extension non connectée');
    process.exit(1);
  }
  if (m.type === 'host') ws.send(JSON.stringify(msg));
  else console.log(JSON.stringify(m));
});
ws.on('close', (c) => c === 4001 && console.log('PIN incorrect'));
setTimeout(() => process.exit(0), Number(process.env.WAIT) || 1500);
