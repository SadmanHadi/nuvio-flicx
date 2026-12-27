// Flicx (beamcube) provider for Nuvio. Hermes-safe: no async/await, no Node APIs.

var BASE = 'https://embed.beamcube.top';
var TIMEOUT = 15000;
var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
var HEADERS = { 'User-Agent': UA, 'Referer': BASE + '/', 'Origin': BASE };
var Q_RANK = { '2160p': 6, '1440p': 5, '1080p': 4, '720p': 3, '480p': 2, '360p': 1, 'HD': 0 };

function withTimeout(p) {
  var t;
  return Promise.race([
    p,
    new Promise(function (_, rej) {
      t = setTimeout(function () { rej(new Error('timeout')); }, TIMEOUT);
    })
  ]).then(
    function (v) { clearTimeout(t); return v; },
    function (e) { clearTimeout(t); throw e; }
  );
}

function fetchJson(path) {
  return withTimeout(fetch(BASE + path, { headers: HEADERS }))
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
}

function parseQuality(str, fallback) {
  var s = String(str || '').split('?')[0];
  if (/2160p|(?:^|[^a-z0-9])(?:4k|uhd)(?=[_/\-.]|$)|(?:^|[^0-9])2160(?=[_/\-.]|$)/i.test(s)) return '2160p';
  if (/1440p|(?:^|[^a-z0-9])2k(?=[_/\-.]|$)|(?:^|[^0-9])1440(?=[_/\-.]|$)/i.test(s)) return '1440p';
  if (/1080p|(?:^|[^0-9])1080(?=[_/\-.]|$)/i.test(s)) return '1080p';
  if (/720p|(?:^|[^0-9])720(?=[_/\-.]|$)/i.test(s)) return '720p';
  if (/480p|(?:^|[^0-9])480(?=[_/\-.]|$)/i.test(s)) return '480p';
  if (/360p|(?:^|[^0-9])360(?=[_/\-.]|$)/i.test(s)) return '360p';
  return fallback || 'HD';
}

function qualityFromHeight(h, fallback) {
  var n = Number(h);
  if (n >= 2160) return '2160p';
  if (n >= 1440) return '1440p';
  if (n >= 1080) return '1080p';
  if (n >= 720) return '720p';
  if (n >= 480) return '480p';
  if (n >= 360) return '360p';
  return parseQuality(fallback, 'HD');
}

function extractPath(url) {
  var s = String(url || '');
  if (!/^https?:\/\/[^/]+/i.test(s)) return '';
  var p = s.replace(/^https?:\/\/[^/]+/i, '');
  return p.charAt(0) === '/' ? p : '';
}

function parseSources(json, fallbackQuality) {
  var sources = (json && json.sources) || [];
  var seen = {};
  var out = [];

  function pushIfNew(url, quality, label, kind) {
    if (!/^https?:\/\//i.test(String(url || '')) || seen[url]) return;
    seen[url] = true;
    out.push({
      name: 'Flicx',
      title: [quality, label, kind].filter(Boolean).join(' \u2022 '),
      url: url,
      quality: quality,
      headers: { 'User-Agent': UA },
      provider: 'flicx'
    });
  }

  for (var i = 0; i < sources.length; i++) {
    var s = sources[i];
    if (!s || !/^https?:\/\//i.test(String(s.file || ''))) continue;
    var quality = qualityFromHeight(s.height, fallbackQuality);
    var kind = /\.mp4(\?|$)/i.test(s.file) ? 'MP4' : 'HLS';
    pushIfNew(s.file, quality, 'Primary', kind);

    var pathPart = extractPath(s.file);
    var also = s.also || [];
    for (var j = 0; j < also.length; j++) {
      var origin = String(also[j] || '').replace(/\/+$/, '');
      if (!/^https?:\/\//i.test(origin) || !pathPart) continue;
      pushIfNew(origin + pathPart, quality, 'Mirror ' + (j + 1), kind);
    }
  }

  out.sort(function (a, b) {
    return (Q_RANK[b.quality] || 0) - (Q_RANK[a.quality] || 0);
  });
  return out;
}

function getStreams(tmdbId, mediaType, season, episode) {
  var id = String(tmdbId || '').trim();
  var type = mediaType === 'movie' ? 'movie' : 'tv';
  var s = 0;
  var e = 0;
  if (type === 'tv') {
    s = Number(season);
    e = Number(episode);
    if (!s || !e) return Promise.resolve([]);
  }

  function fetchPlay(imdbId, fallbackQuality) {
    var path = '/api/play?id=' + encodeURIComponent(imdbId) + (type === 'tv' ? '&s=' + s + '&e=' + e : '');
    return fetchJson(path).then(function (playData) {
      return parseSources(playData, fallbackQuality);
    });
  }

  if (/^tt\d+$/i.test(id)) {
    return fetchPlay(id, 'HD').catch(function () { return []; });
  }
  if (!/^\d+$/.test(id)) return Promise.resolve([]);

  var metaPath = type === 'movie'
    ? '/embed/movie/' + id + '.json'
    : '/embed/tv/' + id + '/' + s + '/' + e + '.json';

  return fetchJson(metaPath)
    .then(function (meta) {
      if (!meta || !meta.available || !meta.imdb) return [];
      return fetchPlay(meta.imdb, meta.quality);
    })
    .catch(function () { return []; });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseQuality: parseQuality,
    qualityFromHeight: qualityFromHeight,
    parseSources: parseSources,
    getStreams: getStreams
  };
} else {
  global.getStreams = getStreams;
}
