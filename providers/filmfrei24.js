var __async = (__this, __arguments, generator) => {
  return new Promise((resolve, reject) => {
    var fulfilled = (value) => {
      try {
        step(generator.next(value));
      } catch (e) {
        reject(e);
      }
    };
    var rejected = (value) => {
      try {
        step(generator.throw(value));
      } catch (e) {
        reject(e);
      }
    };
    var step = (x) => x.done ? resolve(x.value) : Promise.resolve(x.value).then(fulfilled, rejected);
    step((generator = generator.apply(__this, __arguments)).next());
  });
};

// shared/http.js
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
var DEADLINE_MS = 25e3;
var running = 0;
var idle = [];
var deadline = Infinity;
function send(url, opts) {
  if (Date.now() > deadline) return Promise.reject(new Error(`deadline reached, skipped ${url}`));
  running++;
  const done = () => {
    if (--running === 0) idle.splice(0).forEach((resolve) => resolve());
  };
  return fetch(url, opts).then((res) => {
    done();
    return res;
  }, (err) => {
    done();
    throw err;
  });
}
function safeUrl(url) {
  return typeof url === "string" && /^https?:\/\/[^\s]+$/i.test(url) ? url : null;
}
function safeHeaders(headers) {
  if (!headers || typeof headers !== "object") return void 0;
  const out = {};
  for (const k of Object.keys(headers)) {
    const v = headers[k];
    if (/^[A-Za-z0-9-]+$/.test(k) && typeof v === "string" && v && !/[\r\n]/.test(v)) out[k] = v;
  }
  return Object.keys(out).length ? out : void 0;
}
var SUBBED = [
  [/ger(man)?[\s._-]*sub|untertitel deutsch/i, "Original, dt. UT"],
  [/eng(lish)?[\s._-]*sub|untertitel englisch/i, "Original, engl. UT"]
];
var LANGS = [
  [/japanisch, dt\. ut/i, "Japanisch, dt. UT"],
  [/japanisch, engl\. ut/i, "Japanisch, engl. UT"]
].concat(SUBBED, [
  [/\bomu\b/i, "OmU"],
  [/\bov\b/i, "OV"],
  [/englisch|english|\ben\b/i, "Englisch"],
  [/franz|\bfr\b/i, "Franz\xF6sisch"],
  [/spanisch/i, "Spanisch"],
  [/japanisch/i, "Japanisch"],
  [/deutsch|\bde\b/i, "Deutsch"]
]);
var fileNames = {};
function qualityOf(s, url) {
  if (s.quality && s.quality !== "auto") return String(s.quality);
  const m = `${url} ${fileNames[url] || ""}`.match(/[^\d](\d{3,4})p/i);
  if (m) return `${m[1]}p`;
  if (/\.m3u8|\/hls|master/i.test(url)) return "HLS";
  if (/\.mp4/i.test(url)) return "MP4";
  return "auto";
}
function qualityRank(q) {
  if (!q) return 200;
  const s = String(q).toUpperCase();
  if (s.includes("4K") || s.includes("2160")) return 2160;
  const m = s.match(/(\d{3,4})P?/);
  if (m) return Number(m[1]);
  if (s === "HLS") return 800;
  if (s === "MP4") return 300;
  return 200;
}
var RELIABLE_HOSTS = ["voe", "goofy-banana", "loritrainingstate", "vidmoly", "filemoon", "bysesukior", "moflix", "vidhide", "filelions", "supervideo", "superplayer", "dr0pstream"];
var SLOW_HOSTS = ["vidara", "upload.vc", "streamtape", "vidoza", "mixdrop"];
function hostRank(url, title) {
  const hay = `${url} ${title || ""}`.toLowerCase();
  const good = RELIABLE_HOSTS.findIndex((h) => hay.includes(h));
  if (good !== -1) return good;
  if (SLOW_HOSTS.some((h) => hay.includes(h))) return 90;
  return 50;
}
function decorate(s) {
  const url = safeUrl(s && s.url);
  if (!url) return null;
  const fname = fileNames[url] || "";
  const hit = LANGS.find(([re]) => re.test(s.title || ""));
  let lang = hit ? hit[1] : "Deutsch", title = s.title;
  const sub = SUBBED.find(([re]) => re.test(fname));
  if (sub && !/UT|OmU/.test(lang)) {
    lang = sub[1];
    title = hit ? title.replace(hit[0], lang) : [title, lang].filter(Boolean).join(" \xB7 ");
  } else if (fname && lang === "Deutsch" && /\b(english|eng)\b/i.test(fname) && !/\b(german|deutsch|ger)\b/i.test(fname)) {
    lang = "Englisch";
    title = hit ? title.replace(hit[0], lang) : [title, lang].filter(Boolean).join(" \xB7 ");
  }
  const quality = qualityOf(s, url);
  const host = ((s.title || "").split(" \xB7 ")[0].match(/^[\w-]+\.[a-z]{2,}$/) || [])[0];
  return {
    lang,
    qRank: qualityRank(quality),
    stream: Object.assign({}, s, {
      url,
      name: [s.name, lang, host].filter(Boolean).join(" \xB7 "),
      title,
      quality,
      headers: safeHeaders(s.headers)
    })
  };
}
function provider(getStreams2) {
  return {
    getStreams(tmdbId, mediaType, season, episode) {
      return __async(this, null, function* () {
        deadline = Date.now() + DEADLINE_MS;
        if (mediaType !== "movie") mediaType = "tv";
        let streams = [];
        try {
          streams = (yield getStreams2(tmdbId, mediaType, season, episode)) || [];
        } catch (e) {
          console.error(e.message);
        }
        if (running) yield new Promise((resolve) => idle.push(resolve));
        const rank = (lang) => lang === "Deutsch" ? 0 : /dt\. UT|OmU/.test(lang) ? 1 : 2;
        const seen = /* @__PURE__ */ new Set();
        const out = [];
        streams.forEach((s, i) => {
          const d = decorate(s);
          if (!d || seen.has(d.stream.url)) return;
          seen.add(d.stream.url);
          out.push([rank(d.lang), -d.qRank, hostRank(d.stream.url, d.stream.title), i, d.stream]);
        });
        return out.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]).map((d) => d[4]);
      });
    }
  };
}
function request(_0) {
  return __async(this, arguments, function* (url, opts = {}) {
    if (!safeUrl(url)) throw new Error(`invalid url ${url}`);
    const headers = Object.assign({ "User-Agent": UA }, safeHeaders(opts.headers));
    const res = yield send(url, Object.assign({}, opts, { headers }));
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return res;
  });
}
var getText = (url, opts) => __async(null, null, function* () {
  return (yield request(url, opts)).text();
});
var getJson = (url, opts) => __async(null, null, function* () {
  return JSON.parse(yield getText(url, opts));
});

// shared/tmdb.js
function getMeta(tmdbId, mediaType) {
  return __async(this, null, function* () {
    const type = mediaType === "tv" ? "tv" : "movie";
    const d = yield getJson(`https://api.themoviedb.org/3/${type}/${tmdbId}?api_key=${globalThis.TMDB_API_KEY}&language=de-DE&append_to_response=external_ids,translations,alternative_titles,seasons`);
    const tr = (d.translations || {}).translations || [];
    const en = tr.find((t) => t.iso_639_1 === "en" && t.iso_3166_1 === "US") || tr.find((t) => t.iso_639_1 === "en");
    const alts = ((d.alternative_titles || {}).titles || (d.alternative_titles || {}).results || []).filter((a) => a.iso_3166_1 === "DE" || a.iso_3166_1 === "AT").map((a) => a.title);
    const title = d.title || d.name;
    const originalTitle = d.original_title || d.original_name;
    const englishTitle = en && (en.data.title || en.data.name);
    const date = d.release_date || d.first_air_date || "";
    const seasonCounts = {};
    for (const s of d.seasons || []) seasonCounts[s.season_number] = s.episode_count || 0;
    return {
      tmdbId: String(tmdbId),
      type,
      title,
      originalTitle,
      englishTitle,
      year: date ? Number(date.slice(0, 4)) : null,
      imdbId: (d.external_ids || {}).imdb_id || d.imdb_id || null,
      titles: [title, originalTitle, englishTitle].concat(alts).filter((t, i, a) => t && a.indexOf(t) === i),
      seasonCounts
    };
  });
}

// shared/match.js
function norm(s) {
  s = String(s || "").toLowerCase();
  if (s.normalize) s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return s.replace(/ß/g, "ss").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
}
function score(title, year, meta) {
  const t = norm(title);
  if (!t) return 0;
  let s = 0;
  for (const m of meta.titles.map(norm)) {
    if (!m) continue;
    if (t === m) s = Math.max(s, 3);
    else if (m.length >= 5 && t.length >= 5 && (t.includes(m) || m.includes(t))) s = Math.max(s, 1);
  }
  if (!s) return 0;
  if (year && meta.year) {
    const d = Math.abs(Number(year) - meta.year);
    s += d === 0 ? 3 : d === 1 ? 1 : -4;
  }
  return s;
}
function pickBest(items, meta) {
  let best = null, bestScore = 2;
  for (const it of items) {
    const s = score(it.title, it.year, meta);
    if (s > bestScore) {
      best = it;
      bestScore = s;
    }
  }
  return best;
}

// src/filmfrei24/index.js
var BASE = "https://filmfrei24.com";
var API = `${BASE}/beta/api.php`;
var HEADERS = { Referer: `${BASE}/` };
var catalogCache = null;
function catalog() {
  return __async(this, null, function* () {
    if (!catalogCache) {
      const d = yield getJson(`${API}?q=catalog&part=core`, HEADERS);
      catalogCache = { films: d.films || [], series: d.series || [] };
    }
    return catalogCache;
  });
}
function getStreams(tmdbId, mediaType, season, episode) {
  return __async(this, null, function* () {
    try {
      const tv = mediaType === "tv";
      if (tv && (season == null || episode == null)) return [];
      const meta = yield getMeta(tmdbId, mediaType);
      const pool = (tv ? (yield catalog()).series : (yield catalog()).films).filter((i) => !i.soon);
      const hit = pickBest(pool, meta);
      if (!hit) return [];
      const query = tv ? `q=play&type=s&id=${encodeURIComponent(hit.id)}&season=${season}&ep=${episode}` : `q=play&type=f&id=${encodeURIComponent(hit.id)}`;
      const play = yield getJson(`${API}?${query}`, HEADERS);
      const url = play && play.src;
      if (!play || !play.ok || !url || !/^https?:/.test(url)) return [];
      const language = hit.lang === "Englisch" ? "Englisch" : "Deutsch";
      const format = /\.m3u8(\?|$)/i.test(url) ? "HLS" : /\.mp4(\?|$)/i.test(url) ? "MP4" : "auto";
      return [{
        name: "FilmFrei24",
        title: `${language} \xB7 ${format}`,
        url,
        quality: "auto",
        headers: HEADERS
      }];
    } catch (e) {
      console.error(`[FilmFrei24] ${e.message}`);
    }
    return [];
  });
}
module.exports = provider(getStreams);
