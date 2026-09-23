const cache = new Map();
const TTL_MS = 60_000;

function cached(key) {
  const entry = cache.get(key);
  if (!entry || entry.expires < Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function store(key, value) {
  cache.set(key, { value, expires: Date.now() + TTL_MS });
  return value;
}

async function json(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { accept: 'application/json', ...(options.headers || {}) } });
  if (!response.ok) throw new Error(`provider_${response.status}`);
  return response.json();
}

export async function searchWeb(query, options = {}) {
  const key = `web:${query}:${options.safe !== false}:${options.date || ''}`;
  const hit = cached(key);
  if (hit) return hit;
  const params = new URLSearchParams({ q: query, format: 'json', no_html: '1', skip_disambig: '1', kp: options.safe === false ? '-2' : '1' });
  if (options.date) params.set('df', options.date);
  const data = await json(`https://api.duckduckgo.com/?${params}`);
  const topics = (data.RelatedTopics || []).flatMap(item => item.Topics || [item]).filter(item => item.Text && item.FirstURL);
  return store(key, { answer: data.AbstractText ? { title: data.Heading, text: data.AbstractText, url: data.AbstractURL } : null, results: topics.slice(0, 12).map(item => ({ title: item.Text.split(' - ')[0], url: item.FirstURL, snippet: item.Text })) });
}

export async function suggestions(query) {
  const key = `suggest:${query.toLowerCase()}`;
  const hit = cached(key);
  if (hit) return hit;
  const data = await json(`https://api.duckduckgo.com/ac/?q=${encodeURIComponent(query)}&type=list`);
  return store(key, (data || []).slice(0, 8).map(item => item.phrase).filter(Boolean));
}

export async function images(query) {
  const data = await json(`https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrnamespace=6&gsrlimit=24&prop=imageinfo&iiprop=url|mime&iiurlwidth=480&format=json&origin=*`);
  return Object.values(data.query?.pages || {}).map(page => { const info = page.imageinfo?.[0]; return info ? { title: page.title.replace(/^File:/, ''), url: info.descriptionurl || info.url, image: info.thumburl || info.url } : null; }).filter(Boolean);
}

export async function places(query) {
  const data = await json(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=15&q=${encodeURIComponent(query)}`, { headers: { 'user-agent': 'FINNI/1.0 search app' } });
  return data.map(place => ({ title: place.display_name.split(',')[0], address: place.display_name, url: `https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lon}` }));
}

export async function smartSearch(query, options = {}) {
  const web = await searchWeb(query, options);
  return { answer: web.answer, sources: web.results.slice(0, 5), note: 'Answer is based on the retrieved search results.' };
}

export async function deepSearch(query, options = {}) {
  const web = await searchWeb(query, options);
  const wikipedia = await json(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query.replace(/\s+/g, '_'))}`).catch(() => null);
  const sources = [...web.results, wikipedia?.extract && wikipedia.content_urls?.desktop?.page ? { title: wikipedia.title, url: wikipedia.content_urls.desktop.page, snippet: wikipedia.extract } : null].filter(Boolean);
  return { sources, overview: sources[0]?.snippet || 'FINNI found limited information.', note: 'This research summary only uses the sources returned in this response.' };
}
