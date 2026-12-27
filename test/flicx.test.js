const test = require('node:test');
const assert = require('node:assert/strict');
const { parseQuality, qualityFromHeight, parseSources, getStreams } = require('../providers/flicx.js');

test('parseQuality and qualityFromHeight map values accurately', () => {
  assert.equal(qualityFromHeight(2160, 'HD'), '2160p');
  assert.equal(qualityFromHeight(1080, '4K'), '1080p');
  assert.equal(qualityFromHeight(undefined, '4K'), '2160p');
  assert.equal(qualityFromHeight(0, undefined), 'HD');
  assert.equal(parseQuality('4K'), '2160p');
  assert.equal(parseQuality('1080p'), '1080p');
  assert.equal(parseQuality(undefined, '720p'), '720p');
  assert.equal(parseQuality(undefined), 'HD');
});

test('parseSources expands mirrors, dedups, skips invalid URLs, and sorts by quality', () => {
  const streams = parseSources({
    sources: [
      { file: 'not-a-url', height: 2160 },
      { file: 'https://cdn-low.example/v/abc/master.m3u8', height: 720 },
      {
        file: 'https://cdn-a.example/v/xyz/master.m3u8?tok=1',
        height: 2160,
        also: ['https://cdn-a.example', 'https://cdn-b.example/', 'bad-origin']
      }
    ]
  }, '1080p');

  assert.equal(streams.length, 3);
  assert.equal(streams[0].quality, '2160p');
  assert.equal(streams[0].title, '2160p \u2022 Primary \u2022 HLS');
  assert.equal(streams[0].url, 'https://cdn-a.example/v/xyz/master.m3u8?tok=1');
  assert.equal(streams[1].quality, '2160p');
  assert.equal(streams[1].title, '2160p \u2022 Mirror 2 \u2022 HLS');
  assert.equal(streams[1].url, 'https://cdn-b.example/v/xyz/master.m3u8?tok=1');
  assert.equal(streams[2].quality, '720p');
  assert.equal(streams[2].provider, 'flicx');
});

test('getStreams returns [] for invalid inputs', async () => {
  assert.deepEqual(await getStreams('', 'movie'), []);
  assert.deepEqual(await getStreams('abc', 'movie'), []);
  assert.deepEqual(await getStreams('1396', 'tv'), []);
  assert.deepEqual(await getStreams('1396', 'tv', 1), []);
});

test('live: movie Fight Club (550) returns playable HLS m3u8', async () => {
  const streams = await getStreams('550', 'movie');
  assert.ok(streams.length >= 1, 'expected >= 1 stream');
  assert.equal(streams[0].provider, 'flicx');
  assert.ok(streams[0].quality);
  assert.match(streams[0].url, /\.m3u8(\?|$)/i);

  const res = await fetch(streams[0].url, { headers: streams[0].headers });
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.ok(body.startsWith('#EXTM3U'), 'expected #EXTM3U playlist');
});

test('live: tv Breaking Bad (1396) S1E1 returns HLS m3u8', async () => {
  const streams = await getStreams('1396', 'tv', 1, 1);
  assert.ok(streams.length >= 1, 'expected >= 1 stream');
  assert.match(streams[0].url, /\.m3u8(\?|$)/i);
});

test('live: direct IMDb ID tt0137523 returns HLS stream', async () => {
  const streams = await getStreams('tt0137523', 'movie');
  assert.ok(streams.length >= 1, 'expected >= 1 stream');
  assert.match(streams[0].url, /\.m3u8(\?|$)/i);
});

test('live: unknown ID returns []', async () => {
  assert.deepEqual(await getStreams('999999999', 'movie'), []);
});
