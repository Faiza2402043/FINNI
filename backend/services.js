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

function googleDateRestriction(date) {
  return ({ d: 'd1', w: 'd7', m: 'm1' })[date] || '';
}

async function searchGoogle(query, options) {
  const params = new URLSearchParams({
    key: process.env.GOOGLE_API_KEY,
    cx: process.env.GOOGLE_CSE_ID,
    q: query,
    num: '10',
    safe: options.safe === false ? 'off' : 'active',
  });
  const dateRestrict = googleDateRestriction(options.date);
  if (dateRestrict) params.set('dateRestrict', dateRestrict);
  const data = await json(`https://www.googleapis.com/customsearch/v1?${params}`);
  const results = (data.items || []).map(item => ({
    title: item.title,
    url: item.link,
    snippet: item.snippet || '',
  })).filter(item => item.title && item.url);
  return { answer: null, results, related: [], provider: 'Google' };
}

async function searchDuckDuckGo(query, options) {
  const params = new URLSearchParams({
    q: query,
    format: 'json',
    no_html: '1',
    skip_disambig: '1',
    kp: options.safe === false ? '-2' : '1',
  });
  if (options.date) params.set('df', options.date);
  const data = await json(`https://api.duckduckgo.com/?${params}`);
  const topics = (data.RelatedTopics || []).flatMap(item => item.Topics || [item]).filter(item => item.Text && item.FirstURL);
  return {
    answer: data.AbstractText ? { title: data.Heading, text: data.AbstractText, url: data.AbstractURL } : null,
    results: topics.slice(0, 12).map(item => ({ title: item.Text.split(' - ')[0], url: item.FirstURL, snippet: item.Text })),
    related: [],
    provider: 'DuckDuckGo',
  };
}

async function searchWikipedia(query) {
  try {
    const pageName = encodeURIComponent(query.replace(/\s+/g, '_'));
    const data = await json(`https://en.wikipedia.org/api/rest_v1/page/summary/${pageName}`);
    if (!data.extract || !data.content_urls?.desktop?.page) return null;
    return {
      title: data.title || query,
      url: data.content_urls.desktop.page,
      snippet: data.extract,
    };
  } catch {
    return null;
  }
}

export async function searchWeb(query, options = {}) {
  const useGoogle = Boolean(process.env.GOOGLE_API_KEY && process.env.GOOGLE_CSE_ID);
  const key = `web:${useGoogle ? 'google' : 'duckduckgo'}:${query}:${options.safe !== false}:${options.date || ''}`;
  const hit = cached(key);
  if (hit) return hit;
  if (useGoogle) {
    try {
      const googleResults = await searchGoogle(query, options);
      if (googleResults.results.length) return store(key, googleResults);
    } catch (error) {
      console.error('Google Custom Search failed; trying the fallback provider.', error.message);
    }
  }
  const duckDuckGoResults = await searchDuckDuckGo(query, options);
  if (duckDuckGoResults.answer || duckDuckGoResults.results.length) {
    return store(key, duckDuckGoResults);
  }

  const wikipediaResult = await searchWikipedia(query);
  if (wikipediaResult) {
    return store(key, {
      answer: { title: wikipediaResult.title, text: wikipediaResult.snippet, url: wikipediaResult.url },
      results: [wikipediaResult],
      related: [],
      provider: 'Wikipedia',
    });
  }

  const encodedQuery = encodeURIComponent(query);
  return store(key, {
    answer: null,
    results: [{
      title: `Search for "${query}" on DuckDuckGo`,
      url: `https://duckduckgo.com/?q=${encodedQuery}`,
      snippet: 'Open a broader web search for this question.',
    }, {
      title: `Search for "${query}" on Bing`,
      url: `https://www.bing.com/search?q=${encodedQuery}`,
      snippet: 'Try an alternative web index for additional sources.',
    }],
    related: [],
    provider: 'FINNI fallback',
  });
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
