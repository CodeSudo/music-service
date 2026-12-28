import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRequest, makeSearch, normalizeSong, searchResponse } from '../app/api/stream/search.mjs';

const parse = params => parseRequest(new URLSearchParams(params));
test('only accepts one usable search term or one valid ID', () => {
  for (const args of [{}, {query: '  '}, {query: 'a'.repeat(201)}, {videoId: 'bad'},
    {videoId: 'demo_abc-01', query: 'example'}]) assert.ok(parse(args).error);
  assert.ok(parse('query=one&query=two').error);
  assert.ok(parse('query=one&videoId=').error);
  assert.equal(parse({query: '  example  '}).query, 'example');
  assert.equal(parse({query: 'a'.repeat(200)}).query.length, 200);
  assert.equal(parse({videoId: 'demo_abc-01'}).videoId, 'demo_abc-01');
});

test('preserves the original artist and adds the array expected by older clients', () => {
  const artist = {artistId: 'artist-1', name: 'Example'};
  const data = Object.freeze({name: 'Sample', artist});
  assert.deepEqual(normalizeSong(data), {...data, artists: [artist]});
  assert.deepEqual(normalizeSong({artists: [artist]}).artists, [artist]);
  assert.deepEqual(normalizeSong({}).artists, []);
});

test('simultaneous requests share initialization and return independent results', async () => {
  let count = 0;
  const search = makeSearch({
    initialize: async () => { count++; },
    searchSongs: async name => [{name}]
  });
  const results = await Promise.all([search('First'), search('Second')]);
  assert.equal(count, 1);
  assert.deepEqual(results.map(list => list[0].name), ['First', 'Second']);
});

test('a rejected initialization can recover on a later request', async () => {
  let count = 0;
  const search = makeSearch({
    initialize: async () => { if (!count++) throw new Error('offline'); },
    searchSongs: async () => []
  });
  await assert.rejects(search('one'), /offline/);
  assert.deepEqual(await search('two'), []);
  assert.equal(count, 2);
});

test('upstream errors and invalid responses stay distinct from empty results', async () => {
  const search = makeSearch({
    initialize: async () => {},
    searchSongs: async q => { if (q === 'failure') throw new Error('offline'); return {}; }
  });
  await assert.rejects(search('failure'), /offline/);
  await assert.rejects(search('invalid'), /Unexpected/);
});

test('HTTP search returns a list on success and a generic 502 when the provider fails', async () => {
  const ok = await searchResponse(async term => [{ name: term }], 'sample');
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), [{ name: 'sample' }]);
  const failed = await searchResponse(async () => { throw new Error('internal details'); }, 'sample');
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { error: 'Search is temporarily unavailable.' });
});
