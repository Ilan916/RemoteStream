// Serveur relais : sert la PWA et relaie les messages WebSocket
// entre la télécommande (téléphone) et l'extension Chrome (ordinateur).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PWA_DIR = path.resolve(__dirname, '..', 'pwa');
const PORT = Number(process.env.PORT) || 8787;
// PIN conservé entre deux lancements (fichier .pin, ignoré par git) : le téléphone
// reste appairé. Supprimer le fichier pour en générer un nouveau.
const PIN_FILE = path.join(__dirname, '.pin');
const PIN = process.env.PIN || (() => {
  try {
    const saved = fs.readFileSync(PIN_FILE, 'utf8').trim();
    if (/^\d{4}$/.test(saved)) return saved;
  } catch {}
  const pin = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  fs.writeFileSync(PIN_FILE, pin);
  return pin;
})();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function lanUrls() {
  const urls = [];
  for (const ifaces of Object.values(os.networkInterfaces())) {
    for (const i of ifaces || []) {
      if (i.family === 'IPv4' && !i.internal) urls.push(`http://${i.address}:${PORT}/?pin=${PIN}`);
    }
  }
  return urls;
}

// ---------- HTTP : fichiers statiques de la PWA ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');

  // QR code de l'URL de la télécommande (PIN inclus) : réservé à cet ordinateur,
  // sinon n'importe qui sur le Wi-Fi pourrait lire le PIN.
  if (url.pathname === '/qr.svg') {
    if (!LOOPBACK.has(req.socket.remoteAddress)) return res.writeHead(403).end('Forbidden');
    const target = lanUrls()[Number(url.searchParams.get('i')) || 0];
    if (!target) return res.writeHead(404).end('Pas de réseau local');
    const svg = await QRCode.toString(target, { type: 'svg', margin: 1, color: { dark: '#000', light: '#fff' } });
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
    return res.end(svg);
  }
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.resolve(PWA_DIR, '.' + rel);
  if (!file.startsWith(PWA_DIR + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
});

// ---------- WebSocket : relais ----------
const wss = new WebSocketServer({ server, path: '/ws' });
const hosts = new Set();   // extensions Chrome
const remotes = new Set(); // téléphones

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function send(ws, obj) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
}
function broadcast(set, obj) {
  const data = JSON.stringify(obj);
  for (const ws of set) if (ws.readyState === ws.OPEN) ws.send(data);
}
// Nom lisible de l'ordinateur (« MacBook-Pro-de-Ilan.local » → « MacBook Pro de Ilan »)
const MACHINE_NAME = os.hostname().replace(/\.local$/i, '').replace(/[-_]+/g, ' ').trim() || 'Ordinateur';

function hostState() {
  return { type: 'host', connected: hosts.size > 0, name: MACHINE_NAME };
}

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://x');
  const role = url.searchParams.get('role');
  const addr = req.socket.remoteAddress;

  if (role === 'host') {
    // Seule une extension tournant sur cette machine peut être "host".
    if (!LOOPBACK.has(addr)) return ws.close(4003, 'host must be local');
    hosts.add(ws);
    send(ws, { type: 'info', pin: PIN, urls: lanUrls(), remotes: remotes.size });
    broadcast(remotes, hostState());
    log(`Extension connectée (${hosts.size})`);
  } else if (role === 'remote') {
    if (url.searchParams.get('pin') !== PIN) return ws.close(4001, 'bad pin');
    remotes.add(ws);
    send(ws, hostState());
    broadcast(hosts, { type: 'remotes', count: remotes.size });
    log(`Télécommande connectée depuis ${addr} (${remotes.size})`);
  } else {
    return ws.close(4000, 'unknown role');
  }

  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.type === 'ping') return send(ws, { type: 'pong' });
    if (role === 'remote') broadcast(hosts, msg);
    else broadcast(remotes, msg);
  });

  ws.on('close', () => {
    if (role === 'host') {
      hosts.delete(ws);
      broadcast(remotes, hostState());
      log('Extension déconnectée');
    } else {
      remotes.delete(ws);
      broadcast(hosts, { type: 'remotes', count: remotes.size });
      log('Télécommande déconnectée');
    }
  });
});

// Nettoyage des connexions mortes
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 15000);

function log(...a) {
  console.log(`[${new Date().toLocaleTimeString()}]`, ...a);
}

server.listen(PORT, '0.0.0.0', async () => {
  const urls = lanUrls();
  console.log('\n📺  Stream Remote — serveur prêt');
  console.log(`   Code PIN : ${PIN}`);
  console.log('   Sur ton téléphone (même Wi-Fi), ouvre :');
  for (const u of urls) console.log('   →', u);
  if (urls[0]) {
    console.log(await QRCode.toString(urls[0], { type: 'terminal', small: true }));
  }
  console.log(`   L'extension Chrome se connecte à ws://localhost:${PORT}/ws\n`);
});
