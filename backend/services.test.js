import test from 'node:test';
import assert from 'node:assert/strict';
import { searchWeb } from './services.js';

test('Google Custom Search maps safe search, date filters, and result fields', async () => {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.GOOGLE_API_KEY;
  const previousEngine = process.env.GOOGLE_CSE_ID;
  process.env.GOOGLE_API_KEY = 'test-key';
  process.env.GOOGLE_CSE_ID = 'test-engine';
  globalThis.fetch = async url => {
    const request = new URL(url);
    assert.equal(request.searchParams.get('safe'), 'active');
    assert.equal(request.searchParams.get('dateRestrict'), 'd7');
    assert.equal(request.searchParams.get('num'), '10');
    return { ok: true, json: async () => ({ items: [{ title: 'Result', link: 'https://example.com/', snippet: 'Relevant result' }] }) };
  };

  try {
    const result = await searchWeb('google-test-date-filter', { safe: true, date: 'w' });
    assert.equal(result.provider, 'Google');
    assert.deepEqual(result.results, [{ title: 'Result', url: 'https://example.com/', snippet: 'Relevant result' }]);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.GOOGLE_API_KEY;
    else process.env.GOOGLE_API_KEY = previousKey;
    if (previousEngine === undefined) delete process.env.GOOGLE_CSE_ID;
    else process.env.GOOGLE_CSE_ID = previousEngine;
  }
});

test('Google failures fall back to DuckDuckGo results', async () => {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.GOOGLE_API_KEY;
  const previousEngine = process.env.GOOGLE_CSE_ID;
  process.env.GOOGLE_API_KEY = 'test-key';
  process.env.GOOGLE_CSE_ID = 'test-engine';
  globalThis.fetch = async url => {
    if (String(url).includes('googleapis.com')) return { ok: false, status: 503 };
    return { ok: true, json: async () => ({ RelatedTopics: [{ Text: 'Fallback result - Example', FirstURL: 'https://example.org/' }] }) };
  };

  try {
    const result = await searchWeb('google-test-fallback');
    assert.equal(result.provider, 'DuckDuckGo');
    assert.equal(result.results[0].url, 'https://example.org/');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.GOOGLE_API_KEY;
    else process.env.GOOGLE_API_KEY = previousKey;
    if (previousEngine === undefined) delete process.env.GOOGLE_CSE_ID;
    else process.env.GOOGLE_CSE_ID = previousEngine;
  }
});

test('search stays on DuckDuckGo when Google credentials are not configured', async () => {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.GOOGLE_API_KEY;
  const previousEngine = process.env.GOOGLE_CSE_ID;
  delete process.env.GOOGLE_API_KEY;
  delete process.env.GOOGLE_CSE_ID;
  globalThis.fetch = async url => {
    assert.match(String(url), /api\.duckduckgo\.com/);
    return { ok: true, json: async () => ({ RelatedTopics: [{ Text: 'Existing result - Example', FirstURL: 'https://example.net/' }] }) };
  };

  try {
    const result = await searchWeb('google-test-unconfigured');
    assert.equal(result.provider, 'DuckDuckGo');
    assert.equal(result.results[0].url, 'https://example.net/');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.GOOGLE_API_KEY;
    else process.env.GOOGLE_API_KEY = previousKey;
    if (previousEngine === undefined) delete process.env.GOOGLE_CSE_ID;
    else process.env.GOOGLE_CSE_ID = previousEngine;
  }
});

test('empty providers return Wikipedia or useful fallback results instead of an empty answer', async () => {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.GOOGLE_API_KEY;
  const previousEngine = process.env.GOOGLE_CSE_ID;
  delete process.env.GOOGLE_API_KEY;
  delete process.env.GOOGLE_CSE_ID;
  globalThis.fetch = async url => {
    if (String(url).includes('/api/rest_v1/page/summary/')) {
      return {
        ok: true,
        json: async () => ({
          title: 'Test subject',
          extract: 'A useful summary for the question.',
          content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Test_subject' } },
        }),
      };
    }
    return { ok: true, json: async () => ({ RelatedTopics: [] }) };
  };

  try {
    const result = await searchWeb('test subject with no indexed results');
    assert.equal(result.answer.text, 'A useful summary for the question.');
    assert.equal(result.results[0].url, 'https://en.wikipedia.org/wiki/Test_subject');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.GOOGLE_API_KEY;
    else process.env.GOOGLE_API_KEY = previousKey;
    if (previousEngine === undefined) delete process.env.GOOGLE_CSE_ID;
    else process.env.GOOGLE_CSE_ID = previousEngine;
  }
});
