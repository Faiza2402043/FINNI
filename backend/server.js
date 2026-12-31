import 'dotenv/config';
import http from 'node:http';
import { searchWeb, suggestions, images, places, smartSearch, deepSearch } from './services.js';

const port = Number(process.env.FINNI_PORT || 8787);
const allowedOrigin = process.env.FINNI_ALLOWED_ORIGIN || '*';
const requests = new Map();
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 60;

function send(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': allowedOrigin, 'access-control-allow-headers': 'content-type', 'cache-control': 'no-store' });
  response.end(JSON.stringify(body));
}
function clean(value, max = 300) { return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : ''; }
function rateLimited(request) {
  const key = request.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const item = requests.get(key);
  if (!item || item.expires < now) { requests.set(key, { count: 1, expires: now + WINDOW_MS }); return false; }
  item.count += 1;
  return item.count > MAX_REQUESTS;
}
async function route(request, response) {
  if (request.method === 'OPTIONS') return send(response, 204, {});
  if (rateLimited(request)) return send(response, 429, { error: 'rate_limited', message: 'Please wait before searching again.' });
  const url = new URL(request.url, `http://${request.headers.host}`);
  const query = clean(url.searchParams.get('q'));
  try {
    if (url.pathname === '/api/health') return send(response, 200, { ok: true, service: 'finni-search' });
    if (!query && url.pathname !== '/api/suggestions') return send(response, 400, { error: 'invalid_query', message: 'Enter a search query.' });
    if (url.pathname === '/api/search') return send(response, 200, await searchWeb(query, { safe: url.searchParams.get('safe') !== 'false', date: clean(url.searchParams.get('date'), 2) }));
    if (url.pathname === '/api/smart') return send(response, 200, await smartSearch(query, { safe: url.searchParams.get('safe') !== 'false' }));
    if (url.pathname === '/api/deep') return send(response, 200, await deepSearch(query, { safe: url.searchParams.get('safe') !== 'false' }));
    if (url.pathname === '/api/suggestions') {
      try { return send(response, 200, { suggestions: query ? await suggestions(query) : [] }); }
      catch { return send(response, 200, { suggestions: [] }); }
    }
    if (url.pathname === '/api/images') return send(response, 200, { results: await images(query) });
    if (url.pathname === '/api/places') return send(response, 200, { results: await places(query) });
    return send(response, 404, { error: 'not_found', message: 'FINNI endpoint was not found.' });
  } catch (error) {
    console.error('provider request failed', error.message);
    return send(response, 502, { error: 'provider_unavailable', message: 'FINNI could not reach the search service.' });
  }
}
http.createServer(route).listen(port, () => console.log(`FINNI backend listening on http://localhost:${port}`));
