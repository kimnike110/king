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
var AL = "de-DE,de;q=0.9,en;q=0.8";
var DEADLINE_MS = 35e3;
var running = 0;
var idle = [];
var deadline = Infinity;
var activeControllers = /* @__PURE__ */ new Set();
var remainingBudget = () => Math.max(0, deadline - Date.now());
var isAbortError = (e) => !!e && (e.name === "AbortError" || /abort|timeout|deadline/i.test(String(e.message || "")));
function abortAll() {
  for (const c of activeControllers) {
    try {
      c.abort();
    } catch (e) {
    }
  }
  activeControllers.clear();
}
function send(url, opts = {}) {
  if (Date.now() > deadline) return Promise.reject(new Error(`deadline reached, skipped ${url}`));
  const timeoutMs = Math.min(opts.timeoutMs || 8e3, Math.max(1e3, remainingBudget()));
  const fetchOpts = Object.assign({}, opts);
  delete fetchOpts.timeoutMs;
  delete fetchOpts.retries;
  let ctrl = null;
  let timer = null;
  if (typeof AbortController === "function" && !fetchOpts.signal) {
    ctrl = new AbortController();
    fetchOpts.signal = ctrl.signal;
    activeControllers.add(ctrl);
    if (typeof setTimeout === "function") {
      timer = setTimeout(() => {
        try {
          ctrl.abort();
        } catch (e) {
        }
      }, timeoutMs);
    }
  }
  running++;
  const done = () => {
    if (timer && typeof clearTimeout === "function") clearTimeout(timer);
    if (ctrl) activeControllers.delete(ctrl);
    if (--running === 0) idle.splice(0).forEach((resolve) => resolve());
  };
  return fetch(url, fetchOpts).then(
    (res) => {
      done();
      return res;
    },
    (err) => {
      done();
      throw err;
    }
  );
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
  [/ger(man)?[\s._-]*sub|untertitel deutsch|\bdt\.?\s*ut\b/i, "Original, dt. UT"],
  [/eng(lish)?[\s._-]*sub|untertitel englisch|\bengl\.?\s*ut\b/i, "Original, engl. UT"]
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
var RELIABLE_HOSTS = ["voe", "goofy-banana", "allisonargueworker", "loritrainingstate", "vidmoly", "filemoon", "byse", "bysesukior", "moflix", "vidhide", "filelions", "supervideo", "superplayer", "dr0pstream", "streamwish", "lulustream", "vidoza", "mixdrop", "streamtape"];
var SLOW_HOSTS = ["vidara", "upload.vc", "myvidplay", "playmogo", "d000d", "dood", "ds2play", "ds2video"];
function hostRank(url, title) {
  const hay = `${url} ${title || ""}`.toLowerCase();
  const good = RELIABLE_HOSTS.findIndex((h) => hay.includes(h));
  if (good !== -1) return good;
  const slow = SLOW_HOSTS.findIndex((h) => hay.includes(h));
  if (slow !== -1) return 90 + slow;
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
function verifyStream(url, headers) {
  return __async(this, null, function* () {
    if (!safeUrl(url)) return { ok: false, quality: null };
    const isHls = /\.m3u8(\?|$)|\/hls\b|master\.m3u8/i.test(url);
    try {
      const hdrs = Object.assign({}, headers || {});
      if (!isHls) hdrs.Range = "bytes=0-1";
      const res = yield send(url, { headers: hdrs, timeoutMs: 5e3 });
      if (!res || !res.ok && res.status !== 206) return { ok: false, status: res && res.status };
      if (!res.headers || typeof res.text !== "function") return { ok: true, quality: null };
      const ct = String(res.headers.get("content-type") || "");
      if (/text\/html/i.test(ct)) return { ok: false, status: res.status };
      if (isHls) {
        const body = yield res.text();
        if (!body.includes("#EXTM3U")) return { ok: false, status: res.status };
        let maxH = 0;
        const re = /RESOLUTION=\d+x(\d+)/gi;
        let m;
        while (m = re.exec(body)) maxH = Math.max(maxH, Number(m[1]));
        const q = maxH >= 2160 ? "2160p" : maxH >= 1080 ? "1080p" : maxH >= 720 ? "720p" : maxH >= 480 ? "480p" : maxH > 0 ? `${maxH}p` : null;
        return { ok: true, quality: q };
      }
      return { ok: res.status === 200 || res.status === 206, quality: null };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });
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
        if (remainingBudget() <= 1e3 && running) abortAll();
        if (running) yield new Promise((resolve) => idle.push(resolve));
        const rank = (lang) => lang === "Deutsch" ? 0 : /dt\. UT|OmU/.test(lang) ? 1 : 2;
        const seen = /* @__PURE__ */ new Set();
        const candidates = [];
        streams.forEach((s, i) => {
          const d = decorate(s);
          if (!d || seen.has(d.stream.url)) return;
          seen.add(d.stream.url);
          candidates.push({ d, i });
        });
        let verified = candidates;
        if (candidates.length && remainingBudget() > 2500) {
          const checked = yield Promise.all(candidates.map((c) => __async(null, null, function* () {
            const v = yield verifyStream(c.d.stream.url, c.d.stream.headers);
            if (!v.ok) return null;
            if (v.quality && qualityRank(v.quality) > qualityRank(c.d.stream.quality)) {
              c.d.stream.quality = v.quality;
              c.d.qRank = qualityRank(v.quality);
              if (!/\d{3,4}p/i.test(c.d.stream.title || "")) {
                c.d.stream.title = `${c.d.stream.title} \xB7 ${v.quality}`;
              }
            }
            return c;
          })));
          verified = checked.filter(Boolean);
        }
        if (running) {
          if (remainingBudget() <= 500) abortAll();
          if (running) yield new Promise((resolve) => idle.push(resolve));
        }
        const out = verified.map(({ d, i }) => [rank(d.lang), -d.qRank, hostRank(d.stream.url, d.stream.title), i, d.stream]);
        return out.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]).map((d) => d[4]);
      });
    }
  };
}
function request(_0) {
  return __async(this, arguments, function* (url, opts = {}) {
    if (!safeUrl(url)) throw new Error(`invalid url ${url}`);
    const headers = Object.assign({ "User-Agent": UA, "Accept-Language": AL }, safeHeaders(opts.headers));
    const reqOpts = Object.assign({}, opts, { headers });
    const retries = opts.retries != null ? opts.retries : 1;
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = yield send(url, reqOpts);
        if (res.ok) return res;
        lastErr = new Error(`HTTP ${res.status} ${url}`);
        if ((res.status === 429 || res.status >= 500) && attempt < retries && remainingBudget() > 2500) continue;
        throw lastErr;
      } catch (e) {
        lastErr = e;
        const retryable = isAbortError(e) || /fetch|network|reset|econn|enotfound|429|HTTP 5\d\d/i.test(String(e.message || ""));
        if (retryable && attempt < retries && remainingBudget() > 2500) continue;
        throw lastErr;
      }
    }
    throw lastErr;
  });
}
var getText = (url, opts) => __async(null, null, function* () {
  return (yield request(url, opts)).text();
});
var getJson = (url, opts) => __async(null, null, function* () {
  return JSON.parse(yield getText(url, opts));
});
function logError(tag, step, err) {
  const msg = String(err && err.message || err || "unknown");
  const kind = /ENOTFOUND|DNS|ERR_NAME|EAI_AGAIN/i.test(msg) ? "DNS-Fehler" : /abort|timeout|deadline/i.test(msg) ? "Timeout" : /fetch failed|ECONN|SSL|CERT|socket/i.test(msg) ? "Verbindungsfehler" : /HTTP \d+/.test(msg) ? (msg.match(/HTTP \d+/) || ["HTTP-Fehler"])[0] : step;
  console.error(`[${tag}] ${kind}: ${msg}`);
}

// shared/tmdb.js
var LATIN_ONLY = /^[\u0000-\u024F\u1E00-\u1EFF\s\d.,:;!?'"()[\]{}&+\-_/\\|@#$%^*~`]+$/;
var isLatin = (s) => LATIN_ONLY.test(String(s || "").trim());
function getMeta(tmdbId, mediaType) {
  return __async(this, null, function* () {
    const type = mediaType === "tv" ? "tv" : "movie";
    const d = yield getJson(`https://api.themoviedb.org/3/${type}/${tmdbId}?api_key=${globalThis.TMDB_API_KEY}&language=de-DE&append_to_response=external_ids,translations,alternative_titles,seasons`);
    const tr = (d.translations || {}).translations || [];
    const en = tr.find((t) => t.iso_639_1 === "en" && t.iso_3166_1 === "US") || tr.find((t) => t.iso_639_1 === "en");
    const isAnime = d.original_language === "ja" || (d.genres || []).some((g) => g.id === 16);
    const keepIso = isAnime ? /^(DE|AT|US|GB|JP)$/ : /^(DE|AT|US|GB)$/;
    const alts = ((d.alternative_titles || {}).titles || (d.alternative_titles || {}).results || []).filter((a) => keepIso.test(a.iso_3166_1 || "")).map((a) => a.title).filter(isLatin);
    const title = d.title || d.name;
    const originalTitle = d.original_title || d.original_name;
    const englishTitle = en && (en.data.title || en.data.name);
    const date = d.release_date || d.first_air_date || "";
    const seasonCounts = {};
    for (const s of d.seasons || []) seasonCounts[s.season_number] = s.episode_count || 0;
    const rawTitles = [title, englishTitle, originalTitle].concat(alts);
    return {
      tmdbId: String(tmdbId),
      type,
      title,
      originalTitle,
      englishTitle,
      isAnime,
      year: date ? Number(date.slice(0, 4)) : null,
      imdbId: (d.external_ids || {}).imdb_id || d.imdb_id || null,
      titles: rawTitles.filter((t, i, a) => t && isLatin(t) && a.indexOf(t) === i),
      allTitles: rawTitles.filter((t, i, a) => t && a.indexOf(t) === i),
      seasonCounts
    };
  });
}

// shared/match.js
var ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
function norm(s) {
  s = String(s || "").toLowerCase();
  if (s.normalize) s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  s = s.replace(/ß/g, "ss").replace(/&/g, " and ").replace(/\(\s*(?:19|20)\d{2}\s*\)/g, " ").replace(/\b(stream|film|ganzer|deutsch|german)\b/gi, " ").replace(/\b(teil|part|vol\.?|volume)\b/gi, " ");
  return s.replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).map((w) => ROMAN[w] ? String(ROMAN[w]) : w).join(" ");
}
function score(title, year, meta) {
  const t = norm(title);
  if (!t) return 0;
  const pool = (meta.allTitles || meta.titles || []).map(norm).filter(Boolean);
  let base = 0;
  for (const m of pool) {
    if (t === m) base = Math.max(base, 4);
    else if (m.length >= 5 && t.length >= 5 && (t.includes(m) || m.includes(t))) base = Math.max(base, 2);
  }
  if (!base) return 0;
  if (year && meta.year) {
    const d = Math.abs(Number(year) - meta.year);
    if (d === 0) return base + 3;
    if (d === 1) return base + 1;
    return base === 4 ? base - 1 : base - 3;
  }
  return base;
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
      const d = yield getJson(`${API}?q=catalog&part=core`, { headers: HEADERS, timeoutMs: 1e4 });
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
      const cat = yield catalog();
      const pool = (tv ? cat.series : cat.films).filter((i) => !i.soon);
      const hit = pickBest(pool, meta);
      if (!hit) return [];
      const query = tv ? `q=play&type=s&id=${encodeURIComponent(hit.id)}&season=${season}&ep=${episode}` : `q=play&type=f&id=${encodeURIComponent(hit.id)}`;
      const play = yield getJson(`${API}?${query}`, { headers: HEADERS, timeoutMs: 8e3 });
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
      logError("FilmFrei24", "getStreams", e);
    }
    return [];
  });
}
module.exports = provider(getStreams);
