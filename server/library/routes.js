// API HTTP de la bibliothèque (/api/library/…), mêmes règles que /api/catalog :
// PIN en en-tête X-Pin, compteur d'échecs partagé, limite de débit, JSON sans cache.
// Une erreur ici ne doit jamais arrêter le serveur.

const MAX_BODY = 8 * 1024;
const CONTENT_ID = /^[a-z0-9]+:[\w.-]{1,80}$/;

// Corps JSON limité à 8 Ko ; erreur « too_large » ou « bad_json »
function readJson(req) {
  return new Promise((resolve, reject) => {
    if (Number(req.headers['content-length']) > MAX_BODY) return reject(Object.assign(new Error(), { code: 'too_large' }));
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        req.pause();
        reject(Object.assign(new Error(), { code: 'too_large' }));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'));
      } catch {
        reject(Object.assign(new Error(), { code: 'bad_json' }));
      }
    });
    req.on('error', reject);
  });
}

// Élément de watchlist envoyé par le téléphone, ou null s'il est invalide
export function validateWatchlistItem(b) {
  if (!b || typeof b !== 'object') return null;
  if (b.type !== 'movie' && b.type !== 'tv') return null;
  const id = Number(b.id);
  if (!Number.isInteger(id) || id <= 0 || id > 1e9) return null;
  if (typeof b.title !== 'string' || !b.title.trim() || b.title.length > 200) return null;
  const item = { type: b.type, id, title: b.title.trim() };
  if (b.year !== undefined && b.year !== null && b.year !== '') {
    if (!/^\d{4}$/.test(String(b.year))) return null;
    item.year = String(b.year);
  }
  if (b.poster !== undefined && b.poster !== null && b.poster !== '') {
    if (typeof b.poster !== 'string' || b.poster.length > 300 || !b.poster.startsWith('https://image.tmdb.org/')) return null;
    item.poster = b.poster;
  }
  return item;
}

function decode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

// ctx : { store, pin, blockedFor, recordFail, tooManyRequests, json, log }
export async function handleLibrary(req, res, url, ctx) {
  const { store, json } = ctx;
  const ip = req.socket.remoteAddress;
  const route = url.pathname.slice('/api/library'.length); // '' ou '/…'
  const method = req.method;
  try {
    if (!store) return json(res, 503, { error: 'unavailable' });

    const wait = ctx.blockedFor(ip);
    if (wait) return json(res, 429, { error: 'rate_limited', retryAfter: wait });
    if (req.headers['x-pin'] !== ctx.pin) {
      ctx.recordFail(ip);
      return json(res, 401, { error: 'bad_pin' });
    }
    if (ctx.tooManyRequests(ip)) return json(res, 429, { error: 'rate_limited', retryAfter: 10 });

    if ((route === '' || route === '/') && method === 'GET') return json(res, 200, store.library());

    // Export complet (migration vers un compte, avec l'accord de l'utilisateur sur le téléphone)
    if (route === '/export' && method === 'GET') return json(res, 200, store.exportAll());

    if (route === '/history') {
      if (method === 'GET') {
        const before = Number(url.searchParams.get('before')) || Infinity;
        const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 50));
        const entries = store.history({ before, limit });
        const next = entries.length === limit ? entries[entries.length - 1].lastWatchedAt : null;
        return json(res, 200, { entries, next });
      }
      if (method === 'DELETE') return json(res, 200, { ok: true, deleted: store.clearHistory() });
    }

    let m = route.match(/^\/entry\/([^/]+)$/);
    if (m && method === 'GET') {
      const id = decode(m[1]);
      if (!id || !CONTENT_ID.test(id)) return json(res, 400, { error: 'bad_request' });
      const entry = store.getEntry(id);
      return entry ? json(res, 200, entry) : json(res, 404, { error: 'not_found' });
    }

    m = route.match(/^\/entries\/([^/]+)$/);
    if (m && method === 'DELETE') {
      const id = decode(m[1]);
      if (!id || !CONTENT_ID.test(id)) return json(res, 400, { error: 'bad_request' });
      return store.deleteEntry(id) ? json(res, 200, { ok: true }) : json(res, 404, { error: 'not_found' });
    }

    if (route === '/watchlist' && method === 'POST') {
      const item = validateWatchlistItem(await readJson(req));
      if (!item) return json(res, 400, { error: 'bad_request' });
      return json(res, 200, store.addWatchlist(item));
    }

    m = route.match(/^\/watchlist\/(movie|tv)\/(\d{1,10})$/);
    if (m && method === 'DELETE') {
      return store.removeWatchlist(m[1], Number(m[2])) ? json(res, 200, { ok: true }) : json(res, 404, { error: 'not_found' });
    }

    return json(res, 404, { error: 'not_found' });
  } catch (err) {
    if (err.code === 'too_large') return json(res, 413, { error: 'too_large' }, { Connection: 'close' });
    if (err.code === 'bad_json') return json(res, 400, { error: 'bad_request' });
    ctx.log('Erreur bibliothèque :', err.message);
    return json(res, 500, { error: 'internal' });
  }
}
